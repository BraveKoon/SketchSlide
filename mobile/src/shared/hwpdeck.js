// Turns the blocks of a Hancom document (see hwp.js) into slides: a cover, one slide per heading with its
// paragraphs, and separate slides for tables and pictures. Long content continues on more slides, so no text is dropped.
import { createDeck, makeSlide, makeText, makeShape, makeImage, makeTable, fitInside } from './deck.js';
import { addAsset } from './edit.js';

const AREA = { x: 80, y: 190, w: 1120, h: 460 };
export const MAX_SLIDES = 500;
const BODY = 28, BODY_LH = 1.45, GAP = 24;

// Widths are estimated on the safe side (no canvas here): Hangul, Hanja and signs such as □ ○ → Ⅱ take a full square.
const charWidth = (c) => (c >= 0x2030 ? 1 : c >= 65 && c <= 90 ? 0.8 : 0.6);
const units = (s) => { let n = 0; for (const ch of s) n += charWidth(ch.codePointAt(0)); return n; };
/** Lines after wrapping at spaces, the way the slides are drawn. */
function lineCount(text, size, width) {
  const max = width / (size * 1.06);
  let lines = 0;
  for (const para of text.split('\n')) {
    let used = 0;
    lines++;
    for (const word of para.split(/(?<= )/)) {
      const w = units(word), ink = units(word.trimEnd());
      if (used + ink <= max) { used += w; continue; }
      if (used > 0) { lines++; used = 0; }
      if (ink > max) { // longer than a line: broken between characters
        for (const ch of word) { const c = charWidth(ch.codePointAt(0)); if (used + c > max) { lines++; used = 0; } used += c; }
      } else used = w;
    }
  }
  return lines;
}
const clean = (s) => s.replace(/[\uE000-\uF8FF]/g, '•').replace(/\t/g, '    ');
const MARKED = /^\s*([•·∙▪■□○●◦◎◇◆❍ㅇ※▶►☞\-–*]\s|\(?\d{1,2}[.)]|\(?[가-하][.)]\s|[①-⑳㉠-㉻])/;
const CHAPTER = /^\s*(제\s*\d+\s*[장절편]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*[.．]|[IVX]+\.\s)/;

function bodySize(paras) { // the font size most of the text uses
  const count = new Map();
  for (const p of paras) count.set(p.size, (count.get(p.size) || 0) + p.text.length);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
}
function isHeading(p, base) {
  const t = p.text.trim();
  if (t.length > 60 || t.includes('\n')) return false;
  return (p.level !== null && p.level <= 1) || p.size >= base * 1.2 || CHAPTER.test(t) || (p.bold && /^\d{1,2}\s*[.．]\s*\S/.test(t));
}

/** Splits text that would not fit on one slide, at sentence ends or spaces when possible. */
function splitLong(text, maxLines) {
  const out = [];
  let rest = text;
  while (lineCount(rest, BODY, AREA.w - GAP) > maxLines) {
    let lo = 1, hi = rest.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineCount(rest.slice(0, mid), BODY, AREA.w - GAP) <= maxLines) lo = mid; else hi = mid - 1; }
    const head = rest.slice(0, lo);
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('\n')), space = head.lastIndexOf(' ');
    const cut = sentence > lo / 2 ? sentence + 1 : space > lo / 2 ? space + 1 : lo;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

function titleElements(text) {
  const size = [44, 38, 32, 26].find((s) => units(text) * s * 1.06 <= 1120) ?? 24;
  return [
    makeText({ x: 80, y: 60, w: 1120, h: 84, text, size, bold: true, font: 'heading', valign: 'middle', lineHeight: 1.2 }),
    makeShape({ shape: 'rect', x: 80, y: 152, w: 96, h: 8, fill: 'accent' }),
  ];
}
function coverSlide(text, sub = '') {
  const size = [68, 56, 46, 38].find((s) => lineCount(text, s, 1000) <= 2) ?? 32;
  return makeSlide({ elements: [
    makeShape({ shape: 'rect', x: 96, y: 230, w: 120, h: 10, fill: 'accent' }),
    makeText({ x: 96, y: 260, w: 1000, h: 220, text, size, bold: true, font: 'heading', valign: 'top', lineHeight: 1.25 }),
    ...(sub ? [makeText({ x: 96, y: 480, w: 1000, h: 220, text: sub, size: 26, color: 'sub', lineHeight: 1.4 })] : []),
  ] });
}

/** Drops empty columns (left over from merged cells). Forms with mostly blank or single cells read better as lines. */
function tidyTable(rows) {
  const used = rows[0].map((_, c) => rows.some((r) => r[c].trim()));
  const out = rows.map((r) => r.filter((_, c) => used[c]));
  const cells = out.flat(), blank = cells.filter((c) => !c.trim()).length;
  return out.length < 2 || out[0].length < 2 || (out[0].length > 3 && blank > cells.length * 0.4) ? null : out;
}
/** Rows → tables that fit a slide (header repeated), or null when a cell is too long for any readable size. */
function splitTable(rows) {
  const cols = rows[0].length, width = AREA.w / cols - 26;
  for (const size of [24, 20, 17, 15, 13]) {
    if (width < size * 1.5) continue;
    const need = (r) => Math.max(...r.map((c) => lineCount(c, size, width))) * size * 1.25 + 14;
    const head = need(rows[0]), parts = [];
    let part = [], tallest = head;
    let ok = head <= AREA.h / 2;
    for (const r of rows.slice(1)) {
      const h = need(r);
      if (Math.max(head, h) * 2 > AREA.h) { ok = false; break; } // rows share one height, next to the header
      if (part.length && Math.max(tallest, h) * (part.length + 2) > AREA.h) { parts.push({ part, tallest }); part = []; tallest = head; }
      part.push(r); tallest = Math.max(tallest, h);
    }
    if (!ok) continue;
    parts.push({ part, tallest });
    return parts.map((p) => {
      const all = [rows[0], ...p.part];
      return makeTable({ x: AREA.x, y: AREA.y, w: AREA.w, h: Math.round(Math.min(AREA.h, all.length * Math.max(p.tallest, 44))), rows: all.map((r) => [...r]), size });
    });
  }
  return null;
}

/**
 * @param doc result of readHwp()
 * @param opts.name file name (used when the document has no short first line)
 * @param opts.convertImage async (bytes, ext) → Asset | null (pictures the platform cannot decode are skipped)
 * @returns {Promise<{deck, skippedImages: number, truncated: boolean}>} truncated: only the first MAX_SLIDES were made
 */
export async function deckFromHwp(doc, { name = '', themeId, convertImage }) {
  const base = String(name).replace(/\.hwpx?$/i, '').trim() || '가져온 발표';
  let blocks = doc.blocks.map((b) => (b.type === 'p' ? { ...b, text: clean(b.text) } : b.type === 'table' ? { ...b, rows: b.rows.map((r) => r.map(clean)) } : b));
  if (!blocks.length) throw new Error('이 한글 파일에는 가져올 글자나 그림이 없어요.');
  const size = bodySize(blocks.filter((b) => b.type === 'p'));
  let coverText = base;
  const first = blocks[0];
  if (first.type === 'p' && first.text.trim().length <= 80 && !MARKED.test(first.text)) { coverText = first.text.trim(); blocks = blocks.slice(1); }

  let deck = createDeck({ title: base, themeId });
  const slides = [coverSlide(coverText)];
  let title = coverText, titleUsed = true, page = 0, buffer = [], loose = []; // loose: headings with nothing under them yet
  const maxLines = Math.floor(AREA.h / (BODY * BODY_LH));
  const section = () => { for (let i = 0; i < loose.length; i += 4) slides.push(coverSlide(loose[i], loose.slice(i + 1, i + 4).join('\n'))); loose = []; };
  const add = (...els) => { section(); page++; titleUsed = true; slides.push(makeSlide({ elements: [...titleElements(page > 1 ? `${title} (${page})` : title), ...els] })); };
  const flush = () => {
    let chunk = [], lines = 0;
    const emit = () => {
      if (!chunk.length) return;
      const own = chunk.some((t) => MARKED.test(t) || t.includes('\n')); // keep the document's own □ ○ - 1) markers
      add(makeText({ ...AREA, text: (own ? chunk : chunk.map((t) => t.trim())).join('\n'), size: BODY, lineHeight: BODY_LH, bullet: !own }));
      chunk = []; lines = 0;
    };
    for (const t of buffer.flatMap((x) => splitLong(x, maxLines))) {
      const n = lineCount(t, BODY, AREA.w - GAP);
      if (lines + n > maxLines) emit();
      chunk.push(t); lines += n;
    }
    emit(); buffer = [];
  };
  const endSection = () => { flush(); if (!titleUsed) loose.push(title); };

  let skippedImages = 0;
  const seen = new Map();
  for (const b of blocks) {
    if (slides.length > MAX_SLIDES) break;
    if (b.type === 'p') {
      if (isHeading(b, size)) { endSection(); title = b.text.trim(); titleUsed = false; page = 0; } else { buffer.push(b.text); if (buffer.length >= 200) flush(); }
    } else if (b.type === 'table') {
      const rows = tidyTable(b.rows), tables = rows && splitTable(rows);
      if (tables) { flush(); tables.forEach((t) => add(t)); }
      else if (b.rows.length === 1 || b.rows[0].length === 1) buffer.push(...b.rows.flat().filter((c) => c.trim()));
      else buffer.push(...b.rows.map((r) => r.filter((c) => c.trim()).map((c) => c.replace(/\s*\n\s*/g, ' ')).join(' | ')).filter(Boolean));
    } else {
      if (!seen.has(b.bytes)) {
        let asset = null;
        try { asset = await convertImage(b.bytes, b.ext); } catch { /* counted below */ }
        if (asset) { const r = addAsset(deck, asset); deck = r.deck; seen.set(b.bytes, { id: r.id, asset }); } else seen.set(b.bytes, null);
      }
      const im = seen.get(b.bytes);
      if (!im) { skippedImages++; continue; }
      flush();
      const fit = fitInside(im.asset.width, im.asset.height, AREA.w, AREA.h);
      add(makeImage({ ...fit, y: Math.round(AREA.y + (AREA.h - fit.h) / 2), assetId: im.id, fit: 'contain' }));
    }
  }
  endSection(); section();
  return { deck: { ...deck, slides: slides.slice(0, MAX_SLIDES) }, skippedImages, truncated: slides.length > MAX_SLIDES };
}
