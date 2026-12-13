import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { SLIDE_W, SLIDE_H, type Deck, type Element, type Rect, type Slide } from '../shared/deck';
import { computeSnap, resizeRect, type Guide, type Handle } from '../shared/edit';
import { SlideView } from './SlideView';
import { colors } from '../theme';

interface Props {
  deck: Deck; slide: Slide; width: number; selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** final rect after a drag/resize */
  onCommitRect: (id: string, rect: Rect) => void;
  /** double tap on an element → edit it */
  onEdit: (el: Element) => void;
}

const HANDLES: Handle[] = ['nw', 'ne', 'sw', 'se'];

/** The slide being edited: tap to select, drag to move (with alignment guides), drag a corner to resize. */
export function EditorCanvas({ deck, slide, width, selectedId, onSelect, onCommitRect, onEdit }: Props) {
  const k = width / SLIDE_W;
  const [live, setLive] = useState<{ id: string; rect: Rect } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);

  // Show the drag preview without committing to history until the finger lifts.
  const shown = useMemo<Slide>(() => (live ? { ...slide, elements: slide.elements.map((e) => (e.id === live.id ? { ...e, ...live.rect } : e)) } : slide), [slide, live]);
  const sel = shown.elements.find((e) => e.id === selectedId) ?? null;

  const g = useRef({ start: { x: 0, y: 0, w: 0, h: 0 } as Rect, moved: false, lastTap: { id: '', t: 0 } });
  const latest = useRef({ slide, k, onSelect, onCommitRect, onEdit });
  latest.current = { slide, k, onSelect, onCommitRect, onEdit };

  const finish = (id: string, rect: Rect | null, moved: boolean, el: Element) => {
    setLive(null); setGuides([]);
    const L = latest.current;
    if (moved && rect) L.onCommitRect(id, { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) });
    else {
      const now = Date.now();
      if (g.current.lastTap.id === id && now - g.current.lastTap.t < 380) { L.onEdit(el); g.current.lastTap = { id: '', t: 0 }; }
      else g.current.lastTap = { id, t: now };
    }
  };

  function makeResponder(el: Element, mode: 'move' | Handle) {
    let rect: Rect | null = null;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const cur = latest.current.slide.elements.find((e) => e.id === el.id) ?? el;
        g.current.start = { x: cur.x, y: cur.y, w: cur.w, h: cur.h }; g.current.moved = false; rect = null;
        latest.current.onSelect(el.id);
      },
      onPanResponderMove: (_e, s) => {
        const kk = latest.current.k;
        if (!g.current.moved && Math.hypot(s.dx, s.dy) < 5) return;
        g.current.moved = true;
        const dx = s.dx / kk, dy = s.dy / kk, st = g.current.start;
        if (mode === 'move') {
          let r: Rect = { ...st, x: st.x + dx, y: st.y + dy };
          const others = latest.current.slide.elements.filter((x) => x.id !== el.id);
          const snap = computeSnap(r, others, { threshold: 8 / kk });
          r = { ...r, x: r.x + snap.dx, y: r.y + snap.dy };
          rect = r; setGuides(snap.guides);
        } else {
          rect = resizeRect(st, mode, dx, dy, { keepRatio: el.type === 'image' });
        }
        setLive({ id: el.id, rect });
      },
      onPanResponderRelease: () => finish(el.id, rect, g.current.moved, el),
      onPanResponderTerminate: () => finish(el.id, rect, g.current.moved, el),
    });
  }

  // One responder per element (re-created when the element set changes); handles get their own.
  const moveResponders = useMemo(() => Object.fromEntries(slide.elements.map((e) => [e.id, makeResponder(e, 'move')])), [slide.elements.map((e) => e.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleResponders = useMemo(() => (selectedId
    ? Object.fromEntries(HANDLES.map((h) => [h, makeResponder(slide.elements.find((e) => e.id === selectedId) ?? ({ id: selectedId, type: 'shape' } as Element), h)]))
    : {}), [selectedId, slide.elements.map((e) => e.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.stage, { width, height: k * SLIDE_H }]}>
      <SlideView slide={shown} theme={deck.theme} assets={deck.assets} width={width} editing />
      <Pressable style={StyleSheet.absoluteFill} onPress={() => onSelect(null)} accessibilityLabel="빈 곳을 눌러 선택 해제" />
      {shown.elements.map((el) => (
        <View key={el.id} {...moveResponders[el.id]?.panHandlers} style={{ position: 'absolute', left: el.x * k, top: el.y * k, width: Math.max(28, el.w * k), height: Math.max(28, el.h * k) }}
          accessibilityLabel={describe(el)} accessibilityHint="두 번 누르면 고칠 수 있어요" />
      ))}
      {sel ? <Selection el={sel} k={k} responders={handleResponders as Record<Handle, ReturnType<typeof PanResponder.create>>} /> : null}
      {guides.map((gl, i) => (
        <View key={i} pointerEvents="none" style={gl.axis === 'x'
          ? { position: 'absolute', left: gl.pos * k, top: gl.from * k, width: 1, height: (gl.to - gl.from) * k, backgroundColor: '#E5484D' }
          : { position: 'absolute', top: gl.pos * k, left: gl.from * k, height: 1, width: (gl.to - gl.from) * k, backgroundColor: '#E5484D' }} />
      ))}
    </View>
  );
}

function Selection({ el, k, responders }: { el: Element; k: number; responders: Record<Handle, ReturnType<typeof PanResponder.create>> }) {
  const left = el.x * k, top = el.y * k, w = el.w * k, h = el.h * k;
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left, top, width: w, height: h, borderWidth: 2, borderColor: colors.accent }} />
      {HANDLES.map((hd) => (
        <View key={hd} {...responders[hd]?.panHandlers} accessibilityLabel="크기 조절"
          style={{ position: 'absolute', width: 44, height: 44, left: left + (hd.includes('e') ? w : 0) - 22, top: top + (hd.includes('s') ? h : 0) - 22, alignItems: 'center', justifyContent: 'center' }}>
          <View style={styles.handle} />
        </View>
      ))}
    </>
  );
}

function describe(el: Element) {
  if (el.type === 'text') return `글자: ${el.text.slice(0, 20)}`;
  if (el.type === 'image') return '사진';
  if (el.type === 'table') return '표';
  return '도형';
}

const styles = StyleSheet.create({
  stage: { backgroundColor: '#fff', shadowColor: '#3C2814', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4, overflow: 'visible' },
  handle: { width: 18, height: 18, borderRadius: 6, backgroundColor: '#fff', borderWidth: 2.5, borderColor: colors.accent },
});
