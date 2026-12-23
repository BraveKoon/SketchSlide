import { app, BrowserWindow, dialog, ipcMain, screen, session, shell } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPptx } from './shared/pptx.js';
import { buildPdf } from './shared/pdf.js';
import { fileName, safeName, slideImageName } from './shared/files.js';
import { readHwp } from './shared/hwp.js';
import { Recents } from './recents.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE_EXT = 'sketchslide';
const HWP_RE = /\.hwpx?$/i, OPEN_RE = /\.(sketchslide|hwpx?)$/i;
let mainWin = null;
let pendingFile = process.argv.find((a, i) => i > 0 && OPEN_RE.test(a)) || null;

function secureWebPreferences() {
  return { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false };
}
function lockWindow(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1360, height: 860, minWidth: 980, minHeight: 640, backgroundColor: '#F4F1EA', title: 'SketchSlide',
    autoHideMenuBar: true, webPreferences: secureWebPreferences(),
  });
  lockWindow(mainWin);
  mainWin.loadFile(path.join(here, 'renderer', 'index.html'));
  mainWin.on('closed', () => { mainWin = null; endPresentation(); });
}

// Nothing in this app needs camera/mic/etc. — deny every permission request.
function lockDownPermissions() {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

const win = (event) => BrowserWindow.fromWebContents(event.sender) || mainWin;
const toBuffer = (v) => Buffer.from(v instanceof ArrayBuffer ? new Uint8Array(v) : v);
const deckFilter = [{ name: 'SketchSlide 발표', extensions: [FILE_EXT] }];
const openFilters = [{ name: '발표 · 한글 문서', extensions: [FILE_EXT, 'hwp', 'hwpx'] }, ...deckFilter, { name: '한글 문서', extensions: ['hwp', 'hwpx'] }];

// ── files ────────────────────────────────────────────────────────────────────
const recents = new Recents(app.getPath('userData'));
const granted = new Set(); // files the user picked or opened: the only ones the window may write to
const failed = (err) => ({ error: err?.code ? '파일을 읽지 못했어요.' : err?.message || String(err) });

/** Reads what the user opened: a deck, or a Hancom document that the window turns into slides. */
async function openPath(p) {
  try {
    if (HWP_RE.test(p)) return { name: path.basename(p), hwp: readHwp(new Uint8Array(await readFile(p))) };
    const abs = path.resolve(p);
    granted.add(abs);
    return await recents.openPath(abs);
  } catch (err) { return failed(err); }
}
ipcMain.handle('app:initial-file', async () => {
  if (!pendingFile) return null;
  const p = pendingFile; pendingFile = null;
  return openPath(p);
});
ipcMain.handle('deck:open', async (event) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win(event), { title: '발표 또는 한글 파일 열기', properties: ['openFile'], filters: openFilters });
  return canceled || !filePaths[0] ? null : openPath(filePaths[0]);
});
ipcMain.handle('deck:read-hwp', (_e, { name, bytes }) => { // dropped onto the window
  try { return { name: String(name), hwp: readHwp(new Uint8Array(bytes)) }; } catch (err) { return failed(err); }
});
ipcMain.handle('deck:save', async (event, { path: p, id, text, name, slides, saveAs }) => {
  let target = granted.has(p) ? p : null;
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win(event), { title: '발표 저장', defaultPath: path.join(app.getPath('documents'), fileName(name, FILE_EXT)), filters: deckFilter });
    if (r.canceled || !r.filePath) return { saved: false };
    target = path.resolve(r.filePath);
    granted.add(target);
  }
  await writeFile(target, text, 'utf8');
  await recents.saved({ id, from: granted.has(p) ? p : null, to: target, title: name, slides }).catch(() => {});
  return { saved: true, path: target };
});
ipcMain.handle('deck:autosave', (_e, d) => recents.autosave({ ...d, path: granted.has(d.path) ? d.path : null }));
ipcMain.handle('recent:list', async (_e, current) => { // `current`: the deck being edited, left out of its own list
  const key = current ? Recents.key(current.id, current.path) : null;
  return (await recents.list()).filter((e) => e.key !== key);
});
ipcMain.handle('recent:open', async (_e, key) => {
  try { const r = await recents.open(key); if (r.path) granted.add(r.path); return r; } catch (err) { return failed(err); }
});
ipcMain.handle('recent:revert', async (_e, p) => {
  try { if (!granted.has(p)) throw new Error('파일을 찾을 수 없어요.'); return await recents.revert(p); } catch (err) { return failed(err); }
});
ipcMain.handle('recent:remove', (_e, key) => recents.remove(String(key)));
ipcMain.handle('images:pick', async (event) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win(event), {
    title: '사진 고르기', properties: ['openFile', 'multiSelections'], filters: [{ name: '사진', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'] }],
  });
  if (canceled) return [];
  return Promise.all(filePaths.map(async (p) => {
    const ext = path.extname(p).slice(1).toLowerCase();
    return { name: path.basename(p), mime: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, bytes: new Uint8Array(await readFile(p)) };
  }));
});

// ── export ───────────────────────────────────────────────────────────────────
async function askSave(event, title, name, ext, label) {
  const r = await dialog.showSaveDialog(win(event), { title, defaultPath: path.join(app.getPath('documents'), fileName(name, ext)), filters: [{ name: label, extensions: [ext] }] });
  return r.canceled || !r.filePath ? null : r.filePath;
}
ipcMain.handle('export:pptx', async (event, { deck }) => {
  const bytes = buildPptx(deck);
  const target = await askSave(event, 'PowerPoint 파일로 저장', deck.title, 'pptx', 'PowerPoint');
  if (!target) return { saved: false };
  await writeFile(target, bytes);
  return { saved: true, path: target, size: bytes.length };
});
ipcMain.handle('export:pdf', async (event, { title, images }) => {
  const bytes = await buildPdf(images.map((b) => ({ bytes: new Uint8Array(b), type: 'png' })), { title });
  const target = await askSave(event, 'PDF로 저장', title, 'pdf', 'PDF');
  if (!target) return { saved: false };
  await writeFile(target, bytes);
  return { saved: true, path: target, size: bytes.length };
});
ipcMain.handle('export:png', async (event, { title, images }) => {
  if (images.length === 1) {
    const target = await askSave(event, 'PNG로 저장', title, 'png', 'PNG 이미지');
    if (!target) return { saved: false };
    await writeFile(target, toBuffer(images[0]));
    return { saved: true, path: target, count: 1 };
  }
  const r = await dialog.showOpenDialog(win(event), { title: 'PNG를 저장할 폴더 고르기', properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') });
  if (r.canceled || !r.filePaths[0]) return { saved: false };
  const dir = path.join(r.filePaths[0], `${safeName(title)}_PNG`);
  await mkdir(dir, { recursive: true });
  await Promise.all(images.map((b, i) => writeFile(path.join(dir, slideImageName(title, i, images.length)), toBuffer(b))));
  return { saved: true, path: dir, count: images.length, folder: true };
});
ipcMain.handle('file:reveal', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });

// ── presenting: audience window (full screen) + optional presenter window (notes/timer) ──
let pres = null; // { deck, order, index, audience, presenter, timer:{accum,since} }
const timerState = () => ({ accum: pres.timer.accum, since: pres.timer.since });
const send = (w, ch, payload) => { if (w && !w.isDestroyed()) w.webContents.send(ch, payload); };
const broadcast = (ch, payload) => { send(pres?.audience, ch, payload); send(pres?.presenter, ch, payload); };

function openPresenterWindow(display) {
  if (!pres || (pres.presenter && !pres.presenter.isDestroyed())) return;
  const b = display.workArea;
  const w = new BrowserWindow({ x: b.x + 40, y: b.y + 40, width: Math.min(1280, b.width - 80), height: Math.min(800, b.height - 80), minWidth: 760, minHeight: 520,
    backgroundColor: '#1F1B17', title: 'SketchSlide 발표자 보기', autoHideMenuBar: true, webPreferences: secureWebPreferences() });
  lockWindow(w);
  w.loadFile(path.join(here, 'renderer', 'present.html'), { query: { role: 'presenter' } });
  w.on('closed', () => { if (pres) { pres.presenter = null; send(pres.audience, 'present:presenter-state', false); } });
  pres.presenter = w;
  send(pres.audience, 'present:presenter-state', true);
}

function startPresentation(event, { deck, startIndex, withPresenter }) {
  endPresentation();
  const order = deck.slides.map((s, i) => (s.hidden ? -1 : i)).filter((i) => i >= 0);
  if (!order.length) return { ok: false };
  const displays = screen.getAllDisplays();
  const mainDisplay = mainWin ? screen.getDisplayMatching(mainWin.getBounds()) : screen.getPrimaryDisplay();
  const audienceDisplay = withPresenter && displays.length > 1 ? displays.find((d) => d.id !== mainDisplay.id) : mainDisplay;
  const at = Math.max(0, order.findIndex((i) => i >= startIndex));
  pres = { deck, order, index: at, audience: null, presenter: null, timer: { accum: 0, since: Date.now() } };
  const a = new BrowserWindow({ x: audienceDisplay.bounds.x, y: audienceDisplay.bounds.y, width: audienceDisplay.bounds.width, height: audienceDisplay.bounds.height,
    fullscreen: true, backgroundColor: '#000000', title: 'SketchSlide 발표', autoHideMenuBar: true, webPreferences: secureWebPreferences() });
  lockWindow(a);
  a.loadFile(path.join(here, 'renderer', 'present.html'), { query: { role: 'audience' } });
  a.on('closed', () => { if (pres) { pres.audience = null; endPresentation(); } });
  pres.audience = a;
  if (withPresenter) openPresenterWindow(mainDisplay);
  return { ok: true };
}
function endPresentation() {
  if (!pres) return;
  const p = pres; pres = null;
  for (const w of [p.audience, p.presenter]) if (w && !w.isDestroyed()) w.destroy();
  send(mainWin, 'present:ended');
  mainWin?.focus();
}
ipcMain.handle('present:displays', () => screen.getAllDisplays().length);
ipcMain.handle('present:start', startPresentation);
ipcMain.handle('present:get', () => (pres ? { deck: pres.deck, order: pres.order, index: pres.index, timer: timerState(), presenterOpen: !!pres.presenter } : null));
ipcMain.on('present:go', (_e, index) => {
  if (!pres) return;
  pres.index = Math.max(0, Math.min(pres.order.length - 1, index));
  broadcast('present:index', pres.index);
});
ipcMain.on('present:blank', (_e, on) => broadcast('present:blank', !!on));
ipcMain.on('present:timer', (_e, action) => {
  if (!pres) return;
  const t = pres.timer;
  if (action === 'toggle') { if (t.since) { t.accum += Date.now() - t.since; t.since = null; } else t.since = Date.now(); }
  if (action === 'reset') { t.accum = 0; t.since = t.since ? Date.now() : null; }
  broadcast('present:timer', timerState());
});
ipcMain.on('present:toggle-presenter', () => {
  if (!pres) return;
  if (pres.presenter && !pres.presenter.isDestroyed()) pres.presenter.close();
  else openPresenterWindow(screen.getDisplayMatching((pres.audience || mainWin).getBounds()));
});
ipcMain.on('present:end', endPresentation);

// ── app lifecycle ────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => {
  const f = argv.find((a, i) => i > 0 && OPEN_RE.test(a));
  if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); if (f) openPath(f).then((r) => send(mainWin, 'app:open-file', r)); }
});
app.on('open-file', (e, p) => { // macOS double-click on a .sketchslide
  e.preventDefault();
  if (mainWin) openPath(p).then((r) => send(mainWin, 'app:open-file', r));
  else pendingFile = p;
});
app.whenReady().then(() => {
  if (gotLock) recents.migrate(path.join(app.getPath('userData'), 'draft.sketchslide')).catch(() => {});
  lockDownPermissions();
  createMainWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
});
let quitting = false; // let the last autosave reach the disk first
app.on('will-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  // Not from inside this event: quitting again before it has returned is ignored, and the app would stay open.
  recents.idle().finally(() => setImmediate(() => { quitting = true; app.quit(); }));
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
