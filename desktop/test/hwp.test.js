// The fixtures are real documents saved by Hancom Office. Each contains its own plain-text preview (PrvText),
// written by Hancom, which is what the extracted text is compared with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { readHwp, detectHwp } from '../src/shared/hwp.js';
import { deckFromHwp, MAX_SLIDES } from '../src/shared/hwpdeck.js';
import { loadDeck, saveDeckJson } from '../src/shared/deck.js';
import { buildPptx } from '../src/shared/pptx.js';
const { layoutText } = await import('../src/renderer/render.js');

const file = (n) => new Uint8Array(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
const allText = (blocks) => blocks.map((b) => (b.type === 'p' ? b.text : b.type === 'table' ? b.rows.flat().join(' ') : '')).join(' ');
const squash = (s) => s.replace(/[\s<>]+/g, '');
const fakeImage = async () => ({ mime: 'image/png', data: 'AAAA', width: 400, height: 300 });
const P = (text, o = {}) => ({ type: 'p', text, size: 10, bold: false, level: null, ...o });
const deckText = (deck) => squash(deck.slides.flatMap((s) => s.elements).map((e) => (e.type === 'text' ? e.text : e.type === 'table' ? e.rows.flat().join('') : '')).join(''));

test('hwp: tables, paragraphs and pictures of real HWP 5 files', () => {
  assert.deepEqual(readHwp(file('table.hwp')).blocks, [{ type: 'table', rows: [['ABC\n123', 'DEF', 'GHI'], ['LMN', 'OPQ', 'STR'], ['UVM', '123', '456']] }]);
  const src = readHwp(file('source.hwp'));
  assert.equal(src.format, 'hwp');
  assert.deepEqual(src.blocks.map((b) => b.type), ['p', 'p', 'table']);
  assert.equal(src.blocks[1].text, '이것은 원본 HWP 파일의 내용입니다.');
  assert.equal(src.blocks[1].size, 10);
  const pics = readHwp(file('images.hwp')).blocks.filter((b) => b.type === 'image');
  assert.deepEqual(pics.map((p) => p.ext), ['png', 'gif']);
  assert.deepEqual([...pics[0].bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal(Buffer.from(pics[1].bytes.subarray(0, 3)).toString(), 'GIF');
});

test('hwpx: text matches the preview Hancom stored in the file; merged cells and pictures', () => {
  for (const name of ['table.hwpx', 'textbox.hwpx']) {
    const words = strFromU8(unzipSync(file(name))['Preview/PrvText.txt']).split(/[\s<>]+/).filter(Boolean);
    const got = squash(allText(readHwp(file(name)).blocks));
    assert.ok(words.length > 3);
    for (const w of words) assert.ok(got.includes(w), `${name}: ${w}`);
  }
  assert.deepEqual(readHwp(file('table.hwpx')).blocks[0].rows, [['1', '', '2'], ['', '', '3'], ['5', '4', '']]);
  const pic = readHwp(file('picture.hwpx')).blocks.find((b) => b.type === 'image');
  assert.equal(pic.ext, 'jpg');
  assert.deepEqual([...pic.bytes.subarray(0, 2)], [0xff, 0xd8]);
});

test('hwp: locked, old and broken files give a clear Korean message', () => {
  const withFlag = (flag) => { const b = file('source.hwp'); const at = Buffer.from(b).indexOf('HWP Document File'); b[at + 36] |= flag; return b; };
  assert.throws(() => readHwp(withFlag(2)), /암호/);
  assert.throws(() => readHwp(withFlag(4)), /배포용/);
  assert.throws(() => readHwp(strToU8('HWP Document File V3.00 \x1a\x01\x02\x03\x04\x05 and more')), /한글 97/);
  assert.throws(() => readHwp(strToU8('이것은 그냥 글자 파일입니다. 한글 문서가 아니에요.')), /한글 파일/);
  assert.throws(() => readHwp(zipSync({ 'word/document.xml': strToU8('<a/>') })), /한글 파일/);
  const z = unzipSync(file('table.hwpx'));
  z['META-INF/manifest.xml'] = strToU8('<odf:manifest xmlns:odf="x"><odf:file-entry><odf:encryption-data/></odf:file-entry></odf:manifest>');
  assert.throws(() => readHwp(zipSync(z)), /암호/);
  for (const n of ['source.hwp', 'images.hwp', 'table.hwpx']) { // damaged files must end, with a message or partial content
    const whole = file(n);
    for (let i = 1; i < 40; i++) {
      const bad = whole.slice(0, i % 2 ? Math.floor((whole.length * i) / 40) : whole.length);
      for (let k = 512 + i; k < bad.length; k += 97 * i) bad[k] ^= 0xff;
      try { readHwp(bad); } catch (e) { assert.match(e.message, /[가-힣]/); }
    }
  }
  assert.equal(detectHwp(new Uint8Array(3)), null);
});

test('hwp → deck: a cover, one slide per heading, tables and pictures on their own slides', async () => {
  const doc = { blocks: [
    P('2026년 사업 계획', { size: 20, bold: true }), P('Ⅰ. 추진 배경', { size: 15 }), P('시장이 커지고 있다'), P('고객 요구가 늘었다'),
    P('Ⅱ. 예산', { size: 15 }), { type: 'table', rows: [['항목', '금액'], ['인건비', '100'], ['장비', '50']] },
    P('Ⅲ. 현장', { size: 15 }), { type: 'image', bytes: new Uint8Array(4), ext: 'jpg' }, { type: 'image', bytes: new Uint8Array(4), ext: 'wmf' },
  ] };
  const { deck, skippedImages, truncated } = await deckFromHwp(doc, { name: '계획.hwpx', convertImage: async (_b, ext) => (ext === 'wmf' ? null : fakeImage()) });
  assert.equal(deck.title, '계획');
  assert.equal(skippedImages, 1);
  assert.equal(truncated, false);
  const titles = deck.slides.map((s) => s.elements.find((e) => e.type === 'text').text);
  assert.deepEqual(titles, ['2026년 사업 계획', 'Ⅰ. 추진 배경', 'Ⅱ. 예산', 'Ⅲ. 현장']);
  const body = deck.slides[1].elements.at(-1);
  assert.equal(body.text, '시장이 커지고 있다\n고객 요구가 늘었다');
  assert.equal(body.bullet, true);
  assert.equal(deck.slides[2].elements.at(-1).type, 'table');
  assert.ok(deck.assets[deck.slides[3].elements.at(-1).assetId]);
  assert.deepEqual(loadDeck(saveDeckJson(deck)).slides, deck.slides); // valid SketchSlide file
  assert.ok(buildPptx(deck).length > 1000);
});

test('hwp → deck: long content continues on more slides, nothing is lost and nothing overflows', async () => {
  const sentence = '가나다라 마바사아 자차카타 파하 ABC 123 문장이 계속 이어집니다. ';
  const blocks = [P('긴 문서', { size: 20 }), P('□ 개요'), ...Array.from({ length: 30 }, (_, i) => P(`○ ${i}번째 항목 ${sentence.repeat(1 + (i % 4))}`)), P(sentence.repeat(60)),
    { type: 'table', rows: [['번호', '설명', '비고'], ...Array.from({ length: 40 }, (_, i) => [String(i), sentence.repeat(i % 3), ''])] },
    { type: 'table', rows: [['성취기준', '평가 요소'], ['[12화학Ⅱ02-03] 가역 반응에서 동적 평형을 이해하고 ' + '이상기체방정식을 활용하여 분자량을 구한다 '.repeat(6), '· ABC 관찰']] },
    { type: 'table', rows: [['이름', '설명'], ['가', sentence.repeat(80)]] }];
  const { deck } = await deckFromHwp({ blocks }, { name: 'x.hwp', convertImage: fakeImage });
  const got = deckText(deck);
  for (const b of blocks) for (const t of b.type === 'p' ? [b.text] : b.rows.flat()) for (const w of t.split(/\s+/).filter(Boolean)) assert.ok(got.includes(w), w);
  assert.ok((got.match(/이어집니다/g) || []).length >= (squash(allText(blocks)).match(/이어집니다/g) || []).length);
  // Fixed widths of a typical Korean font: the machines running this test may have no Hangul font, or different ones.
  const ctx = { font: '', measureText(t) { const px = Number(/([\d.]+)px/.exec(this.font)[1]); return { width: px * [...t].reduce((n, c) => n + (/[가-힣□○]/.test(c) ? 1 : /[A-Z]/.test(c) ? 0.74 : 0.57), 0) }; } };
  for (const s of deck.slides) for (const e of s.elements) {
    assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= 1280 && e.y + e.h <= 720);
    if (e.type === 'text') assert.ok(layoutText(ctx, e, deck.theme, 1).lines.length * e.size * e.lineHeight <= e.h + 1, e.text.slice(0, 40));
    if (e.type === 'table') for (const r of e.rows) for (const c of r) {
      const lines = layoutText(ctx, { ...e, text: c, font: 'body', w: e.w / e.rows[0].length - 24, bullet: false }, deck.theme, 1).lines.length;
      assert.ok(lines * e.size * 1.25 <= e.h / e.rows.length + 1, `${e.size}: ${c.slice(0, 30)}`);
    }
  }
});

test('hwp → deck: very long documents stop at a limit and say so; empty ones are refused', async () => {
  const r = await deckFromHwp({ blocks: Array.from({ length: 9000 }, (_, i) => P(`문단 ${i}`)) }, { name: 'a.hwp', convertImage: fakeImage });
  assert.equal(r.deck.slides.length, MAX_SLIDES);
  assert.equal(r.truncated, true);
  await assert.rejects(deckFromHwp({ blocks: [] }, { name: 'a.hwp', convertImage: fakeImage }), /가져올/);
});
