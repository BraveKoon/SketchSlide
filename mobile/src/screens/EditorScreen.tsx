import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { SLIDE_W, SLIDE_H, fitInside, makeImage, makeShape, makeTable, makeText, visibleSlides, type Deck, type Element, type ImageEl, type Rect, type ShapeEl, type TableEl, type TextEl } from '../shared/deck';
import * as E from '../shared/edit';
import { slideFromTemplate } from '../shared/templates';
import { SHAPES } from '../shared/shapes';
import { resolveColor } from '../shared/themes';
import { pickPhoto } from '../media';
import { exportDeckFile, exportPdf, exportPngToPhotos, exportPngZip, exportPptx, shareFile } from '../exporter';
import { useEditor } from '../useEditor';
import { Button, Sheet, Tool } from '../components/ui';
import { EditorCanvas } from '../components/EditorCanvas';
import { ExportHost, type ExportHostHandle } from '../components/ExportHost';
import { SlideView } from '../components/SlideView';
import { ExportSheet, SlidesSheet, TableEditModal, TemplateSheet, TextEditModal, ThemeSheet, type ExportKind, type ExportState } from '../components/Sheets';
import { colors, radius } from '../theme';
import type { File } from 'expo-file-system';

const SWATCH_TOKENS = ['text', 'sub', 'accent', 'accent2', 'surface', 'bg', 'white'] as const;
type Mode = 'main' | 'color' | 'fill' | 'stroke' | 'headerFill' | 'align';

export function EditorScreen({ initial, onHome, onPresent, onChange }: {
  initial: Deck; onHome: () => void; onPresent: (deck: Deck, start: number) => void; onChange: (deck: Deck) => void;
}) {
  const ed = useEditor(initial);
  const { deck, slide, index, selected, update, setSelId } = ed;
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<Mode>('main');
  const [sheet, setSheet] = useState<null | 'template' | 'theme' | 'slides' | 'export' | 'shape'>(null);
  const [textEdit, setTextEdit] = useState<{ id: string; kind: 'text' | 'notes' | 'title' } | null>(null);
  const [tableEdit, setTableEdit] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportState>({ phase: 'idle' });
  const shareRef = useRef<{ file: File; mime: string; uti: string; title: string } | null>(null);
  const host = useRef<ExportHostHandle>(null);
  const stripRef = useRef<FlatList>(null);

  useEffect(() => { onChange(deck); }, [deck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMode('main'); }, [selected?.id]);
  useEffect(() => { try { stripRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }); } catch { /* list not measured yet */ } }, [index]);

  // canvas size: as wide as the screen allows, but leave room for the bars
  const reserved = 330;
  const canvasW = Math.max(200, Math.min(width - 20, ((height - reserved) * SLIDE_W) / SLIDE_H));

  // ── element helpers ────────────────────────────────────────────────────────
  const patch = useCallback((props: Record<string, unknown>, key?: string) => {
    if (selected) update((d) => E.updateElement(d, index, selected.id, props), key);
  }, [selected, update, index]);
  const addEl = (el: Element) => { update((d) => E.addElement(d, index, el)); setSelId(el.id); };
  const centered = (w: number, h: number) => ({ x: Math.round((SLIDE_W - w) / 2), y: Math.round((SLIDE_H - h) / 2), w, h });

  const addText = () => { const el = makeText({ ...centered(560, 90), text: '여기에 글자를 입력하세요' }); addEl(el); setTextEdit({ id: el.id, kind: 'text' }); };
  const addShape = (kind: string) => {
    setSheet(null);
    const line = kind === 'line', arrow = kind === 'arrow';
    addEl(makeShape({ shape: kind as ShapeEl['shape'], ...centered(line ? 400 : arrow ? 360 : 300, line ? 12 : arrow ? 160 : 240), ...(line ? { fill: null, stroke: 'accent', strokeWidth: 6 } : {}) }));
  };
  const addTable = () => addEl(makeTable(centered(900, 300)));
  const addPhoto = async (frameId?: string) => {
    const asset = await pickPhoto();
    if (!asset) return;
    update((d) => {
      const r = E.addAsset(d, asset);
      const target = frameId ?? (selected?.type === 'image' ? selected.id : null);
      if (target) return E.pruneAssets(E.updateElement(r.deck, index, target, { assetId: r.id }));
      const el = makeImage({ ...fitInside(asset.width, asset.height), assetId: r.id });
      setSelId(el.id);
      return E.addElement(r.deck, index, el);
    });
  };
  const onEditElement = (el: Element) => {
    if (el.type === 'text') setTextEdit({ id: el.id, kind: 'text' });
    else if (el.type === 'table') setTableEdit(el.id);
    else if (el.type === 'image') addPhoto(el.id);
  };
  const commitRect = (id: string, r: Rect) => update((d) => E.updateElement(d, index, id, { ...r }));
  const remove = () => { if (selected) { update((d) => E.removeElement(d, index, selected.id)); setSelId(null); } };
  const duplicate = () => { if (!selected) return; let id: string | null = null; update((d) => { const r = E.duplicateElement(d, index, selected.id); id = r.id; return r.deck; }); if (id) setSelId(id); };
  const alignTo = (m: Parameters<typeof E.alignRect>[1]) => { if (selected) commitRect(selected.id, E.alignRect(selected, m)); };
  const bump = (el: TextEl | TableEl) => ({ small: Math.max(8, el.size - (el.size >= 40 ? 4 : 2)), big: Math.min(300, el.size + (el.size >= 40 ? 4 : 2)) });

  // ── slide helpers ──────────────────────────────────────────────────────────
  const addSlide = (id: string) => { setSheet(null); update((d) => E.addSlide(d, slideFromTemplate(id), index)); ed.setIndex(index + 1); };
  const confirmDeleteSlide = (i: number) => {
    if (deck.slides.length === 1 && deck.slides[0].elements.length === 0) return;
    Alert.alert('슬라이드를 지울까요?', '되돌리기(↶)로 다시 살릴 수 있어요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => { update((d) => E.deleteSlide(d, i)); ed.setIndex(Math.min(index, Math.max(0, deck.slides.length - 2))); } },
    ]);
  };

  // ── export ─────────────────────────────────────────────────────────────────
  const runExport = async (kind: ExportKind) => {
    const progress = (label: string) => (done: number, total: number) => setExportState({ phase: 'working', label, done, total });
    const renderPng = (s: Parameters<ExportHostHandle['renderPng']>[0]) => host.current!.renderPng(s);
    try {
      let msg = '';
      if (kind === 'pptx') {
        setExportState({ phase: 'working', label: 'PowerPoint 파일을 만들고 있어요…', done: 0, total: 0 });
        shareRef.current = { file: await exportPptx(deck), mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', uti: 'org.openxmlformats.presentationml.presentation', title: 'PowerPoint 저장·공유' };
        msg = 'PowerPoint 파일이 만들어졌어요';
      } else if (kind === 'pdf') {
        setExportState({ phase: 'working', label: 'PDF를 만들고 있어요…', done: 0, total: visibleSlides(deck).length });
        shareRef.current = { file: await exportPdf(deck, renderPng, progress('PDF를 만들고 있어요…')), mime: 'application/pdf', uti: 'com.adobe.pdf', title: 'PDF 저장·공유' };
        msg = 'PDF가 만들어졌어요';
      } else if (kind === 'zip') {
        setExportState({ phase: 'working', label: '이미지를 만들고 있어요…', done: 0, total: visibleSlides(deck).length });
        shareRef.current = { file: await exportPngZip(deck, renderPng, progress('이미지를 만들고 있어요…')), mime: 'application/zip', uti: 'public.zip-archive', title: 'PNG 묶음 공유' };
        msg = 'PNG 묶음이 만들어졌어요';
      } else if (kind === 'photos') {
        setExportState({ phase: 'working', label: '사진 앨범에 저장하고 있어요…', done: 0, total: visibleSlides(deck).length });
        const n = await exportPngToPhotos(deck, renderPng, progress('사진 앨범에 저장하고 있어요…'));
        shareRef.current = null;
        msg = `사진 앨범에 ${n}장을 저장했어요`;
      } else {
        shareRef.current = { file: exportDeckFile(deck), mime: 'application/json', uti: 'public.json', title: 'SketchSlide 파일 저장·공유' };
        msg = 'SketchSlide 파일이 만들어졌어요';
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setExportState({ phase: 'done', message: msg, canShare: !!shareRef.current });
    } catch (e) {
      setExportState({ phase: 'error', message: `내보내는 중 문제가 생겼어요. ${e instanceof Error ? e.message : ''}` });
    }
  };
  const share = () => { const s = shareRef.current; if (s) shareFile(s.file, s.mime, s.uti, s.title).catch(() => {}); };

  // ── bottom bars ────────────────────────────────────────────────────────────
  const row = (children: React.ReactNode) => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolRow} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
  const swatchRow = (current: string | null | undefined, onPick: (c: string | null) => void, none?: boolean) => row(<>
    <Tool label="← 돌아가기" onPress={() => setMode('main')} />
    {none ? <Pressable accessibilityLabel="없음" onPress={() => onPick(null)} style={[styles.swatch, current == null && styles.swatchOn, { backgroundColor: '#fff' }]}><Text style={{ color: colors.sub }}>∅</Text></Pressable> : null}
    {SWATCH_TOKENS.map((t) => (
      <Pressable key={t} accessibilityLabel={`색 ${t}`} onPress={() => onPick(t)} style={[styles.swatch, current === t && styles.swatchOn, { backgroundColor: resolveColor(deck.theme, t) ?? '#000' }]} />
    ))}
  </>);

  const contextual = () => {
    if (!selected) return null;
    const common = (<>
      <Tool label="맞춤" onPress={() => setMode('align')} />
      <Tool label="복제" onPress={duplicate} />
      <Tool label="맨 앞" onPress={() => update((d) => E.reorderElement(d, index, selected.id, 'front'))} />
      <Tool label="맨 뒤" onPress={() => update((d) => E.reorderElement(d, index, selected.id, 'back'))} />
      <Tool label="삭제" danger onPress={remove} />
    </>);
    if (mode === 'align') return row(<>
      <Tool label="← 돌아가기" onPress={() => setMode('main')} />
      {([['left', '⇤ 왼쪽'], ['centerX', '↔ 가운데'], ['right', '오른쪽 ⇥'], ['top', '⤒ 위'], ['middleY', '↕ 가운데'], ['bottom', '아래 ⤓']] as const).map(([m, l]) => <Tool key={m} label={l} onPress={() => alignTo(m)} />)}
    </>);
    if (selected.type === 'text') {
      const t = selected;
      if (mode === 'color') return swatchRow(t.color, (c) => c && patch({ color: c }));
      const s = bump(t);
      return row(<>
        <Tool label="✎ 글자 고치기" on onPress={() => setTextEdit({ id: t.id, kind: 'text' })} />
        <Tool label="A−" onPress={() => patch({ size: s.small }, 'size')} /><Tool label={`${Math.round(t.size)}`} onPress={() => {}} disabled /><Tool label="A＋" onPress={() => patch({ size: s.big }, 'size')} />
        <Tool label="B" on={t.bold} onPress={() => patch({ bold: !t.bold })} /><Tool label="I" on={t.italic} onPress={() => patch({ italic: !t.italic })} />
        <Tool label="왼쪽" on={t.align === 'left'} onPress={() => patch({ align: 'left' })} /><Tool label="가운데" on={t.align === 'center'} onPress={() => patch({ align: 'center' })} /><Tool label="오른쪽" on={t.align === 'right'} onPress={() => patch({ align: 'right' })} />
        <Tool label="• 목록" on={t.bullet} onPress={() => patch({ bullet: !t.bullet })} />
        <Tool label={t.font === 'heading' ? '제목 글꼴' : '본문 글꼴'} onPress={() => patch({ font: t.font === 'heading' ? 'body' : 'heading' })} />
        <Tool label="색" onPress={() => setMode('color')} />
        {common}
      </>);
    }
    if (selected.type === 'shape') {
      const sh = selected;
      if (mode === 'fill') return swatchRow(sh.fill, (c) => patch({ fill: c }), true);
      if (mode === 'stroke') return swatchRow(sh.stroke, (c) => patch({ stroke: c, strokeWidth: c && !sh.strokeWidth ? 4 : sh.strokeWidth }), sh.shape !== 'line');
      return row(<>
        {sh.shape !== 'line' ? <Tool label="채우기 색" onPress={() => setMode('fill')} /> : null}
        <Tool label={sh.shape === 'line' ? '선 색' : '테두리 색'} onPress={() => setMode('stroke')} />
        <Tool label="굵기 −" onPress={() => patch({ strokeWidth: Math.max(sh.shape === 'line' ? 2 : 0, sh.strokeWidth - 2) }, 'sw')} /><Tool label="굵기 ＋" onPress={() => patch({ strokeWidth: Math.min(40, sh.strokeWidth + 2) }, 'sw')} />
        {sh.shape === 'round' ? <><Tool label="둥글게 −" onPress={() => patch({ radius: Math.max(0, sh.radius - 8) }, 'r')} /><Tool label="둥글게 ＋" onPress={() => patch({ radius: Math.min(160, sh.radius + 8) }, 'r')} /></> : null}
        {common}
      </>);
    }
    if (selected.type === 'image') {
      const im: ImageEl = selected;
      return row(<>
        <Tool label={im.assetId ? '사진 바꾸기' : '＋ 사진 고르기'} on onPress={() => addPhoto(im.id)} />
        <Tool label={im.fit === 'cover' ? '전체 보이기' : '꽉 채우기'} onPress={() => patch({ fit: im.fit === 'cover' ? 'contain' : 'cover' })} />
        <Tool label="모서리 −" onPress={() => patch({ radius: Math.max(0, im.radius - 8) }, 'r')} /><Tool label="모서리 ＋" onPress={() => patch({ radius: Math.min(200, im.radius + 8) }, 'r')} />
        {common}
      </>);
    }
    const tb = selected;
    if (mode === 'headerFill') return swatchRow(tb.headerFill, (c) => c && patch({ headerFill: c }));
    return row(<>
      <Tool label="✎ 내용 고치기" on onPress={() => setTableEdit(tb.id)} />
      <Tool label="행 −" onPress={() => update((d) => E.resizeTable(d, index, tb.id, 'removeRow'))} /><Tool label="행 ＋" onPress={() => update((d) => E.resizeTable(d, index, tb.id, 'addRow'))} />
      <Tool label="열 −" onPress={() => update((d) => E.resizeTable(d, index, tb.id, 'removeCol'))} /><Tool label="열 ＋" onPress={() => update((d) => E.resizeTable(d, index, tb.id, 'addCol'))} />
      <Tool label="A−" onPress={() => patch({ size: bump(tb).small }, 'size')} /><Tool label="A＋" onPress={() => patch({ size: bump(tb).big }, 'size')} />
      <Tool label="첫 줄 색" onPress={() => setMode('headerFill')} />
      <Tool label="첫 줄 강조" on={tb.headerRow} onPress={() => patch({ headerRow: !tb.headerRow })} /><Tool label="줄무늬" on={tb.stripe} onPress={() => patch({ stripe: !tb.stripe })} />
      {common}
    </>);
  };

  const editingEl = textEdit?.kind === 'text' ? slide.elements.find((e) => e.id === textEdit.id) : null;
  const tableEl = tableEdit ? (slide.elements.find((e) => e.id === tableEdit) as TableEl | undefined) ?? null : null;
  const hiddenCount = deck.slides.filter((s) => s.hidden).length;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
      {/* top bar */}
      <View style={styles.top}>
        <Pressable onPress={onHome} accessibilityRole="button" accessibilityLabel="홈으로" hitSlop={8} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
        <Pressable style={{ flex: 1 }} onPress={() => setTextEdit({ id: 'title', kind: 'title' })} accessibilityRole="button" accessibilityLabel={`발표 제목 ${deck.title}, 눌러서 바꾸기`}>
          <Text style={styles.title} numberOfLines={1}>{deck.title}</Text>
          <Text style={styles.saved}>자동 저장됨 · {index + 1}/{deck.slides.length}장</Text>
        </Pressable>
        <Pressable onPress={ed.undo} disabled={!ed.canUndo} accessibilityRole="button" accessibilityLabel="되돌리기" style={[styles.icon, !ed.canUndo && { opacity: 0.3 }]}><Text style={styles.iconText}>↶</Text></Pressable>
        <Pressable onPress={ed.redo} disabled={!ed.canRedo} accessibilityRole="button" accessibilityLabel="다시 실행" style={[styles.icon, !ed.canRedo && { opacity: 0.3 }]}><Text style={styles.iconText}>↷</Text></Pressable>
        <Button label="▶ 발표" onPress={() => onPresent(deck, index)} style={styles.topBtn} />
        <Button label="내보내기" variant="secondary" onPress={() => { setExportState({ phase: 'idle' }); setSheet('export'); }} style={styles.topBtn} />
      </View>

      {/* canvas */}
      <View style={styles.canvasArea}>
        <EditorCanvas deck={deck} slide={slide} width={canvasW} selectedId={selected?.id ?? null} onSelect={setSelId} onCommitRect={commitRect} onEdit={onEditElement} />
        {slide.hidden ? <Text style={styles.hiddenTag}>이 슬라이드는 발표에서 숨겨져 있어요</Text> : !selected && slide.elements.length > 0 ? <Text style={styles.hintTag}>글자·사진은 두 번 눌러서 고쳐요</Text> : null}
      </View>

      {/* slide strip */}
      <FlatList ref={stripRef} horizontal data={deck.slides} keyExtractor={(s) => s.id} showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={{ paddingHorizontal: 10, gap: 8, alignItems: 'center' }}
        onScrollToIndexFailed={() => {}} getItemLayout={(_, i) => ({ length: 112, offset: 10 + i * 112, index: i })}
        renderItem={({ item, index: i }) => (
          <Pressable onPress={() => ed.setIndex(i)} accessibilityRole="button" accessibilityLabel={`${i + 1}번 슬라이드${item.hidden ? ' (숨김)' : ''}`} style={[styles.stripItem, i === index && { borderColor: colors.accent }]}>
            <View style={{ opacity: item.hidden ? 0.4 : 1 }}><SlideView slide={item} theme={deck.theme} assets={deck.assets} width={96} /></View>
            <Text style={styles.stripNum}>{i + 1}</Text>
          </Pressable>
        )} />

      {/* contextual tools + main tools */}
      {selected ? <View style={styles.ctxBar}>{contextual()}</View> : null}
      <View style={styles.mainBar}>
        {row(<>
          <Tool label="＋ 슬라이드" on onPress={() => setSheet('template')} />
          <Tool label="Ｔ 글자" onPress={addText} />
          <Tool label="🖼 사진" onPress={() => addPhoto()} />
          <Tool label="◆ 도형" onPress={() => setSheet('shape')} />
          <Tool label="▦ 표" onPress={addTable} />
          <Tool label="🎨 테마" onPress={() => setSheet('theme')} />
          <Tool label="슬라이드 관리" onPress={() => setSheet('slides')} />
          <Tool label={slide.notes ? '📝 노트 ✓' : '📝 노트'} onPress={() => setTextEdit({ id: slide.id, kind: 'notes' })} />
        </>)}
      </View>

      {/* sheets & modals */}
      <TemplateSheet visible={sheet === 'template'} deck={deck} onPick={addSlide} onClose={() => setSheet(null)} />
      <ThemeSheet visible={sheet === 'theme'} deck={deck} onTheme={(id) => update((d) => E.applyTheme(d, id))} onFonts={(id) => update((d) => E.applyFontPair(d, id))} onClose={() => setSheet(null)} />
      <SlidesSheet visible={sheet === 'slides'} deck={deck} index={index} onClose={() => setSheet(null)}
        onSelect={(i) => { ed.setIndex(i); setSheet(null); }}
        onMove={(from, to) => { update((d) => E.moveSlide(d, from, to)); ed.setIndex(to); }}
        onDuplicate={(i) => { update((d) => E.duplicateSlide(d, i)); ed.setIndex(i + 1); }}
        onToggleHidden={(i) => update((d) => E.toggleHidden(d, i))}
        onDelete={confirmDeleteSlide} />
      <ExportSheet visible={sheet === 'export'} state={exportState} hidden={hiddenCount} onStart={runExport} onShare={share} onBack={() => setExportState({ phase: 'idle' })} onClose={() => setSheet(null)} />
      <Sheet visible={sheet === 'shape'} title="도형 넣기" onClose={() => setSheet(null)}>
        <View style={styles.shapeGrid}>{SHAPES.map((s) => <Tool key={s.id} wide label={s.label} onPress={() => addShape(s.id)} />)}</View>
      </Sheet>
      <TextEditModal visible={!!textEdit} title={textEdit?.kind === 'notes' ? '발표자 노트' : textEdit?.kind === 'title' ? '발표 제목' : '글자 고치기'}
        initial={textEdit?.kind === 'notes' ? slide.notes : textEdit?.kind === 'title' ? deck.title : editingEl?.type === 'text' ? editingEl.text : ''}
        onCancel={() => setTextEdit(null)}
        onDone={(t) => {
          if (textEdit?.kind === 'notes') update((d) => E.setNotes(d, index, t));
          else if (textEdit?.kind === 'title') update((d) => E.setTitle(d, t.trim() || '제목 없는 발표'));
          else if (textEdit) update((d) => E.updateElement(d, index, textEdit.id, { text: t }));
          setTextEdit(null);
        }} />
      <TableEditModal visible={!!tableEl} table={tableEl} onCancel={() => setTableEdit(null)}
        onDone={(rows) => { if (tableEdit) update((d) => E.updateElement(d, index, tableEdit, { rows })); setTableEdit(null); }} />
      <ExportHost ref={host} deck={deck} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  back: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 34, lineHeight: 36, color: colors.text },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  saved: { fontSize: 11, color: colors.sub },
  icon: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 24, color: colors.text },
  topBtn: { minHeight: 40, paddingHorizontal: 10, borderRadius: radius.sm + 2 },
  canvasArea: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 120 },
  hiddenTag: { position: 'absolute', bottom: 6, color: colors.sub, fontSize: 12, fontWeight: '700' },
  hintTag: { position: 'absolute', bottom: 6, color: colors.sub, fontSize: 12 },
  strip: { flexGrow: 0, height: 92, backgroundColor: colors.sunken },
  stripItem: { borderWidth: 2.5, borderColor: 'transparent', borderRadius: 8, overflow: 'hidden' },
  stripNum: { position: 'absolute', left: 4, top: 2, fontSize: 10, fontWeight: '800', color: colors.sub },
  ctxBar: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  mainBar: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  toolRow: { gap: 8, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center' },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderColor: colors.accent, borderWidth: 3.5 },
  shapeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
