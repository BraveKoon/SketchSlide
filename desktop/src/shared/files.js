// File-name helpers + a tiny zip for "all slides as PNG".
import { zipSync } from 'fflate';

/** Removes characters Windows/macOS/iOS do not allow and keeps names short. */
export function safeName(name, fallback = '발표') {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80).trim();
  return cleaned || fallback;
}
export const fileName = (title, ext) => `${safeName(title)}.${ext}`;
/** 발표_01.png … (zero padded to the slide count) */
export function slideImageName(title, index, total, ext = 'png') {
  const width = Math.max(2, String(total).length);
  return `${safeName(title)}_${String(index + 1).padStart(width, '0')}.${ext}`;
}
export function defaultTitle(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `발표 ${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
/** @param {{name: string, bytes: Uint8Array}[]} files */
export function zipFiles(files) {
  const entries = {};
  for (const f of files) entries[f.name] = [f.bytes, { level: 0 }];
  return zipSync(entries);
}
