// Color themes and font pairs. Elements refer to colors by TOKEN ("accent", "text"…), so switching
// the theme restyles the whole deck at once.

export const COLOR_TOKENS = ['bg', 'surface', 'text', 'sub', 'accent', 'accent2', 'line'];

export const THEMES = [
  { id: 'sketch', name: '스케치', colors: { bg: '#F4F1EA', surface: '#FFFFFF', text: '#2B2623', sub: '#7A7066', accent: '#D97757', accent2: '#3E6B5B', line: '#E0D8C7' } },
  { id: 'ocean', name: '바다', colors: { bg: '#EEF4F8', surface: '#FFFFFF', text: '#12293A', sub: '#5B7284', accent: '#2D7FB8', accent2: '#F2A33A', line: '#D3E1EA' } },
  { id: 'forest', name: '숲', colors: { bg: '#F1F4EC', surface: '#FFFFFF', text: '#1F2D22', sub: '#66756A', accent: '#4E8B5A', accent2: '#C9863A', line: '#D9E1D0' } },
  { id: 'berry', name: '베리', colors: { bg: '#FBF1F3', surface: '#FFFFFF', text: '#3A1E28', sub: '#8A6573', accent: '#C2415D', accent2: '#4B6FA8', line: '#F0D5DC' } },
  { id: 'sun', name: '햇살', colors: { bg: '#FFF8E6', surface: '#FFFFFF', text: '#3B2F10', sub: '#85763F', accent: '#E8A317', accent2: '#D9534F', line: '#F0E2B6' } },
  { id: 'paper', name: '종이', colors: { bg: '#FAF6EC', surface: '#FFFFFF', text: '#2E2A22', sub: '#7D7566', accent: '#9C4A2F', accent2: '#5A6B3B', line: '#E6DEC9' } },
  { id: 'night', name: '밤', colors: { bg: '#1E1B2E', surface: '#2A2640', text: '#F3F0FF', sub: '#A9A3C9', accent: '#FF8A5C', accent2: '#7BD3C0', line: '#3C3760' } },
  { id: 'mono', name: '모노', colors: { bg: '#FFFFFF', surface: '#F3F3F1', text: '#111111', sub: '#6B6B6B', accent: '#111111', accent2: '#D97757', line: '#DDDDDD' } },
];

/**
 * Font families. `css` is for the desktop canvas, `ios` for React Native, `pptx` is the typeface
 * name written into .pptx files (PowerPoint substitutes if a machine lacks it).
 */
export const FONTS = {
  gothic: { id: 'gothic', label: '고딕', css: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif', ios: undefined, pptx: 'Malgun Gothic' },
  myeongjo: { id: 'myeongjo', label: '명조', css: '"Apple Myungjo","Batang","Noto Serif KR",serif', ios: 'AppleMyungjo', pptx: 'Batang' },
  modern: { id: 'modern', label: '모던', css: '"Helvetica Neue",Arial,"Apple SD Gothic Neo","Malgun Gothic",sans-serif', ios: 'HelveticaNeue', pptx: 'Arial' },
  display: { id: 'display', label: '클래식 영문', css: 'Georgia,"Apple Myungjo","Batang",serif', ios: 'Georgia', pptx: 'Georgia' },
  mono: { id: 'mono', label: '고정폭', css: 'Menlo,Consolas,"Courier New",monospace', ios: 'Menlo', pptx: 'Consolas' },
};

export const FONT_PAIRS = [
  { id: 'clean', name: '깔끔한 고딕', heading: 'gothic', body: 'gothic' },
  { id: 'classic', name: '단정한 명조', heading: 'myeongjo', body: 'myeongjo' },
  { id: 'mix', name: '명조 제목 + 고딕 본문', heading: 'myeongjo', body: 'gothic' },
  { id: 'modern', name: '모던', heading: 'modern', body: 'modern' },
  { id: 'code', name: '고정폭 제목', heading: 'mono', body: 'gothic' },
];

export const DEFAULT_THEME_ID = 'sketch';

export function getTheme(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  return { id: t.id, name: t.name, colors: { ...t.colors }, fonts: { heading: 'gothic', body: 'gothic' } };
}

/** Resolve a color reference (token | #hex | 'white' | 'black' | 'none'|null) to #RRGGBB or null. */
export function resolveColor(theme, ref) {
  if (ref == null || ref === 'none') return null;
  if (ref === 'white') return '#FFFFFF';
  if (ref === 'black') return '#000000';
  if (typeof ref === 'string' && ref[0] === '#') return ref;
  return (theme && theme.colors && theme.colors[ref]) || '#000000';
}

/** Font family object for a text element's role ('heading' | 'body'). */
export function fontFor(theme, role) {
  const id = (theme && theme.fonts && theme.fonts[role === 'heading' ? 'heading' : 'body']) || 'gothic';
  return FONTS[id] || FONTS.gothic;
}

/** Black or white, whichever reads better on the given background. */
export function readableOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#000000';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#000000' : '#FFFFFF';
}
