import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { THEMES } from '../shared/themes';
import type { DeckMeta } from '../storage';
import { Button, LogoMark } from '../components/ui';
import { colors, radius } from '../theme';

const PERKS = ['슬라이드 수 제한 없음', '워터마크 없음', '광고·로그인 없음', '인터넷 없이 기기 안에서만 처리'];
const STEPS = [
  ['1', '템플릿으로 시작', '표지·목차·본문·사진 무료 템플릿 15종 중에서 골라요.'],
  ['2', '글자·사진·도형 넣기', '두 번 눌러 고치고, 끌어서 옮기고, 모서리로 크기를 바꿔요.'],
  ['3', '발표하거나 내보내기', 'PPT · PDF · PNG로 저장하거나 바로 발표해요.'],
] as const;

const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function HomeScreen({ decks, busy, onNew, onOpen, onImport, onDelete }: {
  decks: DeckMeta[]; busy: boolean; onNew: (themeId: string) => void; onOpen: (id: string) => void; onImport: () => void; onDelete: (id: string) => void;
}) {
  const [themeId, setThemeId] = useState('sketch');
  const [all, setAll] = useState(false);
  const shown = all ? decks : decks.slice(0, 5);
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          <LogoMark size={84} />
          <Text style={styles.title}>SketchSlide</Text>
          <Text style={styles.lead}>발표 자료를 쉽고 빠르게</Text>
        </View>

        {decks.length > 0 ? (
          <View style={{ marginBottom: 28 }}>
            <Text style={styles.section}>최근에 편집한 발표</Text>
            {shown.map((d, i) => (
              <Pressable key={d.id} onPress={() => onOpen(d.id)} accessibilityRole="button" accessibilityLabel={`${d.title} ${i === 0 ? '이어서 하기' : '열기'}`} style={({ pressed }) => [styles.deck, i === 0 && { borderColor: colors.accent, borderWidth: 2 }, pressed && { backgroundColor: colors.sunken }]}>
                <View style={{ flex: 1 }}>
                  {i === 0 ? <Text style={styles.resume}>이어서 하기</Text> : null}
                  <Text style={styles.deckTitle} numberOfLines={1}>{d.title}</Text>
                  <Text style={styles.deckMeta}>{d.slides}장 · {when(d.updatedAt)}</Text>
                </View>
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`${d.title} 지우기`} style={styles.del}
                  onPress={() => Alert.alert('이 발표를 지울까요?', `“${d.title}”이(가) 이 기기에서 사라져요.`, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => onDelete(d.id) }])}>
                  <Text style={{ color: colors.danger, fontWeight: '700' }}>지우기</Text>
                </Pressable>
              </Pressable>
            ))}
            {decks.length > shown.length ? <Button variant="secondary" label={`모두 보기 (${decks.length}개)`} onPress={() => setAll(true)} /> : null}
          </View>
        ) : null}

        <Text style={styles.label}>색 테마를 고르고 시작해요</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 14 }}>
          {THEMES.map((t) => (
            <Pressable key={t.id} onPress={() => setThemeId(t.id)} accessibilityRole="radio" accessibilityState={{ selected: themeId === t.id }} accessibilityLabel={`${t.name} 테마`}
              style={[styles.theme, themeId === t.id && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
              <View style={[styles.themeSample, { backgroundColor: t.colors.bg, borderColor: t.colors.line }]}>
                {(['accent', 'accent2', 'text'] as const).map((c) => <View key={c} style={{ flex: 1, height: 12, borderRadius: 4, backgroundColor: t.colors[c] }} />)}
              </View>
              <Text style={styles.themeName}>{t.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Button big label="＋  새 발표 만들기" onPress={() => onNew(themeId)} />
        <Button big variant="secondary" label={busy ? '여는 중이에요…' : '📂  파일에서 열기'} disabled={busy} onPress={onImport} style={{ marginTop: 12 }} />
        <Text style={styles.hint}>한글 문서(hwp · hwpx)도 슬라이드로 만들 수 있어요</Text>

        {decks.length > 0 ? null : (
          <View style={styles.card}>
            {STEPS.map(([n, t, d]) => (
              <View key={n} style={styles.step}>
                <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
                <View style={{ flex: 1 }}><Text style={styles.stepTitle}>{t}</Text><Text style={styles.stepDesc}>{d}</Text></View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.perks}>{PERKS.map((p) => <View key={p} style={styles.perk}><Text style={styles.perkText}>✓ {p}</Text></View>)}</View>
        <Text style={styles.foot}>모든 기능이 무료예요</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 24, paddingBottom: 36, maxWidth: 640, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', marginTop: 12, marginBottom: 24 },
  title: { marginTop: 14, fontSize: 32, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  lead: { marginTop: 4, fontSize: 17, color: colors.sub },
  label: { fontSize: 13, fontWeight: '700', color: colors.sub, marginBottom: 8 },
  theme: { width: 92, borderWidth: 2, borderColor: 'transparent', borderRadius: radius.md - 2, padding: 5, gap: 4, alignItems: 'center' },
  themeSample: { width: '100%', height: 46, borderRadius: 8, borderWidth: 1.5, flexDirection: 'row', alignItems: 'flex-end', gap: 4, padding: 6 },
  themeName: { fontWeight: '700', fontSize: 13, color: colors.text },
  section: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 },
  deck: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 8, gap: 10 },
  resume: { fontSize: 13, fontWeight: '800', color: colors.accentPress, marginBottom: 2 },
  hint: { marginTop: 10, textAlign: 'center', fontSize: 14, color: colors.sub },
  deckTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  deckMeta: { marginTop: 2, fontSize: 13, color: colors.sub },
  del: { paddingVertical: 6, paddingHorizontal: 8 },
  card: { marginTop: 28, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, gap: 16, borderWidth: 1, borderColor: colors.border },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  stepNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: colors.accentPress, fontWeight: '800', fontSize: 16 },
  stepTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  stepDesc: { marginTop: 2, fontSize: 14, color: colors.sub, lineHeight: 20 },
  perks: { marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  perk: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 12 },
  perkText: { color: colors.sub, fontSize: 13, fontWeight: '600' },
  foot: { marginTop: 16, textAlign: 'center', color: colors.accentPress, fontWeight: '700' },
});
