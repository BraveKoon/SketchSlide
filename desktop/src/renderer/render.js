// Canvas renderer: the SAME drawing is used for the editor, thumbnails, presenting, PNG and PDF export,
// so what you see is what you export. Works with a browser CanvasRenderingContext2D (and @napi-rs/canvas in tests).
import { SLIDE_W, SLIDE_H } from '../shared/deck.js';
import { fontFor, resolveColor } from '../shared/themes.js';
import { shapePath } from '../shared/shapes.js';

export function fontString(theme, el, scale) {
  const f = fontFor(theme, el.font);
  return `${el.italic ? 'italic ' : ''}${el.bold ? '700' : '400'} ${Math.max(1, el.size * scale)}px ${f.css}`;
}

/** Word-wraps one paragraph to maxW (ctx.font must already be set); very long words break per character. */
export function wrapParagraph(ctx, para, maxW) {
  if (para === '') return [''];
  const lines = [];
  let line = '';
  for (const word of para.split(/(?<= )/)) {
    if (ctx.measureText((line + word).trimEnd()).width <= maxW) { line += word; continue; }
    if (line) { lines.push(line.trimEnd()); line = ''; }
    let rest = word;
    while (rest.length > 1 && ctx.measureText(rest.trimEnd()).width > maxW) {
      let k = rest.length - 1;
      while (k > 1 && ctx.measureText(rest.slice(0, k)).width > maxW) k--;
      lines.push(rest.slice(0, k));
      rest = rest.slice(k);
    }
    line = rest;
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

/** Lines of a text element: [{text, bullet}] after wrapping (positions are in slide units × scale). */
export function layoutText(ctx, el, theme, scale) {
  ctx.font = fontString(theme, el, scale);
  const indent = el.bullet ? el.size * 0.9 * scale : 0;
  const out = [];
  for (const para of String(el.text).split('\n')) {
    const isBullet = el.bullet && para.trim() !== '';
    const lines = wrapParagraph(ctx, para, el.w * scale - (isBullet ? indent : 0));
    lines.forEach((t, i) => out.push({ text: t, bullet: isBullet && i === 0, indented: isBullet }));
  }
  return { lines: out, indent };
}

function drawText(ctx, el, theme, scale) {
  const { lines, indent } = layoutText(ctx, el, theme, scale);
  const pitch = el.size * el.lineHeight * scale;
  const total = lines.length * pitch;
  const top = el.y * scale + (el.valign === 'middle' ? (el.h * scale - total) / 2 : el.valign === 'bottom' ? el.h * scale - total : 0);
  ctx.save();
  ctx.fillStyle = resolveColor(theme, el.color) || '#000';
  ctx.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    const pad = ln.indented ? indent : 0;
    const left = el.x * scale + pad, width = el.w * scale - pad;
    const y = top + pitch * (i + 0.5);
    ctx.textAlign = el.align;
    const x = el.align === 'center' ? left + width / 2 : el.align === 'right' ? left + width : left;
    if (ln.bullet) { ctx.textAlign = 'left'; ctx.fillText('•', el.x * scale, y); ctx.textAlign = el.align; }
    ctx.fillText(ln.text, x, y);
  });
  ctx.restore();
}

function drawShape(ctx, el, theme, scale) {
  ctx.save();
  ctx.translate(el.x * scale, el.y * scale);
  ctx.scale(scale, scale);
  const path = new Path2D(shapePath(el.shape, el.w, el.h, el.radius));
  const fill = resolveColor(theme, el.fill), stroke = resolveColor(theme, el.stroke);
  if (el.shape === 'line') {
    ctx.strokeStyle = stroke || fill || '#000';
    ctx.lineWidth = Math.max(el.strokeWidth || 0, 4);
    ctx.lineCap = 'round';
    ctx.stroke(path);
  } else {
    if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
    if (stroke && el.strokeWidth > 0) { ctx.strokeStyle = stroke; ctx.lineWidth = el.strokeWidth; ctx.lineJoin = 'round'; ctx.stroke(path); }
  }
  ctx.restore();
}

function drawImage(ctx, el, theme, scale, getImage, editing) {
  const img = el.assetId ? getImage(el.assetId) : null;
  ctx.save();
  ctx.translate(el.x * scale, el.y * scale);
  ctx.scale(scale, scale);
  const clip = new Path2D(shapePath(el.radius > 0 ? 'round' : 'rect', el.w, el.h, el.radius));
  if (!img) {
    if (editing) {
      ctx.fillStyle = resolveColor(theme, 'line') || '#ddd';
      ctx.globalAlpha = 0.55;
      ctx.fill(clip);
      ctx.globalAlpha = 1;
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = resolveColor(theme, 'sub') || '#888';
      ctx.stroke(clip);
      ctx.setLineDash([]);
      ctx.fillStyle = resolveColor(theme, 'sub') || '#888';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const s = Math.max(14, Math.min(34, el.w / 12));
      ctx.font = `700 ${s}px ${fontFor(theme, 'body').css}`;
      ctx.fillText('＋ 사진 넣기', el.w / 2, el.h / 2 - s * 0.7);
      ctx.font = `400 ${s * 0.7}px ${fontFor(theme, 'body').css}`;
      ctx.fillText('두 번 눌러서 고르기', el.w / 2, el.h / 2 + s * 0.8);
    }
    ctx.restore();
    return;
  }
  ctx.clip(clip);
  const iw = img.width, ih = img.height, ar = iw / ih, br = el.w / el.h;
  if (el.fit === 'contain') {
    const w = ar > br ? el.w : el.h * ar, h = ar > br ? el.w / ar : el.h;
    ctx.drawImage(img, (el.w - w) / 2, (el.h - h) / 2, w, h);
  } else {
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (ar > br) { sw = ih * br; sx = (iw - sw) / 2; } else { sh = iw / br; sy = (ih - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, el.w, el.h);
  }
  ctx.restore();
}

export function tableMetrics(el) {
  const rows = el.rows.length, cols = el.rows[0].length;
  return { rows, cols, cw: el.w / cols, rh: el.h / rows };
}

function drawTable(ctx, el, theme, scale) {
  const { rows, cols, cw, rh } = tableMetrics(el);
  const line = resolveColor(theme, 'line');
  for (let r = 0; r < rows; r++) {
    const header = el.headerRow && r === 0;
    const bg = header ? resolveColor(theme, el.headerFill) : el.stripe && r % 2 === (el.headerRow ? 0 : 1) ? resolveColor(theme, 'surface') : null;
    for (let c = 0; c < cols; c++) {
      const x = (el.x + c * cw) * scale, y = (el.y + r * rh) * scale, w = cw * scale, h = rh * scale;
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
      ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, scale);
      ctx.strokeRect(x, y, w, h);
      const cell = { size: el.size, bold: header, italic: false, font: header ? 'heading' : 'body', text: el.rows[r][c], align: 'left', valign: 'middle', lineHeight: 1.25, bullet: false,
        color: header ? el.headerColor : 'text', x: el.x + c * cw + 12, y: el.y + r * rh, w: cw - 24, h: rh };
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      drawText(ctx, cell, theme, scale);
      ctx.restore();
    }
  }
}

/**
 * Draws one slide at `scale` (canvas px per slide unit; 1 = 1280×720).
 * @param getImage (assetId) => drawable | null   @param editing draws "add photo" placeholders
 */
export function renderSlide(ctx, slide, deck, { scale = 1, getImage = () => null, editing = false } = {}) {
  const theme = deck.theme;
  ctx.save();
  ctx.fillStyle = resolveColor(theme, slide.bg ?? 'bg') || '#fff';
  ctx.fillRect(0, 0, SLIDE_W * scale, SLIDE_H * scale);
  ctx.beginPath(); ctx.rect(0, 0, SLIDE_W * scale, SLIDE_H * scale); ctx.clip();
  for (const el of slide.elements) {
    if (el.type === 'shape') drawShape(ctx, el, theme, scale);
    else if (el.type === 'image') drawImage(ctx, el, theme, scale, getImage, editing);
    else if (el.type === 'table') drawTable(ctx, el, theme, scale);
    else if (el.type === 'text') drawText(ctx, el, theme, scale);
  }
  ctx.restore();
}
