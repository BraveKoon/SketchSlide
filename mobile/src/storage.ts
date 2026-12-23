// Decks live in the app's Documents folder as .sketchslide JSON files (nothing ever leaves the device).
import { Directory, File, Paths } from 'expo-file-system';
import { loadDeck, saveDeckJson, type Deck } from './shared/deck';

export interface DeckMeta { id: string; title: string; slides: number; updatedAt: string }

function dir(): Directory {
  const d = new Directory(Paths.document, 'decks');
  if (!d.exists) d.create({ intermediates: true });
  return d;
}
const deckFile = (id: string) => new File(dir(), `${id}.sketchslide`);
const indexFile = () => new File(dir(), 'index.json');

function readIndex(): DeckMeta[] {
  try {
    const f = indexFile();
    if (!f.exists) return [];
    const list = JSON.parse(f.textSync());
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
/** Written beside the old file and then swapped in, so a full disk or a crash while writing never costs the last good version. */
function replaceFile(f: File, text: string) {
  const tmp = new File(dir(), `${f.name}.tmp`);
  tmp.create({ overwrite: true });
  tmp.writeSync(text);
  tmp.moveSync(f, { overwrite: true });
}
const writeIndex = (list: DeckMeta[]) => replaceFile(indexFile(), JSON.stringify(list));

/** Every deck on this device, most recently edited first. */
export function listDecks(): DeckMeta[] {
  const known = new Map(readIndex().filter((m) => m && typeof m.id === 'string').map((m) => [m.id, m]));
  const list: DeckMeta[] = [];
  for (const f of dir().list()) { // the swap is remove + move: finish one that was cut off in between
    if (!(f instanceof File) || !f.name.endsWith('.sketchslide.tmp')) continue;
    const target = new File(dir(), f.name.slice(0, -'.tmp'.length));
    try { if (!target.exists) { loadDeck(f.textSync()); f.moveSync(target); } } catch { /* half-written: leave it */ }
  }
  for (const f of dir().list()) {
    if (!(f instanceof File) || !f.name.endsWith('.sketchslide')) continue;
    const id = f.name.slice(0, -'.sketchslide'.length);
    const meta = known.get(id);
    if (meta) { list.push(meta); continue; }
    // The index lost this deck (damaged or interrupted): read it from the file so it can still be continued.
    try { const d = loadDeck(f.textSync()); list.push({ id, title: d.title, slides: d.slides.length, updatedAt: new Date(f.lastModified ?? 0).toISOString() }); } catch { /* not a readable deck */ }
  }
  return list.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}
export function saveDeck(deck: Deck) {
  replaceFile(deckFile(deck.id), saveDeckJson(deck));
  const meta: DeckMeta = { id: deck.id, title: deck.title, slides: deck.slides.length, updatedAt: new Date().toISOString() };
  writeIndex([meta, ...listDecks().filter((m) => m.id !== deck.id)]);
}
/** The file name is the identity: a deck always saves back to the file it was opened from. */
export function openDeck(id: string): Deck { return { ...loadDeck(deckFile(id).textSync()), id }; }
export function removeDeck(id: string) {
  const f = deckFile(id);
  if (f.exists) f.delete();
  writeIndex(listDecks().filter((m) => m.id !== id));
}
