// .pptx writer (Office Open XML) — no native dependencies, so it runs in Electron and in the iOS app.
// Text stays editable text, tables stay tables, shapes stay shapes, photos are embedded, speaker notes
// go to the notes pages and hidden slides stay hidden (show="0").
import { zipSync } from 'fflate';
import { base64ToBytes, utf8Encode } from './bytes.js';
import { SLIDE_W, SLIDE_H } from './deck.js';
import { fontFor, resolveColor } from './themes.js';

const EMU = 9525; // 1280px → 12192000 EMU (13.333in)
const emu = (px) => Math.round(px * EMU);
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// eslint-disable-next-line no-control-regex
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (c) => String(c).replace('#', '').toUpperCase();
const fill = (c) => (c ? `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>` : '<a:noFill/>');
const xfrm = (r, tag = 'a:xfrm') => `<${tag}><a:off x="${emu(r.x)}" y="${emu(r.y)}"/><a:ext cx="${Math.max(1, emu(r.w))}" cy="${Math.max(1, emu(r.h))}"/></${tag}>`;
const rel = (id, type, target) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
const rels = (list) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`;

const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

// ── text ─────────────────────────────────────────────────────────────────────
function runProps(theme, o, tag = 'a:rPr') {
  const f = fontFor(theme, o.font);
  const attrs = `lang="ko-KR" sz="${Math.max(100, Math.round(o.size * 0.75 * 100))}"${o.bold ? ' b="1"' : ''}${o.italic ? ' i="1"' : ''} dirty="0"`;
  return `<${tag} ${attrs}>${fill(resolveColor(theme, o.color))}<a:latin typeface="${esc(f.pptx)}"/><a:ea typeface="${esc(f.pptx)}"/><a:cs typeface="${esc(f.pptx)}"/></${tag}>`;
}
function paragraphs(theme, text, o, extraPPr = '') {
  const algn = { left: 'l', center: 'ctr', right: 'r' }[o.align] || 'l';
  const lines = String(text).split('\n');
  return lines.map((line) => {
    const bullet = o.bullet && line.trim();
    const ind = emu(o.size * 0.9);
    const pPr = `<a:pPr algn="${algn}"${bullet ? ` marL="${ind}" indent="-${ind}"` : ' marL="0" indent="0"'}>`
      + (o.lineHeight ? `<a:lnSpc><a:spcPct val="${Math.round((o.lineHeight / 1.2) * 100000)}"/></a:lnSpc>` : '')
      + (bullet ? `<a:buFont typeface="Arial"/><a:buChar char="•"/>` : '<a:buNone/>') + extraPPr + '</a:pPr>';
    return line
      ? `<a:p>${pPr}<a:r>${runProps(theme, o)}<a:t>${esc(line)}</a:t></a:r></a:p>`
      : `<a:p>${pPr}${runProps(theme, o, 'a:endParaRPr')}</a:p>`;
  }).join('');
}

const PRST = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', arrow: 'rightArrow', star: 'star5', line: 'line' };

function shapeXml(id, el, theme) {
  const prst = PRST[el.shape] || 'rect';
  const adj = el.shape === 'round' ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(Math.min(0.5, el.radius / Math.max(1, Math.min(el.w, el.h))) * 100000)}"/></a:avLst>` : '<a:avLst/>';
  const stroke = resolveColor(theme, el.stroke);
  const lineColor = el.shape === 'line' ? stroke || resolveColor(theme, el.fill) : stroke;
  const lw = el.shape === 'line' ? Math.max(el.strokeWidth || 0, 4) : el.strokeWidth;
  const ln = lineColor && lw > 0 ? `<a:ln w="${emu(lw)}">${fill(lineColor)}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
  const bodyFill = el.shape === 'line' ? '<a:noFill/>' : fill(resolveColor(theme, el.fill));
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="도형 ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el)}<a:prstGeom prst="${prst}">${adj}</a:prstGeom>${bodyFill}${ln}</p:spPr><p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="ko-KR"/></a:p></p:txBody></p:sp>`;
}

function textXml(id, el, theme) {
  const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[el.valign] || 't';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="텍스트 ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs(theme, el.text, el)}</p:txBody></p:sp>`;
}

function imageXml(id, el, rid, asset) {
  let r = { x: el.x, y: el.y, w: el.w, h: el.h };
  let crop = '';
  const ar = asset.width / asset.height, br = el.w / el.h;
  if (el.fit === 'contain') {
    if (ar > br) { r.h = el.w / ar; r.y = el.y + (el.h - r.h) / 2; } else { r.w = el.h * ar; r.x = el.x + (el.w - r.w) / 2; }
  } else if (ar > br) {
    const c = Math.round(((1 - br / ar) / 2) * 100000);
    crop = `<a:srcRect l="${c}" r="${c}"/>`;
  } else if (ar < br) {
    const c = Math.round(((1 - ar / br) / 2) * 100000);
    crop = `<a:srcRect t="${c}" b="${c}"/>`;
  }
  const geom = el.radius > 0 ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.round(Math.min(0.5, el.radius / Math.max(1, Math.min(r.w, r.h))) * 100000)}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="사진 ${id}" descr="사진"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(r)}${geom}</p:spPr></p:pic>`;
}

function tableXml(id, el, theme) {
  const rows = el.rows, cols = rows[0].length;
  const colW = Math.floor(emu(el.w) / cols), rowH = Math.floor(emu(el.h) / rows.length);
  const line = resolveColor(theme, 'line');
  const border = (tag) => `<a:${tag} w="12700">${fill(line)}</a:${tag}>`;
  const trs = rows.map((row, ri) => {
    const header = el.headerRow && ri === 0;
    const bg = header ? resolveColor(theme, el.headerFill) : el.stripe && ri % 2 === (el.headerRow ? 0 : 1) ? resolveColor(theme, 'surface') : null;
    const o = { size: el.size, bold: header, italic: false, align: 'left', color: header ? el.headerColor : 'text', font: header ? 'heading' : 'body', lineHeight: 0, bullet: false };
    const tcs = row.map((cell) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paragraphs(theme, cell, o)}</a:txBody><a:tcPr marL="${emu(12)}" marR="${emu(12)}" marT="${emu(6)}" marB="${emu(6)}" anchor="ctr">${border('lnL')}${border('lnR')}${border('lnT')}${border('lnB')}${bg ? fill(bg) : '<a:noFill/>'}</a:tcPr></a:tc>`).join('');
    return `<a:tr h="${rowH}">${tcs}</a:tr>`;
  }).join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="표 ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(el, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${el.headerRow ? ' firstRow="1"' : ''}${el.stripe ? ' bandRow="1"' : ''}/><a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${colW}"/>`).join('')}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

// ── parts ────────────────────────────────────────────────────────────────────
function themeXml(theme, name) {
  const c = theme.colors;
  const major = esc(fontFor(theme, 'heading').pptx), minor = esc(fontFor(theme, 'body').pptx);
  const clr = (tag, v) => `<a:${tag}><a:srgbClr val="${hex(v)}"/></a:${tag}>`;
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const ln = (w) => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${solid}<a:prstDash val="solid"/></a:ln>`;
  return `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc(name)}"><a:themeElements><a:clrScheme name="${esc(name)}">${clr('dk1', c.text)}${clr('lt1', c.bg)}${clr('dk2', c.sub)}${clr('lt2', c.surface)}${clr('accent1', c.accent)}${clr('accent2', c.accent2)}${clr('accent3', c.sub)}${clr('accent4', c.line)}${clr('accent5', c.accent)}${clr('accent6', c.accent2)}${clr('hlink', c.accent)}${clr('folHlink', c.sub)}</a:clrScheme><a:fontScheme name="${esc(name)}"><a:majorFont><a:latin typeface="${major}"/><a:ea typeface="${major}"/><a:cs typeface="${major}"/></a:majorFont><a:minorFont><a:latin typeface="${minor}"/><a:ea typeface="${minor}"/><a:cs typeface="${minor}"/></a:minorFont></a:fontScheme><a:fmtScheme name="${esc(name)}"><a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst><a:lnStyleLst>${ln(6350)}${ln(12700)}${ln(19050)}</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
}

const CLR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const lvl = (tag, sz) => `<${tag}><a:lvl1pPr algn="l"><a:defRPr sz="${sz}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></${tag}>`;

const masterXml = () => `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld>${CLR_MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles>${lvl('p:titleStyle', 4400)}${lvl('p:bodyStyle', 2800)}${lvl('p:otherStyle', 1800)}</p:txStyles></p:sldMaster>`;
const layoutXml = () => `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="빈 화면"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

const notesMasterXml = () => `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="ko-KR"/><a:t>마스터 텍스트 스타일</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>${CLR_MAP}<p:notesStyle><a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`;

function notesSlideXml(text, theme) {
  const body = String(text).split('\n').map((l) => (l ? `<a:p><a:r><a:rPr lang="ko-KR" dirty="0"/><a:t>${esc(l)}</a:t></a:r></a:p>` : '<a:p><a:endParaRPr lang="ko-KR"/></a:p>')).join('');
  return `${XML}<p:notes ${NS}><p:cSld><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
}

/**
 * Build a .pptx from a deck. Hidden slides are kept (and stay hidden in PowerPoint).
 * @returns {Uint8Array}
 */
export function buildPptx(deck) {
  const theme = deck.theme;
  const files = {};
  const put = (path, xml) => { files[path] = utf8Encode(xml); };
  const media = new Map(); // assetId → {name, bytes}
  const slides = deck.slides.length ? deck.slides : [{ id: 's', hidden: false, notes: '', bg: null, elements: [] }];
  const overrides = [];
  const slideIdList = [];
  const presRels = [rel('rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'), rel('rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'), rel('rId3', 'theme', 'theme/theme1.xml')];

  slides.forEach((slide, si) => {
    const n = si + 1;
    const rList = [rel('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml')];
    let nextRid = 2;
    let shapeId = 2;
    const body = slide.elements.map((el) => {
      const id = shapeId++;
      if (el.type === 'text') return textXml(id, el, theme);
      if (el.type === 'shape') return shapeXml(id, el, theme);
      if (el.type === 'table') return tableXml(id, el, theme);
      if (el.type === 'image') {
        const asset = el.assetId ? deck.assets[el.assetId] : null;
        if (!asset) { shapeId--; return ''; } // empty photo placeholder: nothing to export
        if (!media.has(el.assetId)) media.set(el.assetId, { name: `image${media.size + 1}.${asset.mime === 'image/png' ? 'png' : 'jpeg'}`, bytes: base64ToBytes(asset.data) });
        const rid = `rId${nextRid++}`;
        rList.push(rel(rid, 'image', `../media/${media.get(el.assetId).name}`));
        return imageXml(id, el, rid, asset);
      }
      shapeId--; return '';
    }).join('');
    if (slide.notes && slide.notes.trim()) {
      rList.push(rel(`rId${nextRid++}`, 'notesSlide', `../notesSlides/notesSlide${n}.xml`));
      put(`ppt/notesSlides/notesSlide${n}.xml`, notesSlideXml(slide.notes, theme));
      put(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, rels([rel('rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'), rel('rId2', 'slide', `../slides/slide${n}.xml`)]));
      overrides.push([`/ppt/notesSlides/notesSlide${n}.xml`, 'notesSlide+xml']);
    }
    const bg = fill(resolveColor(theme, slide.bg ?? 'bg'));
    put(`ppt/slides/slide${n}.xml`, `${XML}<p:sld ${NS}${slide.hidden ? ' show="0"' : ''}><p:cSld><p:bg><p:bgPr>${bg}<a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    put(`ppt/slides/_rels/slide${n}.xml.rels`, rels(rList));
    overrides.push([`/ppt/slides/slide${n}.xml`, 'slide+xml']);
    presRels.push(rel(`rId${3 + n}`, 'slide', `slides/slide${n}.xml`));
    slideIdList.push(`<p:sldId id="${255 + n}" r:id="rId${3 + n}"/>`);
  });

  put('ppt/presentation.xml', `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${slideIdList.join('')}</p:sldIdLst><p:sldSz cx="${SLIDE_W * EMU}" cy="${SLIDE_H * EMU}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  put('ppt/_rels/presentation.xml.rels', rels(presRels));
  put('ppt/slideMasters/slideMaster1.xml', masterXml());
  put('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([rel('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'), rel('rId2', 'theme', '../theme/theme1.xml')]));
  put('ppt/slideLayouts/slideLayout1.xml', layoutXml());
  put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([rel('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml')]));
  put('ppt/notesMasters/notesMaster1.xml', notesMasterXml());
  put('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([rel('rId1', 'theme', '../theme/theme2.xml')]));
  put('ppt/theme/theme1.xml', themeXml(theme, 'SketchSlide'));
  put('ppt/theme/theme2.xml', themeXml(theme, 'SketchSlide Notes'));
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  put('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title)}</dc:title><dc:creator>SketchSlide</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  put('docProps/app.xml', `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>SketchSlide</Application><Slides>${slides.length}</Slides></Properties>`);
  put('_rels/.rels', rels([
    rel('rId1', 'officeDocument', 'ppt/presentation.xml'),
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>',
    rel('rId3', 'extended-properties', 'docProps/app.xml'),
  ]));
  for (const m of media.values()) files[`ppt/media/${m.name}`] = [m.bytes, { level: 0 }];

  const ct = (path, kind) => `<Override PartName="${path}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.${kind}"/>`;
  const contentTypes = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>`
    + `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`
    + ct('/ppt/slideMasters/slideMaster1.xml', 'slideMaster+xml') + ct('/ppt/slideLayouts/slideLayout1.xml', 'slideLayout+xml') + ct('/ppt/notesMasters/notesMaster1.xml', 'notesMaster+xml')
    + overrides.map(([p, k]) => ct(p, k)).join('')
    + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
  return zipSync({ '[Content_Types].xml': utf8Encode(contentTypes), ...files });
}
