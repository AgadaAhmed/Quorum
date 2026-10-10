import React, { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import AnimatedButton from '../AnimatedButton';
import OrbitLoader from '../motion/OrbitLoader';
import { useCatalog } from '../../hooks/useCatalog';
import { PACKS, packItems, type PackKey } from '../../lib/catalogCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

type AvatarBits = { name?: string; uploadUrl?: string; gifUrl?: string; stillUrl?: string };

const NONE = '__none__';

/** Pick an avatar decoration, previewed live (animated) on your own picture. */
export default function DecorationPicker({
  visible, selectedId, avatar, onPick, onClose,
}: {
  visible: boolean;
  selectedId: string | null | undefined;
  avatar: AvatarBits;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, decorations, retry } = useCatalog();
  const [pack, setPack] = useState<PackKey>('toy');
  const [choice, setChoice] = useState<string | null>(selectedId ?? null);

  useEffect(() => {
    if (visible) setChoice(selectedId ?? null);
  }, [visible, selectedId]);

  const ids = [NONE, ...packItems([...decorations.values()], pack).map((d) => d.id)];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </Pressable>
          <Text style={styles.title}>Decoration</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.preview}>
          <View style={styles.previewAvatar}>
            <Avatar
              name={avatar.name}
              uploadUrl={avatar.uploadUrl}
              gifUrl={avatar.gifUrl}
              stillUrl={avatar.stillUrl}
              decorationId={choice}
              animated
              imageStyle={styles.previewImg}
              fallbackStyle={styles.previewImg}
              initialStyle={styles.previewInitial}
            />
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabsScroll}
          contentContainerStyle={styles.tabs}
        >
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
        </ScrollView>

        {status === 'loading' ? (
          <View style={styles.center}><OrbitLoader size="large" /></View>
        ) : status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Couldn&apos;t load decorations.</Text>
            <AnimatedButton label="Retry" variant="secondary" size="sm" onPress={retry} style={styles.retry} />
          </View>
        ) : (
          <FlatList
            data={ids}
            keyExtractor={(id) => id}
            numColumns={3}
            contentContainerStyle={styles.grid}
            renderItem={({ item: id }) => {
              const none = id === NONE;
              const selected = none ? choice === null : choice === id;
              const deco = none ? undefined : decorations.get(id);
              return (
                <Pressable
                  onPress={() => setChoice(none ? null : id)}
                  style={[styles.cell, selected && styles.cellSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={none ? 'No decoration' : id}
                  accessibilityState={{ selected }}
                >
                  {deco ? (
                    <Image
                      source={{ uri: deco.url }}
                      style={styles.cellImg}
                      contentFit="contain"
                      cachePolicy="memory-disk"
                      autoplay
                    />
                  ) : (
                    <Ionicons name="ban-outline" size={28} color={Colors.textMuted} />
                  )}
                </Pressable>
              );
            }}
          />
        )}

        <View style={styles.footer}>
          <AnimatedButton label="Use this" onPress={() => onPick(choice)} />
        </View>
      </View>
    </Modal>
  );
}

const PREVIEW = 96;

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.xl, paddingBottom: Spacing.sm,
  },
  headerSpacer: { width: 24 },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  preview: { alignItems: 'center', paddingVertical: Spacing.xl },
  previewAvatar: { width: PREVIEW, height: PREVIEW },
  previewImg: {
    width: PREVIEW, height: PREVIEW, borderRadius: PREVIEW / 2, backgroundColor: Colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  previewInitial: { fontSize: FontSize.xxl, fontWeight: FontWeight.black, color: Colors.text },
  tabsScroll: { flexGrow: 0, marginBottom: Spacing.sm },
  tabs: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.lg },
  tab: {
    paddingHorizontal: Spacing.sm + 2, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 2, borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary },
  tabTextActive: { color: Colors.background },
  grid: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg },
  cell: {
    flex: 1 / 3, aspectRatio: 1, margin: 4, borderRadius: Radius.md, borderWidth: 2,
    borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, alignItems: 'center', justifyContent: 'center',
  },
  cellSelected: { borderColor: Colors.primary, borderWidth: 2 },
  cellImg: { width: '86%', height: '86%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  muted: { color: Colors.textMuted, fontSize: FontSize.md },
  retry: { alignSelf: 'center' },
  footer: { padding: Spacing.lg },
});
