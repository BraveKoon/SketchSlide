// Everything the app can do, as shown on the home, search and tool screens.
import type { ExportKind } from './components/Sheets';

export type ToolId = 'new' | 'template' | 'hwp' | 'open' | 'present' | 'pptx' | 'pdf' | 'photos' | 'zip' | 'file';
export type CategoryId = 'make' | 'import' | 'present' | 'export';
export interface ToolInfo { id: ToolId; category: CategoryId; icon: string; title: string; desc: string; run: string; words: string; exportAs?: ExportKind }

export const CATEGORIES: ReadonlyArray<{ id: CategoryId | 'all'; label: string }> = [
  { id: 'all', label: '전체' }, { id: 'make', label: '만들기' }, { id: 'import', label: '가져오기' }, { id: 'present', label: '발표' }, { id: 'export', label: '내보내기' },
];

export const TOOLS: readonly ToolInfo[] = [
  { id: 'new', category: 'make', icon: '✨', title: '새 발표', desc: '색 테마를 고르면 표지·본문·마무리가 준비돼요', run: '발표 만들기', words: '만들기 테마 색 시작' },
  { id: 'template', category: 'make', icon: '🧩', title: '템플릿으로 시작', desc: '필요한 슬라이드만 골라 한 번에 만들어요', run: '고른 슬라이드로 만들기', words: '표지 목차 본문 사진 표 마무리 디자인' },
  { id: 'hwp', category: 'import', icon: '📄', title: '한글 → 슬라이드', desc: 'hwp·hwpx의 글자, 표, 그림을 슬라이드로 옮겨요', run: '한글 파일 고르기', words: 'hwp hwpx 한컴 문서 변환 가져오기' },
  { id: 'open', category: 'import', icon: '📂', title: '발표 파일 열기', desc: '다른 기기에서 만든 SketchSlide 발표를 이어서 편집해요', run: '파일 고르기', words: 'sketchslide 불러오기 가져오기' },
  { id: 'present', category: 'present', icon: '▶️', title: '발표하기', desc: '전체 화면으로 발표하고 노트와 시간을 봐요', run: '발표 시작', words: '슬라이드쇼 노트 타이머 미리보기' },
  { id: 'pptx', category: 'export', icon: '📊', title: 'PPT로 저장', desc: '글자를 고칠 수 있는 PPTX 파일을 만들어요', run: 'PPTX 만들기', words: 'ppt pptx 파워포인트 내보내기 변환', exportAs: 'pptx' },
  { id: 'pdf', category: 'export', icon: '📕', title: 'PDF로 저장', desc: '어디서나 똑같이 보이는 PDF를 만들어요', run: 'PDF 만들기', words: 'pdf 내보내기 변환 인쇄', exportAs: 'pdf' },
  { id: 'photos', category: 'export', icon: '🖼', title: '사진 앨범에 저장', desc: '슬라이드를 한 장씩 PNG 사진으로 저장해요', run: '앨범에 저장', words: 'png 이미지 사진 내보내기 변환', exportAs: 'photos' },
  { id: 'zip', category: 'export', icon: '🗂', title: 'PNG 묶음', desc: '모든 슬라이드를 이미지로 만들어 ZIP 하나로 묶어요', run: 'PNG 묶음 만들기', words: 'png zip 이미지 압축 내보내기 변환', exportAs: 'zip' },
  { id: 'file', category: 'export', icon: '💾', title: 'SketchSlide 파일', desc: '다른 기기에서 이어서 편집할 수 있는 원본이에요', run: '파일 만들기', words: 'sketchslide 백업 원본 공유 내보내기', exportAs: 'file' },
];
export const getTool = (id: ToolId) => TOOLS.find((t) => t.id === id)!;
/** Tools that work on a deck the user already has. */
export const DECK_TOOLS = TOOLS.filter((t) => t.category === 'present' || t.category === 'export');

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
export const matches = (text: string, query: string) => query.trim().split(/\s+/).every((w) => norm(text).includes(norm(w)));
export const searchTools = (q: string) => TOOLS.filter((t) => matches(`${t.title} ${t.desc} ${t.words}`, q));

export function when(iso: string): string {
  const d = new Date(iso), min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  return `${d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`;
}
