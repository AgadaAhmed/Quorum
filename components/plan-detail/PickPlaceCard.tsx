import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import PickPlaceSetup from './PickPlaceSetup';
import PlaceSwipeDeck from './PlaceSwipeDeck';
import { leftToSwipe, pickNeeded, pickRanking, pickTally, stopPlacePick, type PickMatch, type PickPlace } from '../../lib/pickPlace';
import type { PlanMember } from '../../lib/coordinationCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

const JOBURG = { lat: -26.2041, lng: 28.0473 };

/**
 * Pick a place together: the host shortlists places, everyone swipes, the first
 * place enough people like becomes the plan's place (the server decides).
 */
export default function PickPlaceCard({ plan, uid, members, isHost }: {
  plan: any; uid: string; members: PlanMember[]; isHost: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [setup, setSetup] = useState(false);
  const [deck, setDeck] = useState(false);
  const participants: string[] = plan?.participants || [];
  if (!plan?.id || !participants.includes(uid)) return null;

  const pick: PickPlace | undefined = plan.pickPlace?.options?.length ? plan.pickPlace : undefined;
  const match: PickMatch | undefined = plan.pickPlaceMatch?.placeId ? plan.pickPlaceMatch : undefined;
  const lat = plan.place?.lat ?? plan.lat;
  const lng = plan.place?.lng ?? plan.lng;
  const center = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : JOBURG;
  const setupModal = isHost ? <PickPlaceSetup visible={setup} planId={plan.id} center={center} onClose={() => setSetup(false)} /> : null;

  if (!pick) {
    if (!isHost || plan.place?.name || plan.status !== 'pending') return setupModal;
    return (
      <>
        <TouchableOpacity style={styles.setup} onPress={() => setSetup(true)} accessibilityRole="button">
          <Ionicons name="albums-outline" size={18} color={Colors.text} />
          <View style={styles.flex1}>
            <Text style={styles.title}>Pick a place together</Text>
            <Text style={styles.sub}>Shortlist a few spots. Everyone swipes; the first one enough people like wins.</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        {setupModal}
      </>
    );
  }

  const needed = pickNeeded(plan);
  const { counts, swiped } = pickTally(pick.options, members, participants);
  const mine = members.find((m) => m.uid === uid)?.swipes;
  const left = leftToSwipe(pick.options, mine).length;
  const matched = match ? pick.options.find((o) => o.placeId === match.placeId) : undefined;
  const stop = () => stopPlacePick(plan.id).catch(() => showToast('Couldn’t stop it', 'error'));

  return (
    <View style={[styles.card, matched && styles.cardMatched]}>
      {matched ? (
        <>
          <View style={styles.headerRow}>
            <Ionicons name="sparkles" size={18} color={Colors.success} />
            <Text style={[styles.title, styles.flex1]}>It’s a match: {matched.name}</Text>
          </View>
          <Text style={styles.sub}>{match!.yes} said yes. It’s now the plan’s place.</Text>
          {isHost && (
            <TouchableOpacity onPress={() => setSetup(true)} accessibilityRole="button">
              <Text style={styles.link}>Pick again</Text>
            </TouchableOpacity>
          )}
        </>
      ) : (
        <>
          <View style={styles.headerRow}>
            <Ionicons name="albums-outline" size={18} color={Colors.text} />
            <Text style={[styles.title, styles.flex1]}>Where should we go?</Text>
            {isHost && (
              <TouchableOpacity onPress={stop} hitSlop={8} accessibilityRole="button">
                <Text style={styles.muted}>Stop</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.sub}>
            {swiped} of {participants.length} swiped · {needed} {needed === 1 ? 'yes' : 'yeses'} wins
          </Text>
          {pickRanking(pick.options, counts).slice(0, 3).map(({ o, yes }) => (
            <View key={o.placeId} style={styles.rankRow}>
              <Text style={styles.rankName} numberOfLines={1}>{o.name}</Text>
              <Text style={styles.rankYes}>{yes}</Text>
            </View>
          ))}
          <TouchableOpacity style={[styles.primary, !left && styles.quiet]} onPress={() => setDeck(true)} accessibilityRole="button">
            <Text style={left ? styles.primaryText : styles.quietText}>
              {left ? `Swipe ${left} ${left === 1 ? 'place' : 'places'}` : 'See how it’s going'}
            </Text>
          </TouchableOpacity>
          <PlaceSwipeDeck visible={deck} planId={plan.id} uid={uid} options={pick.options} mine={mine}
            counts={counts} needed={needed} onClose={() => setDeck(false)} />
        </>
      )}
      {setupModal}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  setup: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md,
    borderWidth: 2, borderStyle: 'dashed', borderColor: Colors.borderStrong, marginBottom: Spacing.md,
  },
  card: {
    padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.primary,
    backgroundColor: Colors.backgroundAlt, gap: Spacing.sm, marginBottom: Spacing.md,
  },
  cardMatched: { borderColor: Colors.success, backgroundColor: Colors.successDim },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  sub: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  muted: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  rankRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rankName: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginRight: Spacing.sm },
  rankYes: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  primary: { paddingVertical: 11, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  quiet: { backgroundColor: 'transparent', borderWidth: 2, borderColor: Colors.borderStrong },
  quietText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
