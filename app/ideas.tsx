import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import ScreenWrapper from '../components/ScreenWrapper';
import ScreenHeader from '../components/hangouts/ScreenHeader';
import Avatar from '../components/Avatar';
import { useToast } from '../components/Toast';
import { useMyCircle } from '../hooks/useMyCircle';
import { useUsers } from '../hooks/useUsers';
import {
  DEFAULT_THRESHOLD, MAX_IDEA, addIdea, deleteIdea, ideaProgress, planPrefill, setIdeaStatus, setKeen, sortIdeas,
  subscribeIdeas, type Idea,
} from '../lib/hangouts';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

const MAX_FACES = 5;

/**
 * The ideas board — "we should…": a someday list shared with your friends.
 * Tap I'd go on the ones you're up for; when enough people are, Quorum asks
 * them to make it a plan (anyone keen can, any time).
 */
export default function IdeasScreen() {
  const router = useRouter();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const circle = useMyCircle();
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [text, setText] = useState('');
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [posting, setPosting] = useState(false);

  useEffect(() => (circle.uid ? subscribeIdeas(circle.uid, setIdeas) : undefined), [circle.uid]);
  const list = useMemo(() => sortIdeas(ideas), [ideas]);
  const people = useUsers(list.flatMap((i) => i.keen.slice(0, MAX_FACES)));

  const post = async () => {
    const t = text.trim();
    if (!t || posting || !circle.uid) return;
    setPosting(true);
    try {
      await addIdea({ uid: circle.uid, name: circle.name }, t, circle.audience, threshold);
      setText('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast('Posted to your friends');
    } catch {
      showToast('Couldn’t post that', 'error');
    } finally {
      setPosting(false);
    }
  };

  const toggleKeen = async (idea: Idea) => {
    Haptics.selectionAsync().catch(() => {});
    try {
      await setKeen(idea.id, circle.uid, !idea.keen.includes(circle.uid));
    } catch {
      showToast('Couldn’t save that', 'error');
    }
  };

  const makePlan = (idea: Idea) => router.push({
    pathname: '/create-plan',
    params: planPrefill({
      title: idea.text,
      invite: idea.keen.filter((u) => u !== circle.uid),
      inviteLabel: 'People keen on the idea',
      fromIdeaId: idea.id,
    }),
  } as any);

  const manage = (idea: Idea) => Alert.alert(idea.text, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Archive', onPress: () => setIdeaStatus(idea.id, 'archived').catch(() => showToast('Couldn’t archive it', 'error')) },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: () => deleteIdea(idea.id).catch(() => showToast('Couldn’t delete it', 'error')),
    },
  ]);

  return (
    <ScreenWrapper>
      <ScreenHeader title="We should…" />
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Compose */}
          <View style={styles.compose}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder="We should… go for sushi at Kampai"
              placeholderTextColor={Colors.textMuted}
              maxLength={MAX_IDEA}
              multiline
            />
            <View style={styles.composeRow}>
              <Text style={styles.hint}>Make it a plan when</Text>
              <TouchableOpacity
                style={styles.step}
                onPress={() => setThreshold((t) => Math.max(2, t - 1))}
                accessibilityRole="button"
                accessibilityLabel="Fewer people"
              >
                <Ionicons name="remove" size={16} color={Colors.text} />
              </TouchableOpacity>
              <Text style={styles.stepValue}>{threshold}</Text>
              <TouchableOpacity
                style={styles.step}
                onPress={() => setThreshold((t) => Math.min(10, t + 1))}
                accessibilityRole="button"
                accessibilityLabel="More people"
              >
                <Ionicons name="add" size={16} color={Colors.text} />
              </TouchableOpacity>
              <Text style={styles.hint}>would go</Text>
              <TouchableOpacity
                style={[styles.postBtn, (!text.trim() || posting) && styles.dim]}
                onPress={post}
                disabled={!text.trim() || posting}
                accessibilityRole="button"
              >
                <Text style={styles.postText}>Post</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={styles.note}>Your friends see it and tap I’d go. Nothing is booked until someone makes it a plan.</Text>

          {list.length === 0 ? (
            <Text style={styles.empty}>No ideas yet. That thing you keep saying you should all do? Post it.</Text>
          ) : list.map((idea) => {
            const p = ideaProgress(idea);
            const keen = idea.keen.includes(circle.uid);
            const mineToManage = idea.createdBy === circle.uid && idea.status === 'open';
            return (
              <View key={idea.id} style={[styles.card, focus === idea.id && styles.cardFocus, idea.status === 'planned' && styles.cardDone]}>
                <View style={styles.cardTop}>
                  <Text style={styles.ideaText}>{idea.text}</Text>
                  {mineToManage && (
                    <TouchableOpacity onPress={() => manage(idea)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Archive or delete">
                      <Ionicons name="ellipsis-horizontal" size={18} color={Colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.by}>{idea.createdBy === circle.uid ? 'Your idea' : `${idea.createdByName}’s idea`}</Text>

                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${Math.min(1, p.keen / p.need) * 100}%` }]} />
                </View>
                <View style={styles.cardRow}>
                  <View style={styles.faces}>
                    {idea.keen.slice(0, MAX_FACES).map((id, i) => {
                      const u = people[id];
                      return (
                        <Avatar
                          key={id}
                          name={u?.displayName || '?'}
                          uploadUrl={u?.avatarUrl}
                          gifUrl={u?.avatarGifUrl}
                          stillUrl={u?.avatarStillUrl}
                          animated={false}
                          imageStyle={[styles.face, i > 0 && styles.faceOverlap]}
                          fallbackStyle={[styles.face, i > 0 && styles.faceOverlap]}
                          initialStyle={styles.faceInitial}
                        />
                      );
                    })}
                    <Text style={styles.count}>
                      {p.keen} would go{idea.status === 'open' && !p.ready ? ` · ${p.need - p.keen} more` : ''}
                    </Text>
                  </View>
                  {idea.status === 'planned' ? (
                    idea.planId ? (
                      <TouchableOpacity
                        style={styles.planBtn}
                        onPress={() => router.push({ pathname: '/plan-detail', params: { id: idea.planId! } })}
                        accessibilityRole="button"
                      >
                        <Text style={styles.planText}>It’s a plan →</Text>
                      </TouchableOpacity>
                    ) : null
                  ) : (
                    <>
                      <TouchableOpacity
                        style={[styles.keenBtn, keen && styles.keenOn]}
                        onPress={() => toggleKeen(idea)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: keen }}
                      >
                        <Ionicons name={keen ? 'hand-right' : 'hand-right-outline'} size={15} color={keen ? Colors.background : Colors.text} />
                        <Text style={[styles.keenText, keen && styles.keenTextOn]}>{keen ? 'You’d go' : 'I’d go'}</Text>
                      </TouchableOpacity>
                      {keen && (
                        <TouchableOpacity style={styles.planBtn} onPress={() => makePlan(idea)} accessibilityRole="button">
                          <Text style={styles.planText}>Make it a plan</Text>
                        </TouchableOpacity>
                      )}
                    </>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  content: { padding: Spacing.container, paddingBottom: Spacing.xxl, gap: Spacing.sm },
  compose: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.primary,
    backgroundColor: Colors.backgroundAlt,
    gap: Spacing.sm,
  },
  input: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.semibold, minHeight: 48, textAlignVertical: 'top' },
  composeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  hint: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  step: {
    width: 28,
    height: 28,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy, minWidth: 18, textAlign: 'center' },
  postBtn: { marginLeft: 'auto', paddingHorizontal: 16, paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Colors.primary },
  postText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.4 },
  note: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: Spacing.sm },
  empty: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19, marginTop: Spacing.md },
  card: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    gap: 6,
  },
  cardFocus: { borderColor: Colors.primary },
  cardDone: { opacity: 0.75 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  ideaText: { flex: 1, color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  by: { color: Colors.textMuted, fontSize: FontSize.xs },
  bar: { height: 4, borderRadius: 2, backgroundColor: Colors.border, overflow: 'hidden', marginTop: 4 },
  barFill: { height: 4, borderRadius: 2, backgroundColor: Colors.primary },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 4 },
  faces: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  face: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  faceOverlap: { marginLeft: -6 },
  faceInitial: { color: Colors.text, fontSize: 10, fontWeight: FontWeight.bold },
  count: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginLeft: 8 },
  keenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  keenOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  keenText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  keenTextOn: { color: Colors.background },
  planBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Colors.text },
  planText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
});
