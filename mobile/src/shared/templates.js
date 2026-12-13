// Free slide templates (cover · contents · body · photo · closing). Colors are theme tokens, so every
// template follows whichever theme/font the deck uses.
import { makeSlide, makeText, makeShape, makeImage, makeTable } from './deck.js';

export const CATEGORIES = [
  { id: 'cover', label: '표지' },
  { id: 'toc', label: '목차' },
  { id: 'body', label: '본문' },
  { id: 'photo', label: '사진' },
  { id: 'closing', label: '마무리' },
];

const T = (x, y, w, h, text, o = {}) => makeText({ x, y, w, h, text, ...o });
const S = (shape, x, y, w, h, o = {}) => makeShape({ shape, x, y, w, h, ...o });
const I = (x, y, w, h, o = {}) => makeImage({ x, y, w, h, ...o });
const H = { font: 'heading', bold: true };
const title = (text = '제목을 입력하세요') => T(80, 56, 1120, 90, text, { ...H, size: 52, valign: 'middle' });
const bar = () => S('rect', 80, 150, 96, 8, { fill: 'accent' });

export const TEMPLATES = [
  // ── 표지 ──────────────────────────────────────────────
  { id: 'cover-bold', name: '큼직한 표지', category: 'cover', make: () => makeSlide({
    bg: 'accent', notes: '', elements: [
      S('ellipse', 880, -120, 560, 560, { fill: 'accent2' }),
      S('ellipse', 1000, 420, 380, 380, { fill: 'surface' }),
      T(96, 200, 860, 190, '발표 제목을\n입력하세요', { ...H, size: 76, color: 'white', valign: 'bottom', lineHeight: 1.15 }),
      T(96, 420, 760, 60, '부제목 또는 한 줄 소개', { size: 32, color: 'white' }),
      T(96, 600, 760, 40, '발표자 이름 · 2026.01.01', { size: 22, color: 'white' }),
    ] }) },
  { id: 'cover-simple', name: '심플한 표지', category: 'cover', make: () => makeSlide({
    elements: [
      S('rect', 96, 250, 120, 10, { fill: 'accent' }),
      T(96, 280, 1000, 120, '발표 제목을 입력하세요', { ...H, size: 68, valign: 'middle' }),
      T(96, 410, 1000, 60, '부제목 또는 한 줄 소개', { size: 30, color: 'sub' }),
      T(96, 610, 800, 40, '발표자 이름 · 2026.01.01', { size: 22, color: 'sub' }),
    ] }) },
  { id: 'cover-photo', name: '사진 표지', category: 'cover', make: () => makeSlide({
    elements: [
      I(640, 0, 640, 720, { fit: 'cover' }),
      S('rect', 80, 220, 96, 8, { fill: 'accent' }),
      T(80, 250, 520, 200, '발표 제목을\n입력하세요', { ...H, size: 56, lineHeight: 1.2 }),
      T(80, 470, 520, 60, '부제목 또는 한 줄 소개', { size: 26, color: 'sub' }),
      T(80, 620, 520, 40, '발표자 이름 · 2026.01.01', { size: 20, color: 'sub' }),
    ] }) },

  // ── 목차 ──────────────────────────────────────────────
  { id: 'toc-list', name: '번호 목차', category: 'toc', make: () => makeSlide({
    elements: [
      title('목차'), bar(),
      ...[1, 2, 3, 4].flatMap((n, i) => [
        T(120, 210 + i * 110, 120, 80, String(n).padStart(2, '0'), { ...H, size: 56, color: 'accent', valign: 'middle' }),
        T(260, 210 + i * 110, 880, 80, ['시작하며', '현황과 문제', '해결 방법', '정리와 다음 단계'][i], { size: 36, valign: 'middle' }),
        ...(i < 3 ? [S('rect', 120, 300 + i * 110, 1040, 2, { fill: 'line' })] : []),
      ]),
    ] }) },
  { id: 'toc-cards', name: '카드 목차', category: 'toc', make: () => makeSlide({
    elements: [
      title('오늘 이야기할 내용'),
      ...[0, 1, 2, 3].flatMap((i) => [
        S('round', 80 + i * 290, 220, 260, 380, { fill: 'surface', stroke: 'line', strokeWidth: 2, radius: 28 }),
        S('ellipse', 112 + i * 290, 252, 72, 72, { fill: i % 2 ? 'accent2' : 'accent' }),
        T(112 + i * 290, 252, 72, 72, String(i + 1), { ...H, size: 36, color: 'white', align: 'center', valign: 'middle' }),
        T(112 + i * 290, 350, 196, 60, ['주제 하나', '주제 둘', '주제 셋', '주제 넷'][i], { ...H, size: 30 }),
        T(112 + i * 290, 420, 196, 150, '한두 줄로 간단히 설명해 주세요.', { size: 22, color: 'sub' }),
      ]),
    ] }) },

  // ── 본문 ──────────────────────────────────────────────
  { id: 'body-bullets', name: '글머리 목록', category: 'body', make: () => makeSlide({
    elements: [
      title(), bar(),
      T(80, 190, 1120, 460, '첫 번째 핵심 내용\n두 번째 핵심 내용\n세 번째 핵심 내용\n네 번째 핵심 내용', { size: 36, bullet: true, lineHeight: 1.6 }),
    ] }) },
  { id: 'body-two-column', name: '두 단 비교', category: 'body', make: () => makeSlide({
    elements: [
      title(), bar(),
      S('round', 80, 190, 540, 450, { fill: 'surface', stroke: 'line', strokeWidth: 2, radius: 24 }),
      S('round', 660, 190, 540, 450, { fill: 'surface', stroke: 'line', strokeWidth: 2, radius: 24 }),
      T(116, 214, 468, 56, '왼쪽 제목', { ...H, size: 34, color: 'accent' }),
      T(116, 290, 468, 320, '내용을 입력하세요\n내용을 입력하세요\n내용을 입력하세요', { size: 26, bullet: true, lineHeight: 1.5 }),
      T(696, 214, 468, 56, '오른쪽 제목', { ...H, size: 34, color: 'accent2' }),
      T(696, 290, 468, 320, '내용을 입력하세요\n내용을 입력하세요\n내용을 입력하세요', { size: 26, bullet: true, lineHeight: 1.5 }),
    ] }) },
  { id: 'body-table', name: '표 정리', category: 'body', make: () => makeSlide({
    elements: [
      title(), bar(),
      makeTable({ x: 80, y: 200, w: 1120, h: 360, size: 26, rows: [['구분', '내용', '비고'], ['항목 1', '', ''], ['항목 2', '', ''], ['항목 3', '', '']] }),
    ] }) },
  { id: 'body-steps', name: '3단계 흐름', category: 'body', make: () => makeSlide({
    elements: [
      title(), bar(),
      S('rect', 200, 300, 880, 6, { fill: 'line' }),
      ...[0, 1, 2].flatMap((i) => [
        S('ellipse', 160 + i * 380, 252, 100, 100, { fill: ['accent', 'accent2', 'accent'][i] }),
        T(160 + i * 380, 252, 100, 100, String(i + 1), { ...H, size: 48, color: 'white', align: 'center', valign: 'middle' }),
        T(110 + i * 380, 380, 200, 50, ['준비', '실행', '마무리'][i], { ...H, size: 34, align: 'center' }),
        T(90 + i * 380, 440, 240, 150, '단계 설명을\n짧게 적어 주세요.', { size: 24, color: 'sub', align: 'center' }),
      ]),
    ] }) },
  { id: 'body-quote', name: '강조 문장', category: 'body', make: () => makeSlide({
    elements: [
      S('rect', 120, 190, 12, 340, { fill: 'accent' }),
      T(170, 170, 960, 380, '기억하셨으면 하는\n핵심 한 문장을 크게 보여 주세요.', { ...H, size: 56, valign: 'middle', lineHeight: 1.3 }),
      T(170, 580, 960, 50, '— 출처 또는 이름', { size: 26, color: 'sub' }),
    ] }) },

  // ── 사진 ──────────────────────────────────────────────
  { id: 'photo-full', name: '사진 가득', category: 'photo', make: () => makeSlide({
    bg: '#1F1B17', elements: [
      I(0, 0, 1280, 720, { fit: 'cover' }),
      S('rect', 0, 560, 1280, 160, { fill: '#1F1B17' }),
      T(80, 580, 1120, 70, '사진 제목', { ...H, size: 44, color: 'white', valign: 'middle' }),
      T(80, 646, 1120, 40, '사진에 대한 짧은 설명', { size: 22, color: 'white' }),
    ] }) },
  { id: 'photo-side', name: '사진 + 설명', category: 'photo', make: () => makeSlide({
    elements: [
      I(80, 80, 560, 560, { fit: 'cover', radius: 28 }),
      T(690, 110, 510, 100, '제목을 입력하세요', { ...H, size: 46, valign: 'middle' }),
      S('rect', 690, 220, 96, 8, { fill: 'accent' }),
      T(690, 260, 510, 360, '사진에 대한 설명을\n여기에 적어 주세요.\n\n핵심만 두세 줄이면 충분해요.', { size: 28, color: 'sub', lineHeight: 1.5 }),
    ] }) },
  { id: 'photo-trio', name: '사진 세 장', category: 'photo', make: () => makeSlide({
    elements: [
      title(),
      ...[0, 1, 2].flatMap((i) => [
        I(80 + i * 380, 190, 340, 340, { fit: 'cover', radius: 24 }),
        T(80 + i * 380, 548, 340, 50, ['첫 번째', '두 번째', '세 번째'][i], { ...H, size: 30 }),
        T(80 + i * 380, 598, 340, 60, '짧은 설명', { size: 22, color: 'sub' }),
      ]),
    ] }) },

  // ── 마무리 ────────────────────────────────────────────
  { id: 'closing-thanks', name: '감사합니다', category: 'closing', make: () => makeSlide({
    bg: 'accent', elements: [
      S('ellipse', -160, 400, 520, 520, { fill: 'accent2' }),
      T(140, 230, 1000, 150, '감사합니다', { ...H, size: 96, color: 'white', align: 'center', valign: 'middle' }),
      T(140, 400, 1000, 50, '들어 주셔서 고맙습니다', { size: 32, color: 'white', align: 'center' }),
    ] }) },
  { id: 'closing-contact', name: '질문 · 연락처', category: 'closing', make: () => makeSlide({
    elements: [
      T(96, 150, 1000, 110, '질문 있으세요?', { ...H, size: 72, valign: 'middle' }),
      S('rect', 96, 280, 120, 10, { fill: 'accent' }),
      T(96, 330, 1000, 200, '이름 · 소속\n이메일 주소\n전화번호 또는 SNS', { size: 32, color: 'sub', lineHeight: 1.6 }),
    ] }) },
];

export const BLANK_TEMPLATE = { id: 'blank', name: '빈 슬라이드', category: 'blank', make: () => makeSlide() };

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) || (id === 'blank' ? BLANK_TEMPLATE : undefined);
}

/** A new slide from a template (fresh ids every time). */
export function slideFromTemplate(id) {
  const t = getTemplate(id);
  if (!t) throw new Error(`알 수 없는 템플릿: ${id}`);
  return t.make();
}

export function templatesByCategory(category) {
  return TEMPLATES.filter((t) => t.category === category);
}

/** The slides a brand-new deck starts with. */
export const STARTER_TEMPLATES = ['cover-simple', 'body-bullets', 'closing-thanks'];
