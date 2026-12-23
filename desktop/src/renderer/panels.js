// Right-hand inspector, template picker, theme panel, export/present menus and the welcome screen.
import { SLIDE_W, SLIDE_H } from '../shared/deck.js';
import * as E from '../shared/edit.js';
import { CATEGORIES, TEMPLATES, BLANK_TEMPLATE } from '../shared/templates.js';
import { THEMES, FONT_PAIRS, FONTS, resolveColor } from '../shared/themes.js';
import { SHAPES } from '../shared/shapes.js';
import { S, deck, slide, selected, update } from './store.js';
import { h, openModal, closeModal, openPopover, closePopover, drawSlideTo, ensureImages } from './util.js';
import { layoutText } from './render.js';
import * as A from './actions.js';

const api = window.sketchslide;

// ── small widgets ────────────────────────────────────────────────────────────
function group(title, ...children) { return h('section.group', {}, h('h3', {}, title), ...children); }
function row(...children) { return h('div.row', {}, ...children); }
function toggle(label, on, onClick, title) {
  return h('button.btn.tool' + (on ? '.on' : ''), { 'aria-pressed': String(!!on), title, onclick: onClick }, label);
}
function stepper(value, onChange, { step = 1, min = 1, max = 400, label = '' } = {}) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return h('div.stepper', {}, h('button.btn.tool', { 'aria-label': `${label} 줄이기`, onclick: () => set(value - step) }, '−'),
    h('span.stepper-v', {}, String(Math.round(value))), h('button.btn.tool', { 'aria-label': `${label} 키우기`, onclick: () => set(value + step) }, '＋'));
}
function seg(options, value, onChange) {
  return h('div.seg', { role: 'radiogroup' }, options.map(([v, label]) => h('button' + (v === value ? '.on' : ''), { role: 'radio', 'aria-checked': String(v === value), onclick: () => onChange(v) }, label)));
}
const TOKENS = [['text', '글자색'], ['sub', '보조색'], ['accent', '포인트'], ['accent2', '포인트 2'], ['surface', '흰 카드'], ['bg', '배경'], ['white', '흰색']];
function swatches(current, onPick, { none = false } = {}) {
  const theme = deck().theme;
  const isCustom = current && current[0] === '#';
  return h('div.swatches', {},
    none ? h('button.swatch.none' + (current == null ? '.on' : ''), { title: '없음', 'aria-label': '없음', onclick: () => onPick(null) }, '∅') : null,
    TOKENS.map(([t, name]) => h('button.swatch' + (current === t ? '.on' : ''), { title: name, 'aria-label': name, style: { background: resolveColor(theme, t) }, onclick: () => onPick(t) })),
    h('label.swatch.custom' + (isCustom ? '.on' : ''), { title: '직접 고르기' }, h('input', { type: 'color', value: isCustom ? current : '#D97757', oninput: (e) => onPick(e.target.value) }), '＋'));
}

// ── inspector ────────────────────────────────────────────────────────────────
export function buildInspector() {
  const el = selected();
  const box = h('div.inspector-body');
  if (!el) {
    const s = slide();
    box.append(
      h('div.hint', {}, h('strong', {}, '💡 처음이세요?'), h('ul', {}, h('li', {}, '글자·사진·도형은 두 번 눌러서 고쳐요'), h('li', {}, '끌어서 옮기고, 모서리를 끌어 크기를 바꿔요'), h('li', {}, '왼쪽 슬라이드도 끌어서 순서를 바꿔요'))),
      group('이 슬라이드', row(h('span.label', {}, '배경색')), swatches(s.bg ?? 'bg', (c) => update((d) => E.setSlide(d, S.si, { bg: c === 'bg' ? null : c }))),
        row(toggle(s.hidden ? '👁 숨김 해제' : '🙈 발표에서 숨기기', s.hidden, () => A.toggleSlideHidden()), h('button.btn.tool', { onclick: () => A.duplicateSlide() }, '복제'), h('button.btn.tool.danger', { onclick: () => A.deleteSlide() }, '삭제'))),
    );
    return box;
  }
  const theme = deck().theme;
  if (el.type === 'text') {
    box.append(group('글자',
      row(h('span.label', {}, '크기'), stepper(el.size, (v) => A.patch({ size: v }, 'size'), { step: el.size >= 40 ? 4 : 2, min: 8, max: 300, label: '글자 크기' })),
      row(toggle('B', el.bold, () => A.patch({ bold: !el.bold }), '굵게'), toggle('I', el.italic, () => A.patch({ italic: !el.italic }), '기울임'), toggle('• 목록', el.bullet, () => A.patch({ bullet: !el.bullet }), '글머리 기호')),
      row(h('span.label', {}, '가로'), seg([['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], el.align, (v) => A.patch({ align: v }))),
      row(h('span.label', {}, '세로'), seg([['top', '위'], ['middle', '가운데'], ['bottom', '아래']], el.valign, (v) => A.patch({ valign: v }))),
      row(h('span.label', {}, '글꼴'), seg([['heading', '제목용'], ['body', '본문용']], el.font, (v) => A.patch({ font: v }))),
      row(h('span.label', {}, '줄 간격'), seg([[1.1, '좁게'], [1.3, '보통'], [1.6, '넓게']], [1.1, 1.3, 1.6].reduce((a, b) => (Math.abs(b - el.lineHeight) < Math.abs(a - el.lineHeight) ? b : a)), (v) => A.patch({ lineHeight: v }))),
      h('div.label', {}, '글자색'), swatches(el.color, (c) => A.patch({ color: c })),
      h('button.btn.tool.wide', { onclick: fitTextHeight }, '글자에 맞게 상자 높이 줄이기')));
  } else if (el.type === 'shape') {
    box.append(group('도형',
      el.shape === 'line' ? null : [h('div.label', {}, '채우기'), swatches(el.fill, (c) => A.patch({ fill: c }), { none: true })],
      h('div.label', {}, el.shape === 'line' ? '선 색' : '테두리'), swatches(el.stroke ?? (el.shape === 'line' ? el.fill : null), (c) => A.patch({ stroke: c, strokeWidth: c && !el.strokeWidth ? 4 : el.strokeWidth }), { none: el.shape !== 'line' }),
      row(h('span.label', {}, el.shape === 'line' ? '굵기' : '테두리 굵기'), stepper(el.strokeWidth || 0, (v) => A.patch({ strokeWidth: v }, 'sw'), { step: 2, min: el.shape === 'line' ? 2 : 0, max: 40, label: '굵기' })),
      el.shape === 'round' ? row(h('span.label', {}, '둥글기'), h('input', { type: 'range', min: 0, max: 160, value: el.radius, oninput: (e) => A.patch({ radius: Number(e.target.value) }, 'radius') })) : null));
  } else if (el.type === 'image') {
    box.append(group('사진',
      h('button.btn.secondary.wide', { onclick: () => A.replacePhoto(el.id) }, el.assetId ? '사진 바꾸기' : '＋ 사진 고르기'),
      row(h('span.label', {}, '맞춤'), seg([['cover', '꽉 채우기'], ['contain', '전체 보이기']], el.fit, (v) => A.patch({ fit: v }))),
      row(h('span.label', {}, '모서리'), h('input', { type: 'range', min: 0, max: 200, value: el.radius, oninput: (e) => A.patch({ radius: Number(e.target.value) }, 'radius') }))));
  } else if (el.type === 'table') {
    box.append(group('표',
      row(h('span.label', {}, '행'), h('button.btn.tool', { onclick: () => update((d) => E.resizeTable(d, S.si, el.id, 'removeRow')) }, '－'), h('span.stepper-v', {}, String(el.rows.length)), h('button.btn.tool', { onclick: () => update((d) => E.resizeTable(d, S.si, el.id, 'addRow')) }, '＋')),
      row(h('span.label', {}, '열'), h('button.btn.tool', { onclick: () => update((d) => E.resizeTable(d, S.si, el.id, 'removeCol')) }, '－'), h('span.stepper-v', {}, String(el.rows[0].length)), h('button.btn.tool', { onclick: () => update((d) => E.resizeTable(d, S.si, el.id, 'addCol')) }, '＋')),
      row(h('span.label', {}, '글자'), stepper(el.size, (v) => A.patch({ size: v }, 'size'), { step: 2, min: 8, max: 80, label: '글자 크기' })),
      row(toggle('첫 줄 강조', el.headerRow, () => A.patch({ headerRow: !el.headerRow })), toggle('줄무늬', el.stripe, () => A.patch({ stripe: !el.stripe }))),
      h('div.label', {}, '첫 줄 색'), swatches(el.headerFill, (c) => A.patch({ headerFill: c })),
      h('p.muted', {}, '칸을 두 번 누르면 글자를 고칠 수 있어요. Tab 키로 다음 칸으로 가요.')));
  }
  box.append(group('위치 맞추기', row(
    ...[['left', '⇤ 왼쪽'], ['centerX', '↔ 가운데'], ['right', '오른쪽 ⇥'], ['top', '⤒ 위'], ['middleY', '↕ 가운데'], ['bottom', '아래 ⤓']].map(([m, l]) => h('button.btn.tool.small', { onclick: () => A.align(m) }, l))),
    row(h('button.btn.tool.small', { onclick: () => update((d) => E.reorderElement(d, S.si, el.id, 'front')) }, '맨 앞으로'), h('button.btn.tool.small', { onclick: () => update((d) => E.reorderElement(d, S.si, el.id, 'back')) }, '맨 뒤로'))));
  box.append(group('요소', row(h('button.btn.tool', { onclick: A.duplicateSelected }, '복제'), h('button.btn.tool.danger', { onclick: A.deleteSelected }, '삭제'))));
  return box;
}

function fitTextHeight() {
  const el = selected(); if (!el || el.type !== 'text') return;
  const ctx = document.createElement('canvas').getContext('2d');
  const { lines } = layoutText(ctx, el, deck().theme, 1);
  A.patch({ h: Math.max(24, Math.ceil(lines.length * el.size * el.lineHeight)) });
}

// ── template picker ─────────────────────────────────────────────────────────
function previewCanvas(template, w = 288) {
  const c = h('canvas', { width: w * 2, height: Math.round(w * 9 / 16) * 2 });
  c.style.width = `${w}px`; c.style.height = `${Math.round(w * 9 / 16)}px`;
  const d = deck();
  const sample = { ...d, slides: [], assets: d.assets };
  drawSlideTo(c, template.make(), sample, { scale: (w * 2) / SLIDE_W, editing: true });
  return c;
}
export function openTemplates() {
  let cat = slide()?.elements.length === 0 ? 'cover' : 'body';
  const body = h('div.templates');
  const draw = () => {
    body.replaceChildren(
      h('div.tabs', { role: 'tablist' }, [...CATEGORIES, { id: 'blank', label: '빈 슬라이드' }].map((c) => h('button.tab' + (c.id === cat ? '.on' : ''), { role: 'tab', onclick: () => { cat = c.id; draw(); } }, c.label))),
      h('div.tpl-grid', {}, (cat === 'blank' ? [BLANK_TEMPLATE] : TEMPLATES.filter((t) => t.category === cat)).map((t) =>
        h('button.tpl', { onclick: () => { A.addSlideFromTemplate(t.id); closeModal(); } }, previewCanvas(t), h('span', {}, t.name)))),
      h('p.muted', {}, `무료 템플릿 ${TEMPLATES.length}종 · 지금 쓰는 색·글꼴이 자동으로 적용돼요.`));
  };
  draw();
  openModal('어떤 슬라이드를 추가할까요?', body, { wide: true });
}

// ── theme panel ──────────────────────────────────────────────────────────────
export function openThemePanel(anchor) {
  const draw = () => {
    const d = deck();
    return h('div.theme-panel', {},
      h('h3', {}, '색 테마'), h('p.muted', {}, '누르면 모든 슬라이드의 색이 한 번에 바뀌어요.'),
      h('div.theme-grid', {}, THEMES.map((t) => h('button.theme-card' + (d.theme.id === t.id ? '.on' : ''), { onclick: () => { update((x) => E.applyTheme(x, t.id)); refresh(); } },
        h('span.theme-sample', { style: { background: t.colors.bg, borderColor: t.colors.line } }, h('i', { style: { background: t.colors.accent } }), h('i', { style: { background: t.colors.accent2 } }), h('i', { style: { background: t.colors.text } })), t.name))),
      h('h3', {}, '글꼴'), h('p.muted', {}, '제목·본문 글꼴도 한 번에 바꿔요.'),
      h('div.font-list', {}, FONT_PAIRS.map((p) => h('button.font-row' + (E.currentFontPairId(d) === p.id ? '.on' : ''), { onclick: () => { update((x) => E.applyFontPair(x, p.id)); refresh(); } },
        h('span', { style: { fontFamily: FONTS[p.heading].css, fontWeight: 700 } }, '가나다 Abc'), h('span.muted', {}, p.name)))));
  };
  let pop;
  const refresh = () => { const n = draw(); pop.replaceChildren(n); };
  pop = openPopover(anchor, draw(), { align: 'right' });
}

// ── export / present menus ─────────────────────────────────────────────────────
export function openExportPanel(anchor) {
  const item = (title, desc, fn) => h('button.menu-item', { onclick: () => { closePopover(); fn(); } }, h('strong', {}, title), h('span.muted', {}, desc));
  openPopover(anchor, h('div.menu', {},
    item('PowerPoint (.pptx)', '파워포인트·키노트·구글 슬라이드에서 고칠 수 있어요', A.exportPptx),
    item('PDF', '보내거나 인쇄하기 좋아요 (숨긴 슬라이드는 빠져요)', A.exportPdf),
    item('사진 (PNG)', '슬라이드마다 한 장씩 1920×1080', A.exportPng),
    h('hr'),
    item('SketchSlide 파일로 저장', '나중에 다시 열어 고칠 수 있어요 (Ctrl+S)', () => A.saveFile()),
    h('p.menu-note', {}, '워터마크 · 광고 · 로그인 없음. 모든 처리는 이 컴퓨터 안에서만 해요.')), { align: 'right' });
}
export async function openPresentPanel(anchor) {
  const displays = await api.present.displays();
  let fromStart = false, presenter = displays > 1;
  const pop = openPopover(anchor, h('div.menu', {}));
  const draw = () => pop.replaceChildren(h('div.menu', {},
    h('div.label', {}, '어디서부터 시작할까요?'),
    seg([[false, '지금 슬라이드부터'], [true, '처음부터']], fromStart, (v) => { fromStart = v; draw(); }),
    h('label.check', {}, h('input', { type: 'checkbox', checked: presenter, onchange: (e) => { presenter = e.target.checked; } }), h('span', {}, '발표자 보기 켜기', h('small.muted', {}, ' (노트·타이머·다음 슬라이드를 별도 창으로)'))),
    displays > 1 ? h('p.menu-note', {}, `모니터 ${displays}개 감지 — 발표 화면은 다른 모니터에 전체 화면으로 나와요.`) : h('p.menu-note', {}, '모니터가 하나라면 발표자 보기는 따로 떠 있는 창이에요. 발표 중 P 키로 켜고 끌 수 있어요.'),
    h('button.btn.primary.wide', { onclick: () => { closePopover(); A.startPresenting({ fromStart, presenter }); } }, '▶ 발표 시작'),
    h('p.menu-note', {}, '발표 중: → / 스페이스 다음 · ← 이전 · B 화면 끄기 · Esc 끝내기')));
  draw();
}
export function openShapeMenu(anchor) {
  openPopover(anchor, h('div.menu.shapes', {}, SHAPES.map((s) => h('button.menu-item', { onclick: () => { closePopover(); A.addShape(s.id); } }, s.label))));
}

// ── welcome ──────────────────────────────────────────────────────────────────
const ago = (iso) => {
  const d = new Date(iso), min = Math.floor((Date.now() - d) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  return `${d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`;
};
/** Recently edited decks. `onRemove` returns the new list. */
function recentList(items, { onOpen, onRemove }) {
  const box = h('div.recent-list', {});
  const fill = (list) => box.replaceChildren(...list.map((r) => {
    const where = r.path ? r.path.split(/[\\/]/).pop() : '파일로 저장하지 않음';
    const remove = h('button.btn.ghost.icon', { title: r.unsaved ? '지우기' : '목록에서 빼기 (파일은 그대로 있어요)', 'aria-label': `${r.title} ${r.unsaved ? '지우기' : '목록에서 빼기'}`, onclick: async () => {
      if (r.unsaved && remove.dataset.sure !== '1') { remove.dataset.sure = '1'; remove.textContent = r.path ? '변경 내용 지우기' : '정말 지우기'; remove.classList.add('danger'); return; }
      fill(await onRemove(r.key));
    } }, '✕');
    return h('div.recent-item' + (r.missing ? '.missing' : ''), {},
      h('button.recent-open', { disabled: r.missing, title: r.path || '', onclick: () => onOpen(r.key) },
        h('span.recent-title', {}, r.title), h('span.recent-meta', {}, r.missing ? `${where} · 파일을 찾을 수 없어요` : `${r.path && r.unsaved ? '저장 안 한 변경 있음 · ' : ''}${ago(r.updatedAt)} · ${r.slides}장 · ${where}`)),
      remove);
  }), ...(list.length ? [] : [h('p.muted', {}, '아직 편집한 발표가 없어요.')]));
  fill(items);
  return box;
}
export function openRecentPanel(anchor, items) {
  openPopover(anchor, h('div.recent-panel', {}, h('h3', {}, '최근에 편집한 발표'),
    recentList(items, {
      onOpen: (key) => { closePopover(); A.openRecent(key); }, onRemove: async (key) => { await api.recent.remove(key); return api.recent.list({ id: deck().id, path: S.filePath }); } })));
}

export function showWelcome({ recents, onNew, onOpen, onRecent, onRemove }) {
  let themeId = 'sketch';
  const root = document.getElementById('welcome');
  const recentBox = recents.length ? h('section.recent-box', {}, h('h2', {}, '최근에 편집한 발표'),
    recentList(recents, { onRemove, onOpen: async (key) => { if (await onRecent(key)) root.hidden = true; } })) : null;
  const draw = () => {
    root.replaceChildren(h('div.welcome-card' + (recentBox ? '.with-recent' : ''), {},
      h('div.welcome-main', {},
        h('div.logo.big', { 'aria-hidden': 'true' }),
        h('h1', {}, 'SketchSlide'),
        h('p.lead', {}, '발표 자료를 쉽고 빠르게. 모든 기능이 무료예요.'),
        h('div.label', {}, '색 테마를 고르고 시작해요'),
        h('div.theme-grid.welcome-themes', {}, THEMES.map((t) => h('button.theme-card' + (themeId === t.id ? '.on' : ''), { onclick: () => { themeId = t.id; draw(); } },
          h('span.theme-sample', { style: { background: t.colors.bg, borderColor: t.colors.line } }, h('i', { style: { background: t.colors.accent } }), h('i', { style: { background: t.colors.accent2 } }), h('i', { style: { background: t.colors.text } })), t.name))),
        h('div.welcome-actions', {},
          h('button.btn.primary.big', { onclick: () => { root.hidden = true; onNew(themeId); } }, '새 발표 만들기'),
          h('button.btn.secondary.big', { onclick: async () => { if (await onOpen()) root.hidden = true; } }, '파일 열기')),
        h('p.muted.open-hint', {}, '한글 문서(hwp · hwpx)도 열어서 슬라이드로 만들 수 있어요'),
        h('ul.perks', {}, ['슬라이드 수 제한 없음', '워터마크 없음', '광고 · 로그인 없음', '내 컴퓨터 안에서만 처리'].map((t) => h('li', {}, t)))),
      recentBox));
  };
  draw();
  root.hidden = false;
}
