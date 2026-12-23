// Things the user can do: insert, delete, open/save, export, present.
import { SLIDE_W, SLIDE_H, makeText, makeShape, makeImage, makeTable, fitInside, createDeck, loadDeck, saveDeckJson, visibleSlides, newId } from '../shared/deck.js';
import * as E from '../shared/edit.js';
import { slideFromTemplate, STARTER_TEMPLATES } from '../shared/templates.js';
import { deckFromHwp } from '../shared/hwpdeck.js';
import { S, deck, slide, selected, update, select, goto, setDeck, markSaved, notify, undo, dirty, onLeave } from './store.js';
import { toast, importImage, slideToPng, waitForImages } from './util.js';

const api = window.sketchslide;

// ── inserting ────────────────────────────────────────────────────────────────
function centered(w, h) { return { x: Math.round((SLIDE_W - w) / 2), y: Math.round((SLIDE_H - h) / 2) }; }

export function addText() {
  const el = makeText({ ...centered(560, 90), w: 560, h: 90, text: '여기에 글자를 입력하세요' });
  update((d) => E.addElement(d, S.si, el));
  S.sel = el.id; S.editing = { id: el.id }; notify();
}
export function addShape(kind) {
  const line = kind === 'line';
  const w = line ? 400 : kind === 'arrow' ? 360 : 300, hgt = line ? 12 : kind === 'arrow' ? 160 : 240;
  const el = makeShape({ shape: kind, ...centered(w, hgt), w, h: hgt, ...(line ? { fill: null, stroke: 'accent', strokeWidth: 6 } : {}) });
  update((d) => E.addElement(d, S.si, el));
  select(el.id);
}
export function addTable() {
  const el = makeTable({ ...centered(900, 300), w: 900, h: 300 });
  update((d) => E.addElement(d, S.si, el));
  select(el.id);
}

/** Photo files → deck. Fills the selected (or given) empty photo frame, otherwise adds a new photo. */
export async function insertPhotos(files, targetId = null) {
  let first = true;
  for (const f of files) {
    try {
      const asset = await importImage(f);
      update((d) => {
        const r = E.addAsset(d, asset);
        const sl = d.slides[S.si];
        const target = (first && (targetId || (selected()?.type === 'image' ? S.sel : null))) || null;
        const frame = target && sl.elements.find((e) => e.id === target && e.type === 'image');
        if (frame) { S.sel = frame.id; return E.updateElement(r.deck, S.si, frame.id, { assetId: r.id }); }
        const fit = fitInside(asset.width, asset.height);
        const el = makeImage({ ...fit, assetId: r.id });
        S.sel = el.id;
        return E.addElement(r.deck, S.si, el);
      });
      first = false;
    } catch (err) { toast(err.message); }
  }
}
export async function pickAndInsertPhotos(targetId = null) {
  const files = await api.pickImages();
  if (files.length) await insertPhotos(files, targetId);
}
export async function replacePhoto(id) {
  const files = await api.pickImages();
  if (!files[0]) return;
  try {
    const asset = await importImage(files[0]);
    update((d) => { const r = E.addAsset(d, asset); return E.pruneAssets(E.updateElement(r.deck, S.si, id, { assetId: r.id })); });
  } catch (err) { toast(err.message); }
}

// ── slides ───────────────────────────────────────────────────────────────────
export function addSlideFromTemplate(id) {
  const s = slideFromTemplate(id);
  update((d) => E.addSlide(d, s, S.si));
  S.si += 1; S.sel = null; notify();
}
export function duplicateSlide(i = S.si) { update((d) => E.duplicateSlide(d, i)); S.si = i + 1; S.sel = null; notify(); }
export function deleteSlide(i = S.si) {
  if (deck().slides.length === 1 && !deck().slides[0].elements.length) return toast('마지막 슬라이드는 지울 수 없어요.');
  update((d) => E.deleteSlide(d, i));
  S.si = Math.min(S.si, deck().slides.length - 1); S.sel = null; notify();
  toast('슬라이드를 지웠어요.', { action: { label: '되돌리기', run: undo } });
}
export const toggleSlideHidden = (i = S.si) => update((d) => E.toggleHidden(d, i));
export function moveSlideTo(from, to) { update((d) => E.moveSlide(d, from, to)); S.si = Math.max(0, Math.min(deck().slides.length - 1, to)); notify(); }

// ── elements ─────────────────────────────────────────────────────────────────
export function deleteSelected() { if (S.sel) update((d) => E.removeElement(d, S.si, S.sel)); }
export function duplicateSelected() {
  if (!S.sel) return;
  let id = null;
  update((d) => { const r = E.duplicateElement(d, S.si, S.sel); id = r.id; return r.deck; });
  if (id) select(id);
}
export function copySelected() { const el = selected(); if (el) S.clipboard = JSON.parse(JSON.stringify(el)); return !!el; }
export function pasteClipboard() {
  if (!S.clipboard) return false;
  const el = { ...JSON.parse(JSON.stringify(S.clipboard)), id: newId(), x: Math.min(SLIDE_W - 40, S.clipboard.x + 24), y: Math.min(SLIDE_H - 40, S.clipboard.y + 24) };
  S.clipboard = { ...S.clipboard, x: el.x, y: el.y };
  update((d) => {
    const hasAsset = el.type !== 'image' || !el.assetId || d.assets[el.assetId];
    return hasAsset ? E.addElement(d, S.si, el) : d;
  });
  select(el.id);
  return true;
}
export function align(mode) {
  const el = selected(); if (!el) return;
  update((d) => E.updateElement(d, S.si, el.id, E.alignRect(el, mode)));
}
export function patch(props, mergeKey = null) {
  if (!S.sel) return;
  update((d) => E.updateElement(d, S.si, S.sel, props), mergeKey);
}
export function startEditing(id, r, c) {
  const el = slide().elements.find((e) => e.id === id);
  if (!el) return;
  if (el.type === 'text') S.editing = { id };
  else if (el.type === 'table') S.editing = { id, r: r ?? 0, c: c ?? 0 };
  else return;
  S.sel = id; notify();
}

// ── files ────────────────────────────────────────────────────────────────────
export function newDeck(themeId) {
  setDeck(createDeck({ themeId, slides: STARTER_TEMPLATES.map(slideFromTemplate) }), { fresh: true });
}

// Every deck is kept automatically (see main process: recents.js), so switching decks or closing never loses work.
let saveTimer = 0, savingFile = null, kept = {};
export function scheduleAutosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushAutosave, 1200);
}
export async function flushAutosave() {
  clearTimeout(saveTimer);
  const d = deck();
  let path = S.filePath, changed = dirty();
  if (d === S.untouched) return;
  if (savingFile) { // the save goes first; anything newer than what it wrote is kept afterwards
    const r = await savingFile;
    if (r && r.d.id === d.id && r.from === path) { path = r.path; changed = d !== r.d; }
  }
  if (kept.d === d && kept.path === path && kept.dirty === changed) return; // nothing new
  kept = { d, path, dirty: changed };
  await api.autosave({ id: d.id, path, text: saveDeckJson(d), title: d.title, slides: d.slides.length, dirty: changed }).catch(() => { kept = {}; });
}
onLeave(flushAutosave);

/** Shows what the main process opened: {path, text, unsaved} | {name, hwp} | {error} */
export async function showOpened(f) {
  if (!f) return false;
  if (f.error) { toast(f.error, { ms: 7000 }); return false; }
  if (f.hwp) return importHwp(f);
  let d;
  try { d = loadDeck(f.text); } catch (err) { toast(err.message); return false; }
  setDeck(d, { filePath: f.path, saved: !f.unsaved });
  if (f.unsaved && f.path) toast('저장하지 않은 변경 내용까지 이어서 열었어요.', { ms: 9000, action: { label: '저장된 파일로 열기', run: async () => { if (S.filePath !== f.path) return; S.untouched = deck(); showOpened(await api.recent.revert(f.path)); } } });
  return true;
}
async function importHwp({ name, hwp }) {
  toast('한글 문서를 슬라이드로 옮기고 있어요…', { ms: 60000 });
  try {
    const { deck: d, skippedImages, truncated } = await deckFromHwp(hwp, { name, convertImage: (bytes, ext) => importImage({ mime: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, bytes }) });
    setDeck(d); // a new deck: saving never overwrites the .hwp file
    const notes = [skippedImages ? `그림 ${skippedImages}개는 지원하지 않는 형식이라 뺐어요.` : '', truncated ? `내용이 길어 앞의 ${d.slides.length}장까지만 옮겼어요.` : ''].filter(Boolean).join(' ');
    toast(`한글 문서를 슬라이드 ${d.slides.length}장으로 옮겼어요. ${notes}`, { ms: notes ? 9000 : 5000 });
    return true;
  } catch (err) { toast(err.message, { ms: 7000 }); return false; }
}
export async function openFile() { await flushAutosave(); return showOpened(await api.openDeck()); }
export async function openRecent(key) { await flushAutosave(); return showOpened(await api.recent.open(key)); }
/** A deck or Hancom file dropped onto the window. */
export async function openDropped(file) {
  if (/\.sketchslide$/i.test(file.name)) { // a copy with its own id, so dropping the same file twice never replaces earlier edits
    try { setDeck({ ...loadDeck(await file.text()), id: newId('d') }); return true; } catch (err) { toast(err.message); return false; }
  }
  return showOpened(await api.readHwp({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }));
}
export async function saveFile(saveAs = false) {
  if (savingFile) return false;
  clearTimeout(saveTimer);
  const d = deck(), from = S.filePath;
  let done;
  savingFile = new Promise((res) => { done = res; });
  let r = null;
  try { r = await api.saveDeck({ path: from, id: d.id, text: saveDeckJson(d), name: d.title, slides: d.slides.length, saveAs }); }
  catch { toast('저장하지 못했어요. 저장 공간이나 폴더 권한을 확인해 주세요.'); }
  // Another deck may have been opened meanwhile: it must not take over this file's path.
  if (r?.saved && deck().id === d.id && S.filePath === from) markSaved(r.path, d);
  savingFile = null;
  done(r?.saved ? { d, from, path: r.path } : null);
  scheduleAutosave();
  if (r?.saved) toast('저장했어요.', { action: { label: '폴더 열기', run: () => api.reveal(r.path) } });
  return !!r?.saved;
}

// ── export ───────────────────────────────────────────────────────────────────
let busy = false;
async function guarded(label, fn) {
  if (busy) return;
  busy = true;
  try { await fn(); } catch (err) { toast(`${label} 중 문제가 생겼어요: ${err.message || err}`); } finally { busy = false; }
}
const doneToast = (what, r) => toast(`${what}을(를) 저장했어요.`, { action: { label: '폴더 열기', run: () => api.reveal(r.path) }, ms: 8000 });

async function renderAll(progressLabel) {
  const d = deck();
  const slides = visibleSlides(d);
  if (!slides.length) throw new Error('모든 슬라이드가 숨겨져 있어요.');
  await waitForImages(d);
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    toast(`${progressLabel} ${i + 1} / ${slides.length}`, { ms: 60000 });
    out.push(await slideToPng(slides[i], d));
    await new Promise((r) => setTimeout(r));
  }
  return out;
}
export const exportPptx = () => guarded('PPTX 저장', async () => {
  toast('PowerPoint 파일을 만들고 있어요…', { ms: 60000 });
  const r = await api.exportPptx({ deck: deck() });
  if (r.saved) doneToast('PowerPoint 파일', r); else toast('저장을 취소했어요.');
});
export const exportPdf = () => guarded('PDF 저장', async () => {
  const images = await renderAll('PDF 만드는 중');
  const r = await api.exportPdf({ title: deck().title, images });
  if (r.saved) doneToast('PDF', r); else toast('저장을 취소했어요.');
});
export const exportPng = () => guarded('PNG 저장', async () => {
  const images = await renderAll('이미지 만드는 중');
  const r = await api.exportPng({ title: deck().title, images });
  if (r.saved) doneToast(r.count > 1 ? `PNG ${r.count}장` : 'PNG', r); else toast('저장을 취소했어요.');
});

// ── presenting ───────────────────────────────────────────────────────────────
export async function startPresenting({ fromStart = false, presenter = false } = {}) {
  const d = deck();
  if (!visibleSlides(d).length) return toast('보여 줄 슬라이드가 없어요. 숨긴 슬라이드를 다시 켜 주세요.');
  await waitForImages(d);
  const res = await api.present.start({ deck: d, startIndex: fromStart ? 0 : S.si, withPresenter: presenter });
  if (!res.ok) toast('발표를 시작할 수 없어요.');
}
