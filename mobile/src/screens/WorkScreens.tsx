import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { createDeck, type Deck } from '../shared/deck';
import { THEMES } from '../shared/themes';
import { slideFromTemplate, STARTER_TEMPLATES, TEMPLATES } from '../shared/templates';
import { openDeck, type DeckMeta } from '../storage';
import { DECK_TOOLS, getTool, when, type ToolId } from '../tools';
import { useExporter } from '../useExporter';
import { DeckRow, Empty, Field, TaskPage, ToolGrid } from '../components/nav';
import { ExportHost } from '../components/ExportHost';
import { SlideView } from '../components/SlideView';
import { Button, Label, Sheet } from '../components/ui';
import { colors, radius, shadow } from '../theme';

const read = (id: string | null): { deck: Deck | null; error: string } => {
  if (!id) return { deck: null, error: '' };
  try { return { deck: openDeck(id), error: '' }; } catch (e) { return { deck: null, error: e instanceof Error ? e.message : '파일이 손상되었을 수 있어요.' }; }
};

/** What can be done next with a deck the user already has. */
export function DeckScreen({ id, onBack, onEdit, onPresent, onShare, onTool }: {
  id: string; onBack: () => void; onEdit: (id: string) => void; onPresent: (id: string) => void; onShare: (id: string) => void; onTool: (t: ToolId) => void;
}) {
  const { deck, error } = useMemo(() => read(id), [id]);
  const [w, setW] = useState(0);
  if (!deck) return <TaskPage onBack={onBack}><Empty>이 발표를 열 수 없어요.{'\n'}{error}</Empty></TaskPage>;
  return (
    <TaskPage onBack={onBack}>
      <View>
        <Text accessibilityRole="header" style={styles.fileName}>{deck.title}</Text>
        <Text style={styles.meta}>{when(deck.updatedAt)} · {deck.slides.length}장</Text>
      </View>
      <Pressable onPress={() => onEdit(id)} accessibilityRole="button" accessibilityLabel="편집 이어서 하기" onLayout={(e) => setW(e.nativeEvent.layout.width - 2)} style={styles.preview}>
        {w > 0 && deck.slides[0] ? <SlideView slide={deck.slides[0]} theme={deck.theme} assets={deck.assets} width={w} /> : null}
      </Pressable>
      <Button big label="편집 이어서 하기" onPress={() => onEdit(id)} />
      <View style={styles.two}>
        <Button variant="secondary" label="미리보기" onPress={() => onPresent(id)} style={{ flex: 1 }} />
        <Button variant="secondary" label="공유" onPress={() => onShare(id)} style={{ flex: 1 }} />
      </View>
      <Text accessibilityRole="header" style={styles.section}>이어서 작업하기</Text>
      <ToolGrid tools={DECK_TOOLS} onTool={(t) => (t.id === 'present' ? onPresent(id) : onTool(t.id))} />
    </TaskPage>
  );
}

/** One tool: choose → adjust → run → result. */
export function ToolScreen({ id, deckId, decks, onBack, onCreate, onImport, onPresent, onDeck }: {
  id: ToolId; deckId?: string; decks: DeckMeta[]; onBack: () => void; onCreate: (deck: Deck) => void; onImport: () => void; onPresent: (id: string) => void; onDeck: (id: string) => void;
}) {
  const tool = getTool(id);
  const onDeckTool = tool.category === 'present' || tool.category === 'export';
  const [picked, setPicked] = useState<string | null>(deckId ?? null);
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState('');
  const [themeId, setThemeId] = useState('sketch');
  const [chosen, setChosen] = useState<string[]>(['cover-bold']);
  const { deck, error } = useMemo(() => read(onDeckTool ? picked : null), [onDeckTool, picked]);
  const samples = useMemo(() => TEMPLATES.map((t) => ({ t, slide: t.make() })), []);
  const look = useMemo(() => createDeck({ themeId }), [themeId]);
  const { state, host, run, share, reset } = useExporter();
  const working = state.phase === 'working';

  const go = () => {
    if (id === 'new') onCreate(createDeck({ title: title.trim() || undefined, themeId, slides: STARTER_TEMPLATES.map(slideFromTemplate) }));
    else if (id === 'template') onCreate(createDeck({ title: title.trim() || undefined, themeId, slides: chosen.map(slideFromTemplate) }));
    else if (id === 'hwp' || id === 'open') onImport();
    else if (id === 'present' && picked) onPresent(picked);
    else if (deck && tool.exportAs) run(deck, tool.exportAs);
  };

  return (
    <TaskPage onBack={onBack} overlay={deck ? <ExportHost ref={host} deck={deck} /> : null}>
      <Text accessibilityRole="header" style={styles.title}>{tool.title}</Text>
      <Text style={styles.desc}>{tool.desc}</Text>

      {onDeckTool ? (<>
        <Button big variant="secondary" disabled={working} label={deck ? `📄  ${deck.title}` : '발표 고르기'} onPress={() => setPicking(true)} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </>) : null}

      {id === 'new' || id === 'template' ? (<>
        <Field value={title} onChangeText={setTitle} placeholder="발표 제목 (나중에 바꿀 수 있어요)" accessibilityLabel="발표 제목" returnKeyType="done" />
        <Label>색 테마</Label>
        <View style={styles.themes} accessibilityRole="radiogroup">
          {THEMES.map((t) => (
            <Pressable key={t.id} onPress={() => setThemeId(t.id)} accessibilityRole="radio" accessibilityState={{ selected: themeId === t.id }} accessibilityLabel={`${t.name} 테마`} style={[styles.theme, themeId === t.id && styles.on]}>
              <View style={[styles.themeSample, { backgroundColor: t.colors.bg, borderColor: t.colors.line }]}>
                {(['accent', 'accent2', 'text'] as const).map((c) => <View key={c} style={{ flex: 1, height: 10, borderRadius: 4, backgroundColor: t.colors[c] }} />)}
              </View>
              <Text style={styles.themeName}>{t.name}</Text>
            </Pressable>
          ))}
        </View>
      </>) : null}

      {id === 'template' ? (<>
        <Label>넣을 슬라이드를 순서대로 누르세요 ({chosen.length}장)</Label>
        <View style={styles.templates}>
          {samples.map(({ t, slide }) => {
            const n = chosen.indexOf(t.id);
            return (
              <Pressable key={t.id} onPress={() => setChosen(n < 0 ? [...chosen, t.id] : chosen.filter((c) => c !== t.id))} accessibilityRole="checkbox" accessibilityState={{ checked: n >= 0 }} accessibilityLabel={t.name} style={[styles.template, n >= 0 && styles.on]}>
                <SlideView slide={slide} theme={look.theme} assets={look.assets} width={140} />
                <Text style={styles.themeName} numberOfLines={1}>{t.name}</Text>
                {n >= 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{n + 1}</Text></View> : null}
              </Pressable>
            );
          })}
        </View>
      </>) : null}

      {id === 'hwp' ? <Text style={styles.note}>원본 한글 파일은 바뀌지 않아요. 머리말·각주·수식은 빠지고, 암호가 걸린 문서와 배포용 문서는 열 수 없어요.</Text> : null}

      <Button big label={working ? '만들고 있어요…' : tool.run} disabled={working || (onDeckTool && !deck) || (id === 'template' && !chosen.length)} onPress={go} />

      {state.phase === 'working' ? (
        <View style={styles.result} accessibilityLiveRegion="polite"><ActivityIndicator color={colors.accent} /><Text style={styles.resultText}>{state.label}{state.total ? ` ${state.done}/${state.total}` : ''}</Text></View>
      ) : null}
      {state.phase === 'error' ? <View style={styles.result}><Text style={styles.error}>{state.message}</Text></View> : null}
      {state.phase === 'done' && picked ? (
        <View style={styles.result}>
          <Text style={styles.resultText}>✓ {state.message}</Text>
          {state.canShare ? <Button label="저장·공유" onPress={share} style={styles.wide} /> : null}
          <View style={[styles.two, styles.wide]}>
            <Button variant="secondary" label="미리보기" onPress={() => onPresent(picked)} style={{ flex: 1 }} />
            <Button variant="secondary" label="이어서 작업" onPress={() => onDeck(picked)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}

      <Sheet visible={picking} title="발표 고르기" onClose={() => setPicking(false)}>
        {decks.length ? decks.map((d) => <DeckRow key={d.id} deck={d} onPress={() => { setPicked(d.id); reset(); setPicking(false); }} />) : <Empty>아직 만든 발표가 없어요.{'\n'}새 발표를 먼저 만들어 주세요.</Empty>}
      </Sheet>
    </TaskPage>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  desc: { fontSize: 15, lineHeight: 21, color: colors.sub },
  note: { fontSize: 13, lineHeight: 19, color: colors.sub },
  error: { fontSize: 15, lineHeight: 21, color: colors.danger },
  fileName: { fontSize: 24, fontWeight: '800', color: colors.text },
  meta: { marginTop: 4, fontSize: 13, color: colors.sub },
  preview: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface, aspectRatio: 16 / 9 },
  two: { flexDirection: 'row', gap: 12 },
  wide: { alignSelf: 'stretch' },
  section: { marginTop: 12, fontSize: 18, fontWeight: '800', color: colors.text },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  theme: { flexBasis: '22%', flexGrow: 1, borderWidth: 2, borderColor: 'transparent', borderRadius: radius.md, padding: 5, gap: 4, alignItems: 'center' },
  on: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  themeSample: { width: '100%', height: 42, borderRadius: 8, borderWidth: 1.5, flexDirection: 'row', alignItems: 'flex-end', gap: 4, padding: 6 },
  themeName: { fontWeight: '700', fontSize: 13, color: colors.text },
  templates: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  template: { width: 156, borderWidth: 2, borderColor: colors.border, borderRadius: radius.md, padding: 6, gap: 6, alignItems: 'center', backgroundColor: colors.surface },
  badge: { position: 'absolute', right: 8, top: 8, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  result: { alignItems: 'center', gap: 12, padding: 18, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, ...shadow },
  resultText: { fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' },
});
