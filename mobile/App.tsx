import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { createDeck, loadDeck, newId, type Deck } from './src/shared/deck';
import { slideFromTemplate, STARTER_TEMPLATES } from './src/shared/templates';
import { detectHwp, readHwp } from './src/shared/hwp';
import { deckFromHwp } from './src/shared/hwpdeck';
import { convertImage } from './src/media';
import { listDecks, openDeck, removeDeck, saveDeck, type DeckMeta } from './src/storage';
import { EditorScreen } from './src/screens/EditorScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { PresentScreen } from './src/screens/PresentScreen';
import { colors } from './src/theme';

type Screen = { name: 'home' } | { name: 'editor'; deck: Deck } | { name: 'present'; deck: Deck; start: number; back: Deck };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [decks, setDecks] = useState<DeckMeta[]>([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef<Deck | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(() => { try { setDecks(listDecks()); } catch { setDecks([]); } }, []);
  useEffect(refresh, [refresh]);

  // Autosave shortly after every change; flushed when leaving the editor.
  const onChange = useCallback((deck: Deck) => {
    latest.current = deck;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { try { saveDeck(deck); } catch { /* disk full etc. — keep editing */ } }, 900);
  }, []);
  const flush = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    if (latest.current) { try { saveDeck(latest.current); } catch { Alert.alert('저장하지 못했어요', '저장 공간이 부족한지 확인해 주세요.'); } }
  }, []);

  // Leaving the app may end it without notice: keep the last change right away.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active' && saveTimer.current) flush(); });
    return () => sub.remove();
  }, [flush]);

  const startNew = (themeId: string) => {
    const deck = createDeck({ themeId, slides: STARTER_TEMPLATES.map(slideFromTemplate) });
    latest.current = deck;
    try { saveDeck(deck); } catch { /* shown again on the next save */ }
    setScreen({ name: 'editor', deck });
  };
  const open = (id: string) => {
    try { const deck = openDeck(id); latest.current = deck; setScreen({ name: 'editor', deck }); }
    catch (e) { Alert.alert('열 수 없어요', e instanceof Error ? e.message : '파일이 손상되었을 수 있어요.'); }
  };
  const importFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      await new Promise((done) => setTimeout(done, 50)); // let the busy state appear first
      const file = new File(res.assets[0].uri);
      const bytes = await file.bytes();
      let deck: Deck, note = '';
      if (detectHwp(bytes) || /\.hwpx?$/i.test(res.assets[0].name)) {
        const r = await deckFromHwp(readHwp(bytes), { name: res.assets[0].name, convertImage });
        deck = r.deck;
        note = [r.skippedImages ? `그림 ${r.skippedImages}개는 지원하지 않는 형식이라 뺐어요.` : '', r.truncated ? `내용이 길어 앞의 ${deck.slides.length}장까지만 옮겼어요.` : ''].filter(Boolean).join('\n');
      } else deck = { ...loadDeck(await file.text()), id: newId('d') }; // a copy, so the original is never overwritten
      latest.current = deck; saveDeck(deck);
      setScreen({ name: 'editor', deck });
      if (note) Alert.alert('슬라이드로 옮겼어요', note);
    } catch (e) { Alert.alert('열 수 없어요', e instanceof Error ? e.message : 'SketchSlide 파일이 아니에요.'); }
    finally { setBusy(false); }
  };
  const goHome = () => { flush(); latest.current = null; refresh(); setScreen({ name: 'home' }); };

  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style={screen.name === 'present' ? 'light' : 'dark'} />
      {screen.name === 'home' ? <HomeScreen decks={decks} busy={busy} onNew={startNew} onOpen={open} onImport={importFile} onDelete={(id) => { removeDeck(id); refresh(); }} /> : null}
      {screen.name === 'editor' ? (
        <EditorScreen key={screen.deck.id} initial={screen.deck} onHome={goHome} onChange={onChange}
          onPresent={(deck, start) => { flush(); setScreen({ name: 'present', deck, start, back: deck }); }} />
      ) : null}
      {screen.name === 'present' ? <PresentScreen deck={screen.deck} startIndex={screen.start} onClose={() => setScreen({ name: 'editor', deck: screen.back })} /> : null}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
