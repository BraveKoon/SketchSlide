// App state: the undo history plus transient UI state (selection, drag preview, inline editing).
import { createHistory, commit, undo as hUndo, redo as hRedo, canUndo, canRedo } from '../shared/edit.js';

export const S = {
  hist: null,
  si: 0,            // selected slide index
  sel: null,        // selected element id
  live: null,       // {id, rect} while dragging/resizing (not yet committed)
  guides: [],       // alignment guide lines while dragging
  editing: null,    // {id, r?, c?} while typing inside an element
  filePath: null,   // where the deck was last saved
  savedMark: null,  // deck object that matches the file on disk
  untouched: null,  // a brand-new deck nobody has changed yet (not worth keeping)
  clipboard: null,
};

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); };
export const notify = () => listeners.forEach((fn) => fn());

export const deck = () => S.hist.present;
export const slide = () => deck().slides[S.si];
export const selected = () => slide()?.elements.find((e) => e.id === S.sel) ?? null;
export const dirty = () => S.savedMark !== deck();
export const history = () => ({ canUndo: canUndo(S.hist), canRedo: canRedo(S.hist) });

const leaving = new Set();
/** Runs just before another deck replaces the current one. */
export const onLeave = (fn) => { leaving.add(fn); };
export function setDeck(d, { filePath = null, saved = false, fresh = false } = {}) {
  if (S.hist) leaving.forEach((fn) => fn());
  S.hist = createHistory(d);
  S.si = 0; S.sel = null; S.live = null; S.guides = []; S.editing = null; S.filePath = filePath;
  S.savedMark = saved ? d : null; S.untouched = fresh ? d : null;
  notify();
}
function fix() {
  const d = deck();
  S.si = Math.max(0, Math.min(d.slides.length - 1, S.si));
  if (S.sel && !slide().elements.some((e) => e.id === S.sel)) { S.sel = null; S.editing = null; }
}
/** Apply an edit (deck → deck). `mergeKey` joins consecutive edits into one undo step. */
export function update(fn, mergeKey = null) {
  const next = fn(deck());
  if (next === deck()) return;
  S.hist = commit(S.hist, next, mergeKey);
  fix(); notify();
}
export function undo() { S.hist = hUndo(S.hist); S.editing = null; fix(); notify(); }
export function redo() { S.hist = hRedo(S.hist); S.editing = null; fix(); notify(); }
export function select(id) { if (S.sel !== id) { S.sel = id; S.editing = null; notify(); } }
export function goto(i) {
  const n = Math.max(0, Math.min(deck().slides.length - 1, i));
  if (n === S.si && S.sel === null) return;
  S.si = n; S.sel = null; S.editing = null; S.live = null; S.guides = []; notify();
}
export const markSaved = (filePath, d = deck()) => { S.savedMark = d; S.untouched = null; if (filePath) S.filePath = filePath; notify(); };

/** The deck as drawn on the stage: includes the in-progress drag and hides text being typed. */
export function viewDeck() {
  const d = deck();
  if (!S.live && !S.editing) return d;
  const slides = d.slides.map((s, i) => (i !== S.si ? s : { ...s, elements: s.elements.map((e) => {
    let el = e;
    if (S.live && el.id === S.live.id) el = { ...el, ...S.live.rect };
    if (S.editing && el.id === S.editing.id) {
      if (el.type === 'text') el = { ...el, text: '' };
      else if (el.type === 'table') el = { ...el, rows: el.rows.map((row, r) => row.map((v, c) => (r === S.editing.r && c === S.editing.c ? '' : v))) };
    }
    return el;
  }) }));
  return { ...d, slides };
}
