import { SLIDE_W, SLIDE_H } from '../shared/deck.js';
import * as E from '../shared/edit.js';
import { S, deck, slide, selected, update, select, goto, undo, redo, onChange, viewDeck, history, dirty, notify } from './store.js';
import { h, toast, ensureImages, getImage, drawSlideTo, modalOpen, closeModal, popoverOpen, closePopover } from './util.js';
import { fontString, layoutText, tableMetrics } from './render.js';
import * as A from './actions.js';
import { buildInspector, openTemplates, openThemePanel, openExportPanel, openPresentPanel, openShapeMenu, openRecentPanel, showWelcome } from './panels.js';

const api = window.sketchslide;
const $ = (id) => document.getElementById(id);
const stage = $('stage'), canvas = $('canvas'), overlay = $('overlay'), selLayer = $('selLayer'), editLayer = $('editLayer');
const view = { scale: 1, dpr: window.devicePixelRatio || 1 };
const measureCtx = document.createElement('canvas').getContext('2d');
let drag = null;

// ── stage geometry ───────────────────────────────────────────────────────────
function fitStage() {
  const wrap = $('stageWrap');
  const availW = wrap.clientWidth - 48, availH = wrap.clientHeight - 48;
  view.scale = Math.max(0.1, Math.min(availW / SLIDE_W, availH / SLIDE_H));
  view.dpr = window.devicePixelRatio || 1;
  const w = Math.round(SLIDE_W * view.scale), hh = Math.round(SLIDE_H * view.scale);
  stage.style.width = `${w}px`; stage.style.height = `${hh}px`;
  canvas.width = Math.round(w * view.dpr); canvas.height = Math.round(hh * view.dpr);
  drawStage(); drawOverlay();
}
new ResizeObserver(fitStage).observe($('stageWrap'));

function toSlide(e) {
  const r = stage.getBoundingClientRect();
  return { x: (e.clientX - r.left) / view.scale, y: (e.clientY - r.top) / view.scale };
}
function currentEl() { // the selected element including the live drag preview
  const el = selected();
  return el && S.live && S.live.id === el.id ? { ...el, ...S.live.rect } : el;
}

// ── drawing ──────────────────────────────────────────────────────────────────
function drawStage() {
  const d = viewDeck(), s = d.slides[S.si];
  if (!s) return;
  drawSlideTo(canvas, s, d, { scale: view.scale * view.dpr, editing: true });
}

function drawOverlay() {
  selLayer.replaceChildren();
  const el = currentEl();
  const px = (v) => `${v * view.scale}px`;
  if (el && !S.editing) {
    const box = h('div.selbox', { style: { left: px(el.x), top: px(el.y), width: px(el.w), height: px(el.h) } });
    for (const hd of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) box.append(h('i.handle.' + hd, { dataset: { handle: hd } }));
    selLayer.append(box);
  }
  for (const g of S.guides) {
    selLayer.append(g.axis === 'x'
      ? h('div.guide.v', { style: { left: px(g.pos), top: px(g.from), height: px(g.to - g.from) } })
      : h('div.guide.h', { style: { top: px(g.pos), left: px(g.from), width: px(g.to - g.from) } }));
  }
  syncEditor();
}

// ── inline text editing ──────────────────────────────────────────────────────
let editKey = null, editTa = null;
function editRect(el) {
  if (S.editing.r === undefined) return { x: el.x, y: el.y, w: el.w, h: el.h, pad: 0 };
  const m = tableMetrics(el);
  return { x: el.x + S.editing.c * m.cw, y: el.y + S.editing.r * m.rh, w: m.cw, h: m.rh, pad: 12 };
}
function positionEditor() {
  const real = deck().slides[S.si]?.elements.find((e) => e.id === S.editing?.id);
  if (!real || !editTa) return;
  const r = editRect(real), k = view.scale;
  const isCell = real.type === 'table';
  const header = isCell && real.headerRow && S.editing.r === 0;
  const look = isCell ? { ...real, size: real.size, bold: header, italic: false, font: header ? 'heading' : 'body', color: header ? real.headerColor : 'text', align: 'left', valign: 'middle', lineHeight: 1.25, bullet: false } : real;
  const st = editTa.style;
  st.left = `${r.x * k}px`; st.top = `${r.y * k}px`; st.width = `${r.w * k}px`; st.height = `${r.h * k}px`;
  st.font = fontString(deck().theme, look, k); st.lineHeight = String(look.lineHeight); st.textAlign = look.align;
  st.color = (look.color === 'white' ? '#fff' : look.color[0] === '#' ? look.color : deck().theme.colors[look.color]) || '#000';
  st.padding = `0 ${r.pad * k}px`;
  const total = layoutText(measureCtx, { ...look, text: editTa.value, w: r.w - r.pad * 2 }, deck().theme, k).lines.length * look.size * look.lineHeight * k;
  const free = Math.max(0, r.h * k - total);
  st.paddingTop = `${look.valign === 'middle' ? free / 2 : look.valign === 'bottom' ? free : 0}px`;
}
function syncEditor() {
  const e = S.editing;
  const key = e ? `${S.si}:${e.id}:${e.r ?? ''}:${e.c ?? ''}` : null;
  if (key === editKey) { if (editTa) positionEditor(); return; }
  const old = editTa;
  editKey = key; editTa = null;
  old?.remove();
  if (!e) return;
  const el = deck().slides[S.si].elements.find((x) => x.id === e.id);
  if (!el) return;
  const value = e.r === undefined ? el.text : el.rows[e.r][e.c];
  const ta = h('textarea.inline-edit', { spellcheck: 'false', 'aria-label': '글자 고치기' });
  ta.value = value;
  editTa = ta;
  editLayer.append(ta);
  positionEditor();
  ta.focus(); ta.select();
  ta.addEventListener('input', () => {
    if (e.r === undefined) update((d) => E.updateElement(d, S.si, e.id, { text: ta.value }), `text:${key}`);
    else update((d) => E.setCell(d, S.si, e.id, e.r, e.c, ta.value), `text:${key}`);
  });
  ta.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); S.editing = null; notify(); stage.focus(); }
    else if (ev.key === 'Tab' && e.r !== undefined) {
      ev.preventDefault();
      const rows = el.rows.length, cols = el.rows[0].length;
      let i = e.r * cols + e.c + (ev.shiftKey ? -1 : 1);
      i = (i + rows * cols) % (rows * cols);
      S.editing = { id: e.id, r: Math.floor(i / cols), c: i % cols }; notify();
    }
  });
  ta.addEventListener('blur', () => { if (editKey === key && S.editing) { S.editing = null; notify(); } });
}

// ── slide list ───────────────────────────────────────────────────────────────
let thumbCache = new WeakMap();
function thumbFor(s, d) {
  const hit = thumbCache.get(s);
  if (hit && hit.theme === d.theme) return hit.canvas;
  const c = document.createElement('canvas');
  c.width = 384; c.height = 216;
  drawSlideTo(c, s, d, { scale: 384 / SLIDE_W });
  thumbCache.set(s, { theme: d.theme, canvas: c });
  return c;
}
let dropAt = null;
function buildSlideList() {
  const d = deck(), list = $('slideList');
  const items = d.slides.map((s, i) => {
    const item = h('div.thumb' + (i === S.si ? '.on' : '') + (s.hidden ? '.hidden' : ''), {
      draggable: 'true', tabindex: '0', role: 'button', 'aria-label': `${i + 1}번 슬라이드${s.hidden ? ' (숨김)' : ''}`,
      onclick: () => goto(i),
      onkeydown: (e) => { if (e.key === 'Enter') goto(i); },
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; },
      ondragover: (e) => {
        if (![...e.dataTransfer.types].includes('text/plain')) return;
        e.preventDefault();
        const r = item.getBoundingClientRect();
        dropAt = e.clientY > r.top + r.height / 2 ? i + 1 : i;
        list.querySelectorAll('.drop-before,.drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
        item.classList.add(dropAt === i ? 'drop-before' : 'drop-after');
      },
      ondragleave: () => item.classList.remove('drop-before', 'drop-after'),
      ondrop: (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer.getData('text/plain'));
        if (Number.isNaN(from) || dropAt == null) return;
        A.moveSlideTo(from, dropAt > from ? dropAt - 1 : dropAt); dropAt = null;
      },
    },
      h('span.num', {}, String(i + 1)), thumbFor(s, d),
      s.hidden ? h('span.badge', {}, '숨김') : null,
      h('div.thumb-actions', {},
        h('button', { title: '복제', 'aria-label': '슬라이드 복제', onclick: (e) => { e.stopPropagation(); A.duplicateSlide(i); } }, '⧉'),
        h('button', { title: s.hidden ? '숨김 해제' : '발표에서 숨기기', 'aria-label': '숨기기', onclick: (e) => { e.stopPropagation(); A.toggleSlideHidden(i); } }, s.hidden ? '👁' : '🙈'),
        h('button', { title: '삭제', 'aria-label': '슬라이드 삭제', onclick: (e) => { e.stopPropagation(); A.deleteSlide(i); } }, '🗑')));
    return item;
  });
  list.replaceChildren(...items, h('button.btn.secondary.add-slide', { onclick: openTemplates }, '＋ 새 슬라이드'));
  list.querySelector('.thumb.on')?.scrollIntoView({ block: 'nearest' });
}

// ── whole-UI sync ────────────────────────────────────────────────────────────
const titleInput = $('title');
let titleDeck = '';
function syncTop() {
  const d = deck(), hs = history();
  if (d.id !== titleDeck || document.activeElement !== titleInput) titleInput.value = d.title; // not while typing in it
  titleDeck = d.id;
  $('btnUndo').disabled = !hs.canUndo; $('btnRedo').disabled = !hs.canRedo;
  document.title = `${d.title}${dirty() ? ' •' : ''} — SketchSlide`;
  $('saveState').textContent = dirty() ? '자동 보관됨' : '저장됨';
  $('saveState').title = dirty() ? '이 컴퓨터에 자동으로 보관돼요. 파일로 만들려면 저장을 누르세요.' : '';
}
let notesKey = null;
function syncNotes() {
  const ta = $('notes'), s = slide();
  if (!s) return;
  const key = `${S.si}:${s.id}`;
  if (key !== notesKey || (document.activeElement !== ta && ta.value !== s.notes)) { ta.value = s.notes; notesKey = key; }
}
function renderAll() {
  ensureImages(deck(), () => { thumbCache = new WeakMap(); renderAll(); });
  syncTop(); buildSlideList(); drawStage(); drawOverlay(); syncNotes();
  $('inspector').replaceChildren(buildInspector());
  A.scheduleAutosave();
}
onChange(renderAll);

function renderLive() { drawStage(); drawOverlay(); }

// ── pointer: select / move / resize ──────────────────────────────────────────
function hit(p) {
  const els = slide().elements;
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i], pad = e.type === 'shape' && e.shape === 'line' ? 10 / view.scale : 0;
    if (p.x >= e.x - pad && p.x <= e.x + e.w + pad && p.y >= e.y - pad && p.y <= e.y + e.h + pad) return e;
  }
  return null;
}
overlay.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || S.editing) return;
  stage.focus({ preventScroll: true });
  const handle = e.target.dataset?.handle;
  let el;
  if (handle) el = selected();
  else {
    el = hit(toSlide(e));
    if (!el) { select(null); return; }
    select(el.id);
  }
  if (!el) return;
  drag = { mode: handle || 'move', sx: e.clientX, sy: e.clientY, rect: { x: el.x, y: el.y, w: el.w, h: el.h }, id: el.id, type: el.type, moved: false };
  overlay.setPointerCapture(e.pointerId);
});
overlay.addEventListener('pointermove', (e) => {
  if (!drag) { overlay.style.cursor = !S.editing && hit(toSlide(e)) ? 'move' : 'default'; return; }
  const dx = (e.clientX - drag.sx) / view.scale, dy = (e.clientY - drag.sy) / view.scale;
  if (!drag.moved && Math.hypot(dx, dy) * view.scale < 3) return;
  drag.moved = true;
  let rect, guides = [];
  if (drag.mode === 'move') {
    rect = { ...drag.rect, x: drag.rect.x + dx, y: drag.rect.y + dy };
    if (!e.altKey) {
      const others = slide().elements.filter((x) => x.id !== drag.id);
      const s = E.computeSnap(rect, others, { threshold: 7 / view.scale });
      rect = { ...rect, x: rect.x + s.dx, y: rect.y + s.dy }; guides = s.guides;
    }
  } else {
    rect = E.resizeRect(drag.rect, drag.mode, dx, dy, { keepRatio: drag.type === 'image' ? !e.shiftKey : e.shiftKey });
  }
  S.live = { id: drag.id, rect }; S.guides = guides;
  renderLive();
});
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  const rect = S.live?.rect;
  S.live = null; S.guides = [];
  if (d.moved && rect) update((dk) => E.updateElement(dk, S.si, d.id, { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) }));
  else renderLive();
}
overlay.addEventListener('pointerup', endDrag);
overlay.addEventListener('pointercancel', endDrag);
overlay.addEventListener('dblclick', (e) => {
  if (S.editing) return;
  const p = toSlide(e), el = hit(p);
  if (!el) return;
  if (el.type === 'text') A.startEditing(el.id);
  else if (el.type === 'table') {
    const m = tableMetrics(el);
    A.startEditing(el.id, Math.min(m.rows - 1, Math.max(0, Math.floor((p.y - el.y) / m.rh))), Math.min(m.cols - 1, Math.max(0, Math.floor((p.x - el.x) / m.cw))));
  } else if (el.type === 'image') A.replacePhoto(el.id);
});

// ── drop / paste photos ──────────────────────────────────────────────────────
async function filesToImages(files) {
  const out = [];
  for (const f of files) if (/^image\/(png|jpe?g|gif|webp|bmp)$/.test(f.type)) out.push({ mime: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
  return out;
}
stage.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
stage.addEventListener('drop', async (e) => {
  if (!e.dataTransfer.files.length || documentIn(e.dataTransfer.files)) return; // documents: handled for the whole window below
  e.preventDefault();
  const imgs = await filesToImages(e.dataTransfer.files);
  if (!imgs.length) return toast('사진 파일(JPG, PNG)만 놓을 수 있어요.');
  const target = hit(toSlide(e));
  await A.insertPhotos(imgs, target?.type === 'image' ? target.id : null);
});
const documentIn = (files) => [...files].find((f) => /\.(hwpx?|sketchslide)$/i.test(f.name));
document.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', async (e) => {
  const f = documentIn(e.dataTransfer.files);
  if (!f) return;
  e.preventDefault();
  if (await A.openDropped(f)) { closeModal(); $('welcome').hidden = true; }
});
document.addEventListener('paste', async (e) => {
  if (e.target.closest?.('textarea,input')) return;
  const imgs = await filesToImages(e.clipboardData?.files || []);
  if (imgs.length) { e.preventDefault(); A.insertPhotos(imgs); } else if (A.pasteClipboard()) e.preventDefault();
});

// ── keyboard ─────────────────────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (!$('welcome').hidden) return;
  const typing = e.target.closest?.('textarea,input[type=text],input:not([type])');
  const mod = e.ctrlKey || e.metaKey;
  if (modalOpen()) { if (e.key === 'Escape') closeModal(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); A.saveFile(e.shiftKey); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); A.openFile(); return; }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); A.duplicateSelected(); return; }
  if (mod && e.key.toLowerCase() === 'c') { if (A.copySelected()) e.preventDefault(); return; }
  if (mod && e.key.toLowerCase() === 'x') { if (A.copySelected()) { e.preventDefault(); A.deleteSelected(); } return; }
  if (e.key === 'F5') { e.preventDefault(); A.startPresenting({ fromStart: e.shiftKey }); return; }
  if (e.key === 'Escape') { closePopover(); select(null); return; }
  if (e.key === 'PageDown') { e.preventDefault(); goto(S.si + 1); return; }
  if (e.key === 'PageUp') { e.preventDefault(); goto(S.si - 1); return; }
  if (e.key === 'Tab') {
    const els = slide().elements; if (!els.length) return;
    e.preventDefault();
    const i = els.findIndex((x) => x.id === S.sel);
    select(els[(i + (e.shiftKey ? els.length - 1 : 1)) % els.length].id);
    return;
  }
  const el = selected();
  if (!el) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); A.deleteSelected(); return; }
  if (e.key === 'Enter') { e.preventDefault(); if (el.type === 'image') A.replacePhoto(el.id); else A.startEditing(el.id); return; }
  const step = e.shiftKey ? 10 : 1;
  const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (mv) { e.preventDefault(); update((d) => E.updateElement(d, S.si, el.id, { x: el.x + mv[0], y: el.y + mv[1] }), 'nudge'); }
});

// ── toolbar wiring ───────────────────────────────────────────────────────────
$('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
$('btnText').onclick = A.addText;
$('btnPhoto').onclick = () => A.pickAndInsertPhotos();
$('btnShape').onclick = (e) => openShapeMenu(e.currentTarget);
$('btnTable').onclick = A.addTable;
$('btnTheme').onclick = (e) => openThemePanel(e.currentTarget);
$('btnExport').onclick = (e) => openExportPanel(e.currentTarget);
$('btnPresent').onclick = (e) => openPresentPanel(e.currentTarget);
$('btnOpen').onclick = () => A.openFile();
$('btnRecent').onclick = async (e) => { const at = e.currentTarget; await A.flushAutosave(); openRecentPanel(at, await api.recent.list({ id: deck().id, path: S.filePath })); };
$('btnSave').onclick = () => A.saveFile();
$('btnHome').onclick = () => startWelcome();
titleInput.addEventListener('input', () => update((d) => E.setTitle(d, titleInput.value || '제목 없는 발표'), 'title'));
titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') titleInput.blur(); });
$('notes').addEventListener('input', (e) => update((d) => E.setNotes(d, S.si, e.target.value), `notes:${slide().id}`));
window.addEventListener('beforeunload', () => { A.flushAutosave(); });

api.onOpenFile(async (f) => { if (await A.showOpened(f)) $('welcome').hidden = true; });

// ── start-up ─────────────────────────────────────────────────────────────────
async function startWelcome() {
  await A.flushAutosave();
  showWelcome({ recents: await api.recent.list(), onNew: A.newDeck, onOpen: A.openFile, onRecent: A.openRecent, onRemove: async (key) => { await api.recent.remove(key); return api.recent.list(); } });
}
(async function boot() {
  A.newDeck('sketch');
  fitStage();
  if (await A.showOpened(await api.initialFile())) return;
  startWelcome();
})();
