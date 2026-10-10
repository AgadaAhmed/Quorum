import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import AnimatedButton from '../AnimatedButton';
import OrbitLoader from '../motion/OrbitLoader';
import ProfilePreviewCard, { type ProfileDraft } from '../ProfilePreviewCard';
import { useCatalog } from '../../hooks/useCatalog';
import { BANNER_GROUPS, packItems, type BannerGroupKey } from '../../lib/catalogCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

export type BannerChoice = { gifUrl: string; stillUrl: string } | null;

const NONE = '__none__';

/**
 * Pick one of Quorum's animated banners, previewed live on your own profile
 * card. A catalog banner is stored in the same bannerGifUrl/bannerStillUrl
 * fields as a GIF banner, so every screen (and the website) shows it as-is.
 * GIF search stays one tap away for anything else.
 */
export default function BannerPicker({
  visible, current, draft, onPick, onSearchGifs, onClose,
}: {
  visible: boolean;
  current: BannerChoice;
  /** The rest of the profile, for the live preview. */
  draft: ProfileDraft;
  onPick: (choice: BannerChoice) => void;
  onSearchGifs: () => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, banners, retry } = useCatalog();
  const [choice, setChoice] = useState<BannerChoice>(current);

  // Reset to the saved banner each time the sheet opens. Keyed on the URL —
  // callers pass a fresh object every render.
  const currentUrl = current?.gifUrl ?? '';
  useEffect(() => {
    if (visible) setChoice(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, currentUrl]);

  // Only tabs that have something in them.
  const groups = useMemo(
    () => BANNER_GROUPS.filter((g) => packItems(banners, g.key).length > 0),
    [banners],
  );
  const [group, setGroup] = useState<BannerGroupKey>('scenic');
  const activeGroup = groups.some((g) => g.key === group) ? group : groups[0]?.key;
  const items = activeGroup ? packItems(banners, activeGroup) : [];
  const ids = [NONE, ...items.map((b) => b.id)];

  const preview = useMemo<ProfileDraft>(
    () => ({ ...draft, bannerGifUrl: choice?.gifUrl ?? '', bannerStillUrl: choice?.stillUrl ?? '' }),
    [draft, choice],
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </Pressable>
          <Text style={styles.title}>Banner</Text>
          <Pressable
            onPress={onSearchGifs}
            hitSlop={12}
            style={styles.gifButton}
            accessibilityRole="button"
            accessibilityLabel="Search GIFs instead"
            testID="banner-search-gifs"
          >
            <Ionicons name="search" size={16} color={Colors.text} />
            <Text style={styles.gifButtonText}>GIFs</Text>
          </Pressable>
        </View>

        <View style={styles.preview}>
          <ProfilePreviewCard draft={preview} />
        </View>

        {status === 'loading' ? (
          <View style={styles.center}><OrbitLoader size="large" /></View>
        ) : status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Couldn&apos;t load banners.</Text>
            <AnimatedButton label="Retry" variant="secondary" size="sm" onPress={retry} style={styles.retry} />
          </View>
        ) : groups.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Quorum banners are on their way.</Text>
            <AnimatedButton label="Search GIFs" variant="secondary" size="sm" onPress={onSearchGifs} style={styles.retry} />
          </View>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabs}
              style={styles.tabsScroll}
            >
              {groups.map((g) => (
                <Pressable
                  key={g.key}
                  onPress={() => setGroup(g.key)}
                  style={[styles.tab, activeGroup === g.key && styles.tabActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeGroup === g.key }}
                >
                  <Text style={[styles.tabText, activeGroup === g.key && styles.tabTextActive]}>{g.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <FlatList
              data={ids}
              keyExtractor={(id) => id}
              numColumns={2}
              contentContainerStyle={styles.grid}
              renderItem={({ item: id }) => {
                const none = id === NONE;
                const banner = none ? undefined : items.find((b) => b.id === id);
                const selected = none ? choice === null : choice?.gifUrl === banner?.url;
                return (
                  <Pressable
                    onPress={() => setChoice(none || !banner ? null : { gifUrl: banner.url, stillUrl: banner.stillUrl })}
                    style={[styles.cell, selected && styles.cellSelected]}
                    accessibilityRole="button"
                    accessibilityLabel={none ? 'No banner' : banner?.name ?? id}
                    accessibilityState={{ selected }}
                    testID={`banner-cell-${id}`}
                  >
                    {banner ? (
                      <>
                        {/* Stills in the grid (light); the preview above animates. */}
                        <Image
                          source={{ uri: banner.stillUrl }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          recyclingKey={banner.id}
                          transition={150}
                        />
                        <View style={styles.cellLabel}>
                          <Text style={styles.cellLabelText} numberOfLines={1}>{banner.name}</Text>
                        </View>
                      </>
                    ) : (
                      <View style={styles.noneCell}>
                        <Ionicons name="ban-outline" size={24} color={Colors.textMuted} />
                        <Text style={styles.muted}>None</Text>
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />
          </>
        )}

        <View style={styles.footer}>
          <AnimatedButton label="Use this" onPress={() => onPick(choice)} />
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.xl, paddingBottom: Spacing.sm,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  gifButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.sm, paddingVertical: 6,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.full,
  },
  gifButtonText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.text },
  preview: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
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
    flex: 1 / 2, aspectRatio: 16 / 9, margin: 4, borderRadius: Radius.md, borderWidth: 2,
    borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, overflow: 'hidden',
  },
  cellSelected: { borderColor: Colors.primary, borderWidth: 3 },
  cellLabel: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.45)',
  },
  cellLabelText: { color: Colors.onDark, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  noneCell: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  muted: { color: Colors.textMuted, fontSize: FontSize.md, textAlign: 'center' },
  retry: { alignSelf: 'center' },
  footer: { padding: Spacing.lg },
});
