import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Avatar from '../Avatar';
import { useUsers } from '../../hooks/useUsers';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const ALL = '__all__';

/**
 * Who reacted — a bottom sheet with an "All" tab and one tab per reaction,
 * listing each person (avatar + name). Your own row says "Tap to remove".
 * Used by chat messages and plan reactions.
 */
export default function ReactionsSheet({
  visible, reactions, initialKey, myUid, iconFor, onRemoveMine, onPressPerson, onClose,
}: {
  visible: boolean;
  reactions: Record<string, string[]> | undefined;
  /** Open on this reaction's tab (the pill that was tapped). */
  initialKey?: string | null;
  myUid: string;
  iconFor: (key: string) => IconName;
  onRemoveMine: (key: string) => void;
  onPressPerson?: (uid: string) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const entries = useMemo(
    () => Object.entries(reactions ?? {}).filter(([, uids]) => uids && uids.length > 0),
    [reactions],
  );
  const [tab, setTab] = useState<string>(initialKey ?? ALL);
  useEffect(() => {
    if (visible) setTab(initialKey ?? ALL);
  }, [visible, initialKey]);

  // One row per (person, reaction); "All" lists everyone's reactions.
  const rows = useMemo(() => {
    const list = entries.flatMap(([key, uids]) => uids.map((uid) => ({ key, uid })));
    const filtered = tab === ALL ? list : list.filter((r) => r.key === tab);
    // You first, then everyone else.
    return filtered.sort((a, b) => Number(b.uid === myUid) - Number(a.uid === myUid));
  }, [entries, tab, myUid]);
  const users = useUsers(useMemo(() => [...new Set(rows.map((r) => r.uid))], [rows]));
  const total = entries.reduce((n, [, uids]) => n + uids.length, 0);

  // A tab that just emptied (you removed the last one) falls back to All.
  useEffect(() => {
    if (tab !== ALL && !entries.some(([k]) => k === tab)) setTab(ALL);
  }, [entries, tab]);
  // Nothing left at all → close.
  useEffect(() => {
    if (visible && total === 0) onClose();
  }, [visible, total, onClose]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close reactions" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Reactions</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} style={styles.tabsScroll}>
          <TabChip label={`All ${total}`} active={tab === ALL} onPress={() => setTab(ALL)} styles={styles} />
          {entries.map(([key, uids]) => (
            <TabChip
              key={key}
              icon={iconFor(key)}
              label={String(uids.length)}
              active={tab === key}
              onPress={() => setTab(key)}
              styles={styles}
              color={tab === key ? Colors.background : Colors.text}
            />
          ))}
        </ScrollView>
        <FlatList
          data={rows}
          keyExtractor={(r) => `${r.key}:${r.uid}`}
          style={styles.list}
          renderItem={({ item }) => {
            const mine = item.uid === myUid;
            const u = users[item.uid];
            const name = mine ? 'You' : u?.displayName || u?.username || 'Someone';
            return (
              <Pressable
                style={styles.row}
                onPress={() => {
                  if (mine) {
                    Haptics.selectionAsync().catch(() => {});
                    onRemoveMine(item.key);
                  } else if (onPressPerson) {
                    onPressPerson(item.uid);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={mine ? `Your reaction. Tap to remove` : `${name} reacted`}
              >
                <View style={styles.avatar}>
                  <Avatar
                    name={u?.displayName}
                    uploadUrl={u?.avatarUrl}
                    gifUrl={u?.avatarGifUrl}
                    stillUrl={u?.avatarStillUrl}
                    decorationId={u?.decorationId ?? null}
                    imageStyle={styles.avatarImg}
                    fallbackStyle={styles.avatarFallback}
                    initialStyle={styles.avatarInitial}
                  />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>{name}</Text>
                  {mine ? <Text style={styles.hint}>Tap to remove</Text> : null}
                </View>
                <Ionicons name={iconFor(item.key)} size={20} color={Colors.text} />
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

function TabChip({
  label, icon, active, onPress, styles, color,
}: {
  label: string;
  icon?: IconName;
  active: boolean;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tab, active && styles.tabActive]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const AV = 36;
const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlay },
  sheet: {
    maxHeight: '60%', backgroundColor: Colors.background, paddingBottom: Spacing.lg,
    borderTopWidth: 2, borderColor: Colors.border,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.textDisabled, marginTop: 8 },
  title: {
    fontSize: FontSize.lg, fontWeight: FontWeight.heavy, color: Colors.text,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm,
  },
  tabsScroll: { flexGrow: 0 },
  tabs: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 2, borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.text },
  tabTextActive: { color: Colors.background },
  list: { paddingHorizontal: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 10 },
  avatar: { width: AV, height: AV },
  avatarImg: { width: AV, height: AV, borderRadius: AV / 2 },
  avatarFallback: {
    width: AV, height: AV, borderRadius: AV / 2, backgroundColor: Colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitial: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
  rowText: { flex: 1 },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, color: Colors.text },
  hint: { fontSize: FontSize.xs, color: Colors.textMuted },
});
