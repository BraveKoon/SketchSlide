import React, { memo, useEffect, useMemo, useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SLIDE_W, SLIDE_H, type Asset, type Element, type ImageEl, type Slide, type TableEl, type TextEl, type ShapeEl } from '../shared/deck';
import { fontFor, resolveColor } from '../shared/themes';
import type { Theme } from '../shared/themes';
import { shapePath } from '../shared/shapes';

interface Props {
  slide: Slide; theme: Theme; assets: Record<string, Asset>; width: number;
  /** show "add photo" frames and other editing aids */
  editing?: boolean;
  /** called once every photo of the slide has finished loading (used for exporting) */
  onReady?: () => void;
}

/** Draws one 16:9 slide with plain React Native views, scaled to `width`. Used for editing, thumbnails, presenting and export. */
export const SlideView = memo(function SlideView({ slide, theme, assets, width, editing, onReady }: Props) {
  const k = width / SLIDE_W;
  const pending = useRef(0);
  const ready = useRef(false);
  const total = slide.elements.filter((e) => e.type === 'image' && e.assetId && assets[e.assetId]).length;
  useEffect(() => {
    pending.current = total; ready.current = false;
    if (total === 0) { ready.current = true; onReady?.(); }
  }, [slide, total]); // eslint-disable-line react-hooks/exhaustive-deps
  const imageDone = () => {
    pending.current -= 1;
    if (pending.current <= 0 && !ready.current) { ready.current = true; onReady?.(); }
  };
  return (
    <View collapsable={false} style={{ width, height: k * SLIDE_H, backgroundColor: resolveColor(theme, slide.bg ?? 'bg') ?? '#fff', overflow: 'hidden' }}>
      {slide.elements.map((el) => (
        <ElementView key={el.id} el={el} theme={theme} assets={assets} k={k} editing={!!editing} onImageDone={imageDone} />
      ))}
    </View>
  );
});

function ElementView({ el, theme, assets, k, editing, onImageDone }: { el: Element; theme: Theme; assets: Record<string, Asset>; k: number; editing: boolean; onImageDone: () => void }) {
  switch (el.type) {
    case 'text': return <TextView el={el} theme={theme} k={k} />;
    case 'shape': return <ShapeView el={el} theme={theme} k={k} />;
    case 'image': return <PhotoView el={el} theme={theme} asset={el.assetId ? assets[el.assetId] : undefined} k={k} editing={editing} onDone={onImageDone} />;
    case 'table': return <TableView el={el} theme={theme} k={k} />;
    default: return null;
  }
}

const box = (el: { x: number; y: number; w: number; h: number }, k: number) => ({ position: 'absolute' as const, left: el.x * k, top: el.y * k, width: el.w * k, height: el.h * k });

function textStyle(el: Pick<TextEl, 'size' | 'bold' | 'italic' | 'color' | 'font' | 'lineHeight' | 'align'>, theme: Theme, k: number) {
  const f = fontFor(theme, el.font);
  return {
    fontSize: el.size * k, lineHeight: el.size * el.lineHeight * k, color: resolveColor(theme, el.color) ?? '#000',
    fontWeight: el.bold ? ('700' as const) : ('400' as const), fontStyle: el.italic ? ('italic' as const) : ('normal' as const),
    textAlign: el.align, ...(f.ios ? { fontFamily: f.ios } : {}),
  };
}

function TextView({ el, theme, k }: { el: TextEl; theme: Theme; k: number }) {
  const ts = textStyle(el, theme, k);
  const justify = el.valign === 'middle' ? 'center' : el.valign === 'bottom' ? 'flex-end' : 'flex-start';
  const indent = el.size * 0.9 * k;
  return (
    <View style={[box(el, k), { justifyContent: justify }]} pointerEvents="none">
      {el.bullet
        ? el.text.split('\n').map((line, i) => (
          <View key={i} style={{ flexDirection: 'row' }}>
            <Text allowFontScaling={false} style={[ts, { width: indent, textAlign: 'left' }]}>{line.trim() ? '•' : ' '}</Text>
            <Text allowFontScaling={false} style={[ts, { flex: 1 }]}>{line || ' '}</Text>
          </View>
        ))
        : <Text allowFontScaling={false} style={ts}>{el.text}</Text>}
    </View>
  );
}

function ShapeView({ el, theme, k }: { el: ShapeEl; theme: Theme; k: number }) {
  const fill = resolveColor(theme, el.fill), stroke = resolveColor(theme, el.stroke);
  const line = el.shape === 'line';
  return (
    <View style={box(el, k)} pointerEvents="none">
      <Svg width={el.w * k} height={el.h * k} viewBox={`0 0 ${el.w} ${el.h}`} style={{ overflow: "visible" }}>
        <Path
          d={shapePath(el.shape, el.w, el.h, el.radius)}
          fill={line ? 'none' : fill ?? 'none'}
          stroke={line ? stroke ?? fill ?? '#000' : el.strokeWidth > 0 && stroke ? stroke : 'none'}
          strokeWidth={line ? Math.max(el.strokeWidth, 4) : el.strokeWidth}
          strokeLinecap="round" strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

function PhotoView({ el, theme, asset, k, editing, onDone }: { el: ImageEl; theme: Theme; asset?: Asset; k: number; editing: boolean; onDone: () => void }) {
  const uri = useMemo(() => (asset ? `data:${asset.mime};base64,${asset.data}` : null), [asset]);
  const r = el.radius * k;
  if (!uri) {
    if (!editing) return null;
    return (
      <View style={[box(el, k), styles.placeholder, { borderRadius: r, backgroundColor: (resolveColor(theme, 'line') ?? '#ddd') + '99', borderColor: resolveColor(theme, 'sub') ?? '#888' }]} pointerEvents="none">
        <Text allowFontScaling={false} style={{ fontSize: Math.max(12, Math.min(30, el.w * k / 10)), fontWeight: '700', color: resolveColor(theme, 'sub') ?? '#888' }}>＋ 사진 넣기</Text>
        <Text allowFontScaling={false} style={{ fontSize: Math.max(10, Math.min(20, el.w * k / 16)), color: resolveColor(theme, 'sub') ?? '#888' }}>두 번 눌러서 고르기</Text>
      </View>
    );
  }
  return (
    <View style={[box(el, k), { borderRadius: r, overflow: 'hidden' }]} pointerEvents="none">
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode={el.fit === 'contain' ? 'contain' : 'cover'} onLoadEnd={onDone} fadeDuration={0} />
    </View>
  );
}

function TableView({ el, theme, k }: { el: TableEl; theme: Theme; k: number }) {
  const line = resolveColor(theme, 'line') ?? '#ddd';
  return (
    <View style={[box(el, k), { borderTopWidth: 1, borderLeftWidth: 1, borderColor: line }]} pointerEvents="none">
      {el.rows.map((row, ri) => {
        const header = el.headerRow && ri === 0;
        const bg = header ? resolveColor(theme, el.headerFill) : el.stripe && ri % 2 === (el.headerRow ? 0 : 1) ? resolveColor(theme, 'surface') : undefined;
        const ts = textStyle({ size: el.size, bold: header, italic: false, color: header ? el.headerColor : 'text', font: header ? 'heading' : 'body', lineHeight: 1.25, align: 'left' }, theme, k);
        return (
          <View key={ri} style={{ flex: 1, flexDirection: 'row' }}>
            {row.map((cell, ci) => (
              <View key={ci} style={{ flex: 1, backgroundColor: bg, borderRightWidth: 1, borderBottomWidth: 1, borderColor: line, justifyContent: 'center', paddingHorizontal: 12 * k, overflow: 'hidden' }}>
                <Text allowFontScaling={false} style={ts} numberOfLines={3}>{cell}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 2 },
});
