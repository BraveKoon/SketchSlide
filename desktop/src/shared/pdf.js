// PDF assembly: each visible slide is rendered to an image by the app (desktop canvas / iOS view capture)
// and placed full-page on a 16:9 page. No watermark, no page limit.
import { PDFDocument } from 'pdf-lib';

/** 1280×720 px at 96 dpi = 960×540 pt */
export const PAGE_W = 960;
export const PAGE_H = 540;

/**
 * @param {{bytes: Uint8Array, type?: 'png'|'jpg'}[]} slides  one image per slide, 16:9
 * @param {{title?: string}} [options]
 */
export async function buildPdf(slides, options = {}) {
  if (!slides.length) throw new Error('내보낼 슬라이드가 없어요.');
  const pdf = await PDFDocument.create();
  pdf.setProducer('SketchSlide');
  pdf.setCreator('SketchSlide');
  if (options.title) pdf.setTitle(options.title);
  for (const s of slides) {
    const img = (s.type || sniff(s.bytes)) === 'jpg' ? await pdf.embedJpg(s.bytes) : await pdf.embedPng(s.bytes);
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    page.drawImage(img, { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
  }
  return pdf.save();
}

function sniff(bytes) { return bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : 'png'; }
