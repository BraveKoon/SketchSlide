import { useCallback, useMemo, useState } from 'react';
import { commit, createHistory, redo as hRedo, undo as hUndo, canRedo, canUndo, type History } from './shared/edit';
import type { Deck, Element, Slide } from './shared/deck';

/** Deck + undo history + which slide/element is selected. */
export function useEditor(initial: Deck) {
  const [hist, setHist] = useState<History>(() => createHistory(initial));
  const [si, setSiRaw] = useState(0);
  const [selId, setSelId] = useState<string | null>(null);

  const deck = hist.present;
  const index = Math.max(0, Math.min(si, deck.slides.length - 1));
  const slide: Slide = deck.slides[index];
  const selected: Element | null = useMemo(() => slide.elements.find((e) => e.id === selId) ?? null, [slide, selId]);

  /** Apply an edit; `key` merges consecutive edits (typing, nudging) into one undo step. */
  const update = useCallback((fn: (d: Deck) => Deck, key?: string) => setHist((h) => commit(h, fn(h.present), key ?? null)), []);
  const setIndex = useCallback((i: number) => { setSiRaw(i); setSelId(null); }, []);
  const undo = useCallback(() => setHist((h) => hUndo(h)), []);
  const redo = useCallback(() => setHist((h) => hRedo(h)), []);

  return { deck, slide, index, setIndex, selected, setSelId, update, undo, redo, canUndo: canUndo(hist), canRedo: canRedo(hist) };
}
export type Editor = ReturnType<typeof useEditor>;
