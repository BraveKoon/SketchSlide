export function safeName(name: string, fallback?: string): string;
export function fileName(title: string, ext: string): string;
export function slideImageName(title: string, index: number, total: number, ext?: string): string;
export function defaultTitle(date?: Date): string;
export function zipFiles(files: { name: string; bytes: Uint8Array }[]): Uint8Array;
