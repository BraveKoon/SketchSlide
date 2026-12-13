import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { SLIDE_W, SLIDE_H, type Deck } from '../shared/deck';
import { SlideView } from '../components/SlideView';
import { colors } from '../theme';

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Full-screen presenting: tap right/left (or swipe) to move, speaker notes, timer. Hidden slides are skipped. */
export function PresentScreen({ deck, startIndex, onClose }: { deck: Deck; startIndex: number; onClose: () => void }) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const order = useMemo(() => deck.slides.map((s, i) => (s.hidden ? -1 : i)).filter((i) => i >= 0), [deck]);
  const [pos, setPos] = useState(() => Math.max(0, order.findIndex((i) => i >= startIndex)));
  const [chrome, setChrome] = useState(true);
  const [notes, setNotes] = useState(false);
  const [blank, setBlank] = useState(false);
  const [secs, setSecs] = useState(0);
  const [running, setRunning] = useState(true);
  const touch = useRef({ x: 0, y: 0 });
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const slide = deck.slides[order[pos]];
  const w = Math.min(width, (height * SLIDE_W) / SLIDE_H);
  const go = (p: number) => setPos(Math.max(0, Math.min(order.length - 1, p)));

  useEffect(() => { if (!running) return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [running]);
  useEffect(() => {
    if (!chrome) return;
    hideTimer.current = setTimeout(() => setChrome(false), 3500);
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [chrome, pos]);

  if (!slide) return null;
  const last = pos >= order.length - 1;

  const onTouchEnd = (x: number, y: number) => {
    const dx = x - touch.current.x, dy = y - touch.current.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return go(pos + (dx < 0 ? 1 : -1));
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    if (y < 90) return setChrome(true);
    if (x < width * 0.3) go(pos - 1); else go(pos + 1);
  };

  return (
    <View style={styles.root} onTouchStart={(e) => { touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; }} onTouchEnd={(e) => onTouchEnd(e.nativeEvent.pageX, e.nativeEvent.pageY)}>
      <StatusBar hidden />
      <View style={{ opacity: blank ? 0 : 1 }} accessibilityLabel={`${pos + 1}번째 슬라이드`}>
        <SlideView slide={slide} theme={deck.theme} assets={deck.assets} width={w} />
      </View>
      {last && !blank ? <Text style={styles.last}>마지막 슬라이드예요</Text> : null}

      {chrome ? (
        <View style={styles.top} onTouchEnd={(e) => e.stopPropagation()}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="발표 끝내기" style={[styles.pill, { backgroundColor: 'rgba(179,38,30,.9)' }]}><Text style={styles.pillText}>✕ 끝내기</Text></Pressable>
          <Text style={styles.count}>{pos + 1} / {order.length}</Text>
          <Pressable onPress={() => setRunning((r) => !r)} accessibilityRole="button" accessibilityLabel="타이머 일시정지·계속" style={styles.pill}><Text style={styles.pillText}>⏱ {fmt(secs)}{running ? '' : ' (멈춤)'}</Text></Pressable>
          <Pressable onPress={() => setNotes((n) => !n)} accessibilityRole="button" accessibilityLabel="발표자 노트" style={[styles.pill, notes && { backgroundColor: colors.accent }]}><Text style={styles.pillText}>📝 노트</Text></Pressable>
          <Pressable onPress={() => setBlank((b) => !b)} accessibilityRole="button" accessibilityLabel="화면 끄기" style={[styles.pill, blank && { backgroundColor: colors.accent }]}><Text style={styles.pillText}>■ 화면 끄기</Text></Pressable>
        </View>
      ) : null}

      {notes ? (
        <View style={styles.notes} onTouchEnd={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
          <ScrollView><Text style={styles.notesText} selectable>{slide.notes || '이 슬라이드에는 노트가 없어요.'}</Text></ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' },
  pill: { backgroundColor: 'rgba(43,38,35,.85)', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  pillText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  count: { color: '#fff', fontWeight: '800', fontSize: 15, backgroundColor: 'rgba(43,38,35,.85)', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, overflow: 'hidden' },
  last: { position: 'absolute', bottom: 14, color: 'rgba(255,255,255,.7)', fontWeight: '700', backgroundColor: 'rgba(0,0,0,.5)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
  notes: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '42%', backgroundColor: 'rgba(31,27,23,.94)', padding: 18 },
  notesText: { color: '#F4F1EA', fontSize: 22, lineHeight: 33 },
});
