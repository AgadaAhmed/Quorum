import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import { useLiveLocation } from '../../lib/liveLocation';
import { freshness, kmh } from '../../lib/liveLocationCore';
import { useUsers, type MiniUser } from '../../hooks/useUsers';
import type { MapFriend } from './QuorumMap';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

interface Props {
  friends: MapFriend[];
  users: Record<string, MiniUser>;
  myFriendIds: string[];
  onFriend: (f: MapFriend) => void;
}

/** Share-my-location switch, who can see me, and friends sharing with me (website parity). */
export default function LivePanel({ friends, users, myFriendIds, onFriend }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const live = useLiveLocation();
  const [busy, setBusy] = useState(false);
  const status = live.error
    ? live.error
    : live.sharing
      ? `Friends can see you${live.moving ? ' · moving' : ''}. Only while Quorum is open.`
      : 'Off. Turn on to let your friends see where you are.';

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={styles.label}>Share my live location</Text>
          <Text style={[styles.status, live.error ? styles.statusError : null]}>{status}</Text>
        </View>
        {busy ? (
          <ActivityIndicator color={Colors.text} />
        ) : (
          <Switch
            value={live.sharing}
            onValueChange={async (on) => { setBusy(true); try { await live.setSharing(on); } finally { setBusy(false); } }}
            trackColor={{ false: Colors.surfaceRaised, true: Colors.text }}
            thumbColor={Colors.background}
            accessibilityLabel="Share my live location"
          />
        )}
      </View>
      <Audience myFriendIds={myFriendIds} />
      <View style={styles.section}>
        <Text style={styles.label}>
          {friends.length ? `${friends.length} friend${friends.length === 1 ? '' : 's'} sharing with you` : 'No friends sharing right now'}
        </Text>
        {friends.length > 0 ? (
          <View style={styles.chips}>
            {friends.map((f) => {
              const u = users[f.uid];
              const speed = f.moving ? (kmh(f.speed) ? `${kmh(f.speed)} km/h` : 'moving') : freshness(f.updatedAtMs);
              return (
                <TouchableOpacity key={f.uid} style={styles.chip} onPress={() => onFriend(f)} accessibilityRole="button"
                  accessibilityLabel={`Show ${u?.displayName || 'friend'} on the map`}>
                  <Avatar name={u?.displayName} uploadUrl={u?.avatarUrl} gifUrl={u?.avatarGifUrl}
                    stillUrl={u?.avatarStillUrl} decorationId={u?.decorationId ?? null}
                    imageStyle={styles.chipAvatar} fallbackStyle={styles.chipAvatarFallback} initialStyle={styles.chipInitial} />
                  <View>
                    <Text style={styles.chipName} numberOfLines={1}>{u?.displayName?.split(' ')[0] || 'Friend'}</Text>
                    <Text style={styles.chipMeta}>{speed}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Who can see me: every friend, or only the ones picked. */
function Audience({ myFriendIds }: { myFriendIds: string[] }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const live = useLiveLocation();
  const [open, setOpen] = useState(false);
  const users = useUsers(open ? myFriendIds : []);
  const picked = live.audience;
  const label = picked === null ? 'All friends' : `${picked.length} picked friend${picked.length === 1 ? '' : 's'}`;

  const toggle = (id: string) => {
    const cur = new Set(picked ?? myFriendIds);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    // Everyone ticked again = back to "all friends", so new friends are included.
    live.setAudience(myFriendIds.every((x) => cur.has(x)) ? null : [...cur]);
  };

  return (
    <View style={styles.section}>
      <TouchableOpacity style={styles.audienceHead} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.label}>Who can see me: <Text style={styles.underline}>{label}</Text></Text>
        <Text style={styles.label}>{open ? '−' : '+'}</Text>
      </TouchableOpacity>
      {open ? (
        myFriendIds.length === 0 ? (
          <Text style={styles.status}>Add friends to share with them.</Text>
        ) : (
          <View style={styles.audienceList}>
            <View style={styles.audienceQuick}>
              <TouchableOpacity style={[styles.quick, picked === null && styles.quickOn]} onPress={() => live.setAudience(null)}>
                <Text style={[styles.quickText, picked === null && styles.quickTextOn]}>All friends</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.quick} onPress={() => live.setAudience([])}>
                <Text style={styles.quickText}>Nobody</Text>
              </TouchableOpacity>
            </View>
            {myFriendIds.map((id) => {
              const on = picked === null || picked.includes(id);
              return (
                <TouchableOpacity key={id} style={styles.pickRow} onPress={() => toggle(id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  <View style={[styles.box, on && styles.boxOn]}>
                    {on ? <Ionicons name="checkmark" size={14} color={Colors.background} /> : null}
                  </View>
                  <Text style={styles.pickName} numberOfLines={1}>{users[id]?.displayName || users[id]?.username || 'Friend'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )
      ) : null}
    </View>
  );
}

const mono = { fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.3, textTransform: 'uppercase' as const };

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    panel: { borderWidth: 2, borderColor: Colors.border, marginTop: Spacing.md, backgroundColor: Colors.background },
    head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md },
    label: { ...mono, color: Colors.text },
    underline: { textDecorationLine: 'underline' },
    status: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
    statusError: { color: Colors.text, textDecorationLine: 'underline' },
    section: { borderTopWidth: 2, borderTopColor: Colors.border, padding: Spacing.md },
    audienceHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    audienceList: { marginTop: Spacing.sm },
    audienceQuick: { flexDirection: 'row', gap: Spacing.xs, marginBottom: Spacing.xs },
    quick: { borderWidth: 2, borderColor: Colors.border + '33', paddingHorizontal: Spacing.xs, paddingVertical: 5 },
    quickOn: { backgroundColor: Colors.text, borderColor: Colors.border },
    quickText: { ...mono, color: Colors.text },
    quickTextOn: { color: Colors.background },
    pickRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 8 },
    box: { width: 20, height: 20, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
    boxOn: { backgroundColor: Colors.text },
    pickName: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
    chip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderWidth: 2, borderColor: Colors.border, paddingVertical: 4, paddingLeft: 4, paddingRight: Spacing.sm },
    chipAvatar: { width: 28, height: 28, borderRadius: Radius.round },
    chipAvatarFallback: { width: 28, height: 28, borderRadius: Radius.round, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceRaised },
    chipInitial: { color: Colors.text, fontSize: 11, fontWeight: FontWeight.heavy },
    chipName: { ...mono, color: Colors.text, fontSize: 11 },
    chipMeta: { ...mono, color: Colors.textMuted, fontSize: 9 },
  });
