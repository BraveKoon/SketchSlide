export interface HwpParagraph { type: 'p'; text: string; size: number; bold: boolean; level: number | null }
export interface HwpTable { type: 'table'; rows: string[][] }
export interface HwpImage { type: 'image'; bytes: Uint8Array; ext: string }
export type HwpBlock = HwpParagraph | HwpTable | HwpImage;
export function detectHwp(bytes: Uint8Array): 'hwp' | 'hwpx' | 'hwp3' | null;
export function readHwp(bytes: Uint8Array): { format: 'hwp' | 'hwpx'; blocks: HwpBlock[] };
