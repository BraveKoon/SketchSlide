import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Recents } from '../src/recents.js';
import { createDeck, saveDeckJson } from '../src/shared/deck.js';

const setup = () => { const dir = mkdtempSync(path.join(tmpdir(), 'recents-')); return { dir, r: new Recents(path.join(dir, 'data')) }; };
const save = (d, extra = {}) => ({ id: d.id, path: null, text: saveDeckJson(d), title: d.title, slides: d.slides.length, dirty: true, ...extra });

test('recents: every unsaved deck is kept, newest first, and opens again', async () => {
  const { dir, r } = setup();
  const decks = ['하나', '둘', '셋'].map((title) => createDeck({ title }));
  for (const d of decks) { await r.autosave(save(d)); await new Promise((f) => setTimeout(f, 3)); }
  await r.autosave(save(decks[0]));
  const list = await new Recents(path.join(dir, 'data')).list(); // as after a restart
  assert.deepEqual(list.map((e) => e.title), ['하나', '셋', '둘']);
  assert.ok(list.every((e) => e.unsaved && !e.missing));
  const o = await r.open(list[2].key);
  assert.equal(JSON.parse(o.text).title, '둘');
  assert.equal(o.path, null);
  await r.remove(list[2].key);
  assert.equal((await r.list()).length, 2);
  await assert.rejects(r.open(list[2].key));
});

test('recents: autosave never writes the user file; unsaved changes come back; saving clears them', async () => {
  const { dir, r } = setup();
  const file = path.join(dir, '발표.sketchslide'), d = createDeck({ title: '발표' });
  await r.autosave(save(d));
  writeFileSync(file, saveDeckJson(d));
  await r.saved({ id: d.id, to: file, title: d.title, slides: 0 });
  let list = await r.list();
  assert.equal(list.length, 1); // the draft entry turned into the file entry
  assert.deepEqual([list[0].path, list[0].unsaved], [file, false]);
  const before = readFileSync(file, 'utf8');
  await r.autosave(save({ ...d, title: '고친 제목' }, { path: file }));
  assert.equal(readFileSync(file, 'utf8'), before);
  let o = await r.openPath(file); // also when opened with the file dialog
  assert.deepEqual([o.unsaved, JSON.parse(o.text).title], [true, '고친 제목']);
  o = await r.revert(file);
  assert.deepEqual([o.unsaved, JSON.parse(o.text).title], [false, '발표']);
  assert.equal((await r.openPath(file)).unsaved, false);
  await r.remove((await r.list())[0].key);
  assert.ok(existsSync(file));
});

test('recents: a file changed elsewhere wins, and the older draft is kept as a copy', async () => {
  const { dir, r } = setup();
  const file = path.join(dir, 'a.sketchslide'), d = createDeck({ title: '원본' });
  writeFileSync(file, saveDeckJson(d));
  await r.autosave(save({ ...d, title: '내 변경' }, { path: file }));
  writeFileSync(file, saveDeckJson({ ...d, title: '다른 곳에서 바뀜' }));
  const later = new Date(Date.now() + 5000); utimesSync(file, later, later);
  assert.equal(JSON.parse((await r.openPath(file)).text).title, '다른 곳에서 바뀜');
  const copy = (await r.list()).find((e) => !e.path);
  assert.equal(copy.title, '내 변경 (저장 안 된 사본)');
  assert.equal(JSON.parse((await r.open(copy.key)).text).title, '내 변경 (저장 안 된 사본)');
});

test('recents: missing files are marked, a damaged list is rebuilt from drafts, the old draft is imported', async () => {
  const { dir, r } = setup();
  const file = path.join(dir, 'gone.sketchslide'), d = createDeck({ title: '사라짐' });
  writeFileSync(file, saveDeckJson(d));
  await r.autosave(save(d, { path: file, dirty: false }));
  rmSync(file);
  assert.equal((await r.list())[0].missing, true);
  await assert.rejects(r.open((await r.list())[0].key), /찾을 수 없어요/);
  await r.autosave(save(createDeck({ title: '살아남음' })));
  writeFileSync(path.join(dir, 'data', 'recent.json'), '{broken');
  assert.deepEqual((await r.list()).map((e) => e.title), ['살아남음']);
  const old = path.join(dir, 'draft.sketchslide');
  writeFileSync(old, saveDeckJson(createDeck({ title: '0.1.0 초안' })));
  await r.migrate(old);
  assert.ok(!existsSync(old));
  assert.ok((await r.list()).some((e) => e.title === '0.1.0 초안' && e.unsaved));
});
