import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { File } from 'expo-file-system';
import { SLIDE_W, SLIDE_H, type Deck, type Slide } from '../shared/deck';
import { SlideView } from './SlideView';

export interface ExportHostHandle { renderPng: (slide: Slide) => Promise<Uint8Array> }

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 80)));

/**
 * Renders slides off-screen at 1280×720 and captures them as 1920×1080 PNGs.
 * The same SlideView that is shown while editing is used, so exports look exactly like the screen.
 */
export const ExportHost = forwardRef<ExportHostHandle, { deck: Deck }>(function ExportHost({ deck }, ref) {
  const [job, setJob] = useState<{ slide: Slide; resolve: (b: Uint8Array) => void; reject: (e: unknown) => void } | null>(null);
  const viewRef = useRef<React.ComponentRef<typeof View>>(null);

  useImperativeHandle(ref, () => ({
    renderPng: (slide) => new Promise<Uint8Array>((resolve, reject) => setJob({ slide, resolve, reject })),
  }), []);

  const onReady = useCallback(async () => {
    const current = job;
    if (!current) return;
    try {
      await nextFrame();
      const uri = await captureRef(viewRef, { format: 'png', result: 'tmpfile', width: 1920, height: 1080 });
      const file = new File(uri);
      const bytes = await file.bytes();
      releaseCapture(uri);
      setJob(null);
      current.resolve(bytes);
    } catch (e) {
      setJob(null);
      current.reject(e);
    }
  }, [job]);

  if (!job) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -SLIDE_W - 200, top: 0, width: SLIDE_W, height: SLIDE_H }}>
      <View ref={viewRef} collapsable={false} style={{ width: SLIDE_W, height: SLIDE_H }}>
        <SlideView key={job.slide.id + deck.theme.id} slide={job.slide} theme={deck.theme} assets={deck.assets} width={SLIDE_W} onReady={onReady} />
      </View>
    </View>
  );
});
