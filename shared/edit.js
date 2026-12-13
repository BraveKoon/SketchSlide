// Pure, immutable editing operations used by both apps: slide/element ops, theme switching,
// undo/redo history, alignment guides (snapping), resizing and align-to-slide.
import { SLIDE_W, SLIDE_H, MIN_SIZE, newId, makeSlide } from './deck.js';
import { THEMES, FONT_PAIRS } from './themes.js';

const touch = (deck, patch) => ({ ...deck, ...patch, updatedAt: new Date().toISOString() });
const clampIndex = (i, n) => Math.max(0, Math.min(n - 1, i));

// ── slides ───────────────────────────────────────────────────────────────────
export function addSlide(deck, slide, afterIndex = deck.slides.length - 1) {
  const at = Math.max(-1, Math.min(deck.slides.length - 1, afterIndex)) + 1;
  const slides = [...deck.slides.slice(0, at), slide, ...deck.slides.slice(at)];
  return touch(deck, { slides });
}

function cloneSlide(slide) {
  return { ...slide, id: newId('s'), elements: slide.elements.map((e) => ({ ...e, id: newId(), ...(e.rows ? { rows: e.rows.map((r) => [...r]) } : {}) })) };
}
export function duplicateSlide(deck, index) {
  const src = deck.slides[index];
  if (!src) return deck;
  return touch(deck, { slides: [...deck.slides.slice(0, index + 1), cloneSlide(src), ...deck.slides.slice(index + 1)] });
}

/** Deleting the last remaining slide leaves one blank slide (a deck is never empty). */
export function deleteSlide(deck, index) {
  if (!deck.slides[index]) return deck;
  const slides = deck.slides.filter((_, i) => i !== index);
  return pruneAssets(touch(deck, { slides: slides.length ? slides : [makeSlide()] }));
}

export function moveSlide(deck, from, to) {
  const n = deck.slides.length;
  if (from < 0 || from >= n) return deck;
  to = clampIndex(to, n);
  if (from === to) return deck;
  const slides = [...deck.slides];
  const [s] = slides.splice(from, 1);
  slides.splice(to, 0, s);
  return touch(deck, { slides });
}

export function setSlide(deck, index, patch) {
  if (!deck.slides[index]) return deck;
  return touch(deck, { slides: deck.slides.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
}
export const toggleHidden = (deck, index) => (deck.slides[index] ? setSlide(deck, index, { hidden: !deck.slides[index].hidden }) : deck);
export const setNotes = (deck, index, notes) => setSlide(deck, index, { notes });
export const setTitle = (deck, title) => touch(deck, { title });

// ── elements ─────────────────────────────────────────────────────────────────
const mapSlide = (deck, si, fn) => (deck.slides[si] ? touch(deck, { slides: deck.slides.map((s, i) => (i === si ? fn(s) : s)) }) : deck);

export function addElement(deck, si, element) {
  return mapSlide(deck, si, (s) => ({ ...s, elements: [...s.elements, element] }));
}
export function updateElement(deck, si, id, patch) {
  return mapSlide(deck, si, (s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
}
export function removeElement(deck, si, id) {
  return pruneAssets(mapSlide(deck, si, (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) })));
}
export function duplicateElement(deck, si, id) {
  const src = deck.slides[si]?.elements.find((e) => e.id === id);
  if (!src) return { deck, id: null };
  const copy = { ...src, id: newId(), x: Math.min(SLIDE_W - MIN_SIZE, src.x + 24), y: Math.min(SLIDE_H - MIN_SIZE, src.y + 24), ...(src.rows ? { rows: src.rows.map((r) => [...r]) } : {}) };
  return { deck: addElement(deck, si, copy), id: copy.id };
}
/** mode: 'front' | 'back' | 'forward' | 'backward' */
export function reorderElement(deck, si, id, mode) {
  return mapSlide(deck, si, (s) => {
    const i = s.elements.findIndex((e) => e.id === id);
    if (i < 0) return s;
    const els = [...s.elements];
    const [e] = els.splice(i, 1);
    const to = mode === 'front' ? els.length : mode === 'back' ? 0 : mode === 'forward' ? Math.min(els.length, i + 1) : Math.max(0, i - 1);
    els.splice(to, 0, e);
    return { ...s, elements: els };
  });
}

// ── tables ───────────────────────────────────────────────────────────────────
export function setCell(deck, si, id, r, c, value) {
  const el = deck.slides[si]?.elements.find((e) => e.id === id);
  if (!el || el.type !== 'table' || !el.rows[r] || el.rows[r][c] === undefined) return deck;
  return updateElement(deck, si, id, { rows: el.rows.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? value : v)) : row)) });
}
/** op: 'addRow' | 'removeRow' | 'addCol' | 'removeCol' (at the end; never below 1×1) */
export function resizeTable(deck, si, id, op) {
  const el = deck.slides[si]?.elements.find((e) => e.id === id);
  if (!el || el.type !== 'table') return deck;
  const cols = el.rows[0].length;
  let rows = el.rows.map((r) => [...r]);
  if (op === 'addRow' && rows.length < 20) rows.push(Array(cols).fill(''));
  if (op === 'removeRow' && rows.length > 1) rows.pop();
  if (op === 'addCol' && cols < 10) rows = rows.map((r) => [...r, '']);
  if (op === 'removeCol' && cols > 1) rows = rows.map((r) => r.slice(0, -1));
  return updateElement(deck, si, id, { rows });
}

// ── assets (photos) ──────────────────────────────────────────────────────────
export function addAsset(deck, { mime, data, width, height }) {
  const id = newId('a');
  return { deck: touch(deck, { assets: { ...deck.assets, [id]: { mime, data, width, height } } }), id };
}
/** Drops photos that no element uses any more (keeps files small). */
export function pruneAssets(deck) {
  const used = new Set();
  for (const s of deck.slides) for (const e of s.elements) if (e.type === 'image' && e.assetId) used.add(e.assetId);
  const keys = Object.keys(deck.assets);
  if (keys.every((k) => used.has(k))) return deck;
  const assets = {};
  for (const k of keys) if (used.has(k)) assets[k] = deck.assets[k];
  return { ...deck, assets };
}

// ── theme: one click restyles everything ────────────────────────────────────
export function applyTheme(deck, themeId) {
  const t = THEMES.find((x) => x.id === themeId);
  if (!t) return deck;
  return touch(deck, { theme: { ...deck.theme, id: t.id, name: t.name, colors: { ...t.colors } } });
}
export function applyFontPair(deck, pairId) {
  const p = FONT_PAIRS.find((x) => x.id === pairId);
  if (!p) return deck;
  return touch(deck, { theme: { ...deck.theme, fonts: { heading: p.heading, body: p.body } } });
}
export function currentFontPairId(deck) {
  return FONT_PAIRS.find((p) => p.heading === deck.theme.fonts.heading && p.body === deck.theme.fonts.body)?.id ?? null;
}

// ── undo / redo ──────────────────────────────────────────────────────────────
export function createHistory(initial, limit = 100) {
  return { present: initial, past: [], future: [], limit, mergeKey: null };
}
/** `mergeKey`: consecutive commits with the same key become ONE undo step (e.g. typing, nudging). */
export function commit(h, next, mergeKey = null) {
  if (next === h.present) return h;
  if (mergeKey && h.mergeKey === mergeKey && h.past.length) return { ...h, present: next, future: [] };
  const past = [...h.past, h.present];
  if (past.length > h.limit) past.shift();
  return { ...h, present: next, past, future: [], mergeKey };
}
export function undo(h) {
  if (!h.past.length) return h;
  return { ...h, present: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.present, ...h.future], mergeKey: null };
}
export function redo(h) {
  if (!h.future.length) return h;
  return { ...h, present: h.future[0], past: [...h.past, h.present], future: h.future.slice(1), mergeKey: null };
}
export const canUndo = (h) => h.past.length > 0;
export const canRedo = (h) => h.future.length > 0;

// ── geometry: moving with alignment guides ──────────────────────────────────
/**
 * Snap a rect being dragged to the slide edges/center and to the edges/centers of other elements.
 * Returns the correction (dx, dy) and the guide lines to draw: {axis:'x'|'y', pos, from, to}.
 */
export function computeSnap(rect, others, { threshold = 6, width = SLIDE_W, height = SLIDE_H } = {}) {
  const targetsX = [{ pos: 0 }, { pos: width / 2 }, { pos: width }];
  const targetsY = [{ pos: 0 }, { pos: height / 2 }, { pos: height }];
  for (const o of others) {
    for (const p of [o.x, o.x + o.w / 2, o.x + o.w]) targetsX.push({ pos: p, from: o.y, to: o.y + o.h });
    for (const p of [o.y, o.y + o.h / 2, o.y + o.h]) targetsY.push({ pos: p, from: o.x, to: o.x + o.w });
  }
  const best = (lines, targets) => {
    let bestD = Infinity;
    for (const l of lines) for (const t of targets) { const d = t.pos - l; if (Math.abs(d) < Math.abs(bestD)) bestD = d; }
    return Math.abs(bestD) <= threshold ? bestD : 0;
  };
  const dx = best([rect.x, rect.x + rect.w / 2, rect.x + rect.w], targetsX);
  const dy = best([rect.y, rect.y + rect.h / 2, rect.y + rect.h], targetsY);
  const moved = { x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h };
  const guides = [];
  const eps = 0.5;
  for (const l of [moved.x, moved.x + moved.w / 2, moved.x + moved.w]) {
    for (const t of targetsX) {
      if (Math.abs(t.pos - l) < eps) guides.push({ axis: 'x', pos: t.pos, from: Math.min(t.from ?? 0, moved.y), to: Math.max(t.to ?? height, moved.y + moved.h) });
    }
  }
  for (const l of [moved.y, moved.y + moved.h / 2, moved.y + moved.h]) {
    for (const t of targetsY) {
      if (Math.abs(t.pos - l) < eps) guides.push({ axis: 'y', pos: t.pos, from: Math.min(t.from ?? 0, moved.x), to: Math.max(t.to ?? width, moved.x + moved.w) });
    }
  }
  return { dx, dy, guides };
}

/** handle: 'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w'. Corner handles can keep the aspect ratio. */
export function resizeRect(rect, handle, dx, dy, { keepRatio = false, minW = MIN_SIZE, minH = MIN_SIZE } = {}) {
  let { x, y, w, h } = rect;
  const west = handle.includes('w'), east = handle.includes('e'), north = handle.includes('n'), south = handle.includes('s');
  if (east) w += dx;
  if (west) { x += dx; w -= dx; }
  if (south) h += dy;
  if (north) { y += dy; h -= dy; }
  if (keepRatio && handle.length === 2 && rect.w > 0 && rect.h > 0) {
    const ratio = rect.w / rect.h;
    // follow whichever axis moved more
    if (Math.abs(w - rect.w) / rect.w >= Math.abs(h - rect.h) / rect.h) h = w / ratio; else w = h * ratio;
    if (west) x = rect.x + rect.w - w;
    if (north) y = rect.y + rect.h - h;
  }
  if (w < minW) { if (west) x -= minW - w; w = minW; }
  if (h < minH) { if (north) y -= minH - h; h = minH; }
  return { x, y, w, h };
}

/** Align one element to the slide: 'left'|'centerX'|'right'|'top'|'middleY'|'bottom'. */
export function alignRect(rect, mode, width = SLIDE_W, height = SLIDE_H, margin = 0) {
  const r = { ...rect };
  if (mode === 'left') r.x = margin;
  if (mode === 'centerX') r.x = (width - r.w) / 2;
  if (mode === 'right') r.x = width - r.w - margin;
  if (mode === 'top') r.y = margin;
  if (mode === 'middleY') r.y = (height - r.h) / 2;
  if (mode === 'bottom') r.y = height - r.h - margin;
  return { x: Math.round(r.x), y: Math.round(r.y), w: r.w, h: r.h };
}

export const clampToSlide = (r) => ({ ...r, x: Math.min(SLIDE_W - 16, Math.max(16 - r.w, r.x)), y: Math.min(SLIDE_H - 16, Math.max(16 - r.h, r.y)) });
