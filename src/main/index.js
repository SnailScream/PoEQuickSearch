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

const DEFAULT_HOTKEY = 'Alt+Shift+Q';
const DEFAULT_PINNED = true;
const DEFAULT_UI_LANGUAGE = 'ru';
const BASE_HEIGHT = 138;
const MAX_HEIGHT = 640;
const SEARCH_WIDTH = 540;
const CRAFT_WIDTH = 920;
const MIN_WIDTH = 420;
const MAX_WIDTH = 1200;
const TRAY_ICON = path.join(__dirname, 'assets', 'tray.png');

let windowRef = null;
let trayRef = null;
let configPath = null;
let currentHotkey = DEFAULT_HOTKEY;
let currentPinned = DEFAULT_PINNED;
let currentUiLanguage = DEFAULT_UI_LANGUAGE;
let capturing = false;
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
  let uiLanguage = DEFAULT_UI_LANGUAGE;

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (typeof parsed.hotkey === 'string' && parsed.hotkey.trim()) {
      hotkey = parsed.hotkey.trim();
    }
    if (typeof parsed.pinned === 'boolean') pinned = parsed.pinned;
    if (parsed.uiLanguage === 'en' || parsed.uiLanguage === 'ru') {
      uiLanguage = parsed.uiLanguage;
    }
  } catch {
    // first run or unreadable config
  }

  return { hotkey, pinned, uiLanguage };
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

function applyWindowTopmost() {
  // On Windows, SetWindowPos (setAlwaysOnTop/moveTop) makes a hidden window
  // visible again. Without this guard the blur handler reopens the window
  // right after the close button hides it.
  if (!windowRef || windowRef.isDestroyed() || !windowRef.isVisible()) return;
  if (!currentPinned) {
    windowRef.setAlwaysOnTop(false);
    return;
  }
  // `screen-saver` is the highest level and is what keeps the overlay above
  // a borderless game. `floating` was not enough and the game covered it.
  windowRef.setAlwaysOnTop(true, 'screen-saver');
  windowRef.moveTop();
}

function setPinned(value) {
  currentPinned = Boolean(value);
  applyWindowTopmost();
  saveConfig();
  return { ok: true, pinned: currentPinned };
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

  applyWindowTopmost();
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

  windowRef.on('focus', () => applyWindowTopmost());

  windowRef.on('show', () => {
    if (!windowRef || windowRef.isDestroyed()) return;
    windowRef.setSkipTaskbar(true);
    applyWindowTopmost();
  });

  windowRef.on('restore', () => applyWindowTopmost());

  windowRef.on('blur', () => {
    if (currentPinned) {
      // The game can reclaim the top z-order when it is activated again.
      // Re-assert after the window manager has finished reordering.
      setTimeout(applyWindowTopmost, 80);
      return;
    }
    setTimeout(() => {
      if (
        windowRef &&
        !windowRef.isDestroyed() &&
        windowRef.isVisible() &&
        !windowRef.isFocused()
      ) {
        hideWindow();
      }
    }, 120);
  });
}

function showWindow() {
  if (!windowRef || windowRef.isDestroyed()) createWindow();
  if (!windowRef || windowRef.isDestroyed()) return;
  if (windowRef.isMinimized()) windowRef.restore();
  windowRef.setSkipTaskbar(true);
  windowRef.show();
  applyWindowTopmost();
  windowRef.focus();
  windowRef.webContents.focus();
  windowRef.setSkipTaskbar(true);
  applyWindowTopmost();
}

function hideWindow() {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.webContents.send('window:hidden');
  if (windowRef.isVisible()) windowRef.hide();
}

function toggleWindow() {
  if (!windowRef || windowRef.isDestroyed()) {
    showWindow();
    return;
  }

  if (currentPinned) {
    // A pinned overlay that the game covered still reports isVisible() === true,
    // so a plain visibility toggle needs two presses: one hides, one shows.
    // Only hide when the searcher itself is focused; otherwise bring it back.
    if (windowRef.isVisible() && windowRef.isFocused()) hideWindow();
    else showWindow();
    return;
  }

  if (windowRef.isVisible()) hideWindow();
  else showWindow();
}

function reloadApp() {
  if (!windowRef) createWindow();
  showWindow();
  windowRef.webContents.reloadIgnoringCache();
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
  pinned: currentPinned,
  uiLanguage: currentUiLanguage,
}));
ipcMain.handle('settings:setPinned', (_event, value) => setPinned(value));
ipcMain.handle('settings:setUiLanguage', (_event, value) => setUiLanguage(value));
ipcMain.handle('window:center', () => centerWindow());
ipcMain.handle('window:resetPositions', () => resetWindowPositions());
ipcMain.handle('settings:captureStart', () => startCapture());
ipcMain.handle('settings:captureCancel', () => cancelCapture());
ipcMain.handle('settings:setHotkey', (_event, value) => setHotkey(value));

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
  currentUiLanguage = config.uiLanguage;

  createWindow();
  createTray();

  if (!registerHotkey(currentHotkey)) {
    console.error(`Не удалось зарегистрировать горячую клавишу ${currentHotkey}.`);
  }
});

app.on('second-instance', () => showWindow());

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  // Окно скрывается, а не закрывается; трей продолжает работать.
});
