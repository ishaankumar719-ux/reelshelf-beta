// "Add to Shelf" sheet: tick the shelves a title should be on. The first row is the title's
// default shelf (Films to watch, Shows to watch or Reading shelf), then your own shelves, then
// "New Shelf", which makes a shelf with this title already on it. Each tick saves straight away.
import * as Haptics from 'expo-haptics';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListEditorModal } from '@/components/lists/ListEditorModal';
import { RS } from '@/constants/theme';
import { createShelfWith, loadPickerShelves, putOnShelf, takeOffShelf, type PickerShelf } from '@/lib/supabase/shelfPicker';
import type { MediaMeta } from '@/lib/supabase/mediaActions';

const DEFAULT_SHELF: Record<MediaMeta['mediaType'], string> = { film: 'Films to watch', tv: 'Shows to watch', book: 'Reading shelf' };
const VIS_LABEL = { public: 'Public', unlisted: 'Unlisted', private: 'Private' } as const;

type Props = {
  visible: boolean;
  onClose: () => void;
  userId: string;
  meta: MediaMeta;
  inDefaultShelf: boolean;
  onToggleDefaultShelf: () => void;
  /** How many of your own shelves the title is on, whenever that changes. */
  onCountChange?: (n: number) => void;
};

export function ShelfPickerSheet({ visible, onClose, userId, meta, inDefaultShelf, onToggleDefaultShelf, onCountChange }: Props) {
  const insets = useSafeAreaInsets();
  const [shelves, setShelves] = useState<PickerShelf[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const s = await loadPickerShelves(userId, meta);
      setShelves(s);
      onCountChange?.(s.filter((x) => x.itemId).length);
    } catch {
      setError("Couldn't load your shelves.");
      setShelves([]);
    }
    // meta.id identifies the title; the rest of meta doesn't change which shelves it's on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, meta.id, onCountChange]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const toggle = async (s: PickerShelf) => {
    if (busy) return;
    Haptics.selectionAsync().catch(() => {});
    setBusy(s.id);
    setError(null);
    try {
      if (s.itemId) await takeOffShelf(s.id, s.itemId);
      else await putOnShelf(s.id, meta);
      await load();
    } catch {
      setError(s.itemId ? `Couldn't take it off “${s.title}”.` : `Couldn't add it to “${s.title}”.`);
    } finally {
      setBusy(null);
    }
  };

  const toggleDefault = () => {
    Haptics.selectionAsync().catch(() => {});
    onToggleDefaultShelf();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
        <View style={styles.grabber} />
        <View style={styles.head}>
          <MaterialIcons name="shelves" size={20} color={RS.colors.textPrimary} />
          <Text style={styles.headTitle} numberOfLines={1}>Add to Shelf</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>
        <Text style={styles.sub} numberOfLines={1}>{meta.title}</Text>

        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingBottom: 6 }}>
          <Row title={DEFAULT_SHELF[meta.mediaType]} detail="Your shelf" on={inDefaultShelf} onPress={toggleDefault} />
          {shelves === null ? (
            <ActivityIndicator style={{ marginVertical: 18 }} color={RS.colors.textSecondary} />
          ) : (
            shelves.map((s) => (
              <Row
                key={s.id}
                title={s.title}
                detail={`${VIS_LABEL[s.visibility]} · ${s.itemCount} ${s.itemCount === 1 ? 'title' : 'titles'}${s.isRanked ? ' · Ranked' : ''}`}
                on={!!s.itemId}
                busy={busy === s.id}
                onPress={() => toggle(s)}
              />
            ))
          )}
          {shelves && shelves.length === 0 && !error ? (
            <Text style={styles.empty}>You haven’t made any shelves of your own yet.</Text>
          ) : null}
          <Pressable style={({ pressed }) => [styles.newRow, pressed && { opacity: 0.7 }]} onPress={() => setCreating(true)} accessibilityRole="button" accessibilityLabel={`New Shelf with ${meta.title}`}>
            <MaterialIcons name="add" size={20} color={RS.colors.textPrimary} />
            <Text style={styles.newLabel}>New Shelf</Text>
          </Pressable>
        </ScrollView>
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      </View>

      <ListEditorModal
        visible={creating}
        onClose={() => setCreating(false)}
        onSave={async (fields) => {
          await createShelfWith(userId, fields, meta);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          await load();
        }}
      />
    </Modal>
  );
}

function Row({ title, detail, on, busy, onPress }: { title: string; detail: string; on: boolean; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, busy: !!busy }}
      accessibilityLabel={`${title}, ${detail}`}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text>
      </View>
      {busy ? (
        <ActivityIndicator color={RS.colors.textSecondary} />
      ) : (
        <MaterialIcons name={on ? 'check-circle' : 'radio-button-unchecked'} size={24} color={on ? '#4fd1a5' : RS.colors.textMuted} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: '#0d0d14', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 16, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', marginBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: RS.colors.textPrimary },
  done: { fontSize: 15, fontWeight: '600', color: '#4fd1a5' },
  sub: { marginTop: 2, marginBottom: 10, fontSize: 13, color: RS.colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  rowTitle: { fontSize: 15, fontWeight: '600', color: RS.colors.textPrimary },
  rowDetail: { marginTop: 2, fontSize: 12, color: RS.colors.textSecondary },
  empty: { marginTop: 12, fontSize: 13, color: RS.colors.textMuted },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
  newLabel: { fontSize: 15, fontWeight: '600', color: RS.colors.textPrimary },
  error: { marginTop: 6, fontSize: 12.5, color: '#f3a17a' },
});
