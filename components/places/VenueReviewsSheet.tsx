import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import type { Place, PlaceReview } from '../../lib/places';
import { openInMaps } from '../../lib/openInMaps';
import {
  REVIEW_TEXT_MAX, averageRating, bestAndWorst, deleteVenueReview, saveVenueReview, subscribeVenueReviews,
  type QuorumReview,
} from '../../lib/venueReviews';
import { useToast } from '../Toast';
import OrbitLoader from '../motion/OrbitLoader';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Every review we can show for a venue: Google's (all the API returns — up to
 * 5 — with the best and worst called out, plus a link to the full list in
 * Google Maps), then Quorum's own reviews, where you can leave yours.
 */
export default function VenueReviewsSheet({
  place, visible, onClose,
}: { place: Place | null; visible: boolean; onClose: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const uid = auth.currentUser?.uid ?? '';
  const [quorum, setQuorum] = useState<QuorumReview[] | null>(null);
  const [myName, setMyName] = useState('');
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !place) return;
    setQuorum(null);
    return subscribeVenueReviews(place.placeId, setQuorum);
  }, [visible, place?.placeId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!visible || !uid) return;
    getDoc(doc(db, 'users', uid))
      .then((s) => setMyName((s.data()?.displayName as string) || auth.currentUser?.displayName || ''))
      .catch(() => {});
  }, [visible, uid]);

  const mine = quorum?.find((r) => r.id === uid);
  useEffect(() => {
    setStars(mine?.rating ?? 0);
    setText(mine?.text ?? '');
  }, [mine?.rating, mine?.text]);

  const google = place?.reviews ?? [];
  const g = useMemo(() => bestAndWorst(google), [google]);
  const q = useMemo(() => bestAndWorst((quorum ?? []).map((r) => ({ ...r, author: r.authorName }))), [quorum]);
  const qAvg = averageRating(quorum ?? []);

  async function save() {
    if (!place || !uid || !stars) return;
    setSaving(true);
    try {
      await saveVenueReview(place.placeId, uid, myName, stars, text, !mine);
      showToast(mine ? 'Review updated' : 'Thanks for your review');
    } catch {
      showToast('Could not save your review', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!place) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close reviews" />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={1}>{place.name}</Text>
            {typeof place.rating === 'number' ? (
              <View style={styles.row}>
                <Stars value={place.rating} size={14} color={Colors.text} muted={Colors.textMuted} />
                <Text style={styles.muted}>
                  {place.rating.toFixed(1)} on Google{place.userRatingCount ? ` · ${place.userRatingCount.toLocaleString()} ratings` : ''}
                </Text>
              </View>
            ) : null}
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* ── Google ─────────────────────────────────────────────────────── */}
          <Text style={styles.section}>From Google</Text>
          {google.length === 0 ? (
            <Text style={styles.muted}>No Google reviews for this place yet.</Text>
          ) : (
            <>
              {g.best ? <Highlight label="Best review" review={g.best} /> : null}
              {g.worst ? <Highlight label="Worst review" review={g.worst} /> : null}
              <Text style={styles.subsection}>All {google.length} reviews Google shares</Text>
              {google.map((r, i) => <ReviewRow key={i} r={r} />)}
            </>
          )}
          <TouchableOpacity
            style={styles.googleBtn}
            onPress={() => openInMaps(place)}
            accessibilityRole="link"
            accessibilityLabel="Read every review on Google Maps"
          >
            <Ionicons name="logo-google" size={16} color={Colors.text} />
            <Text style={styles.googleBtnText}>
              Read {place.userRatingCount ? `all ${place.userRatingCount.toLocaleString()}` : 'every'} review{place.userRatingCount === 1 ? '' : 's'} on Google Maps
            </Text>
            <Ionicons name="open-outline" size={14} color={Colors.textMuted} />
          </TouchableOpacity>
          <Text style={styles.note}>Google only shares up to 5 reviews with apps.</Text>

          {/* ── Quorum ─────────────────────────────────────────────────────── */}
          <View style={styles.divider} />
          <Text style={styles.section}>Quorum reviews</Text>
          {quorum === null ? (
            <OrbitLoader color={Colors.textMuted} />
          ) : quorum.length === 0 ? (
            <Text style={styles.muted}>No one on Quorum has reviewed this place yet. Be the first.</Text>
          ) : (
            <>
              <View style={styles.row}>
                {qAvg !== null ? <Stars value={qAvg} size={16} color={Colors.text} muted={Colors.textMuted} /> : null}
                <Text style={styles.muted}>
                  {qAvg !== null ? `${qAvg.toFixed(1)} · ` : ''}{quorum.length} review{quorum.length === 1 ? '' : 's'} from Quorum people
                </Text>
              </View>
              {quorum.length > 1 && q.best ? <Highlight label="Best review" review={q.best} /> : null}
              {quorum.length > 1 && q.worst ? <Highlight label="Worst review" review={q.worst} /> : null}
              {quorum.map((r) => (
                <ReviewRow key={r.id} r={{ author: r.id === uid ? 'You' : r.authorName, rating: r.rating, text: r.text, relativeTime: '' }} />
              ))}
            </>
          )}

          {uid ? (
            <View style={styles.editor}>
              <Text style={styles.subsection}>{mine ? 'Your review' : 'Leave a review'}</Text>
              <View style={styles.row}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => setStars(n)} hitSlop={6}
                    accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} accessibilityState={{ selected: stars === n }}>
                    <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={28} color={n <= stars ? Colors.text : Colors.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={text}
                onChangeText={setText}
                maxLength={REVIEW_TEXT_MAX}
                multiline
                placeholder="How was it? Good for groups?"
                placeholderTextColor={Colors.textMuted}
                style={styles.input}
              />
              <View style={styles.row}>
                <TouchableOpacity style={[styles.saveBtn, (!stars || saving) && styles.dim]} disabled={!stars || saving} onPress={save}
                  accessibilityRole="button">
                  <Text style={styles.saveText}>{saving ? 'Saving…' : mine ? 'Update review' : 'Post review'}</Text>
                </TouchableOpacity>
                {mine ? (
                  <TouchableOpacity onPress={() => deleteVenueReview(place.placeId, uid).catch(() => showToast('Could not delete', 'error'))}
                    accessibilityRole="button" style={styles.deleteBtn}>
                    <Text style={styles.muted}>Delete</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Stars({ value, size, color, muted }: { value: number; size: number; color: string; muted: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons key={n} name={value >= n ? 'star' : value >= n - 0.5 ? 'star-half' : 'star-outline'} size={size} color={value >= n - 0.5 ? color : muted} />
      ))}
    </View>
  );
}

function Highlight({ label, review }: { label: string; review: { author: string; rating: number | null; text: string } }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.highlight}>
      <View style={styles.highlightHead}>
        <Text style={styles.highlightLabel}>{label}</Text>
        {typeof review.rating === 'number' ? <Stars value={review.rating} size={12} color={Colors.text} muted={Colors.textMuted} /> : null}
      </View>
      <Text style={styles.reviewText}>“{review.text}”</Text>
      <Text style={styles.muted}>— {review.author}</Text>
    </View>
  );
}

function ReviewRow({ r }: { r: PlaceReview }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const long = r.text.length > 220;
  return (
    <View style={styles.review}>
      <View style={styles.highlightHead}>
        <Text style={styles.author} numberOfLines={1}>{r.author}</Text>
        {typeof r.rating === 'number' ? <Stars value={r.rating} size={12} color={Colors.text} muted={Colors.textMuted} /> : null}
      </View>
      {r.text ? (
        <Text style={styles.reviewText} numberOfLines={open ? undefined : 4}>{r.text}</Text>
      ) : null}
      <View style={styles.row}>
        {r.relativeTime ? <Text style={styles.time}>{r.relativeTime}</Text> : null}
        {long ? (
          <TouchableOpacity onPress={() => setOpen((o) => !o)} hitSlop={6} accessibilityRole="button">
            <Text style={styles.more}>{open ? 'Show less' : 'Read more'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: Colors.overlayLight },
  sheet: {
    height: '85%', backgroundColor: Colors.background, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 4, flexWrap: 'wrap' },
  muted: { fontSize: FontSize.xs, color: Colors.textMuted },
  body: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
  section: { fontSize: FontSize.md, fontWeight: FontWeight.black, color: Colors.text, letterSpacing: 0.3, textTransform: 'uppercase' },
  subsection: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: Spacing.sm },
  highlight: { borderWidth: 1.5, borderColor: Colors.borderStrong, borderRadius: Radius.md, padding: Spacing.sm, gap: 4 },
  highlightHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  highlightLabel: { fontSize: FontSize.xs, fontWeight: FontWeight.black, color: Colors.text, textTransform: 'uppercase', letterSpacing: 0.6 },
  review: { borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: Spacing.sm, gap: 4 },
  author: { flex: 1, fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.text },
  reviewText: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  time: { fontSize: FontSize.xs, color: Colors.textMuted },
  more: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.text, textDecorationLine: 'underline' },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: Spacing.sm,
    borderWidth: 1.5, borderColor: Colors.borderStrong, borderRadius: Radius.md, padding: Spacing.sm,
  },
  googleBtnText: { flex: 1, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.text },
  note: { fontSize: FontSize.xs, color: Colors.textMuted },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.md },
  editor: { marginTop: Spacing.sm, gap: Spacing.xs },
  input: {
    minHeight: 80, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, padding: Spacing.sm,
    color: Colors.text, fontSize: FontSize.sm, textAlignVertical: 'top', backgroundColor: Colors.surfaceRaised,
  },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: Spacing.md },
  saveText: { color: Colors.background, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  deleteBtn: { paddingHorizontal: Spacing.sm, paddingVertical: 10 },
  dim: { opacity: 0.4 },
});
