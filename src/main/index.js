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
const { buildTradeUrl, getStatIndex, searchItem, warmupTradeSession } = require('./trade');

const DEFAULT_HOTKEY = 'Alt+Shift+Q';
const DEFAULT_PRICE_HOTKEY = 'Alt+E';
const DEFAULT_PRICE_PINNED = true;
const DEFAULT_PINNED = true;
const DEFAULT_AUTO_CENTER = true;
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
let currentAutoCenter = DEFAULT_AUTO_CENTER;
let currentUiLanguage = DEFAULT_UI_LANGUAGE;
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
  let autoCenter = DEFAULT_AUTO_CENTER;
  let uiLanguage = DEFAULT_UI_LANGUAGE;

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (typeof parsed.hotkey === 'string' && parsed.hotkey.trim()) {
      hotkey = parsed.hotkey.trim();
    }
    if (typeof parsed.pinned === 'boolean') pinned = parsed.pinned;
    if (typeof parsed.pricePinned === 'boolean') pricePinned = parsed.pricePinned;
    if (typeof parsed.autoCenter === 'boolean') autoCenter = parsed.autoCenter;
    if (parsed.uiLanguage === 'en' || parsed.uiLanguage === 'ru') {
      uiLanguage = parsed.uiLanguage;
    }
  } catch {
    // first run or unreadable config
  }

  return { hotkey, pinned, pricePinned, autoCenter, uiLanguage };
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
          autoCenter: currentAutoCenter,
          uiLanguage: currentUiLanguage,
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

function setAutoCenter(value) {
  currentAutoCenter = Boolean(value);
  saveConfig();
  return { ok: true, autoCenter: currentAutoCenter };
}

function setUiLanguage(value) {
  currentUiLanguage = value === 'en' || value === 'ru' ? value : DEFAULT_UI_LANGUAGE;
  saveConfig();
  return { ok: true, uiLanguage: currentUiLanguage };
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
  windowRef?.show();
  windowRef?.focus();
  windowRef?.webContents.focus();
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

function priceWindowBounds(width, height) {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  return {
    x: Math.round(area.x + Math.max(0, area.width - width - 24)),
    y: Math.round(area.y + 24),
    width,
    height,
  };
}

function createPriceWindow() {
  if (priceWindowRef && !priceWindowRef.isDestroyed()) return;

  const width = 660;
  const height = 560;
  priceReady = false;

  priceWindowRef = new BrowserWindow({
    ...priceWindowBounds(width, height),
    frame: false,
    transparent: true,
    resizable: false,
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

  priceWindowRef.setAlwaysOnTop(currentPricePinned, 'screen-saver');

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

  if (!priceWindowRef.isVisible()) {
    const [width, height] = priceWindowRef.getSize();
    priceWindowRef.setBounds(priceWindowBounds(width, height));
  }

  // Do not steal focus from the game: Alt+E must work while hovering an item.
  priceWindowRef.setAlwaysOnTop(currentPricePinned, 'screen-saver');
  priceWindowRef.showInactive();
  priceWindowRef.moveTop();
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
  autoCenter: currentAutoCenter,
  uiLanguage: currentUiLanguage,
}));
ipcMain.handle('settings:setPinned', (_event, value) => setPinned(value));
ipcMain.handle('price:setPinned', (_event, value) => setPricePinned(value));
ipcMain.handle('settings:setAutoCenter', (_event, value) => setAutoCenter(value));
ipcMain.handle('settings:setUiLanguage', (_event, value) => setUiLanguage(value));
ipcMain.handle('window:center', () => centerWindow());
ipcMain.handle('settings:captureStart', () => startCapture());
ipcMain.handle('settings:captureCancel', () => cancelCapture());
ipcMain.handle('settings:setHotkey', (_event, value) => setHotkey(value));

ipcMain.handle('price:search', async (_event, payload) => {
  if (!payload?.item) return { ok: false, error: 'No item was provided.' };
  try {
    const result = await searchItem(payload.item, payload.enabledIds);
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
  currentAutoCenter = config.autoCenter;
  currentUiLanguage = config.uiLanguage;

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
