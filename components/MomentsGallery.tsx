import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { collection, FirestoreError, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { ALBUM_PICK_LIMIT, addAlbumPhotos } from '../lib/album';
import { useUsers } from '../hooks/useUsers';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import OrbitLoader from './motion/OrbitLoader';
import MomentViewer from './MomentViewer';
import { useToast } from './Toast';
import { dropHeading, dropTiming, sortForDrop } from '../lib/dropCore';

const { width } = Dimensions.get('window');
const GRID_GAP = 4;
const IMG_SIZE = (width - Spacing.md * 2 - GRID_GAP * 2) / 3;

interface Props {
  planId: string;
  isParticipant: boolean;
  /** The plan's moment drop (if it went off): its photos come first, under "The moment". */
  dropId?: string | null;
  dropSentAtMs?: number | null;
}

interface Moment {
  id: string;
  url: string;
  uploadedBy: string;
  createdAt: { seconds: number } | null;
  drop?: string;
}

function MomentImage({ uri, label, onPress }: { uri: string; label: string; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} accessibilityRole="imagebutton" accessibilityLabel={label}>
      <Image source={{ uri }} style={styles.img} resizeMode="cover" accessibilityIgnoresInvertColors />
    </TouchableOpacity>
  );
}

const MemoMomentImage = memo(MomentImage);

/** The plan's album: add a few photos at once, tap one to see them full screen. */
function MomentsGallery({ planId, isParticipant, dropId = null, dropSentAtMs = null }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [moments, setMoments] = useState<Moment[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const uploading = progress != null;

  useEffect(() => {
    if (!planId) return;
    const unsub = onSnapshot(
      collection(db, 'plans', planId, 'moments'),
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Moment));
        data.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setMoments(data);
      },
      (err: FirestoreError) => {
        // Listener errors (e.g. permissions) shouldn't crash the screen.
        if (__DEV__) console.warn('[MomentsGallery] snapshot error:', err.message);
      }
    );
    return unsub;
  }, [planId]);

  const users = useUsers(moments.map((m) => m.uploadedBy));
  const nameOf = useCallback(
    (uid: string) => (uid === auth.currentUser?.uid ? 'you' : users[uid]?.displayName?.split(' ')[0] || users[uid]?.username || ''),
    [users],
  );

  const handleUpload = useCallback(async () => {
    if (uploading) return;

    // Request library access before opening the picker.
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: ALBUM_PICK_LIMIT,
      orderedSelection: true,
    });
    if (result.canceled || !result.assets?.length) return;

    const uid = auth.currentUser?.uid;
    if (!uid) return;

    setProgress({ done: 0, total: Math.min(result.assets.length, ALBUM_PICK_LIMIT) });
    try {
      const { added, failed } = await addAlbumPhotos(
        planId,
        uid,
        result.assets.map((a) => a.uri),
        (done, total) => setProgress({ done, total }),
      );
      if (failed) showToast(`Couldn’t add ${failed} ${failed === 1 ? 'photo' : 'photos'}`, 'error');
      else if (added > 1) showToast(`Added ${added} photos`);
    } finally {
      setProgress(null);
    }
  }, [planId, uploading, showToast]);

  const isEmpty = moments.length === 0;

  const emptyText = useMemo(
    () => (isParticipant ? 'Be the first to add a photo' : 'No photos yet'),
    [isParticipant]
  );
  // Drop photos first (as they came in), each marked late if it was.
  const ordered = useMemo(
    () => sortForDrop(moments.map((m) => ({ ...m, createdMs: m.createdAt ? m.createdAt.seconds * 1000 : null })), dropId),
    [moments, dropId],
  );
  const dropCount = dropId ? ordered.filter((m) => m.drop === dropId).length : 0;
  const photos = useMemo(
    () => ordered.map((m) => {
      const late = dropId && m.drop === dropId && dropTiming(m.createdMs, dropSentAtMs) === 'late';
      const by = nameOf(m.uploadedBy) || undefined;
      return { id: m.id, url: m.url, by: late && by ? `${by} (late)` : by };
    }),
    [ordered, nameOf, dropId, dropSentAtMs],
  );

  return (
    <View style={styles.container}>
      {isParticipant && (
        <TouchableOpacity
          style={[styles.uploadBtn, uploading && styles.uploadBtnDisabled]}
          onPress={handleUpload}
          disabled={uploading}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ disabled: uploading, busy: uploading }}
          accessibilityLabel="Add photos"
        >
          {progress ? (
            <>
              <OrbitLoader size="small" color={Colors.primary} />
              {progress.total > 1 ? (
                <Text style={styles.uploadLabel}>Adding {Math.min(progress.done + 1, progress.total)} of {progress.total}…</Text>
              ) : null}
            </>
          ) : (
            <>
              <Ionicons name="images-outline" size={18} color={Colors.primary} />
              <Text style={styles.uploadLabel}>Add photos</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {isEmpty ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={40} color={Colors.textMuted} />
          <Text style={styles.emptyText}>{emptyText}</Text>
        </View>
      ) : (
        <>
          {dropCount > 0 && dropSentAtMs != null ? (
            <>
              <Text style={styles.count}>{dropHeading(dropSentAtMs).toUpperCase()} · {dropCount}</Text>
              <View style={styles.grid}>
                {photos.slice(0, dropCount).map((p, i) => (
                  <MemoMomentImage
                    key={p.id}
                    uri={p.url}
                    label={`Moment drop photo ${i + 1} of ${dropCount}${p.by ? `, by ${p.by}` : ''}. Open full screen`}
                    onPress={() => setViewing(i)}
                  />
                ))}
              </View>
            </>
          ) : null}
          {photos.length > dropCount ? (
            <>
              <Text style={styles.count}>
                {photos.length - dropCount} {photos.length - dropCount === 1 ? 'PHOTO' : 'PHOTOS'}{dropCount ? ' MORE' : ''}
              </Text>
              <View style={styles.grid}>
                {photos.slice(dropCount).map((p, i) => (
                  <MemoMomentImage
                    key={p.id}
                    uri={p.url}
                    label={`Photo ${i + 1} of ${photos.length - dropCount}${p.by ? `, added by ${p.by}` : ''}. Open full screen`}
                    onPress={() => setViewing(dropCount + i)}
                  />
                ))}
              </View>
            </>
          ) : null}
        </>
      )}
      <MomentViewer photos={photos} start={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

export default memo(MomentsGallery);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  container: { padding: Spacing.md, gap: Spacing.md },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs + 4,
    minHeight: 48,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primaryDim,
  },
  uploadBtnDisabled: {
    opacity: 0.6,
  },
  uploadLabel: {
    fontSize: FontSize.md,
    color: Colors.primary,
    fontWeight: FontWeight.semibold,
  },
  empty: { alignItems: 'center', gap: 10, paddingTop: 24 },
  emptyText: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    textAlign: 'center',
  },
  count: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  img: { width: IMG_SIZE, height: IMG_SIZE, borderRadius: Radius.sm, backgroundColor: Colors.surfaceRaised },
});
