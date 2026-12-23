// The look shared by the Sketch apps: floating tab bar, back link, tool cards, recent rows.
import React from 'react';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DeckMeta } from '../storage';
import { when, type ToolInfo } from '../tools';
import { colors, radius, shadow } from '../theme';

export type TabId = 'home' | 'files' | 'search' | 'tools';
const TABS: ReadonlyArray<{ id: TabId; icon: string; label: string }> = [
  { id: 'home', icon: '🏠', label: '홈' }, { id: 'files', icon: '📁', label: '파일' }, { id: 'search', icon: '🔍', label: '검색' }, { id: 'tools', icon: '🧰', label: '도구' },
];

export function TabBar({ tab, onTab }: { tab: TabId; onTab: (t: TabId) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.tabsArea, { bottom: Math.max(bottom, 10) }]}>
    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.id === tab;
        return (
          <Pressable key={t.id} onPress={() => onTab(t.id)} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
            style={({ pressed }) => [styles.tab, on && { backgroundColor: colors.accentSoft }, pressed && !on && { backgroundColor: colors.sunken }]}>
            <Text style={styles.tabIcon}>{t.icon}</Text>
            <Text style={[styles.tabLabel, on && { color: colors.accentPress, fontWeight: '800' }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
    </View>
  );
}

/** A page of the tab bar: scrolls behind it, with room to clear it at the end. */
export function TabPage({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.tabBody} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>
    </SafeAreaView>
  );
}

/** A full-screen task: no tab bar, back link at the top left. `overlay` is drawn outside the scroll area. */
export function TaskPage({ onBack, children, overlay }: { onBack: () => void; children: React.ReactNode; overlay?: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.taskBody} keyboardShouldPersistTaps="handled">
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="뒤로" style={{ alignSelf: 'flex-start' }}><Text style={styles.back}>{'< 뒤로'}</Text></Pressable>
        {children}
      </ScrollView>
      {overlay}
    </SafeAreaView>
  );
}

export function Underlined<T extends string>({ items, value, onChange }: { items: ReadonlyArray<{ id: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.underlined}>
      {items.map((c) => (
        <Pressable key={c.id} onPress={() => onChange(c.id)} accessibilityRole="tab" accessibilityLabel={c.label} accessibilityState={{ selected: c.id === value }} style={[styles.under, c.id === value && { borderBottomColor: colors.accent }]}>
          <Text style={[styles.underText, c.id === value && { fontWeight: '800', color: colors.text }]}>{c.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function ToolGrid({ tools, onTool }: { tools: readonly ToolInfo[]; onTool: (t: ToolInfo) => void }) {
  return (
    <View style={styles.grid}>
      {tools.map((t) => (
        <Pressable key={t.id} onPress={() => onTool(t)} accessibilityRole="button" accessibilityLabel={`${t.title}. ${t.desc}`} style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.sunken }]}>
          <View style={styles.cardIcon}><Text style={{ fontSize: 22 }}>{t.icon}</Text></View>
          <Text style={styles.cardTitle}>{t.title}</Text>
          <Text style={styles.cardDesc} numberOfLines={3}>{t.desc}</Text>
        </Pressable>
      ))}
      {tools.length % 2 ? <View style={styles.cardGap} /> : null}
    </View>
  );
}

export interface DeckActions { onOpen: (id: string) => void; onPresent: (id: string) => void; onShare: (id: string) => void; onDelete: (id: string) => void }

export function DeckRow({ deck, onPress, onMore }: { deck: DeckMeta; onPress: () => void; onMore?: () => void }) {
  return (
    <View style={styles.row}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${deck.title}, ${deck.slides}장, ${when(deck.updatedAt)}`} style={({ pressed }) => [styles.rowMain, pressed && { backgroundColor: colors.sunken }]}>
        <View style={styles.thumb}><Text style={styles.thumbText}>SLIDE</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>{deck.title}</Text>
          <Text style={styles.rowMeta}>{when(deck.updatedAt)} · {deck.slides}장</Text>
        </View>
      </Pressable>
      {onMore ? <Pressable onPress={onMore} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${deck.title} 더 보기`} style={styles.more}><Text style={styles.moreText}>⋯</Text></Pressable> : null}
    </View>
  );
}

export function DeckList({ decks, actions }: { decks: DeckMeta[]; actions: DeckActions }) {
  const more = (d: DeckMeta) => ActionSheetIOS.showActionSheetWithOptions(
    { title: d.title, options: ['미리보기', '저장/공유', '삭제', '취소'], destructiveButtonIndex: 2, cancelButtonIndex: 3, userInterfaceStyle: 'light' },
    (i) => {
      if (i === 0) actions.onPresent(d.id);
      else if (i === 1) actions.onShare(d.id);
      else if (i === 2) Alert.alert('이 발표를 지울까요?', `“${d.title}”이(가) 이 기기에서 사라져요.`, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => actions.onDelete(d.id) }]);
    });
  return <View>{decks.map((d) => <DeckRow key={d.id} deck={d} onPress={() => actions.onOpen(d.id)} onMore={() => more(d)} />)}</View>;
}

export function Field(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput placeholderTextColor={colors.sub} {...props} style={[styles.field, props.style]} />;
}
export const Heading = ({ children }: { children: React.ReactNode }) => <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
export const Empty = ({ children }: { children: React.ReactNode }) => <Text style={styles.empty}>{children}</Text>;

export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  tabBody: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 150, maxWidth: 760, width: '100%', alignSelf: 'center' },
  taskBody: { padding: 20, paddingBottom: 40, gap: 12, maxWidth: 760, width: '100%', alignSelf: 'center' },
  back: { fontSize: 17, fontWeight: '700', color: colors.accentPress },
  tabsArea: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  tabs: { width: '100%', maxWidth: 520, flexDirection: 'row', padding: 6, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, ...shadow },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 7, borderRadius: radius.pill, gap: 2 },
  tabIcon: { fontSize: 20 },
  tabLabel: { fontSize: 12, fontWeight: '600', color: colors.sub },
  bleed: { marginHorizontal: -20, flexGrow: 0 },
  underlined: { gap: 22, paddingHorizontal: 20 },
  under: { paddingVertical: 8, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  underText: { fontSize: 17, fontWeight: '600', color: colors.sub },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexBasis: '46%', flexGrow: 1, minHeight: 132, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, ...shadow },
  cardGap: { flexBasis: '46%', flexGrow: 1, paddingHorizontal: 14 },
  cardIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardDesc: { marginTop: 3, fontSize: 13, lineHeight: 18, color: colors.sub },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderRadius: radius.sm },
  thumb: { width: 44, height: 56, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  thumbText: { fontSize: 11, fontWeight: '800', color: colors.accentPress },
  rowTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  rowMeta: { marginTop: 2, fontSize: 13, color: colors.sub },
  more: { width: 44, height: 56, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 26, color: colors.sub },
  field: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, padding: 14, fontSize: 16, color: colors.text },
  heading: { fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  empty: { fontSize: 15, lineHeight: 22, color: colors.sub, textAlign: 'center', paddingVertical: 40 },
});
