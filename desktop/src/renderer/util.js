import { addAsset } from '../shared/edit.js';
import { renderSlide } from './render.js';

/** Tiny DOM builder: h('button.btn.primary', {onclick}, 'text', child) */
export function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

// ── toast ─────────────────────────────────────────────────────────────────────
let toastTimer = 0;
export function toast(message, { action, ms = 4200 } = {}) {
  const box = document.getElementById('toast');
  box.replaceChildren(h('span', {}, message), ...(action ? [h('button.link', { onclick: () => { box.hidden = true; action.run(); } }, action.label)] : []));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, ms);
}

// ── modal / popover ───────────────────────────────────────────────────────────
export function openModal(title, body, { wide = false, onClose } = {}) {
  closeModal();
  const root = document.getElementById('modal');
  const close = () => { closeModal(); onClose?.(); };
  root.replaceChildren(h('div.modal-backdrop', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } },
    h('div.modal' + (wide ? '.wide' : ''), { role: 'dialog', 'aria-label': title },
      h('div.modal-head', {}, h('h2', {}, title), h('button.btn.ghost.icon', { 'aria-label': '닫기', onclick: close }, '✕')),
      h('div.modal-body', {}, body))));
  root.hidden = false;
  return close;
}
export function closeModal() { const r = document.getElementById('modal'); r.hidden = true; r.replaceChildren(); }
export const modalOpen = () => !document.getElementById('modal').hidden;

let popClose = null;
/** A small floating panel under `anchor`. Click outside / Esc closes it. */
export function openPopover(anchor, content, { align = 'left' } = {}) {
  closePopover();
  const pop = h('div.popover', { role: 'menu' }, content);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`;
  const w = pop.offsetWidth;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, align === 'right' ? r.right - w : r.left))}px`;
  const onDown = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const onKey = (e) => { if (e.key === 'Escape') closePopover(); };
  setTimeout(() => { document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey); });
  popClose = () => { pop.remove(); document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); popClose = null; };
  return pop;
}
export function closePopover() { popClose?.(); }
export const popoverOpen = () => !!popClose;

// ── images ───────────────────────────────────────────────────────────────────
const cache = new Map(); // assetId → HTMLImageElement (decoded)
export const getImage = (id) => cache.get(id) || null;
/** Decodes every photo of the deck (once) and calls onLoad when new ones become drawable. */
export function ensureImages(deck, onLoad) {
  for (const [id, a] of Object.entries(deck.assets)) {
    if (cache.has(id) || cache.get(id) === null) continue;
    cache.set(id, null);
    const img = new Image();
    img.onload = () => { cache.set(id, img); onLoad(); };
    img.onerror = () => cache.delete(id);
    img.src = `data:${a.mime};base64,${a.data}`;
  }
}

const readAsDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

/** File/bytes → compact asset (max 2000px; JPEG unless a small PNG). Throws on non-images. */
export async function importImage({ mime, bytes }) {
  const blob = new Blob([bytes], { type: mime || 'image/png' });
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch { throw new Error('이 사진은 열 수 없어요. (JPG, PNG 파일을 사용해 주세요)'); }
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * k)), height = Math.max(1, Math.round(bmp.height * k));
  const keep = k === 1 && (mime === 'image/jpeg' || (mime === 'image/png' && bytes.length < 1_500_000));
  let out = blob, outMime = mime;
  if (!keep) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, width, height); g.drawImage(bmp, 0, 0, width, height);
    outMime = 'image/jpeg';
    out = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
  }
  bmp.close?.();
  const url = await readAsDataUrl(out);
  return { mime: outMime, data: url.slice(url.indexOf(',') + 1), width, height };
}
export const addImportedImage = (deck, asset) => addAsset(deck, asset);

// ── rendering helpers ─────────────────────────────────────────────────────────
export function drawSlideTo(canvas, slide, deck, opts = {}) {
  const ctx = canvas.getContext('2d');
  renderSlide(ctx, slide, deck, { getImage, ...opts });
}
/** Renders a slide to a PNG (Uint8Array) at `width` px wide (16:9). */
export async function slideToPng(slide, deck, width = 1920) {
  const c = document.createElement('canvas');
  c.width = width; c.height = Math.round((width * 9) / 16);
  drawSlideTo(c, slide, deck, { scale: width / 1280 });
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
export const waitForImages = (deck) => new Promise((resolve) => {
  const pending = () => Object.keys(deck.assets).some((id) => !cache.get(id));
  ensureImages(deck, () => {});
  const tick = (n) => (!pending() || n > 100 ? resolve() : setTimeout(() => tick(n + 1), 30));
  tick(0);
});
