// Presentation windows. role=audience: full-screen slide. role=presenter: notes, timer, next slide.
import { SLIDE_W, SLIDE_H } from '../shared/deck.js';
import { ensureImages, getImage, drawSlideTo } from './util.js';

const api = window.sketchslide.present;
const role = new URLSearchParams(location.search).get('role');
const $ = (id) => document.getElementById(id);
let st = null; // { deck, order, index, timer }
let blank = false;

const slideAt = (i) => (st && st.order[i] != null ? st.deck.slides[st.order[i]] : null);

function paint(canvas, slide, widthPx) {
  const w = Math.round(widthPx), h = Math.round((widthPx * 9) / 16);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (!slide) { const g = canvas.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return; }
  drawSlideTo(canvas, slide, st.deck, { scale: w / SLIDE_W });
}

// ── audience ────────────────────────────────────────────────────────────────
function paintAudience() {
  const c = $('aCanvas');
  const k = Math.min(window.innerWidth / SLIDE_W, window.innerHeight / SLIDE_H), dpr = window.devicePixelRatio || 1;
  c.style.width = `${SLIDE_W * k}px`; c.style.height = `${SLIDE_H * k}px`;
  if (blank) { c.width = 2; c.height = 2; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 2, 2); return; }
  paint(c, slideAt(st.index), SLIDE_W * k * dpr);
}

// ── presenter ───────────────────────────────────────────────────────────────
const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
let notesSize = 28;
function paintPresenter() {
  paint($('pCurrent'), slideAt(st.index), 960);
  paint($('pNextCanvas'), slideAt(st.index + 1), 640);
  $('pCount').textContent = `${st.index + 1} / ${st.order.length}`;
  $('pNotes').textContent = slideAt(st.index)?.notes ?? '';
  $('pNotes').style.fontSize = `${notesSize}px`;
  $('pBlank').textContent = blank ? '화면 켜기 (B)' : '화면 끄기 (B)';
  $('pNext').disabled = st.index >= st.order.length - 1; $('pPrev').disabled = st.index <= 0;
}
function tick() {
  if (role !== 'presenter' || !st) return;
  const t = st.timer;
  $('pTime').textContent = fmt(t.accum + (t.since ? Date.now() - t.since : 0));
  $('pToggle').textContent = t.since ? '일시정지' : '계속';
  $('pClock').textContent = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

function repaint() { if (!st) return; if (role === 'audience') paintAudience(); else paintPresenter(); }
const go = (i) => api.go(i);
const next = () => { if (st.index >= st.order.length - 1 && role === 'audience') return api.end(); go(st.index + 1); };
const prev = () => go(st.index - 1);

document.addEventListener('keydown', (e) => {
  if (!st) return;
  const k = e.key;
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') { e.preventDefault(); next(); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') { e.preventDefault(); prev(); }
  else if (k === 'Home') go(0);
  else if (k === 'End') go(st.order.length - 1);
  else if (k === 'Escape') api.end();
  else if (k.toLowerCase() === 'b' || k === '.') api.blank(!blank);
  else if (k.toLowerCase() === 'p') api.togglePresenter();
});

(async function boot() {
  st = await api.get();
  if (!st) return window.close();
  ensureImages(st.deck, repaint);
  if (role === 'audience') {
    $('audience').hidden = false;
    const a = $('audience');
    a.addEventListener('click', (e) => { if (e.button === 0) next(); });
    a.addEventListener('contextmenu', (e) => { e.preventDefault(); prev(); });
    let idle = 0;
    a.addEventListener('mousemove', () => { a.classList.add('show-cursor'); clearTimeout(idle); idle = setTimeout(() => a.classList.remove('show-cursor'), 1800); });
    setTimeout(() => $('aHint').classList.add('gone'), 4000);
    window.addEventListener('resize', repaint);
  } else {
    $('presenter').hidden = false;
    $('pNext').onclick = next; $('pPrev').onclick = prev;
    $('pEnd').onclick = () => api.end();
    $('pBlank').onclick = () => api.blank(!blank);
    $('pToggle').onclick = () => api.timer('toggle'); $('pReset').onclick = () => api.timer('reset');
    $('pBigger').onclick = () => { notesSize = Math.min(64, notesSize + 4); repaint(); };
    $('pSmaller').onclick = () => { notesSize = Math.max(14, notesSize - 4); repaint(); };
    setInterval(tick, 250); tick();
  }
  repaint();
  api.onIndex((i) => { st.index = i; repaint(); });
  api.onBlank((b) => { blank = b; repaint(); });
  api.onTimer((t) => { st.timer = t; tick(); });
  api.onPresenterState(() => {});
})();
