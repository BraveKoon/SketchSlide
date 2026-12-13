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
function writeIndex(list: DeckMeta[]) {
  const f = indexFile();
  f.create({ overwrite: true });
  f.write(JSON.stringify(list));
}

export function listDecks(): DeckMeta[] {
  const list = readIndex().filter((m) => deckFile(m.id).exists);
  return list.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}
export function saveDeck(deck: Deck) {
  const text = saveDeckJson(deck);
  const f = deckFile(deck.id);
  f.create({ overwrite: true });
  f.write(text);
  const meta: DeckMeta = { id: deck.id, title: deck.title, slides: deck.slides.length, updatedAt: new Date().toISOString() };
  writeIndex([meta, ...readIndex().filter((m) => m.id !== deck.id)]);
}
export function openDeck(id: string): Deck { return loadDeck(deckFile(id).textSync()); }
export function removeDeck(id: string) {
  const f = deckFile(id);
  if (f.exists) f.delete();
  writeIndex(readIndex().filter((m) => m.id !== id));
}
