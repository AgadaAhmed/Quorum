import React, { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import AnimatedButton from './AnimatedButton';
import OrbitLoader from './motion/OrbitLoader';
import { useCatalog } from '../hooks/useCatalog';
import { PACKS, packItems, type PackKey } from '../lib/catalogCore';
import type { StickerRef } from './chat/StickerMessage';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/** Bottom sheet of animated stickers, grouped by style pack. */
export default function StickerPicker({
  visible, onSelect, onClose,
}: { visible: boolean; onSelect: (s: StickerRef) => void; onClose: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, stickers, retry } = useCatalog();
  const [pack, setPack] = useState<PackKey>('toy');
  const items = packItems(stickers, pack);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close stickers" />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>Stickers</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>
        <View style={styles.tabs}>
          {PACKS.map((p) => (
            <Pressable
              key={p.key}
              onPress={() => setPack(p.key)}
              style={[styles.tab, pack === p.key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: pack === p.key }}
            >
              <Text style={[styles.tabText, pack === p.key && styles.tabTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
        {status === 'loading' ? (
          <View style={styles.center}><OrbitLoader size="large" /></View>
        ) : status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Couldn&apos;t load stickers.</Text>
            <AnimatedButton label="Retry" variant="secondary" size="sm" onPress={retry} style={styles.retry} />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            numColumns={4}
            contentContainerStyle={styles.grid}
            renderItem={({ item }) => (
              <Pressable
                style={styles.cell}
                onPress={() => onSelect({ id: item.id, url: item.url, stillUrl: item.stillUrl })}
                accessibilityRole="button"
                accessibilityLabel={`Sticker ${item.id}`}
              >
                <Image source={{ uri: item.url }} style={styles.cellImg} contentFit="contain" cachePolicy="memory-disk" autoplay />
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlayLight },
  sheet: {
    height: '60%', backgroundColor: Colors.background, borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl, borderWidth: 2, borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  tabs: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  tab: {
    paddingHorizontal: Spacing.sm + 2, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 2, borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary },
  tabTextActive: { color: Colors.background },
  grid: { paddingHorizontal: Spacing.sm, paddingBottom: Spacing.xl },
  cell: { flex: 1 / 4, aspectRatio: 1, padding: 6 },
  cellImg: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  muted: { color: Colors.textMuted, fontSize: FontSize.md },
  retry: { alignSelf: 'center' },
});
