import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import {
  leadingOptionId,
  optionLabel,
  type CoordinationPlan,
  type PlanMember,
} from '../../lib/coordinationCore';
import { planStartMs } from '../../lib/mapCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

export type Person = {
  name: string;
  avatarUrl?: string;
  avatarGifUrl?: string;
  avatarStillUrl?: string;
  decorationId?: string | null;
};

const MAX_FACES = 5;

/**
 * "Find a time": every candidate time with who can make it. Tick the ones you
 * can; the first to reach the quorum locks (server-side). The host can lock
 * one by hand.
 */
export default function TimeOptionsCard({
  plan,
  uid,
  members,
  isParticipant,
  isHost,
  personOf,
  onToggle,
  onLock,
  onJoin,
  busy,
  clashFor,
  onTickFree,
}: {
  plan: CoordinationPlan & { requiredVotes?: number };
  uid: string;
  members: PlanMember[];
  isParticipant: boolean;
  isHost: boolean;
  personOf: (uid: string) => Person;
  onToggle: (optionId: string) => void;
  onLock: (optionId: string, label: string) => void;
  /** Public plan with room, viewer not in it: join so they can pick times. */
  onJoin?: () => void;
  busy: boolean;
  /** Calendar clashes on: "Busy 14:00–16:00 in your calendar" for a time, else null. */
  clashFor?: (startMs: number) => string | null;
  /** Calendar clashes on and nothing ticked yet: tick the times your calendar's free. */
  onTickFree?: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const required = Math.max(1, plan.requiredVotes || 3);
  const now = Date.now();

  // Counted here from everyone's records so your own tick shows at once; the
  // stored counts (server) are the fallback when records can't be read.
  const rows = useMemo(() => {
    const inPlan = new Set(plan.participants || []);
    return (plan.timeOptions || []).map((o) => {
      const who = members.filter((m) => inPlan.has(m.uid) && m.availability.includes(o.id)).map((m) => m.uid);
      return { ...o, who, count: members.length ? who.length : o.count || 0 };
    });
  }, [plan.timeOptions, plan.participants, members]);
  const leadId = leadingOptionId(rows, now);
  const mine = new Set(members.find((m) => m.uid === uid)?.availability ?? []);

  return (
    <View>
      <View style={styles.header}>
        <Ionicons name="calendar-number-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>Find a time</Text>
      </View>
      <Text style={styles.sub}>
        {isParticipant
          ? `Tick every time you can make. The first one to reach ${required} locks in.`
          : `People in the plan are picking a time. The first to reach ${required} locks in.`}
      </Text>

      {isParticipant && onTickFree && mine.size === 0 ? (
        <TouchableOpacity style={styles.tickFree} onPress={onTickFree} disabled={busy} accessibilityRole="button"
          accessibilityLabel="Tick the times your calendar is free">
          <Ionicons name="calendar-clear-outline" size={16} color={Colors.text} />
          <Text style={styles.tickFreeText}>Tick the times my calendar’s free</Text>
        </TouchableOpacity>
      ) : null}
      {rows.map((o) => {
        const label = optionLabel(o.start);
        const startMs = planStartMs(o.start);
        const clash = clashFor && startMs != null ? clashFor(startMs) : null;
        const past = (planStartMs(o.start) ?? 0) <= now;
        const lead = o.id === leadId;
        const ticked = mine.has(o.id);
        const pct = Math.min(1, o.count / required);
        return (
          <View key={o.id} style={[styles.option, lead && styles.optionLead, past && styles.dim]}>
            {isParticipant && (
              <TouchableOpacity
                onPress={() => onToggle(o.id)}
                disabled={past || busy}
                hitSlop={8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ticked, disabled: past || busy }}
                accessibilityLabel={`${label}: I can make it`}
              >
                <View style={[styles.tick, ticked && styles.tickOn]}>
                  {ticked && <Ionicons name="checkmark" size={16} color={Colors.background} />}
                </View>
              </TouchableOpacity>
            )}
            <View style={styles.body}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>{label}</Text>
                {lead && !past && <Text style={styles.leadTag}>LEADING</Text>}
                {past && <Text style={styles.pastTag}>PASSED</Text>}
              </View>
              <Text style={styles.count}>
                {o.count} of {required} can make it
              </Text>
              {clash && !past ? <Text style={styles.clash}>{clash}</Text> : null}
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${pct * 100}%` }]} />
              </View>
              {o.who.length > 0 && (
                <View style={styles.faces}>
                  {o.who.slice(0, MAX_FACES).map((id, i) => {
                    const p = personOf(id);
                    return (
                      <Avatar
                        key={id}
                        name={p.name}
                        uploadUrl={p.avatarUrl}
                        gifUrl={p.avatarGifUrl}
                        stillUrl={p.avatarStillUrl}
                        decorationId={p.decorationId ?? null}
                        animated={false}
                        imageStyle={[styles.face, i > 0 && styles.faceOverlap]}
                        fallbackStyle={[styles.face, i > 0 && styles.faceOverlap]}
                        initialStyle={styles.faceInitial}
                      />
                    );
                  })}
                  {o.who.length > MAX_FACES && <Text style={styles.more}>+{o.who.length - MAX_FACES}</Text>}
                </View>
              )}
            </View>
            {isHost && !past && (
              <TouchableOpacity
                style={styles.lockBtn}
                onPress={() => onLock(o.id, label)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Lock ${label}`}
              >
                <Ionicons name="lock-closed-outline" size={13} color={Colors.text} />
                <Text style={styles.lockText}>Lock</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {!isParticipant && (onJoin ? (
        <TouchableOpacity style={styles.joinBtn} onPress={onJoin} disabled={busy} accessibilityRole="button">
          <Text style={styles.joinText}>Join to pick times</Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.footer}>Join the plan to pick times.</Text>
      ))}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.xs },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.medium, marginBottom: Spacing.md, lineHeight: 19 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    marginBottom: Spacing.sm,
  },
  optionLead: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  dim: { opacity: 0.5 },
  tick: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  tickOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  body: { flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  clash: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, marginTop: 2 },
  tickFree: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: Spacing.sm,
    paddingHorizontal: 12, paddingVertical: 8, borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md,
  },
  tickFreeText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  label: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  leadTag: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: FontWeight.heavy,
    letterSpacing: 1,
  },
  pastTag: { color: Colors.textMuted, fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1 },
  count: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 2 },
  bar: { height: 4, borderRadius: 2, backgroundColor: Colors.border, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: Colors.primary },
  faces: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  face: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  faceOverlap: { marginLeft: -6 },
  faceInitial: { color: Colors.text, fontSize: 10, fontWeight: FontWeight.bold },
  more: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginLeft: 6 },
  lockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceRaised,
  },
  lockText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  footer: { color: Colors.textMuted, fontSize: FontSize.sm, marginTop: Spacing.xs },
  joinBtn: {
    minHeight: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.xs,
  },
  joinText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
