import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Deck, Slide, TableEl } from '../shared/deck';
import { CATEGORIES, TEMPLATES, BLANK_TEMPLATE } from '../shared/templates';
import { THEMES, FONT_PAIRS, FONTS } from '../shared/themes';
import { currentFontPairId } from '../shared/edit';
import { Button, Chip, Label, Sheet, Tool } from './ui';
import { SlideView } from './SlideView';
import { colors, radius } from '../theme';

// ── template picker ──────────────────────────────────────────────────────────
export function TemplateSheet({ visible, deck, onPick, onClose }: { visible: boolean; deck: Deck; onPick: (id: string) => void; onClose: () => void }) {
  const [cat, setCat] = useState('cover');
  const { width } = useWindowDimensions();
  const w = Math.min(260, (width - 36 - 12) / 2);
  const list = cat === 'blank' ? [BLANK_TEMPLATE] : TEMPLATES.filter((t) => t.category === cat);
  return (
    <Sheet visible={visible} title="어떤 슬라이드를 추가할까요?" onClose={onClose} tall>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {[...CATEGORIES, { id: 'blank', label: '빈 슬라이드' }].map((c) => <Chip key={c.id} label={c.label} selected={cat === c.id} onPress={() => setCat(c.id)} />)}
      </ScrollView>
      <View style={styles.grid}>
        {list.map((t) => (
          <Pressable key={t.id} onPress={() => onPick(t.id)} accessibilityRole="button" accessibilityLabel={`${t.name} 템플릿 추가`} style={({ pressed }) => [styles.tpl, { width: w + 12 }, pressed && { opacity: 0.7 }]}>
            <View style={styles.thumbFrame}><SlideView slide={t.make()} theme={deck.theme} assets={deck.assets} width={w} editing /></View>
            <Text style={styles.tplName}>{t.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>무료 템플릿 {TEMPLATES.length}종 · 지금 쓰는 색·글꼴이 자동으로 적용돼요.</Text>
    </Sheet>
  );
}

// ── theme + fonts ────────────────────────────────────────────────────────────
export function ThemeSheet({ visible, deck, onTheme, onFonts, onClose }: { visible: boolean; deck: Deck; onTheme: (id: string) => void; onFonts: (id: string) => void; onClose: () => void }) {
  const fontPair = currentFontPairId(deck);
  return (
    <Sheet visible={visible} title="테마" onClose={onClose}>
      <Text style={styles.note}>누르면 모든 슬라이드의 색과 글꼴이 한 번에 바뀌어요.</Text>
      <Label>색 테마</Label>
      <View style={styles.themeGrid}>
        {THEMES.map((t) => (
          <Pressable key={t.id} onPress={() => onTheme(t.id)} accessibilityRole="radio" accessibilityState={{ selected: deck.theme.id === t.id }} accessibilityLabel={`${t.name} 테마`}
            style={[styles.themeCard, deck.theme.id === t.id && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
            <View style={[styles.themeSample, { backgroundColor: t.colors.bg, borderColor: t.colors.line }]}>
              {(['accent', 'accent2', 'text'] as const).map((c) => <View key={c} style={{ flex: 1, height: 12, borderRadius: 4, backgroundColor: t.colors[c] }} />)}
            </View>
            <Text style={styles.themeName}>{t.name}</Text>
          </Pressable>
        ))}
      </View>
      <Label>글꼴</Label>
      {FONT_PAIRS.map((p) => (
        <Pressable key={p.id} onPress={() => onFonts(p.id)} accessibilityRole="radio" accessibilityState={{ selected: fontPair === p.id }}
          style={[styles.fontRow, fontPair === p.id && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, fontFamily: FONTS[p.heading].ios }}>가나다 Abc</Text>
          <Text style={{ color: colors.sub, fontSize: 13 }}>{p.name}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

// ── slide manager: reorder / duplicate / hide / delete ──────────────────────
export function SlidesSheet({ visible, deck, index, onSelect, onMove, onDuplicate, onToggleHidden, onDelete, onClose }: {
  visible: boolean; deck: Deck; index: number; onSelect: (i: number) => void; onMove: (from: number, to: number) => void;
  onDuplicate: (i: number) => void; onToggleHidden: (i: number) => void; onDelete: (i: number) => void; onClose: () => void;
}) {
  return (
    <Sheet visible={visible} title={`슬라이드 ${deck.slides.length}장`} onClose={onClose} tall>
      <Text style={styles.note}>▲ ▼ 로 순서를 바꾸고, 숨긴 슬라이드는 발표·PDF·PNG에서 빠져요.</Text>
      {deck.slides.map((s: Slide, i) => (
        <View key={s.id} style={[styles.slideRow, i === index && { borderColor: colors.accent }]}>
          <Pressable onPress={() => onSelect(i)} accessibilityRole="button" accessibilityLabel={`${i + 1}번 슬라이드 열기`} style={{ opacity: s.hidden ? 0.4 : 1 }}>
            <View style={styles.thumbFrame}><SlideView slide={s} theme={deck.theme} assets={deck.assets} width={136} /></View>
          </Pressable>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.slideNum}>{i + 1}번{s.hidden ? ' · 숨김' : ''}</Text>
            <View style={styles.rowWrap}>
              <Tool label="▲" disabled={i === 0} onPress={() => onMove(i, i - 1)} />
              <Tool label="▼" disabled={i === deck.slides.length - 1} onPress={() => onMove(i, i + 1)} />
              <Tool label="복제" onPress={() => onDuplicate(i)} />
            </View>
            <View style={styles.rowWrap}>
              <Tool label={s.hidden ? '숨김 해제' : '숨기기'} on={s.hidden} onPress={() => onToggleHidden(i)} />
              <Tool label="삭제" danger onPress={() => onDelete(i)} />
            </View>
          </View>
        </View>
      ))}
    </Sheet>
  );
}

// ── export ───────────────────────────────────────────────────────────────────
export type ExportKind = 'pptx' | 'pdf' | 'photos' | 'zip' | 'file';
export type ExportState =
  | { phase: 'idle' }
  | { phase: 'working'; label: string; done: number; total: number }
  | { phase: 'done'; message: string; canShare: boolean }
  | { phase: 'error'; message: string };

export function ExportSheet({ visible, state, hidden, onStart, onShare, onBack, onClose }: {
  visible: boolean; state: ExportState; hidden: number; onStart: (k: ExportKind) => void; onShare: () => void; onBack: () => void; onClose: () => void;
}) {
  const working = state.phase === 'working';
  const items: Array<[ExportKind, string, string]> = [
    ['pptx', 'PowerPoint (.pptx)', '파워포인트·키노트에서 고칠 수 있어요'],
    ['pdf', 'PDF', '보내거나 인쇄하기 좋아요'],
    ['photos', '사진 앨범에 PNG로 저장', '슬라이드마다 한 장씩 (1920×1080)'],
    ['zip', 'PNG 묶음 (.zip) 공유', '메일·파일 앱으로 한 번에 보내요'],
    ['file', 'SketchSlide 파일', '다른 기기에서 다시 열어 고칠 수 있어요'],
  ];
  return (
    <Sheet visible={visible} title="내보내기" onClose={working ? () => {} : onClose}>
      {state.phase === 'idle' || state.phase === 'error' ? (
        <View style={{ gap: 8 }}>
          {state.phase === 'error' ? <Text style={styles.error}>{state.message}</Text> : null}
          {items.map(([k, t, d]) => (
            <Pressable key={k} onPress={() => onStart(k)} accessibilityRole="button" accessibilityLabel={t} style={({ pressed }) => [styles.exportItem, pressed && { backgroundColor: colors.sunken }]}>
              <Text style={styles.exportTitle}>{t}</Text><Text style={styles.exportDesc}>{d}</Text>
            </Pressable>
          ))}
          {hidden > 0 ? <Text style={styles.note}>숨긴 슬라이드 {hidden}장은 PDF·PNG에서 빠지고, PowerPoint 파일에서는 숨김 상태로 들어가요.</Text> : null}
          <Text style={styles.free}>워터마크 · 광고 · 로그인 없음 · 모든 처리는 이 기기 안에서만 해요</Text>
        </View>
      ) : null}
      {state.phase === 'working' ? (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.exportTitle}>{state.label}</Text>
          {state.total > 0 ? <Text style={styles.exportDesc}>{Math.min(state.done + 1, state.total)} / {state.total}</Text> : null}
        </View>
      ) : null}
      {state.phase === 'done' ? (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
          <View style={styles.check}><Text style={styles.checkText}>✓</Text></View>
          <Text style={styles.exportTitle}>{state.message}</Text>
          {state.canShare ? <Button big label="공유 / 파일에 저장" onPress={onShare} style={{ alignSelf: 'stretch' }} /> : null}
          <Button variant="secondary" label="다른 형식으로 내보내기" onPress={onBack} style={{ alignSelf: 'stretch' }} />
          <Button variant="ghost" label="닫기" onPress={onClose} style={{ alignSelf: 'stretch' }} />
        </View>
      ) : null}
    </Sheet>
  );
}

// ── text inputs ──────────────────────────────────────────────────────────────
function InputModal({ visible, title, onDone, onCancel, children }: { visible: boolean; title: string; onDone: () => void; onCancel: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.modalBackdrop}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Button variant="ghost" label="취소" onPress={onCancel} />
              <Text style={styles.modalTitle}>{title}</Text>
              <Button label="완료" onPress={onDone} />
            </View>
            {children}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export function TextEditModal({ visible, title, initial, onDone, onCancel }: { visible: boolean; title: string; initial: string; onDone: (t: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  useEffect(() => { if (visible) setText(initial); }, [visible, initial]);
  return (
    <InputModal visible={visible} title={title} onDone={() => onDone(text)} onCancel={onCancel}>
      <TextInput value={text} onChangeText={setText} multiline autoFocus selectTextOnFocus style={styles.bigInput} placeholder="내용을 입력하세요" placeholderTextColor={colors.sub} textAlignVertical="top" accessibilityLabel={title} />
    </InputModal>
  );
}

export function TableEditModal({ visible, table, onDone, onCancel }: { visible: boolean; table: TableEl | null; onDone: (rows: string[][]) => void; onCancel: () => void }) {
  const [rows, setRows] = useState<string[][]>([]);
  useEffect(() => { if (visible && table) setRows(table.rows.map((r) => [...r])); }, [visible, table]);
  return (
    <InputModal visible={visible} title="표 내용" onDone={() => onDone(rows)} onCancel={onCancel}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 8 }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map((cell, c) => (
              <TextInput key={c} value={cell} onChangeText={(v) => setRows((rs) => rs.map((rr, ri) => (ri === r ? rr.map((cc, ci) => (ci === c ? v : cc)) : rr)))}
                style={[styles.cellInput, r === 0 && table?.headerRow && { backgroundColor: colors.accentSoft, fontWeight: '700' }]} placeholder={r === 0 ? '제목' : ''} placeholderTextColor={colors.sub} accessibilityLabel={`${r + 1}행 ${c + 1}열`} />
            ))}
          </View>
        ))}
      </ScrollView>
    </InputModal>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  tpl: { padding: 6, borderRadius: radius.md, alignItems: 'center', gap: 6 },
  thumbFrame: { borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  tplName: { fontWeight: '700', color: colors.text, fontSize: 14 },
  note: { color: colors.sub, fontSize: 13, marginTop: 6, lineHeight: 19 },
  free: { color: colors.accentPress, fontWeight: '700', fontSize: 13, textAlign: 'center', marginTop: 8 },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeCard: { width: '23%', minWidth: 74, flexGrow: 1, borderWidth: 2, borderColor: 'transparent', borderRadius: radius.md - 2, padding: 5, gap: 4, alignItems: 'center' },
  themeSample: { width: '100%', height: 44, borderRadius: 8, borderWidth: 1.5, flexDirection: 'row', alignItems: 'flex-end', gap: 4, padding: 6 },
  themeName: { fontWeight: '700', fontSize: 13, color: colors.text },
  fontRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 2, borderColor: 'transparent', borderRadius: radius.md - 2, padding: 12 },
  slideRow: { flexDirection: 'row', gap: 12, padding: 8, marginTop: 10, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border },
  slideNum: { fontWeight: '800', color: colors.text, fontSize: 15 },
  rowWrap: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  exportItem: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 14, gap: 2 },
  exportTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  exportDesc: { fontSize: 13, color: colors.sub },
  error: { color: colors.danger, fontWeight: '700', marginBottom: 4 },
  check: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 30, color: colors.accentPress, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: colors.bg },
  modalCard: { flex: 1 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  bigInput: { flex: 1, margin: 12, padding: 14, backgroundColor: colors.surface, borderRadius: radius.md, fontSize: 20, color: colors.text, borderWidth: 1.5, borderColor: colors.border },
  cellInput: { flex: 1, minHeight: 46, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 10, fontSize: 16, color: colors.text },
});
