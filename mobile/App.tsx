import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { loadDeck, newId, visibleSlides, type Deck } from './src/shared/deck';
import { detectHwp, readHwp } from './src/shared/hwp';
import { deckFromHwp } from './src/shared/hwpdeck';
import { convertImage } from './src/media';
import { listDecks, openDeck, removeDeck, saveDeck, type DeckMeta } from './src/storage';
import { EditorScreen } from './src/screens/EditorScreen';
import { FilesScreen, HomeScreen, SearchScreen, ToolsScreen } from './src/screens/HomeScreen';
import { DeckScreen, ToolScreen } from './src/screens/WorkScreens';
import { TabBar, type TabId } from './src/components/nav';
import { shareDeck } from './src/useExporter';
import type { ToolId } from './src/tools';
import { PresentScreen } from './src/screens/PresentScreen';
import { colors, radius } from './src/theme';

type Screen =
  | { name: 'tabs' } | { name: 'tool'; id: ToolId; deckId?: string } | { name: 'deck'; id: string }
  | { name: 'editor'; deck: Deck } | { name: 'present'; deck: Deck; start: number };

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function App() {
  const [stack, setStack] = useState<Screen[]>([{ name: 'tabs' }]);
  const screen = stack[stack.length - 1];
  const [tab, setTab] = useState<TabId>('home');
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

  const push = (next: Screen) => setStack((st) => [...st, next]);
  const pop = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));
  /** Opens the editor on top of the tabs; "back" from it always leads to the up-to-date lists. */
  const edit = (deck: Deck, keep = false) => { latest.current = deck; setStack((st) => [...(keep ? st : st.slice(0, 1)), { name: 'editor', deck }]); };
  const create = (deck: Deck) => { try { saveDeck(deck); } catch { /* shown again on the next save */ } edit(deck); };
  const withDeck = (id: string, use: (deck: Deck) => void) => { try { use(openDeck(id)); } catch (e) { Alert.alert('열 수 없어요', message(e, '파일이 손상되었을 수 있어요.')); } };
  const present = (id: string) => withDeck(id, (deck) => {
    if (visibleSlides(deck).length) push({ name: 'present', deck, start: 0 }); else Alert.alert('보여 줄 슬라이드가 없어요', '모든 슬라이드가 숨겨져 있어요.');
  });
  const share = (id: string) => withDeck(id, (deck) => { shareDeck(deck).catch((e) => Alert.alert('공유하지 못했어요', message(e, ''))); });
  const openTool = (id: ToolId, deckId?: string) => push({ name: 'tool', id, deckId });
  const actions = {
    onOpen: (id: string) => push({ name: 'deck', id }), onPresent: present, onShare: share,
    onDelete: (id: string) => { try { removeDeck(id); } catch (e) { Alert.alert('지우지 못했어요', message(e, '')); } refresh(); },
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
      saveDeck(deck);
      edit(deck);
      if (note) Alert.alert('슬라이드로 옮겼어요', note);
    } catch (e) { Alert.alert('열 수 없어요', e instanceof Error ? e.message : 'SketchSlide 파일이 아니에요.'); }
    finally { setBusy(false); }
  };
  const leaveEditor = () => { flush(); latest.current = null; refresh(); pop(); };

  const lists = { decks, actions, onTool: (id: ToolId) => openTool(id) };
  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style={screen.name === 'present' ? 'light' : 'dark'} />
      {screen.name === 'tabs' ? (<>
        {tab === 'home' ? <HomeScreen {...lists} /> : tab === 'files' ? <FilesScreen {...lists} /> : tab === 'search' ? <SearchScreen {...lists} /> : <ToolsScreen onTool={lists.onTool} />}
        <TabBar tab={tab} onTab={setTab} />
      </>) : null}
      {screen.name === 'tool' ? (
        <ToolScreen key={screen.id} id={screen.id} deckId={screen.deckId} decks={decks} onBack={pop} onCreate={create} onImport={importFile}
          onPresent={(id) => { setStack((st) => [...st.slice(0, -1), { ...screen, deckId: id }]); present(id); }}
          onDeck={(id) => setStack((st) => [st[0], { name: 'deck', id }])} />
      ) : null}
      {screen.name === 'deck' ? <DeckScreen id={screen.id} onBack={pop} onEdit={(id) => withDeck(id, (deck) => edit(deck, true))} onPresent={present} onShare={share} onTool={(t) => openTool(t, screen.id)} /> : null}
      {screen.name === 'editor' ? (
        <EditorScreen key={screen.deck.id} initial={screen.deck} onBack={leaveEditor} onChange={onChange}
          onPresent={(deck, start) => {
            if (!visibleSlides(deck).length) { Alert.alert('보여 줄 슬라이드가 없어요', '모든 슬라이드가 숨겨져 있어요.'); return; }
            flush(); setStack((st) => [...st.slice(0, -1), { name: 'editor', deck }, { name: 'present', deck, start }]);
          }} />
      ) : null}
      {screen.name === 'present' ? <PresentScreen deck={screen.deck} startIndex={screen.start} onClose={pop} /> : null}
      {busy ? <View style={styles.busy} accessibilityViewIsModal><View style={styles.busyCard}><ActivityIndicator size="large" color={colors.accent} /><Text style={styles.busyText}>파일을 여는 중이에요…</Text></View></View> : null}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  busy: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  busyCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 28, gap: 14, alignItems: 'center' },
  busyText: { fontSize: 16, fontWeight: '700', color: colors.text },
});
