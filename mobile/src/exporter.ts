import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Asset as MediaAsset, requestPermissionsAsync } from 'expo-media-library';
import { saveDeckJson, visibleSlides, type Deck } from './shared/deck';
import { buildPptx } from './shared/pptx';
import { buildPdf } from './shared/pdf';
import { fileName, slideImageName, zipFiles } from './shared/files';

export type Progress = (done: number, total: number) => void;
export type RenderPng = (slide: import('./shared/deck').Slide) => Promise<Uint8Array>;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function writeCache(name: string, bytes: Uint8Array | string): File {
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  f.writeSync(bytes as never); // finished before the share sheet opens
  return f;
}

export async function shareFile(file: File, mimeType: string, uti: string, dialogTitle: string) {
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType, UTI: uti, dialogTitle });
}

export async function exportPptx(deck: Deck): Promise<File> {
  await tick();
  return writeCache(fileName(deck.title, 'pptx'), buildPptx(deck));
}

async function renderAll(deck: Deck, renderPng: RenderPng, onProgress: Progress) {
  const slides = visibleSlides(deck);
  if (!slides.length) throw new Error('모든 슬라이드가 숨겨져 있어요.');
  const out: Uint8Array[] = [];
  for (let i = 0; i < slides.length; i++) {
    onProgress(i, slides.length);
    await tick();
    out.push(await renderPng(slides[i]));
  }
  onProgress(slides.length, slides.length);
  return out;
}

export async function exportPdf(deck: Deck, renderPng: RenderPng, onProgress: Progress): Promise<File> {
  const images = await renderAll(deck, renderPng, onProgress);
  const bytes = await buildPdf(images.map((b) => ({ bytes: b, type: 'png' as const })), { title: deck.title });
  return writeCache(fileName(deck.title, 'pdf'), bytes);
}

export async function exportPngZip(deck: Deck, renderPng: RenderPng, onProgress: Progress): Promise<File> {
  const images = await renderAll(deck, renderPng, onProgress);
  const zip = zipFiles(images.map((bytes, i) => ({ name: slideImageName(deck.title, i, images.length), bytes })));
  return writeCache(fileName(deck.title, 'zip'), zip);
}

/** Saves every visible slide as a PNG into the Photos app. Returns how many were saved. */
export async function exportPngToPhotos(deck: Deck, renderPng: RenderPng, onProgress: Progress): Promise<number> {
  const perm = await requestPermissionsAsync(true);
  if (!perm.granted) throw new Error('사진 앨범에 저장하려면 설정에서 “사진 추가” 권한을 허용해 주세요.');
  const images = await renderAll(deck, renderPng, onProgress);
  for (let i = 0; i < images.length; i++) {
    const f = writeCache(slideImageName(deck.title, i, images.length), images[i]);
    await MediaAsset.create(f.uri);
  }
  return images.length;
}

export function exportDeckFile(deck: Deck): File {
  return writeCache(fileName(deck.title, 'sketchslide'), saveDeckJson(deck));
}
