import { useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import type { File } from 'expo-file-system';
import { visibleSlides, type Deck } from './shared/deck';
import { exportDeckFile, exportPdf, exportPngToPhotos, exportPngZip, exportPptx, shareFile, type RenderPng } from './exporter';
import type { ExportHostHandle } from './components/ExportHost';
import type { ExportKind, ExportState } from './components/Sheets';

/** Export with progress and sharing. Render <ExportHost ref={host} deck={deck} /> on the same screen. */
export function useExporter() {
  const [state, setState] = useState<ExportState>({ phase: 'idle' });
  const host = useRef<ExportHostHandle>(null);
  const result = useRef<{ file: File; mime: string; uti: string; title: string } | null>(null);

  const run = async (deck: Deck, kind: ExportKind) => {
    const total = visibleSlides(deck).length;
    const start = (label: string) => { setState({ phase: 'working', label, done: 0, total }); return (done: number, all: number) => setState({ phase: 'working', label, done, total: all }); };
    const renderPng: RenderPng = (s) => host.current!.renderPng(s);
    result.current = null;
    try {
      let msg = '';
      if (kind === 'pptx') {
        setState({ phase: 'working', label: 'PowerPoint 파일을 만들고 있어요…', done: 0, total: 0 });
        result.current = { file: await exportPptx(deck), mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', uti: 'org.openxmlformats.presentationml.presentation', title: 'PowerPoint 저장·공유' };
        msg = 'PowerPoint 파일이 만들어졌어요';
      } else if (kind === 'pdf') {
        result.current = { file: await exportPdf(deck, renderPng, start('PDF를 만들고 있어요…')), mime: 'application/pdf', uti: 'com.adobe.pdf', title: 'PDF 저장·공유' };
        msg = 'PDF가 만들어졌어요';
      } else if (kind === 'zip') {
        result.current = { file: await exportPngZip(deck, renderPng, start('이미지를 만들고 있어요…')), mime: 'application/zip', uti: 'public.zip-archive', title: 'PNG 묶음 공유' };
        msg = 'PNG 묶음이 만들어졌어요';
      } else if (kind === 'photos') {
        msg = `사진 앨범에 ${await exportPngToPhotos(deck, renderPng, start('사진 앨범에 저장하고 있어요…'))}장을 저장했어요`;
      } else {
        result.current = deckFileShare(deck);
        msg = 'SketchSlide 파일이 만들어졌어요';
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setState({ phase: 'done', message: msg, canShare: !!result.current });
    } catch (e) {
      setState({ phase: 'error', message: `내보내는 중 문제가 생겼어요. ${e instanceof Error ? e.message : ''}` });
    }
  };
  const share = () => { const s = result.current; if (s) shareFile(s.file, s.mime, s.uti, s.title).catch(() => {}); };
  return { state, host, run, share, reset: () => setState({ phase: 'idle' }) };
}

const deckFileShare = (deck: Deck) => ({ file: exportDeckFile(deck), mime: 'application/json', uti: 'public.json', title: 'SketchSlide 파일 저장·공유' });
export async function shareDeck(deck: Deck) { const s = deckFileShare(deck); await shareFile(s.file, s.mime, s.uti, s.title); }
