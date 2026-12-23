import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DeckMeta } from '../storage';
import { CATEGORIES, TOOLS, getTool, matches, searchTools, type CategoryId, type ToolId } from '../tools';
import { DeckList, Empty, Field, Heading, TabPage, ToolGrid, Underlined, type DeckActions } from '../components/nav';
import { LogoMark } from '../components/ui';
import { colors, radius } from '../theme';

interface Props { decks: DeckMeta[]; actions: DeckActions; onTool: (id: ToolId) => void }

const GUIDES: ReadonlyArray<{ tool: ToolId; title: string; text: string }> = [
  { tool: 'hwp', title: '한글 문서를 발표로', text: 'hwp·hwpx 파일을 고르면 글자, 표, 그림을 슬라이드로 옮겨 드려요.' },
  { tool: 'template', title: '템플릿 15종이 무료', text: '표지부터 마무리까지 필요한 것만 골라 바로 시작하세요.' },
  { tool: 'pptx', title: 'PowerPoint로 저장', text: '글자를 고칠 수 있는 PPTX로 저장해요. 워터마크가 없어요.' },
];
const QUICK: ReadonlyArray<[ToolId, string]> = [['new', '새 발표'], ['hwp', '한글 열기'], ['template', '템플릿'], ['present', '발표하기'], ['pdf', 'PDF 저장'], ['pptx', 'PPT 저장']];

export function HomeScreen({ decks, actions, onTool }: Props) {
  return (
    <TabPage>
      <View style={styles.brand}><LogoMark size={34} /><Text style={styles.brandText}>SketchSlide</Text></View>
      <Heading>환영합니다</Heading>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={296} decelerationRate="fast" style={styles.bleed} contentContainerStyle={styles.guides}>
        {GUIDES.map((g) => (
          <Pressable key={g.tool} onPress={() => onTool(g.tool)} accessibilityRole="button" accessibilityLabel={`${g.title}. ${g.text}`} style={({ pressed }) => [styles.guide, pressed && { backgroundColor: colors.sunken }]}>
            <View style={styles.guideIcon}><Text style={{ fontSize: 34 }}>{getTool(g.tool).icon}</Text></View>
            <View style={{ flex: 1 }}><Text style={styles.guideTitle}>{g.title}</Text><Text style={styles.guideText}>{g.text}</Text></View>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.ask}>무엇을 하시겠습니까?</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.guides}>
        {QUICK.map(([id, label]) => (
          <Pressable key={id} onPress={() => onTool(id)} accessibilityRole="button" accessibilityLabel={label} style={styles.quick}>
            {({ pressed }) => (<>
              <View style={[styles.quickTile, pressed && { backgroundColor: colors.sunken }]}><Text style={{ fontSize: 28 }}>{getTool(id).icon}</Text></View>
              <Text style={styles.quickText}>{label}</Text>
            </>)}
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.recent}><Text accessibilityRole="header" style={styles.recentText}>최근 작업</Text></View>
      {decks.length ? <DeckList decks={decks} actions={actions} /> : <Empty>아직 만든 발표가 없어요.{'\n'}위에서 새 발표를 눌러 시작해 보세요.</Empty>}
    </TabPage>
  );
}

export function FilesScreen({ decks, actions, onTool }: Props) {
  return (
    <TabPage>
      <Heading>파일 위치</Heading>
      <View style={{ marginTop: 8 }}>
        {([['open', '파일 앱에서 발표 열기'], ['hwp', '한글 문서(hwp·hwpx) 가져오기']] as const).map(([id, label]) => (
          <Pressable key={id} onPress={() => onTool(id)} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.place, pressed && { backgroundColor: colors.sunken }]}>
            <Text style={{ fontSize: 22 }}>{getTool(id).icon}</Text><Text style={styles.placeText}>{label}</Text><Text style={styles.arrow}>›</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.stored}>이 앱에 저장된 파일</Text>
      {decks.length ? <DeckList decks={decks} actions={actions} /> : <Empty>저장된 발표가 없어요.</Empty>}
    </TabPage>
  );
}

export function SearchScreen({ decks, actions, onTool }: Props) {
  const [q, setQ] = useState('');
  const tools = q.trim() ? searchTools(q) : [], found = q.trim() ? decks.filter((d) => matches(d.title, q)) : [];
  return (
    <TabPage>
      <Field value={q} onChangeText={setQ} placeholder="도구나 발표 이름을 검색하세요" accessibilityLabel="검색" returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" style={styles.search} />
      {tools.length ? <ToolGrid tools={tools} onTool={(t) => onTool(t.id)} /> : null}
      {found.length ? <View><Text style={styles.stored}>발표</Text><DeckList decks={found} actions={actions} /></View> : null}
      {tools.length || found.length ? null : <Empty>{q.trim() ? `“${q.trim()}”에 맞는 결과가 없어요.` : '예: 한글, PDF, 템플릿, 발표 제목'}</Empty>}
    </TabPage>
  );
}

export function ToolsScreen({ onTool }: Pick<Props, 'onTool'>) {
  const [cat, setCat] = useState<CategoryId | 'all'>('all');
  return (
    <TabPage>
      <Heading>도구</Heading>
      <View style={{ marginTop: 6, marginBottom: 16 }}><Underlined items={CATEGORIES} value={cat} onChange={setCat} /></View>
      <ToolGrid tools={TOOLS.filter((t) => cat === 'all' || t.category === cat)} onTool={(t) => onTool(t.id)} />
    </TabPage>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  brandText: { fontSize: 17, fontWeight: '800', color: colors.text },
  bleed: { marginHorizontal: -20, flexGrow: 0 },
  guides: { gap: 12, paddingHorizontal: 20, paddingVertical: 14 },
  guide: { width: 284, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  guideIcon: { width: 74, height: 96, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  guideTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  guideText: { marginTop: 4, fontSize: 13, lineHeight: 19, color: colors.sub },
  ask: { marginTop: 8, fontSize: 20, fontWeight: '700', color: colors.text },
  quick: { width: 76, alignItems: 'center', gap: 6 },
  quickTile: { width: 76, height: 76, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  quickText: { fontSize: 13, fontWeight: '600', color: colors.text },
  recent: { marginTop: 10, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row' },
  recentText: { fontSize: 17, fontWeight: '800', color: colors.text, paddingVertical: 8, borderBottomWidth: 3, borderBottomColor: colors.accent, marginBottom: -1 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: colors.border },
  placeText: { flex: 1, fontSize: 18, color: colors.text },
  arrow: { fontSize: 26, color: colors.sub },
  stored: { marginTop: 24, marginBottom: 6, fontSize: 14, fontWeight: '800', color: colors.sub },
  search: { borderRadius: radius.pill, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 20, marginBottom: 20 },
});
