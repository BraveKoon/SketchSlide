import type { Asset, Deck } from './deck.js';
import type { HwpBlock } from './hwp.js';
export const MAX_SLIDES: number;
export function deckFromHwp(doc: { blocks: HwpBlock[] }, opts: {
  name?: string; themeId?: string; convertImage: (bytes: Uint8Array, ext: string) => Promise<Asset | null>;
}): Promise<{ deck: Deck; skippedImages: number; truncated: boolean }>;
