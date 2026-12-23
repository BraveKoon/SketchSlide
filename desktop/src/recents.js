// Every deck the user worked on, so any of them can be continued later (all on this computer).
//   recent.json        [{ key, path|null, title, slides, updatedAt }]  newest first
//   drafts/<key>.sketchslide  a deck with changes that are not in its file yet (or that has no file)
// Autosave never touches the user's own files; it only writes drafts here.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const MAX_SAVED = 200; // entries without unsaved work beyond this are forgotten; drafts never are
const mtime = async (p) => { try { return (await stat(p)).mtimeMs; } catch { return null; } };

export class Recents {
  constructor(dir) { this.dir = dir; this.drafts = path.join(dir, 'drafts'); this.queue = Promise.resolve(); }

  static key(id, filePath) { return createHash('sha256').update(filePath ? `file:${filePath}` : `deck:${id}`).digest('hex').slice(0, 24); }
  draftPath(key) { return path.join(this.drafts, `${key}.sketchslide`); }

  /** One change at a time, in the order they were asked for. */
  run(fn) { const p = this.queue.then(fn); this.queue = p.catch(() => {}); return p; }
  idle() { return this.queue; }

  async read() {
    let list = null;
    try { list = JSON.parse(await readFile(path.join(this.dir, 'recent.json'), 'utf8')); } catch { /* first start, or damaged */ }
    list = Array.isArray(list) ? list.filter((e) => e && typeof e.key === 'string' && /^[0-9a-f]{24}$/.test(e.key)) : [];
    // A draft that lost its entry is still someone's work: list it again.
    let names = [];
    try { names = await readdir(this.drafts); } catch { /* none yet */ }
    for (const n of names) {
      const key = n.replace(/\.sketchslide$/, '');
      if (!/^[0-9a-f]{24}$/.test(key) || list.some((e) => e.key === key)) continue;
      try { const d = JSON.parse(await readFile(this.draftPath(key), 'utf8')); list.push({ key, path: null, title: String(d.title || '제목 없는 발표'), slides: d.slides?.length ?? 0, updatedAt: d.updatedAt || new Date().toISOString() }); } catch { /* unreadable */ }
    }
    return list;
  }
  async write(list) { await this.replace(path.join(this.dir, 'recent.json'), JSON.stringify(list)); }
  async replace(file, text) { // write beside, then swap in, so a crash never leaves half a file
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, text, 'utf8');
    await rename(`${file}.tmp`, file);
  }
  async put(entry) {
    const rest = (await this.read()).filter((e) => e.key !== entry.key);
    const list = [{ ...entry, updatedAt: new Date().toISOString() }, ...rest].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const keep = [];
    for (const [i, e] of list.entries()) if (i < MAX_SAVED || (await mtime(this.draftPath(e.key))) !== null) keep.push(e);
    await this.write(keep);
  }

  list() {
    return this.run(async () => Promise.all((await this.read()).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map(async (e) => {
      const unsaved = (await mtime(this.draftPath(e.key))) !== null;
      return { ...e, unsaved, missing: !unsaved && (!e.path || (await mtime(e.path)) === null) };
    })));
  }

  /** Called shortly after every change. `dirty` = differs from the file on disk. */
  autosave({ id, path: p = null, text, title, slides, dirty }) {
    return this.run(async () => {
      const key = Recents.key(id, p);
      if (dirty) await this.replace(this.draftPath(key), text); else await rm(this.draftPath(key), { force: true });
      await this.put({ key, path: p, title, slides });
    });
  }

  /** After a real save: the work now lives in the file, so its drafts can go. */
  saved({ id, from = null, to, title, slides }) {
    return this.run(async () => {
      const old = Recents.key(id, from), key = Recents.key(id, to);
      await rm(this.draftPath(old), { force: true });
      await rm(this.draftPath(key), { force: true });
      if (!from) await this.write((await this.read()).filter((e) => e.key !== old));
      await this.put({ key, path: to, title, slides });
    });
  }

  /** Opens a file, continuing from its unsaved changes if there are any. */
  openPath(p) { return this.run(() => this.load({ key: Recents.key('', p), path: p })); }
  open(key) {
    return this.run(async () => {
      const e = (await this.read()).find((x) => x.key === key);
      if (!e) throw new Error('목록에서 찾을 수 없어요.');
      return this.load(e);
    });
  }
  async load(e) {
    const draft = this.draftPath(e.key), draftTime = await mtime(draft), fileTime = e.path ? await mtime(e.path) : null;
    if (draftTime !== null && fileTime !== null && fileTime > draftTime) {
      // The file was changed elsewhere after our draft. Open the file, and keep the draft as a separate deck.
      const d = JSON.parse(await readFile(draft, 'utf8'));
      const copy = { ...d, id: `${d.id}-copy${Date.now().toString(36)}`, title: `${d.title} (저장 안 된 사본)` };
      const key = Recents.key(copy.id, null);
      await this.replace(this.draftPath(key), JSON.stringify(copy));
      await rm(draft, { force: true });
      await this.put({ key, path: null, title: copy.title, slides: copy.slides?.length ?? 0 });
    } else if (draftTime !== null) return { path: e.path, text: await readFile(draft, 'utf8'), unsaved: true };
    if (fileTime === null) throw new Error('파일을 찾을 수 없어요. 옮겼거나 지운 것 같아요.');
    return { path: e.path, text: await readFile(e.path, 'utf8'), unsaved: false };
  }
  /** Drops the unsaved changes of a file and returns the file as saved. */
  revert(p) {
    return this.run(async () => {
      const text = await readFile(p, 'utf8');
      await rm(this.draftPath(Recents.key('', p)), { force: true });
      return { path: p, text, unsaved: false };
    });
  }

  /** Removes an entry (and its draft). The user's own file is never deleted. */
  remove(key) {
    return this.run(async () => {
      if (!/^[0-9a-f]{24}$/.test(key)) return;
      await rm(this.draftPath(key), { force: true });
      await this.write((await this.read()).filter((e) => e.key !== key));
    });
  }

  /** The single draft kept by version 0.1.0 becomes the first entry. */
  migrate(oldFile) {
    return this.run(async () => {
      let d;
      try { d = JSON.parse(await readFile(oldFile, 'utf8')); } catch { return; }
      if (d?.format === 'sketchslide') {
        const key = Recents.key(d.id, null);
        await this.replace(this.draftPath(key), JSON.stringify(d));
        await this.put({ key, path: null, title: String(d.title || '제목 없는 발표'), slides: d.slides?.length ?? 0 });
      }
      await rm(oldFile, { force: true });
    });
  }
}
