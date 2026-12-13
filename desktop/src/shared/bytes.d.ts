export function base64ToBytes(input: string): Uint8Array;
export function bytesToBase64(bytes: Uint8Array): string;
export function utf8Encode(str: string): Uint8Array;
export function imageSize(bytes: Uint8Array): { width: number; height: number; type: 'png' | 'jpg' } | null;
