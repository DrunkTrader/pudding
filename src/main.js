// The Electron shell: one window, one floating pill, one tray icon. The work happens in dictation.js.
const { app, BrowserWindow, Tray, Menu, ipcMain, clipboard, nativeTheme, safeStorage, screen, shell } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const createStore = require('./store'), createListener = require('./listener'), createGroq = require('./groq'), createDictation = require('./dictation');
const { MODES } = require('./engine'), { vk, label } = require('./keys'), { version } = require('../package.json');

const DIR = path.join(os.homedir(), '.pudding'), WAV = path.join(DIR, 'hold.wav');
const ICON = path.join(__dirname, '..', 'assets', 'icon.ico');
const LINKS = ['https://console.groq.com/', 'https://github.com/DrunkTrader/pudding'];
const PILL = { width: 560, height: 84 };
const LINGER = { done: 900, error: 4500, idle: 0 }, RETRY_LINGER = 10000; // how long the pill stays after each ending, in ms

app.disableHardwareAcceleration(); // saves about 40 MB. The animations are small enough to draw without the graphics card
app.setAppUserModelId('app.pudding.dictation'); // must match build.appId, or Windows shows the wrong taskbar icon

let store, groq, listener, tray, win = null, pill, settle;
let phase = 'idle', ready = false, warning = '';

/* ---------- what the pages see ---------- */
const view = () => ({ ...store.state, phase, ready, warning, version, missed: dictation.missed(), modes: MODES.map(({ id, name, about }) => ({ id, name, about })), hasKey: !!store.key(), keys: store.state.holdKeys.map(label) });
const send = (channel, ...args) => { for (const w of [win, pill]) if (w && !w.isDestroyed()) w.webContents.send(channel, ...args); };
const refresh = () => send('state', view());

function show(next, note = '', canRetry = false) {
  clearTimeout(settle);
  phase = next;
  send('phase', phase, note, canRetry);
  pill.setIgnoreMouseEvents(!canRetry); // clicks pass through, unless there is a button to click
  if (next in LINGER) {
    settle = setTimeout(() => {
      phase = 'idle'; send('phase', 'idle', '');
      settle = setTimeout(() => pill.hide(), 300); // after the pill's exit animation
    }, canRetry ? RETRY_LINGER : LINGER[next]);
  } else if (!pill.isVisible()) {
    const { x, y, width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    pill.setBounds({ x: Math.round(x + (width - PILL.width) / 2), y: y + height - PILL.height - 12, ...PILL });
    pill.showInactive();
  }
  if (next === 'done' || next === 'error') refresh();
}

/* ---------- the talk key ---------- */
function listen() { ready = false; warning = ''; listener.start({ keys: store.state.holdKeys.map(vk), mic: store.state.mic }); refresh(); }

function onListener(event, detail) {
  if (event === 'level') return send('level', +detail);
  if (event === 'ready') ready = true;
  else if (event === 'warn') warning = detail;
  else if (event === 'dead') { ready = false; warning = "Pudding can't listen for your talk key. Quit it from the tray and open it again."; }
  else return dictation.on(event);
  refresh();
}
let dictation;
const audio = () => { try { return fs.readFileSync(WAV); } catch { throw new Error("Couldn't record. Check your microphone."); } };

/* ---------- windows ---------- */
const page = (file, options) => {
  const w = new BrowserWindow({ show: false, icon: ICON, ...options, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  w.webContents.session.setPermissionRequestHandler((_, __, allow) => allow(false));
  w.webContents.setWindowOpenHandler(({ url }) => { if (LINKS.some(l => url.startsWith(l))) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.loadFile(path.join(__dirname, 'ui', file));
  return w;
};
const buttons = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f5f3f7' : '#1d1a21', height: 52 });

function open() {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); return win.focus(); }
  win = page('index.html', { width: 760, height: 760, minWidth: 480, minHeight: 560, title: 'Pudding', titleBarStyle: 'hidden', titleBarOverlay: buttons(), backgroundColor: nativeTheme.shouldUseDarkColors ? '#121014' : '#f6f5f8' });
  win.webContents.once('did-finish-load', () => win.show()); // not ready-to-show: it sometimes never fires while the pill is loading too
  win.on('closed', () => { win = null; }); // closing frees the memory; the tray and talk key live on
}

/* ---------- everything a page may ask for ---------- */
const api = {
  state: view,
  set(k, v) { if (store.set(k, v) && k === 'mic') listen(); else refresh(); },
  async setKey(k) { // resolves to an error message, or nothing
    try { k = String(k).trim(); await groq.check(k); await store.setKey(k); refresh(); } catch (e) { return e.message; }
  },
  pause(on) { if (on) listener.stop(); else listen(); }, // while a new talk key is being chosen; resuming picks it up
  mics: () => listener.mics().catch(() => []),
  copy: text => clipboard.writeText(String(text)),
  remove(t) { store.remove(t); refresh(); },
  retry: () => dictation.retry(!win?.isFocused()), // in our own window there is nowhere to paste, so it only goes to Recent
};

/* ---------- start ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => listener?.stop());
  app.whenReady().then(async () => {
    store = await createStore(DIR, safeStorage);
    groq = createGroq(store.key);
    listener = createListener({ wav: WAV, onEvent: onListener });
    dictation = createDictation({ listener, groq, store, show, audio });
    // early builds left these behind; two of them hold your last recording and text
    for (const f of ['hold.ps1', 'overlay.ps1', 'paste.ps1', 'copy-selection.ps1', 'state.flag', 'out.txt', 'rec.wav']) fs.rmSync(path.join(DIR, f), { force: true });

    for (const [name, fn] of Object.entries(api)) ipcMain.handle(name, (_, ...args) => fn(...args));
    nativeTheme.on('updated', () => win?.setTitleBarOverlay(buttons()));

    pill = page('pill.html', { ...PILL, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false });
    pill.setIgnoreMouseEvents(true);
    pill.setAlwaysOnTop(true, 'screen-saver');

    tray = new Tray(ICON);
    tray.setToolTip('Pudding');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Pudding', click: open }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
    tray.on('click', open);
    app.on('second-instance', open);
    open();
    listen();
  });
}
