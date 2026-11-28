'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
  Tray,
} = require('electron');
const { searchWiki, getArticle } = require('./wiki');
const { searchCraft } = require('./craft');
const { getNinjaLeagues, getNinjaOverview } = require('./ninja');
const { checkForUpdates } = require('./updates');
const { copyItemFromGame, parsePoEItem } = require('./pricecheck');
const {
  buildTradeUrl,
  getStatIndex,
  getTradeLeagues,
  searchItem,
  warmupTradeSession,
} = require('./trade');

const DEFAULT_HOTKEY = 'Alt+Shift+Q';
const DEFAULT_PRICE_HOTKEY = 'Alt+E';
const DEFAULT_PRICE_UI_LANGUAGE = 'en';
const DEFAULT_PRICE_PINNED = true;
const DEFAULT_PINNED = true;
const DEFAULT_UI_LANGUAGE = 'ru';
const BASE_HEIGHT = 138;
const MAX_HEIGHT = 640;
const SEARCH_WIDTH = 540;
const CRAFT_WIDTH = 920;
const MIN_WIDTH = 420;
const MAX_WIDTH = 1100;
const TRAY_ICON = path.join(__dirname, 'assets', 'tray.png');

let windowRef = null;
let priceWindowRef = null;
let trayRef = null;
let configPath = null;
let currentHotkey = DEFAULT_HOTKEY;
let currentPinned = DEFAULT_PINNED;
let currentPricePinned = DEFAULT_PRICE_PINNED;
let currentUiLanguage = DEFAULT_UI_LANGUAGE;
let currentPriceUiLanguage = DEFAULT_PRICE_UI_LANGUAGE;
let capturing = false;
let priceBusy = false;
let priceReady = false;
const priceQueue = [];
let updateCheckBusy = false;
let updateAvailable = null;
let updateNotification = null;

function initialBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(SEARCH_WIDTH, Math.max(MIN_WIDTH, Math.round(area.width * 0.42)));
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + Math.max(90, area.height * 0.14)),
    width,
    height: BASE_HEIGHT,
  };
}

function loadConfig() {
  let hotkey = DEFAULT_HOTKEY;
  let pinned = DEFAULT_PINNED;
  let pricePinned = DEFAULT_PRICE_PINNED;
  let uiLanguage = DEFAULT_UI_LANGUAGE;
  let priceUiLanguage = DEFAULT_PRICE_UI_LANGUAGE;

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (typeof parsed.hotkey === 'string' && parsed.hotkey.trim()) {
      hotkey = parsed.hotkey.trim();
    }
    if (typeof parsed.pinned === 'boolean') pinned = parsed.pinned;
    if (typeof parsed.pricePinned === 'boolean') pricePinned = parsed.pricePinned;
    if (parsed.uiLanguage === 'en' || parsed.uiLanguage === 'ru') {
      uiLanguage = parsed.uiLanguage;
    }
    if (parsed.priceUiLanguage === 'en' || parsed.priceUiLanguage === 'ru') {
      priceUiLanguage = parsed.priceUiLanguage;
    }
  } catch {
    // first run or unreadable config
  }

  return { hotkey, pinned, pricePinned, uiLanguage, priceUiLanguage };
}

function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          hotkey: currentHotkey,
          pinned: currentPinned,
          pricePinned: currentPricePinned,
          uiLanguage: currentUiLanguage,
          priceUiLanguage: currentPriceUiLanguage,
        },
        null,
        2,
      )}\n`,
    );
  } catch (error) {
    console.error(`Не удалось сохранить настройки: ${error.message}`);
  }
}

function registerHotkey(accelerator, handler = toggleWindow) {
  try {
    return globalShortcut.register(accelerator, handler);
  } catch {
    return false;
  }
}

function unregisterHotkey(accelerator) {
  try {
    if (accelerator && globalShortcut.isRegistered(accelerator)) {
      globalShortcut.unregister(accelerator);
    }
  } catch {
    // already gone
  }
}

function startCapture() {
  capturing = true;
  unregisterHotkey(currentHotkey);
  return true;
}

function cancelCapture() {
  if (!capturing) return true;
  capturing = false;
  registerHotkey(currentHotkey);
  return true;
}

function setHotkey(value) {
  const accelerator = String(value ?? '').trim();
  const previous = currentHotkey;

  if (!accelerator) {
    return { ok: false, error: 'Пустая комбинация.', hotkey: previous };
  }

  if (!capturing) unregisterHotkey(previous);

  let ok = false;
  try {
    ok = registerHotkey(accelerator);
  } catch {
    ok = false;
  }
  capturing = false;

  if (ok) {
    currentHotkey = accelerator;
    saveConfig();
    return { ok: true, hotkey: currentHotkey };
  }

  if (!globalShortcut.isRegistered(previous)) registerHotkey(previous);
  return {
    ok: false,
    error: `Сочетание «${accelerator}» занято или не поддерживается.`,
    hotkey: previous,
  };
}

function setPinned(value) {
  currentPinned = Boolean(value);
  if (windowRef) {
    windowRef.setAlwaysOnTop(currentPinned, 'floating');
  }
  saveConfig();
  return { ok: true, pinned: currentPinned };
}

function setPricePinned(value) {
  currentPricePinned = Boolean(value);
  if (priceWindowRef && !priceWindowRef.isDestroyed()) {
    priceWindowRef.setAlwaysOnTop(currentPricePinned, 'screen-saver');
    if (currentPricePinned) priceWindowRef.moveTop();
  }
  saveConfig();
  return { ok: true, pricePinned: currentPricePinned };
}

function setUiLanguage(value) {
  currentUiLanguage = value === 'en' || value === 'ru' ? value : DEFAULT_UI_LANGUAGE;
  saveConfig();
  return { ok: true, uiLanguage: currentUiLanguage };
}

function setPriceUiLanguage(value) {
  currentPriceUiLanguage =
    value === 'en' || value === 'ru' ? value : DEFAULT_PRICE_UI_LANGUAGE;
  saveConfig();
  // The price window can stay open while the setting changes in Alt+Shift+Q.
  sendToPrice('price:settings', { priceUiLanguage: currentPriceUiLanguage });
  return { ok: true, priceUiLanguage: currentPriceUiLanguage };
}

function centerWindow() {
  if (!windowRef) return false;

  const bounds = windowRef.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const upperHalfHeight = area.height / 2;
  windowRef.setBounds({
    x: Math.round(area.x + (area.width - bounds.width) / 2),
    y: Math.round(area.y + Math.max(0, (upperHalfHeight - bounds.height) / 2)),
    width: bounds.width,
    height: bounds.height,
  });
  return true;
}

function resetWindowPositions() {
  if (windowRef && !windowRef.isDestroyed()) {
    const bounds = windowRef.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    windowRef.setBounds({
      ...bounds,
      x: Math.round(area.x + (area.width - bounds.width) / 2),
      y: Math.round(area.y + Math.max(90, area.height * 0.14)),
    });
  }

  if (priceWindowRef && !priceWindowRef.isDestroyed()) {
    const bounds = priceWindowRef.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    priceWindowRef.setBounds(priceWindowBounds(bounds.width, bounds.height, area));
  }

  return true;
}

function createWindow() {
  const bounds = initialBounds();

  windowRef = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: currentPinned,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  windowRef.setAlwaysOnTop(currentPinned, 'floating');
  // Re-assert after creation: focusing the window can otherwise bring back a
  // taskbar button on Windows even though skipTaskbar was set in the options.
  windowRef.setSkipTaskbar(true);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    windowRef.loadURL(devUrl);
  } else {
    windowRef.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  windowRef.on('closed', () => {
    windowRef = null;
  });

  windowRef.on('blur', () => {
    setTimeout(() => {
      if (
        !currentPinned &&
        windowRef &&
        windowRef.isVisible() &&
        !windowRef.isFocused()
      ) {
        hideWindow();
      }
    }, 120);
  });
}

function showWindow() {
  if (!windowRef) createWindow();
  windowRef?.setSkipTaskbar(true);
  windowRef?.show();
  windowRef?.focus();
  windowRef?.webContents.focus();
  windowRef?.setSkipTaskbar(true);
}

function hideWindow() {
  if (!windowRef) return;
  windowRef.webContents.send('window:hidden');
  if (windowRef.isVisible()) windowRef.hide();
}

function toggleWindow() {
  if (windowRef && windowRef.isVisible()) hideWindow();
  else showWindow();
}

function sendToPrice(channel, payload) {
  if (priceReady && priceWindowRef && !priceWindowRef.isDestroyed()) {
    priceWindowRef.webContents.send(channel, payload);
    return;
  }
  priceQueue.push([channel, payload]);
}

function priceWindowBounds(
  width,
  height,
  area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,
) {
  return {
    x: Math.round(area.x + Math.max(0, (area.width - width) / 2)),
    y: Math.round(area.y + Math.max(0, (area.height - height) / 2)),
    width,
    height,
  };
}

function createPriceWindow() {
  if (priceWindowRef && !priceWindowRef.isDestroyed()) return;

  // 30% narrower than the original prototype window, full display height.
  const width = 462;
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const height = area.height;
  priceReady = false;

  priceWindowRef = new BrowserWindow({
    ...priceWindowBounds(width, height, area),
    frame: false,
    transparent: true,
    resizable: true,
    maximizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: currentPricePinned,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  // Lock the width while letting the window grow only vertically.
  priceWindowRef.setMinimumSize(width, 360);
  priceWindowRef.setMaximumSize(width, height);
  priceWindowRef.setAlwaysOnTop(currentPricePinned, 'screen-saver');
  priceWindowRef.setSkipTaskbar(true);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    priceWindowRef.loadURL(new URL('price.html', devUrl).href);
  } else {
    priceWindowRef.loadFile(path.join(__dirname, '../../dist/price.html'));
  }

  priceWindowRef.webContents.once('did-finish-load', () => {
    priceReady = true;
    for (const [channel, payload] of priceQueue.splice(0)) {
      if (priceWindowRef && !priceWindowRef.isDestroyed()) {
        priceWindowRef.webContents.send(channel, payload);
      }
    }
  });

  priceWindowRef.on('closed', () => {
    priceWindowRef = null;
    priceReady = false;
  });
}

function showPriceWindow() {
  if (!priceWindowRef || priceWindowRef.isDestroyed()) createPriceWindow();
  if (!priceWindowRef || priceWindowRef.isDestroyed()) return;
  priceWindowRef.setSkipTaskbar(true);

  // Center the window on the cursor display and use its full height every time.
  const [width] = priceWindowRef.getSize();
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  priceWindowRef.setMaximumSize(width, area.height);
  priceWindowRef.setBounds(priceWindowBounds(width, area.height, area));

  priceWindowRef.setAlwaysOnTop(currentPricePinned, 'screen-saver');
  if (currentPricePinned) {
    // Pinned is a hover overlay: do not steal focus from the game.
    priceWindowRef.showInactive();
    priceWindowRef.moveTop();
  } else {
    // Unpinned is a normal window. It has to be activated, otherwise Alt+E
    // shows it behind the focused game and only the tray can bring it up.
    priceWindowRef.show();
    priceWindowRef.focus();
    priceWindowRef.webContents.focus();
    priceWindowRef.setSkipTaskbar(true);
  }
}

function hidePriceWindow() {
  if (priceWindowRef && !priceWindowRef.isDestroyed() && priceWindowRef.isVisible()) {
    priceWindowRef.hide();
  }
}

async function handlePriceHotkey() {
  if (priceBusy) return;
  priceBusy = true;

  try {
    createPriceWindow();
    const copied = await copyItemFromGame();

    if (!copied.ok) {
      sendToPrice('price:error', copied.error);
      showPriceWindow();
      return;
    }

    let statIndex = [];
    try {
      statIndex = await getStatIndex();
    } catch {
      // Basic item fields still work when the stat dictionary is unavailable.
    }

    const item = parsePoEItem(copied.text, statIndex);
    if (item) sendToPrice('price:item', item);
    else sendToPrice('price:error', 'Could not parse the copied item text.');

    showPriceWindow();
  } catch (error) {
    sendToPrice('price:error', error?.message ?? String(error));
    showPriceWindow();
  } finally {
    priceBusy = false;
  }
}

function reloadApp() {
  if (!windowRef) createWindow();
  showWindow();
  windowRef.webContents.reloadIgnoringCache();
  if (priceWindowRef && !priceWindowRef.isDestroyed()) {
    priceWindowRef.webContents.reloadIgnoringCache();
  }
}

function buildTrayTemplate() {
  const template = [
    {
      label: 'Check for Updates',
      enabled: !updateCheckBusy,
      click: () => checkUpdatesFromTray(),
    },
  ];

  if (updateAvailable) {
    template.push({
      label: `Open Release ${updateAvailable.version}`,
      click: () => shell.openExternal(updateAvailable.url),
    });
  }

  template.push(
    { label: 'Price Check (PoE 2)', click: () => handlePriceHotkey() },
    { label: 'Reload', click: () => reloadApp() },
    { type: 'separator' },
    { label: 'Exit', click: () => app.quit() },
  );
  return template;
}

function refreshTrayMenu() {
  if (trayRef) trayRef.setContextMenu(Menu.buildFromTemplate(buildTrayTemplate()));
}

function showUpdateNotification(body, url = null, title = 'PoE Quick Search') {
  if (!Notification.isSupported()) {
    const buttons = url ? ['Open release', 'Close'] : ['OK'];
    dialog
      .showMessageBox({
        type: 'info',
        title,
        message: title,
        detail: url ? `${body}\n${url}` : body,
        buttons,
        defaultId: 0,
      })
      .then(({ response }) => {
        if (url && response === 0) shell.openExternal(url);
      });
    return;
  }

  const notification = new Notification({ title, body });
  updateNotification = notification;
  if (url) notification.on('click', () => shell.openExternal(url));
  notification.on('close', () => {
    if (updateNotification === notification) updateNotification = null;
  });
  notification.show();
}

async function checkUpdatesFromTray() {
  if (updateCheckBusy) return;
  updateCheckBusy = true;
  refreshTrayMenu();

  try {
    const result = await checkForUpdates(app.getVersion());
    updateAvailable = result.available
      ? { version: result.latest, url: result.url }
      : null;
    refreshTrayMenu();

    if (result.available) {
      showUpdateNotification(
        `Доступна версия ${result.latest}. Нажмите, чтобы открыть релиз.`,
        result.url,
        'Доступно обновление',
      );
    } else {
      showUpdateNotification('Обновлений нет, версия актуальна');
    }
  } catch (error) {
    showUpdateNotification(
      `Не удалось проверить обновление: ${error instanceof Error ? error.message : String(error)}`,
      null,
      'Проверка обновления',
    );
  } finally {
    updateCheckBusy = false;
    refreshTrayMenu();
  }
}

function createTray() {
  const source = nativeImage.createFromPath(TRAY_ICON);
  const icon = source.isEmpty()
    ? nativeImage.createEmpty()
    : source.resize({ width: 16, height: 16 });

  trayRef = new Tray(icon);
  trayRef.setToolTip('PoE Quick Search');
  trayRef.setContextMenu(Menu.buildFromTemplate(buildTrayTemplate()));
  trayRef.on('click', toggleWindow);
}

ipcMain.handle('wiki:search', (_event, payload) =>
  searchWiki(payload?.query ?? payload ?? '', payload?.scope ?? 'poe2'),
);

ipcMain.handle('wiki:detail', (_event, payload) => getArticle(payload?.game, payload?.title));

ipcMain.handle('craft:search', (_event, payload) =>
  searchCraft(
    payload?.query ?? payload ?? '',
    payload?.scope ?? 'poe2',
    payload?.language ?? 'en',
  ),
);

ipcMain.handle('ninja:leagues', (_event, payload) =>
  getNinjaLeagues(payload?.game ?? 'poe2', payload?.force === true),
);

ipcMain.handle('ninja:overview', (_event, payload) =>
  getNinjaOverview(
    payload?.game ?? 'poe2',
    payload?.league,
    payload?.category,
    payload?.force === true,
  ),
);

ipcMain.handle('wiki:open', async (_event, url) => {
  const allowed = /^https:\/\/(www\.)?(poewiki|poe2wiki)\.net\/wiki\//i.test(String(url ?? ''));
  if (!allowed) return false;
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('settings:get', () => ({
  hotkey: currentHotkey,
  priceHotkey: DEFAULT_PRICE_HOTKEY,
  pricePinned: currentPricePinned,
  pinned: currentPinned,
  uiLanguage: currentUiLanguage,
  priceUiLanguage: currentPriceUiLanguage,
}));
ipcMain.handle('settings:setPinned', (_event, value) => setPinned(value));
ipcMain.handle('price:setPinned', (_event, value) => setPricePinned(value));
ipcMain.handle('price:resize', (_event, height) => {
  if (!priceWindowRef || priceWindowRef.isDestroyed()) return null;
  const bounds = priceWindowRef.getBounds();
  if (height === undefined || height === null) return { height: bounds.height };

  const requested = Number(height);
  if (!Number.isFinite(requested)) return { height: bounds.height };

  const area = screen.getDisplayMatching(bounds).workArea;
  const minHeight = 360;
  const maxHeight = Math.max(minHeight, area.y + area.height - bounds.y);
  const nextHeight = Math.round(Math.min(Math.max(requested, minHeight), maxHeight));
  priceWindowRef.setBounds({ ...bounds, height: nextHeight });
  return { height: nextHeight };
});
ipcMain.handle('settings:setUiLanguage', (_event, value) => setUiLanguage(value));
ipcMain.handle('settings:setPriceUiLanguage', (_event, value) => setPriceUiLanguage(value));
ipcMain.handle('window:center', () => centerWindow());
ipcMain.handle('window:resetPositions', () => resetWindowPositions());
ipcMain.handle('settings:captureStart', () => startCapture());
ipcMain.handle('settings:captureCancel', () => cancelCapture());
ipcMain.handle('settings:setHotkey', (_event, value) => setHotkey(value));

ipcMain.handle('price:leagues', async () => {
  try {
    const { ok, league, leagues, error } = await getTradeLeagues();
    if (!ok) return { ok: false, error };
    const options = (leagues ?? [])
      .map((entry) => ({
        id: String(entry?.id ?? entry?.text ?? '').trim(),
        name: String(entry?.text ?? entry?.id ?? '').trim(),
      }))
      .filter((entry) => entry.id);
    return { ok: true, league, leagues: options };
  } catch (error) {
    return { ok: false, error: error?.message ?? String(error) };
  }
});

ipcMain.handle('price:search', async (_event, payload) => {
  if (!payload?.item) return { ok: false, error: 'No item was provided.' };
  try {
    const result = await searchItem(
      payload.item,
      payload.enabledIds,
      payload.values,
      payload.includeBase,
      payload.filters,
      payload.league,
    );
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: error?.message ?? String(error) };
  }
});

ipcMain.handle('price:openTrade', async (_event, payload) => {
  const league = String(payload?.league ?? '').trim();
  const searchId = String(payload?.searchId ?? '').trim();
  if (!league || !/^[A-Za-z0-9_-]+$/.test(searchId)) return false;

  const url = buildTradeUrl(league, searchId);
  try {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://www.pathofexile.com') return false;
    if (!parsed.pathname.startsWith('/trade2/search/poe2/')) return false;
  } catch {
    return false;
  }

  await shell.openExternal(url);
  return true;
});

ipcMain.on('price:hide', () => hidePriceWindow());

ipcMain.on('window:hide', () => hideWindow());

ipcMain.on('window:resize', (_event, payload) => {
  if (!windowRef) return;

  const requestedHeight =
    typeof payload === 'object' && payload !== null ? payload.height : payload;
  const requestedWidth =
    typeof payload === 'object' && payload !== null ? payload.width : undefined;
  const bounds = windowRef.getBounds();
  const height = Math.max(
    BASE_HEIGHT,
    Math.min(MAX_HEIGHT, Math.round(Number(requestedHeight) || BASE_HEIGHT)),
  );
  const width = requestedWidth
    ? Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(Number(requestedWidth))))
    : bounds.width;

  if (Math.abs(bounds.height - height) > 2 || Math.abs(bounds.width - width) > 2) {
    windowRef.setBounds({ x: bounds.x, y: bounds.y, width, height });
  }
});

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  configPath = path.join(app.getPath('userData'), 'config.json');
  const config = loadConfig();
  currentHotkey = config.hotkey;
  currentPinned = config.pinned;
  currentPricePinned = config.pricePinned;
  currentUiLanguage = config.uiLanguage;
  currentPriceUiLanguage = config.priceUiLanguage;

  createWindow();
  createTray();

  if (!registerHotkey(currentHotkey)) {
    console.error(`Не удалось зарегистрировать горячую клавишу ${currentHotkey}.`);
  }
  if (!registerHotkey(DEFAULT_PRICE_HOTKEY, handlePriceHotkey)) {
    console.error(`Не удалось зарегистрировать горячую клавишу ${DEFAULT_PRICE_HOTKEY}.`);
  }

  // Warm up the Chromium trade session in the background so the first Alt+E
  // does not wait for the Cloudflare browser check.
  warmupTradeSession().catch(() => {});
});

app.on('second-instance', () => showWindow());

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // Окно скрывается, а не закрывается; трей продолжает работать.
});
