export const PAGE_W: number;
export const PAGE_H: number;
export function buildPdf(slides: { bytes: Uint8Array; type?: 'png' | 'jpg' }[], options?: { title?: string }): Promise<Uint8Array>;
