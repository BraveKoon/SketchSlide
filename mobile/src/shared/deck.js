// SketchSlide document format (.sketchslide = this object as JSON).
//
//   deck   { format:'sketchslide', version:1, id, title, theme, slides[], assets{}, createdAt, updatedAt }
//   slide  { id, hidden, notes, bg, elements[] }          — 1280×720 logical units (16:9)
//   element: text | shape | image | table, each with x,y,w,h
//   assets { [id]: { mime:'image/jpeg'|'image/png', data:<base64>, width, height } }
//
// Colors are theme tokens ("accent") or "#RRGGBB", so changing the theme restyles everything.
import { DEFAULT_THEME_ID, getTheme, COLOR_TOKENS, FONTS } from './themes.js';

export const FORMAT = 'sketchslide';
export const VERSION = 1;
export const SLIDE_W = 1280;
export const SLIDE_H = 720;
export const MIN_SIZE = 24;

let counter = 0;
export function newId(prefix = 'e') {
  counter = (counter + 1) % 1679616;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

// ── element factories ────────────────────────────────────────────────────────
export function makeText(props = {}) {
  return {
    id: newId(), type: 'text', x: 96, y: 96, w: 560, h: 80,
    text: '글자를 입력하세요', size: 32, bold: false, italic: false, align: 'left', valign: 'top',
    color: 'text', font: 'body', bullet: false, lineHeight: 1.3, ...props,
  };
}
export function makeShape(props = {}) {
  return {
    id: newId(), type: 'shape', shape: 'rect', x: 480, y: 240, w: 320, h: 240,
    fill: 'accent', stroke: null, strokeWidth: 0, radius: 24, ...props,
  };
}
export function makeImage(props = {}) {
  return { id: newId(), type: 'image', x: 320, y: 120, w: 640, h: 480, assetId: null, fit: 'cover', radius: 0, ...props };
}
export function makeTable(props = {}) {
  return {
    id: newId(), type: 'table', x: 96, y: 180, w: 1088, h: 300,
    rows: [['항목', '내용', '비고'], ['', '', ''], ['', '', '']],
    headerRow: true, size: 24, headerFill: 'accent', headerColor: 'white', stripe: true, ...props,
  };
}
export function makeSlide(props = {}) {
  return { id: newId('s'), hidden: false, notes: '', bg: null, elements: [], ...props };
}

/** An element that fits the slide when first inserted (e.g. a freshly picked photo). */
export function fitInside(w, h, maxW = SLIDE_W * 0.7, maxH = SLIDE_H * 0.7) {
  const k = Math.min(maxW / w, maxH / h, 1e6);
  const fw = Math.round(w * k), fh = Math.round(h * k);
  return { x: Math.round((SLIDE_W - fw) / 2), y: Math.round((SLIDE_H - fh) / 2), w: fw, h: fh };
}

export function createDeck({ title = '제목 없는 발표', themeId = DEFAULT_THEME_ID, slides = [] } = {}) {
  const now = new Date().toISOString();
  return { format: FORMAT, version: VERSION, id: newId('d'), title, theme: getTheme(themeId), slides, assets: {}, createdAt: now, updatedAt: now };
}

// ── validation / loading ─────────────────────────────────────────────────────
const num = (v, d, lo = -1e5, hi = 1e5) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v, d = '') => (typeof v === 'string' ? v : d);
const bool = (v, d = false) => (typeof v === 'boolean' ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const colorRef = (v, d) => (v === null ? null : typeof v === 'string' && (v[0] === '#' || v === 'white' || v === 'black' || COLOR_TOKENS.includes(v)) ? v : d);

function normElement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = { id: str(raw.id) || newId(), x: num(raw.x, 0), y: num(raw.y, 0), w: num(raw.w, 100, 1, 1e5), h: num(raw.h, 100, 1, 1e5) };
  switch (raw.type) {
    case 'text':
      return { ...base, type: 'text', text: str(raw.text), size: num(raw.size, 28, 4, 400), bold: bool(raw.bold), italic: bool(raw.italic),
        align: oneOf(raw.align, ['left', 'center', 'right'], 'left'), valign: oneOf(raw.valign, ['top', 'middle', 'bottom'], 'top'),
        color: colorRef(raw.color, 'text') ?? 'text', font: oneOf(raw.font, ['heading', 'body'], 'body'), bullet: bool(raw.bullet), lineHeight: num(raw.lineHeight, 1.3, 0.8, 3) };
    case 'shape':
      return { ...base, type: 'shape', shape: oneOf(raw.shape, ['rect', 'round', 'ellipse', 'triangle', 'arrow', 'star', 'line'], 'rect'),
        fill: raw.fill === undefined ? 'accent' : colorRef(raw.fill, 'accent'), stroke: colorRef(raw.stroke, null), strokeWidth: num(raw.strokeWidth, 0, 0, 100), radius: num(raw.radius, 24, 0, 1000) };
    case 'image':
      return { ...base, type: 'image', assetId: typeof raw.assetId === 'string' ? raw.assetId : null, fit: oneOf(raw.fit, ['cover', 'contain'], 'cover'), radius: num(raw.radius, 0, 0, 1000) };
    case 'table': {
      const rows = Array.isArray(raw.rows) ? raw.rows.map((r) => (Array.isArray(r) ? r.map((c) => str(c)) : [])).filter((r) => r.length) : [];
      if (!rows.length) return null;
      const cols = Math.max(...rows.map((r) => r.length));
      return { ...base, type: 'table', rows: rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? '')), headerRow: bool(raw.headerRow, true),
        size: num(raw.size, 24, 4, 200), headerFill: colorRef(raw.headerFill, 'accent') ?? 'accent', headerColor: colorRef(raw.headerColor, 'white') ?? 'white', stripe: bool(raw.stripe, true) };
    }
    default:
      return null;
  }
}

/** Parses/validates a deck (object or JSON text). Throws a Korean error message if it is not a SketchSlide file. */
export function loadDeck(input) {
  let raw = input;
  if (typeof input === 'string') {
    try { raw = JSON.parse(input); } catch { throw new Error('SketchSlide 파일이 아니에요. (JSON을 읽을 수 없어요)'); }
  }
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) throw new Error('SketchSlide 파일이 아니에요.');
  if (num(raw.version, 1) > VERSION) throw new Error('더 새로운 버전의 SketchSlide 로 만든 파일이에요. 앱을 업데이트해 주세요.');
  const base = getTheme(DEFAULT_THEME_ID);
  const rt = raw.theme && typeof raw.theme === 'object' ? raw.theme : {};
  const colors = { ...base.colors };
  for (const k of COLOR_TOKENS) if (typeof rt.colors?.[k] === 'string' && /^#[0-9a-f]{6}$/i.test(rt.colors[k])) colors[k] = rt.colors[k];
  const fonts = {
    heading: FONTS[rt.fonts?.heading] ? rt.fonts.heading : 'gothic',
    body: FONTS[rt.fonts?.body] ? rt.fonts.body : 'gothic',
  };
  const assets = {};
  if (raw.assets && typeof raw.assets === 'object') {
    for (const [id, a] of Object.entries(raw.assets)) {
      if (a && typeof a.data === 'string' && (a.mime === 'image/jpeg' || a.mime === 'image/png')) assets[id] = { mime: a.mime, data: a.data, width: num(a.width, 1, 1), height: num(a.height, 1, 1) };
    }
  }
  const slides = (Array.isArray(raw.slides) ? raw.slides : []).map((s) => ({
    id: str(s?.id) || newId('s'), hidden: bool(s?.hidden), notes: str(s?.notes), bg: colorRef(s?.bg, null),
    elements: (Array.isArray(s?.elements) ? s.elements : []).map(normElement).filter(Boolean),
  }));
  const now = new Date().toISOString();
  return {
    format: FORMAT, version: VERSION, id: str(raw.id) || newId('d'), title: str(raw.title, '제목 없는 발표') || '제목 없는 발표',
    theme: { id: str(rt.id, base.id), name: str(rt.name, base.name), colors, fonts }, slides, assets,
    createdAt: str(raw.createdAt, now), updatedAt: str(raw.updatedAt, now),
  };
}

export function saveDeckJson(deck) {
  return JSON.stringify({ ...deck, updatedAt: new Date().toISOString() });
}

// ── queries ──────────────────────────────────────────────────────────────────
/** Slides that appear in a presentation / PDF / PNG export (hidden ones are skipped). */
export function visibleSlides(deck) { return deck.slides.filter((s) => !s.hidden); }
export function findElement(slide, id) { return slide ? slide.elements.find((e) => e.id === id) : undefined; }
export function slideTitle(slide) {
  const t = slide.elements.find((e) => e.type === 'text' && e.text.trim());
  return t ? t.text.trim().split('\n')[0].slice(0, 60) : '';
}
export function slideBg(deck, slide) { return slide.bg ?? 'bg'; }
