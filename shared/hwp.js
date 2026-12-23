// Reads Hancom documents (.hwp = HWP 5.x binary, .hwpx = zipped XML) into a flat list of blocks:
//   { type:'p', text, size (pt), bold, level (outline level 0…6, or null) }
//   { type:'table', rows: string[][] }
//   { type:'image', bytes, ext }
// Pure JS: runs in Node, Electron and Hermes (no DOMParser). Record layouts follow the published HWP 5.0 format.
import { inflateSync, unzipSync, strFromU8 } from 'fflate';

const MAX_UNZIPPED = 400e6;

/** 'hwp' | 'hwpx' | 'hwp3' | null, by content rather than by file extension. */
export function detectHwp(bytes) {
  if (bytes.length < 32) return null;
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return 'hwp';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'hwpx';
  if (ascii(bytes, 0, 17) === 'HWP Document File') return 'hwp3';
  return null;
}

/** @returns {{format: 'hwp'|'hwpx', blocks: object[]}} Throws a Korean message when the file cannot be read. */
export function readHwp(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const kind = detectHwp(bytes);
  if (kind === 'hwp3') throw new Error('한글 97 이전 형식이에요. 한글에서 새 형식(hwp 또는 hwpx)으로 다시 저장해 주세요.');
  if (!kind) throw new Error('한글 파일(hwp, hwpx)이 아니에요.');
  let blocks;
  try { blocks = kind === 'hwp' ? readHwp5(bytes) : readHwpx(bytes); }
  catch (e) {
    if (e instanceof HwpError) throw new Error(e.message);
    throw new Error('한글 파일을 읽지 못했어요. 파일이 손상되었을 수 있어요.');
  }
  return { format: kind, blocks };
}

class HwpError extends Error {}
const fail = (m) => { throw new HwpError(m); };
function ascii(b, from, len) { let s = ''; for (let i = from; i < from + len && i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Cells placed by address; merged areas keep their text in the top-left cell. */
function grid(cells) {
  const rows = Math.min(2000, Math.max(0, ...cells.map((c) => c.row + 1))), cols = Math.min(100, Math.max(0, ...cells.map((c) => c.col + 1)));
  const out = Array.from({ length: rows }, () => Array(cols).fill(''));
  for (const c of cells) if (c.row < rows && c.col < cols) out[c.row][c.col] = c.text;
  return out;
}
/** Table → blocks. A 1×1 table is just a box around text, which Korean documents use a lot for titles. */
function tableBlocks(cells) {
  const images = cells.flatMap((c) => c.blocks.filter((b) => b.type === 'image'));
  if (cells.length === 1) return cells[0].blocks;
  for (const c of cells) c.text = flatText(c.blocks);
  const rows = grid(cells).filter((r) => r.some((v) => v.trim()));
  return [...(rows.length ? [{ type: 'table', rows }] : []), ...images];
}
function flatText(blocks) {
  return blocks.map((b) => (b.type === 'p' ? b.text.trim() : b.type === 'table' ? b.rows.map((r) => r.filter(Boolean).join(' ')).join('\n') : '')).filter(Boolean).join('\n');
}

// ── HWP 5.x ──────────────────────────────────────────────────────────────────
const TAG = { BIN_DATA: 18, CHAR_SHAPE: 21, PARA_SHAPE: 25, PARA_HEADER: 66, PARA_TEXT: 67, PARA_CHAR_SHAPE: 68, CTRL_HEADER: 71, LIST_HEADER: 72, PICTURE: 85 };

function readHwp5(bytes) {
  const cfb = openCompound(bytes);
  const header = cfb.read('FileHeader');
  if (!header || header.length < 40 || ascii(header, 0, 17) !== 'HWP Document File') fail('한글 문서가 아니에요.');
  const flags = view(header).getUint32(36, true);
  if (flags & 2) fail('암호가 걸린 한글 파일이에요. 한글에서 암호를 풀고 다시 저장해 주세요.');
  if (flags & 4) fail('배포용 문서라 내용을 가져올 수 없어요. 원본 한글 파일을 사용해 주세요.');
  if (flags & (16 | 256 | 1024)) fail('보안(DRM)이 걸린 한글 파일이라 열 수 없어요.');
  const packed = !!(flags & 1);
  const stream = (name, compressed = packed) => { const b = cfb.read(name); return b && (compressed ? inflateSync(b) : b); };

  const info = stream('DocInfo');
  if (!info) fail('한글 파일을 읽지 못했어요. 파일이 손상되었을 수 있어요.');
  const doc = { chars: [], paras: [], bins: [], image: null };
  for (const r of records(info)) {
    const v = view(r.data);
    if (r.tag === TAG.CHAR_SHAPE && r.data.length >= 50) doc.chars.push({ size: v.getInt32(42, true) / 100, bold: !!(v.getUint32(46, true) & 2) });
    else if (r.tag === TAG.PARA_SHAPE && r.data.length >= 4) { const p = v.getUint32(0, true); doc.paras.push(((p >>> 23) & 3) === 1 ? (p >>> 25) & 7 : null); }
    else if (r.tag === TAG.BIN_DATA && r.data.length >= 2) {
      const prop = v.getUint16(0, true);
      if ((prop & 15) === 1 && r.data.length >= 6) {
        const len = v.getUint16(4, true), mode = (prop >> 4) & 3;
        doc.bins.push({ id: v.getUint16(2, true), ext: utf16(r.data, 6, len), packed: mode === 0 ? packed : mode === 1 });
      } else doc.bins.push(null); // linked file or OLE object: nothing we can show
    }
  }
  doc.image = (index) => { // the same picture is often used many times: unpack it once
    const b = doc.bins[index - 1];
    if (!b) return null;
    if (b.image === undefined) {
      const data = stream(`BinData/BIN${b.id.toString(16).toUpperCase().padStart(4, '0')}.${b.ext}`, b.packed);
      b.image = data && { type: 'image', bytes: data, ext: b.ext.toLowerCase() };
    }
    return b.image;
  };

  const blocks = [];
  for (let i = 0; ; i++) {
    const sec = stream(`BodyText/Section${i}`);
    if (!sec) break;
    for (const n of tree(records(sec))) if (n.tag === TAG.PARA_HEADER) blocks.push(...paragraph(n, doc));
  }
  return blocks;
}

function records(b) {
  const v = view(b), out = [];
  for (let p = 0; p + 4 <= b.length;) {
    const h = v.getUint32(p, true); p += 4;
    let size = h >>> 20;
    if (size === 0xfff) { if (p + 4 > b.length) break; size = v.getUint32(p, true); p += 4; }
    out.push({ tag: h & 0x3ff, level: (h >>> 10) & 0x3ff, data: b.subarray(p, Math.min(b.length, p + size)), kids: [] });
    p += size;
  }
  return out;
}
function tree(list) {
  const roots = [], stack = [];
  for (const r of list) {
    while (stack.length && stack[stack.length - 1].level >= r.level) stack.pop();
    (stack.length ? stack[stack.length - 1].kids : roots).push(r);
    stack.push(r);
  }
  return roots;
}
function utf16(b, from, len) {
  let s = '';
  for (let i = 0; i < len && from + i * 2 + 1 < b.length; i++) s += String.fromCharCode(b[from + i * 2] | (b[from + i * 2 + 1] << 8));
  return s;
}
const ONE_UNIT = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]); // other control characters take 8 units

function paragraph(node, doc) {
  const hv = view(node.data);
  const level = node.data.length >= 10 ? doc.paras[hv.getUint16(8, true)] ?? null : null;
  let text = '', first = -1;
  const t = node.kids.find((k) => k.tag === TAG.PARA_TEXT);
  if (t) {
    const v = view(t.data), n = t.data.length >> 1;
    for (let i = 0; i < n;) {
      const c = v.getUint16(i * 2, true);
      if (c >= 32) { if (first < 0 && c !== 32) first = i; text += String.fromCharCode(c); i++; continue; }
      if (c === 9) text += '\t'; else if (c === 10) text += '\n'; else if (c === 24) text += '-'; else if (c === 30 || c === 31) text += ' ';
      i += ONE_UNIT.has(c) ? 1 : 8;
    }
  }
  let shape = null;
  const cs = node.kids.find((k) => k.tag === TAG.PARA_CHAR_SHAPE);
  if (cs) { // [position, charShapeId] pairs — use the one under the first visible character
    const v = view(cs.data);
    for (let i = 0; i + 8 <= cs.data.length; i += 8) if (i === 0 || v.getUint32(i, true) <= Math.max(0, first)) shape = doc.chars[v.getUint32(i + 4, true)] ?? shape;
  }
  const out = [];
  if (text.trim()) out.push({ type: 'p', text: text.replace(/\s+$/, ''), size: shape?.size ?? 10, bold: shape?.bold ?? false, level });
  for (const k of node.kids) if (k.tag === TAG.CTRL_HEADER) out.push(...control(k, doc));
  return out;
}
function control(node, doc) {
  const id = ascii(node.data, 0, 4).split('').reverse().join('');
  if (id === 'tbl ') {
    const cells = []; let cell = null, seenTable = false;
    for (const k of node.kids) {
      if (k.tag === 77) seenTable = true; // lists before the TABLE record are the caption
      else if (k.tag === TAG.LIST_HEADER) {
        cell = null;
        if (seenTable && k.data.length >= 12) { const v = view(k.data); cell = { col: v.getUint16(8, true), row: v.getUint16(10, true), blocks: [], text: '' }; cells.push(cell); }
      } else if (k.tag === TAG.PARA_HEADER && cell) cell.blocks.push(...paragraph(k, doc));
    }
    return cells.length ? tableBlocks(cells) : [];
  }
  if (id === 'gso ') return drawing(node, doc);
  return []; // headers/footers, notes, fields, page setup …
}
function drawing(node, doc) { // pictures, text boxes and groups of them
  const out = [];
  for (const k of node.kids) {
    if (k.tag === TAG.PICTURE && k.data.length >= 73) { const im = doc.image(view(k.data).getUint16(71, true)); if (im) out.push(im); }
    else if (k.tag === TAG.PARA_HEADER) out.push(...paragraph(k, doc));
    else out.push(...drawing(k, doc));
  }
  return out;
}

/** Minimal OLE compound file reader: read('Storage/Stream') → bytes | null */
function openCompound(b) {
  const v = view(b), FREE = 0xfffffffa;
  const ss = 1 << v.getUint16(30, true), mini = 1 << v.getUint16(32, true), cutoff = v.getUint32(56, true);
  if ((ss !== 512 && ss !== 4096) || mini !== 64) fail('한글 파일을 읽지 못했어요. 파일이 손상되었을 수 있어요.');
  const at = (s) => (s + 1) * ss;
  const fatSectors = [];
  for (let i = 0; i < 109; i++) { const s = v.getUint32(76 + i * 4, true); if (s < FREE) fatSectors.push(s); }
  let dif = v.getUint32(68, true);
  const difSeen = new Set();
  for (let left = v.getUint32(72, true); left > 0 && dif < FREE && at(dif) + ss <= b.length && !difSeen.has(dif); left--) {
    difSeen.add(dif);
    for (let i = 0; i < ss / 4 - 1; i++) { const s = v.getUint32(at(dif) + i * 4, true); if (s < FREE) fatSectors.push(s); }
    dif = v.getUint32(at(dif) + ss - 4, true);
  }
  const next = (s) => { const f = fatSectors[Math.floor(s / (ss / 4))], p = f === undefined ? -1 : at(f) + (s % (ss / 4)) * 4; return p < 0 || p + 4 > b.length ? 0xfffffffe : v.getUint32(p, true); };
  const chain = (start) => {
    const parts = [], limit = Math.ceil(b.length / ss) + 1;
    for (let s = start; s < FREE && at(s) < b.length && parts.length < limit; s = next(s)) parts.push(b.subarray(at(s), Math.min(b.length, at(s) + ss)));
    return concat(parts);
  };
  const dir = chain(v.getUint32(48, true)), dv = view(dir), entries = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    entries.push({ name: utf16(dir, p, Math.max(0, dv.getUint16(p + 64, true) / 2 - 1)), type: dir[p + 66], left: dv.getUint32(p + 68, true), right: dv.getUint32(p + 72, true), child: dv.getUint32(p + 76, true), start: dv.getUint32(p + 116, true), size: dv.getUint32(p + 120, true) });
  }
  const root = entries[0];
  if (!root) fail('한글 파일을 읽지 못했어요. 파일이 손상되었을 수 있어요.');
  const miniData = chain(root.start), miniFat = chain(v.getUint32(60, true)), mv = view(miniFat);
  const children = (e) => {
    const out = [], todo = [e.child], seen = new Set();
    while (todo.length) { const i = todo.pop(), x = entries[i]; if (!x || seen.has(i)) continue; seen.add(i); out.push(x); todo.push(x.left, x.right); }
    return out;
  };
  return {
    read(path) {
      let e = root;
      for (const part of path.split('/')) { e = children(e).find((c) => c.name.toLowerCase() === part.toLowerCase()); if (!e) return null; }
      if (e.type !== 2) return null;
      if (e.size >= cutoff) return chain(e.start).subarray(0, e.size);
      const parts = [], limit = miniData.length / mini + 1;
      for (let s = e.start; s < FREE && (s + 1) * mini <= miniData.length && parts.length < limit; s = s * 4 + 4 <= miniFat.length ? mv.getUint32(s * 4, true) : FREE) parts.push(miniData.subarray(s * mini, (s + 1) * mini));
      return concat(parts).subarray(0, e.size);
    },
  };
}
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ── HWPX ─────────────────────────────────────────────────────────────────────
function readHwpx(bytes) {
  let total = 0;
  const files = unzipSync(bytes, { filter: (f) => { total += f.originalSize; if (total > MAX_UNZIPPED) fail('파일이 너무 커서 열 수 없어요.'); return /\.(xml|hpf)$|bindata\//i.test(f.name); } });
  const names = Object.keys(files);
  const xml = (name) => parseXml(strFromU8(files[name]));
  const manifest = names.find((n) => /^META-INF\/manifest\.xml$/i.test(n));
  if (manifest && find(xml(manifest), 'encryption-data')) fail('암호가 걸린 한글 파일이에요. 한글에서 암호를 풀고 다시 저장해 주세요.');
  const num = (n) => Number(/(\d+)\.xml$/i.exec(n)[1]);
  const sections = names.filter((n) => /(^|\/)section\d+\.xml$/i.test(n)).sort((a, b) => num(a) - num(b));
  if (!sections.length) fail('한글 파일(hwp, hwpx)이 아니에요.');

  const doc = { chars: {}, paras: {}, image: null };
  const head = names.find((n) => /(^|\/)header\.xml$/i.test(n));
  if (head) {
    walk(xml(head), (n) => {
      if (n.name === 'charPr') doc.chars[n.attrs.id] = { size: Number(n.attrs.height) / 100 || 10, bold: n.kids.some((k) => k.name === 'bold') };
      else if (n.name === 'paraPr') { const hd = find(n, 'heading'); doc.paras[n.attrs.id] = hd && hd.attrs.type === 'OUTLINE' ? Number(hd.attrs.level) || 0 : null; }
    });
  }
  const hrefs = {};
  const hpf = names.find((n) => /\.hpf$/i.test(n));
  if (hpf) walk(xml(hpf), (n) => { if (n.name === 'item' && n.attrs.id) hrefs[n.attrs.id] = n.attrs.href; });
  doc.image = (id) => {
    const href = hrefs[id];
    const name = names.find((n) => (href ? n === href || n.endsWith(`/${href}`) : /bindata\//i.test(n) && n.replace(/^.*\/|\.[^.]*$/g, '') === id));
    return name ? { type: 'image', bytes: files[name], ext: name.split('.').pop().toLowerCase() } : null;
  };
  return sections.flatMap((s) => xml(s).kids.flatMap((sec) => paragraphsX(sec, doc)));
}

const paragraphsX = (node, doc) => node.kids.flatMap((k) => (k.name === 'p' ? paragraphX(k, doc) : []));
function paragraphX(p, doc) {
  let text = '', shape = null, deleted = false;
  const objects = [];
  const readText = (node) => {
    for (const k of node.kids) {
      if (k.text !== undefined) { if (!deleted) text += k.text; }
      else if (k.name === 'deleteBegin') deleted = true;
      else if (k.name === 'deleteEnd') deleted = false;
      else if (k.name === 'lineBreak') text += '\n';
      else if (k.name === 'tab') text += '\t';
      else if (k.name === 'nbSpace' || k.name === 'fwSpace') text += ' ';
      else if (k.name === 'hyphen') text += '-';
      else readText(k);
    }
  };
  for (const run of p.kids) {
    if (run.name !== 'run') continue;
    for (const k of run.kids) {
      if (k.name === 't') { readText(k); if (!shape && text.trim()) shape = doc.chars[run.attrs.charPrIDRef] || null; }
      else objects.push(...objectX(k, doc));
    }
  }
  const out = [];
  if (text.trim()) out.push({ type: 'p', text: text.replace(/\s+$/, ''), size: shape?.size ?? 10, bold: shape?.bold ?? false, level: doc.paras[p.attrs.paraPrIDRef] ?? null });
  return out.concat(objects);
}
function objectX(node, doc) {
  if (node.name === 'tbl') {
    const cells = [];
    node.kids.filter((k) => k.name === 'tr').forEach((tr, r) => tr.kids.filter((k) => k.name === 'tc').forEach((tc, c) => {
      const addr = tc.kids.find((k) => k.name === 'cellAddr')?.attrs ?? {};
      const list = tc.kids.find((k) => k.name === 'subList');
      cells.push({ row: Number(addr.rowAddr ?? r) || 0, col: Number(addr.colAddr ?? c) || 0, blocks: list ? paragraphsX(list, doc) : [], text: '' });
    }));
    return cells.length ? tableBlocks(cells) : [];
  }
  if (node.name === 'pic') { const img = node.kids.find((k) => k.name === 'img'); const im = img && doc.image(img.attrs.binaryItemIDRef); return im ? [im] : []; }
  if (node.name === 'ctrl' || node.name === 'secPr') return []; // headers/footers, notes, fields, page setup …
  return node.kids.flatMap((k) => (k.name === 'drawText' ? k.kids.flatMap((s) => (s.name === 'subList' ? paragraphsX(s, doc) : [])) : k.name ? objectX(k, doc) : []));
}

// ── tiny XML reader: {name (without prefix), attrs, kids}, text nodes are {text} ──
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
function parseXml(src) {
  const root = { name: '#root', attrs: {}, kids: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/[^>]*>|<([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (let m; (m = re.exec(src));) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) top.kids.push({ text: decode(m[4]), kids: [] });
    else if (m[1] !== undefined) top.kids.push({ text: m[1], kids: [] });
    else if (m[2]) {
      const attrs = {};
      for (const a of m[3].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].replace(/^.*:/, '')] = decode(a[2] ?? a[3]);
      const node = { name: m[2].replace(/^.*:/, ''), attrs, kids: [] };
      top.kids.push(node);
      if (!m[3].endsWith('/')) stack.push(node);
    } else if (m[0][1] === '/' && stack.length > 1) stack.pop();
  }
  return root;
}
function walk(node, fn) { fn(node); node.kids.forEach((k) => walk(k, fn)); }
function find(node, name) {
  for (const k of node.kids) { if (k.name === name) return k; const f = find(k, name); if (f) return f; }
  return null;
}
