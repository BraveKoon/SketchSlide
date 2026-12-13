import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { DOMParser } from '@xmldom/xmldom';
import { PDFDocument } from 'pdf-lib';
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import * as D from '../src/shared/deck.js';
import * as E from '../src/shared/edit.js';
import { TEMPLATES, CATEGORIES, STARTER_TEMPLATES, slideFromTemplate } from '../src/shared/templates.js';
import { THEMES, FONT_PAIRS, resolveColor } from '../src/shared/themes.js';
import { shapePath, SHAPES } from '../src/shared/shapes.js';
import { buildPptx } from '../src/shared/pptx.js';
import { buildPdf, PAGE_W, PAGE_H } from '../src/shared/pdf.js';
import { safeName, slideImageName, zipFiles } from '../src/shared/files.js';
import { base64ToBytes, bytesToBase64, imageSize } from '../src/shared/bytes.js';

globalThis.Path2D = Path2D;
const { renderSlide, wrapParagraph } = await import('../src/renderer/render.js');

function png(w, h, color = '#4488cc') {
  const c = createCanvas(w, h); const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 4, h / 4, w / 4, h / 4);
  return new Uint8Array(c.toBuffer('image/png'));
}
const fullDeck = () => {
  let deck = D.createDeck({ title: '테스트 & <발표>', slides: TEMPLATES.map((t) => t.make()) });
  const p = png(400, 300);
  const r = E.addAsset(deck, { mime: 'image/png', data: bytesToBase64(p), width: 400, height: 300 });
  deck = r.deck;
  deck.slides.forEach((s) => s.elements.forEach((e) => { if (e.type === 'image') e.assetId = r.id; }));
  return deck;
};

// ── data format ──────────────────────────────────────────────────────────────
test('templates: 10+ free templates covering all five categories, all valid', () => {
  assert.ok(TEMPLATES.length >= 10, `only ${TEMPLATES.length}`);
  for (const c of CATEGORIES) assert.ok(TEMPLATES.some((t) => t.category === c.id), `no template for ${c.id}`);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length, 'duplicate template ids');
  for (const t of TEMPLATES) {
    const s = t.make();
    assert.ok(s.elements.length > 0, t.id);
    for (const e of s.elements) {
      assert.ok(e.w > 0 && e.h > 0, `${t.id}: empty box`);
      assert.ok(e.x >= -300 && e.y >= -300 && e.x < D.SLIDE_W && e.y < D.SLIDE_H, `${t.id}: element off the slide`);
    }
    // fresh ids every time
    const ids = new Set([...s.elements.map((e) => e.id), ...t.make().elements.map((e) => e.id)]);
    assert.equal(ids.size, s.elements.length * 2, `${t.id}: ids reused`);
  }
  for (const id of STARTER_TEMPLATES) assert.ok(slideFromTemplate(id));
  assert.throws(() => slideFromTemplate('nope'));
});

test('deck: JSON round trip keeps everything; bad files are rejected with a friendly message', () => {
  const deck = fullDeck();
  deck.slides[1].hidden = true; deck.slides[2].notes = '노트';
  const back = D.loadDeck(D.saveDeckJson(deck));
  assert.equal(back.slides.length, deck.slides.length);
  assert.equal(back.slides[1].hidden, true);
  assert.equal(back.slides[2].notes, '노트');
  assert.deepEqual(back.theme, deck.theme);
  assert.deepEqual(Object.keys(back.assets), Object.keys(deck.assets));
  assert.throws(() => D.loadDeck('{not json'), /SketchSlide 파일이 아니에요/);
  assert.throws(() => D.loadDeck({ format: 'other' }), /SketchSlide 파일이 아니에요/);
  assert.throws(() => D.loadDeck({ format: 'sketchslide', version: 99 }), /업데이트/);
});

test('deck: loadDeck sanitizes broken input instead of crashing', () => {
  const d = D.loadDeck({ format: 'sketchslide', version: 1, slides: [{ elements: [{ type: 'text', x: 'a', w: -5, size: 9999, color: 'javascript:' }, { type: 'bogus' }, null, { type: 'table', rows: [] }] }, null] });
  assert.equal(d.slides.length, 2);
  const [t] = d.slides[0].elements;
  assert.equal(d.slides[0].elements.length, 1);
  assert.equal(t.x, 0); assert.ok(t.w >= 1); assert.ok(t.size <= 400); assert.equal(t.color, 'text');
});

test('themes: every theme is a complete palette; tokens resolve', () => {
  assert.ok(THEMES.length >= 6);
  for (const t of THEMES) for (const k of ['bg', 'surface', 'text', 'sub', 'accent', 'accent2', 'line']) assert.match(t.colors[k], /^#[0-9A-F]{6}$/i, `${t.id}.${k}`);
  assert.equal(THEMES[0].colors.bg, '#F4F1EA'); // SketchScan tokens
  assert.equal(THEMES[0].colors.surface, '#FFFFFF');
  assert.equal(THEMES[0].colors.accent, '#D97757');
  assert.equal(resolveColor({ colors: THEMES[1].colors }, 'accent'), '#2D7FB8');
  assert.equal(resolveColor(null, '#abcdef'), '#abcdef');
  assert.equal(resolveColor(null, 'white'), '#FFFFFF');
  assert.equal(resolveColor(null, null), null);
});

test('shapes: every shape yields a closed-or-line SVG path', () => {
  for (const s of SHAPES) assert.match(shapePath(s.id, 200, 100), /^M[\d.\- ]+[A-Za-z]/, s.id);
  assert.match(shapePath('round', 100, 100, 999), /^M50 0/); // radius is clamped
});

// ── editing ──────────────────────────────────────────────────────────────────
test('edit: add / duplicate / move / hide / delete slides', () => {
  let d = D.createDeck({ slides: [D.makeSlide(), D.makeSlide(), D.makeSlide()] });
  const ids = d.slides.map((s) => s.id);
  d = E.duplicateSlide(d, 0);
  assert.equal(d.slides.length, 4);
  assert.equal(d.slides[1].id !== ids[0], true);
  d = E.moveSlide(d, 3, 0);
  assert.equal(d.slides[0].id, ids[2]);
  d = E.toggleHidden(d, 0);
  assert.equal(D.visibleSlides(d).length, 3);
  d = E.addSlide(d, D.makeSlide(), 1);
  assert.equal(d.slides.length, 5);
  assert.equal(E.moveSlide(d, 0, 99).slides[4].id, d.slides[0].id); // clamped
  for (let i = 0; i < 6; i++) d = E.deleteSlide(d, 0);
  assert.equal(d.slides.length, 1, 'a deck is never empty');
});

test('edit: duplicated slides do not share elements or table rows', () => {
  let d = D.createDeck({ slides: [D.makeSlide({ elements: [D.makeTable()] })] });
  d = E.duplicateSlide(d, 0);
  const [a, b] = d.slides.map((s) => s.elements[0]);
  assert.notEqual(a.id, b.id);
  d = E.setCell(d, 1, b.id, 0, 0, '바뀜');
  assert.equal(d.slides[0].elements[0].rows[0][0], '항목');
  assert.equal(d.slides[1].elements[0].rows[0][0], '바뀜');
});

test('edit: elements — add, update, reorder, duplicate, remove (and unused photos are dropped)', () => {
  let d = D.createDeck({ slides: [D.makeSlide()] });
  const a = D.makeText({ text: 'A' }), b = D.makeShape();
  d = E.addElement(E.addElement(d, 0, a), 0, b);
  d = E.updateElement(d, 0, a.id, { text: 'A2', bold: true });
  assert.equal(d.slides[0].elements[0].text, 'A2');
  d = E.reorderElement(d, 0, a.id, 'front');
  assert.equal(d.slides[0].elements[1].id, a.id);
  d = E.reorderElement(d, 0, a.id, 'backward');
  assert.equal(d.slides[0].elements[0].id, a.id);
  const dup = E.duplicateElement(d, 0, a.id);
  assert.equal(dup.deck.slides[0].elements.length, 3);
  assert.notEqual(dup.id, a.id);
  const asset = E.addAsset(d, { mime: 'image/png', data: 'AAAA', width: 1, height: 1 });
  d = E.addElement(asset.deck, 0, D.makeImage({ assetId: asset.id }));
  assert.ok(d.assets[asset.id]);
  d = E.removeElement(d, 0, d.slides[0].elements.at(-1).id);
  assert.equal(Object.keys(d.assets).length, 0);
});

test('edit: tables grow and shrink but never below 1×1', () => {
  let d = D.createDeck({ slides: [D.makeSlide({ elements: [D.makeTable({ rows: [['a', 'b'], ['c', 'd']] })] })] });
  const id = d.slides[0].elements[0].id;
  d = E.resizeTable(E.resizeTable(d, 0, id, 'addRow'), 0, id, 'addCol');
  assert.deepEqual(d.slides[0].elements[0].rows, [['a', 'b', ''], ['c', 'd', ''], ['', '', '']]);
  for (let i = 0; i < 9; i++) d = E.resizeTable(E.resizeTable(d, 0, id, 'removeRow'), 0, id, 'removeCol');
  assert.deepEqual(d.slides[0].elements[0].rows, [['a']]);
});

test('edit: one click changes the theme colors and fonts of every slide', () => {
  let d = fullDeck();
  const before = d.slides.map((s) => s.elements.map((e) => e.color ?? e.fill));
  d = E.applyTheme(d, 'night');
  assert.equal(d.theme.colors.bg, THEMES.find((t) => t.id === 'night').colors.bg);
  assert.deepEqual(d.slides.map((s) => s.elements.map((e) => e.color ?? e.fill)), before, 'elements keep their tokens');
  d = E.applyFontPair(d, 'classic');
  assert.deepEqual(d.theme.fonts, { heading: 'myeongjo', body: 'myeongjo' });
  assert.equal(E.currentFontPairId(d), 'classic');
  assert.equal(E.applyTheme(d, 'unknown'), d);
  assert.ok(FONT_PAIRS.length >= 4);
});

test('history: undo / redo, merged typing, redo cleared by a new edit', () => {
  const d0 = D.createDeck({ slides: [D.makeSlide()] });
  let h = E.createHistory(d0);
  h = E.commit(h, E.setTitle(d0, 'a'));
  h = E.commit(h, E.setTitle(h.present, 'ab'), 'title');
  h = E.commit(h, E.setTitle(h.present, 'abc'), 'title'); // merged with the previous
  assert.equal(h.past.length, 2);
  h = E.undo(h);
  assert.equal(h.present.title, 'a');
  assert.ok(E.canRedo(h));
  h = E.redo(h);
  assert.equal(h.present.title, 'abc');
  h = E.undo(E.undo(E.undo(h)));
  assert.equal(h.present, d0);
  assert.equal(E.canUndo(h), false);
  assert.equal(E.undo(h), h);
  h = E.commit(h, E.setTitle(d0, 'new'));
  assert.equal(E.canRedo(h), false);
  let big = E.createHistory(d0, 3);
  for (let i = 0; i < 10; i++) big = E.commit(big, E.setTitle(big.present, String(i)));
  assert.equal(big.past.length, 3);
});

test('guides: moving snaps to slide center/edges and to other elements, and reports guide lines', () => {
  const r = E.computeSnap({ x: 556, y: 100, w: 160, h: 80 }, []);
  assert.equal(r.dx, 4); // center 636 → 640
  assert.ok(r.guides.some((g) => g.axis === 'x' && g.pos === 640));
  assert.equal(E.computeSnap({ x: 300, y: 100, w: 100, h: 100 }, []).dx, 0, 'far from everything: no snap');
  const o = { x: 100, y: 400, w: 200, h: 100 };
  const s = E.computeSnap({ x: 103, y: 395, w: 80, h: 60 }, [o]);
  assert.equal(s.dx, -3); assert.equal(s.dy, 5); // left edge to left edge, bottom to top… nearest wins
  assert.ok(s.guides.length >= 2);
  assert.equal(E.computeSnap({ x: 1, y: 1, w: 50, h: 50 }, [], { threshold: 0 }).dx, 0);
});

test('resize: handles, minimum size and aspect ratio', () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  assert.deepEqual(E.resizeRect(r, 'se', 50, 20), { x: 100, y: 100, w: 250, h: 120 });
  assert.deepEqual(E.resizeRect(r, 'nw', 20, 10), { x: 120, y: 110, w: 180, h: 90 });
  assert.deepEqual(E.resizeRect(r, 'e', -500, 0), { x: 100, y: 100, w: 24, h: 100 });
  const k = E.resizeRect(r, 'se', 100, 0, { keepRatio: true });
  assert.equal(k.w / k.h, 2);
  const nw = E.resizeRect(r, 'nw', -100, 0, { keepRatio: true });
  assert.equal(nw.x + nw.w, 300); assert.equal(nw.y + nw.h, 200);
});

test('align: element to slide', () => {
  const r = { x: 10, y: 10, w: 200, h: 100 };
  assert.equal(E.alignRect(r, 'centerX').x, 540);
  assert.equal(E.alignRect(r, 'middleY').y, 310);
  assert.equal(E.alignRect(r, 'right', 1280, 720, 40).x, 1040);
  assert.equal(E.alignRect(r, 'bottom').y, 620);
});

// ── bytes / files ────────────────────────────────────────────────────────────
test('bytes: base64 round trip + image size sniffing', () => {
  for (const n of [0, 1, 2, 3, 4, 100]) {
    const b = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 255);
    assert.deepEqual(base64ToBytes(bytesToBase64(b)), b);
    assert.equal(bytesToBase64(b), Buffer.from(b).toString('base64'));
  }
  assert.deepEqual(base64ToBytes('data:image/png;base64,AAEC'), Uint8Array.from([0, 1, 2]));
  assert.deepEqual(imageSize(png(37, 21)), { width: 37, height: 21, type: 'png' });
  assert.equal(imageSize(Uint8Array.from([1, 2, 3])), null);
});

test('files: safe names and zip', () => {
  assert.equal(safeName('a/b:c*?.pptx'), 'a b c .pptx');
  assert.equal(safeName('   '), '발표');
  assert.equal(slideImageName('발표', 0, 12), '발표_01.png');
  assert.equal(slideImageName('발표', 99, 120), '발표_100.png');
  const z = unzipSync(zipFiles([{ name: 'a.png', bytes: Uint8Array.of(1, 2) }, { name: 'b.png', bytes: Uint8Array.of(3) }]));
  assert.deepEqual(Object.keys(z), ['a.png', 'b.png']);
});

// ── PPTX ─────────────────────────────────────────────────────────────────────
test('pptx: valid package — well-formed XML, every relationship resolves, every part is typed', () => {
  const deck = fullDeck();
  deck.slides[1].hidden = true;
  deck.slides[0].notes = '첫 장 노트\n둘째 줄 & <특수>';
  const files = unzipSync(buildPptx(deck));
  const names = Object.keys(files);
  assert.equal(names[0], '[Content_Types].xml');
  for (const n of names) if (/\.(xml|rels)$/.test(n)) {
    const errors = [];
    new DOMParser({ errorHandler: { warning: (m) => errors.push(m), error: (m) => errors.push(m), fatalError: (m) => errors.push(m) } }).parseFromString(strFromU8(files[n]), 'text/xml');
    assert.deepEqual(errors, [], `${n} is not well-formed`);
  }
  const ct = strFromU8(files['[Content_Types].xml']);
  for (const n of names) {
    if (n === '[Content_Types].xml' || n.endsWith('.rels') || n.startsWith('ppt/media/')) continue;
    assert.ok(ct.includes(`PartName="/${n}"`), `${n} missing from [Content_Types].xml`);
  }
  for (const n of names.filter((x) => x.endsWith('.rels'))) {
    const base = n.replace(/_rels\/[^/]*\.rels$/, '');
    for (const m of strFromU8(files[n]).matchAll(/Target="([^"]+)"/g)) {
      if (m[1].startsWith('http')) continue;
      const parts = (m[1].startsWith('/') ? m[1].slice(1) : base + m[1]).split('/');
      const out = []; for (const p of parts) { if (p === '..') out.pop(); else out.push(p); }
      assert.ok(files[out.join('/')], `${n} → ${m[1]} does not exist`);
    }
  }
  assert.equal(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length, deck.slides.length);
  assert.match(strFromU8(files['ppt/slides/slide2.xml']), /<p:sld [^>]*show="0"/);
  assert.doesNotMatch(strFromU8(files['ppt/slides/slide1.xml']), /show="0"/);
  const notes = strFromU8(files['ppt/notesSlides/notesSlide1.xml']);
  assert.match(notes, /첫 장 노트/); assert.match(notes, /둘째 줄 &amp; &lt;특수&gt;/);
  assert.equal(names.filter((n) => n.startsWith('ppt/notesSlides/notesSlide') && n.endsWith('.xml')).length, 1);
  assert.match(strFromU8(files['docProps/core.xml']), /테스트 &amp; &lt;발표&gt;/);
  assert.equal(names.filter((n) => n.startsWith('ppt/media/')).length, 1, 'one photo shared by all slides is embedded once');
});

test('pptx: text, table, shape and photo content is exported faithfully', () => {
  let d = D.createDeck({ slides: [D.makeSlide({ bg: 'accent', elements: [
    D.makeText({ text: '안녕하세요\n두 번째 줄', size: 40, bold: true, color: 'accent2', align: 'center' }),
    D.makeShape({ shape: 'ellipse', fill: '#112233' }),
    D.makeTable({ rows: [['a', 'b'], ['c', 'd']] }),
    D.makeImage({ assetId: null }), // empty placeholder is not exported
  ] })] });
  d = E.applyTheme(d, 'ocean');
  const x = strFromU8(unzipSync(buildPptx(d))['ppt/slides/slide1.xml']);
  assert.match(x, /<a:t>안녕하세요<\/a:t>/); assert.match(x, /<a:t>두 번째 줄<\/a:t>/);
  assert.match(x, /sz="3000" b="1"/);                       // 40px = 30pt
  assert.match(x, /algn="ctr"/);
  assert.match(x, new RegExp(`<a:srgbClr val="${THEMES.find((t) => t.id === 'ocean').colors.accent2.slice(1)}"`));
  assert.match(x, /prst="ellipse"/); assert.match(x, /val="112233"/);
  assert.match(x, /<a:tbl>/); assert.equal((x.match(/<a:tc>/g) || []).length, 4);
  assert.doesNotMatch(x, /<p:pic>/);
  assert.match(x, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="2D7FB8"/);
});

test('pptx: photo is cropped to fill (cover) or letterboxed (contain)', () => {
  const base = E.addAsset(D.createDeck({ slides: [D.makeSlide()] }), { mime: 'image/png', data: bytesToBase64(png(400, 100)), width: 400, height: 100 });
  const mk = (fit) => E.addElement(base.deck, 0, D.makeImage({ assetId: base.id, x: 0, y: 0, w: 400, h: 400, fit }));
  const cover = strFromU8(unzipSync(buildPptx(mk('cover')))['ppt/slides/slide1.xml']);
  assert.match(cover, /<a:srcRect l="37500" r="37500"\/>/);
  const contain = strFromU8(unzipSync(buildPptx(mk('contain')))['ppt/slides/slide1.xml']);
  assert.doesNotMatch(contain, /srcRect/);
  assert.match(contain, /<a:ext cx="3810000" cy="952500"\/>/); // 400×100 centered in 400×400
});

test('pptx: empty deck still produces a valid single-slide file', () => {
  const files = unzipSync(buildPptx(D.createDeck()));
  assert.ok(files['ppt/slides/slide1.xml']);
});

// ── PDF ──────────────────────────────────────────────────────────────────────
test('pdf: one 16:9 page per slide image, PNG and JPEG, title set, no extras', async () => {
  const bytes = await buildPdf([{ bytes: png(1920, 1080) }, { bytes: png(1920, 1080, '#d97757') }, { bytes: png(64, 36), type: 'png' }], { title: '내 발표' });
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 3);
  for (const p of doc.getPages()) { assert.equal(p.getWidth(), PAGE_W); assert.equal(p.getHeight(), PAGE_H); }
  assert.equal(PAGE_W / PAGE_H, 16 / 9);
  assert.equal(doc.getTitle(), '내 발표');
  await assert.rejects(() => buildPdf([]), /슬라이드/);
});

// ── renderer (the drawing used for screen, PNG and PDF) ─────────────────────────
test('renderer: every template draws something on the right background, at any scale', async () => {
  const deck = fullDeck();
  const img = await loadImage(Buffer.from(base64ToBytes(Object.values(deck.assets)[0].data)));
  for (const s of deck.slides) {
    const c = createCanvas(640, 360); const g = c.getContext('2d');
    renderSlide(g, s, deck, { scale: 0.5, getImage: () => img });
    const px = g.getImageData(0, 0, 640, 360).data;
    const colors = new Set();
    for (let i = 0; i < px.length; i += 4 * 97) colors.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    assert.ok(colors.size >= 2, 'slide rendered blank');
  }
  // the background follows the theme
  const blank = D.makeSlide();
  const c = createCanvas(32, 18); const g = c.getContext('2d');
  renderSlide(g, blank, E.applyTheme(deck, 'night'), { scale: 0.025 });
  const [r, gg, b] = g.getImageData(5, 5, 1, 1).data;
  assert.deepEqual([r, gg, b], [0x1e, 0x1b, 0x2e]);
});

test('renderer: placeholders show only while editing; exports never contain them', async () => {
  const deck = D.createDeck({ slides: [D.makeSlide({ elements: [D.makeImage({ x: 0, y: 0, w: 1280, h: 720 })] })] });
  const sample = (editing) => { const c = createCanvas(64, 36); const g = c.getContext('2d'); renderSlide(g, deck.slides[0], deck, { scale: 0.05, editing }); return Array.from(g.getImageData(32, 18, 1, 1).data).join(); };
  assert.notEqual(sample(true), sample(false));
});

test('renderer: long Korean text wraps inside the box and very long words are broken', () => {
  const g = createCanvas(10, 10).getContext('2d');
  g.font = '20px sans-serif';
  const lines = wrapParagraph(g, '가나다라 마바사아 자차카타 파하 가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허', 120);
  assert.ok(lines.length >= 3);
  for (const l of lines) assert.ok(g.measureText(l).width <= 121, `"${l}" too wide`);
  assert.deepEqual(wrapParagraph(g, '', 100), ['']);
});

test('renderer: PNG export is a real 1920×1080 PNG', () => {
  const deck = fullDeck();
  const c = createCanvas(1920, 1080); renderSlide(c.getContext('2d'), deck.slides[0], deck, { scale: 1.5 });
  const out = new Uint8Array(c.toBuffer('image/png'));
  assert.deepEqual(imageSize(out), { width: 1920, height: 1080, type: 'png' });
});
