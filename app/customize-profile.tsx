import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { Ionicons } from '@expo/vector-icons';
import { auth, db } from '../lib/firebase';
import ScreenWrapper from '../components/ScreenWrapper';
import { useToast } from '../components/Toast';
import ProfilePreviewCard, { ProfileDraft } from '../components/ProfilePreviewCard';
import DecorationPicker from '../components/profile/DecorationPicker';
import BannerPicker from '../components/profile/BannerPicker';
import GifPicker from '../components/GifPicker';
import ColorSwatchRow from '../components/ColorSwatchRow';
import OrbitLoader from '../components/motion/OrbitLoader';
import { GifResult } from '../lib/gifProvider';
import { pickAndUploadAvatar, removeAvatar } from '../lib/avatarUpload';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * Customize = how your profile LOOKS: picture, banner, decoration, name colour.
 * Words about you (name, username, bio, tagline) live in Edit Profile; how the
 * app behaves (theme, privacy, notifications) lives in Settings.
 */
export default function CustomizeProfileScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  const [draft, setDraft] = useState<ProfileDraft>({});
  const [gifTarget, setGifTarget] = useState<null | 'avatar' | 'banner'>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showDecorations, setShowDecorations] = useState(false);
  const [showBanners, setShowBanners] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      setUid(user.uid);
      const snap = await getDoc(doc(db, 'users', user.uid));
      const d: any = snap.data() || {};
      setDraft({
        displayName: d.displayName,
        avatarUrl: d.avatarUrl,
        avatarGifUrl: d.avatarGifUrl,
        avatarStillUrl: d.avatarStillUrl,
        bannerGifUrl: d.bannerGifUrl,
        bannerStillUrl: d.bannerStillUrl,
        tagline: d.tagline || '',
        bio: d.bio,
        nameColor: d.nameColor || undefined,
        decorationId: d.decorationId ?? null,
      });
    });
    return unsub;
  }, []);

  const onGifSelected = useCallback(
    (result: GifResult) => {
      setDraft((prev) =>
        gifTarget === 'avatar'
          ? { ...prev, avatarGifUrl: result.gifUrl, avatarStillUrl: result.stillUrl }
          : { ...prev, bannerGifUrl: result.gifUrl, bannerStillUrl: result.stillUrl }
      );
      setGifTarget(null);
    },
    [gifTarget]
  );

  // A photo saves straight away (it's an upload, not a draft choice).
  const onUploadPhoto = useCallback(async () => {
    if (!uid || uploading) return;
    setUploading(true);
    const res = await pickAndUploadAvatar(uid);
    setUploading(false);
    if (res.ok) {
      setDraft((p) => ({ ...p, avatarUrl: res.url, avatarGifUrl: '', avatarStillUrl: '' }));
      showToast('Profile picture updated');
    } else if (res.reason === 'permission') {
      showToast('Photo permission is required', 'error');
    } else if (res.reason === 'failed') {
      showToast('Failed to upload photo', 'error');
    }
  }, [uid, uploading, showToast]);

  const onRemovePhoto = useCallback(async () => {
    if (!uid) return;
    try {
      await removeAvatar(uid);
      setDraft((p) => ({ ...p, avatarUrl: undefined, avatarGifUrl: '', avatarStillUrl: '' }));
      showToast('Picture removed');
    } catch {
      showToast('Could not remove the picture', 'error');
    }
  }, [uid, showToast]);

  const onApply = useCallback(async () => {
    if (!uid) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', uid), {
        avatarGifUrl: draft.avatarGifUrl ?? '',
        avatarStillUrl: draft.avatarStillUrl ?? '',
        bannerGifUrl: draft.bannerGifUrl ?? '',
        bannerStillUrl: draft.bannerStillUrl ?? '',
        nameColor: draft.nameColor ?? '',
        decorationId: draft.decorationId ?? null,
      });
      showToast('Customization applied!');
      router.back();
    } catch {
      showToast('Failed to apply', 'error');
    } finally {
      setSaving(false);
    }
  }, [uid, draft, showToast, router]);

  const hasPicture = !!(draft.avatarUrl || draft.avatarGifUrl || draft.avatarStillUrl);
  const hasBanner = !!(draft.bannerGifUrl || draft.bannerStillUrl);

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>Customize your profile</Text>
        <Text style={styles.subheading}>How your profile looks to everyone.</Text>
        <ProfilePreviewCard draft={draft} />

        <Section title="Profile picture" styles={styles}>
          <Row icon="camera-outline" label={uploading ? 'Uploading…' : 'Upload a photo'} onPress={onUploadPhoto}
            right={uploading ? <OrbitLoader size="small" /> : undefined} styles={styles} color={Colors.text} testID="upload-photo" />
          <Row icon="film-outline" label="Choose a GIF" onPress={() => setGifTarget('avatar')} styles={styles} color={Colors.text} testID="pick-avatar-gif" />
          {hasPicture ? (
            <Row icon="trash-outline" label="Remove picture" onPress={onRemovePhoto} styles={styles} color={Colors.textMuted} />
          ) : null}
        </Section>

        <Section title="Banner" styles={styles}>
          <Row icon="sparkles-outline" label="Quorum banners" onPress={() => setShowBanners(true)}
            styles={styles} color={Colors.text} testID="pick-banner-catalog" />
          <Row icon="images-outline" label="Search GIFs" onPress={() => setGifTarget('banner')}
            styles={styles} color={Colors.text} testID="pick-banner-gif" />
          {hasBanner ? (
            <Row icon="trash-outline" label="Remove banner" onPress={() => setDraft((p) => ({ ...p, bannerGifUrl: '', bannerStillUrl: '' }))}
              styles={styles} color={Colors.textMuted} />
          ) : null}
          <Text style={styles.hint}>Your banner fills the whole profile.</Text>
        </Section>

        <Section title="Decoration" styles={styles}>
          <Row icon="sparkles-outline" label={draft.decorationId ? 'Change decoration' : 'Choose a decoration'}
            onPress={() => setShowDecorations(true)} styles={styles} color={Colors.text} testID="pick-decoration" />
        </Section>

        <Section title="Name colour" styles={styles}>
          <ColorSwatchRow selectedKey={draft.nameColor} onSelect={(k) => setDraft((p) => ({ ...p, nameColor: k }))} />
        </Section>

        <Text style={styles.hint}>Name, username, bio and tagline are in Edit Profile. Theme and privacy are in Settings.</Text>

        <TouchableOpacity
          style={[styles.apply, saving && styles.dim]}
          onPress={onApply}
          disabled={saving}
          testID="customize-apply"
          accessibilityRole="button"
        >
          <Text style={styles.applyText}>{saving ? 'Applying…' : 'Apply changes'}</Text>
        </TouchableOpacity>
      </ScrollView>

      <GifPicker visible={gifTarget !== null} onSelect={onGifSelected} onClose={() => setGifTarget(null)} />
      <DecorationPicker
        visible={showDecorations}
        selectedId={draft.decorationId}
        avatar={{ name: draft.displayName, uploadUrl: draft.avatarUrl, gifUrl: draft.avatarGifUrl, stillUrl: draft.avatarStillUrl }}
        onPick={(id) => {
          setDraft((p) => ({ ...p, decorationId: id }));
          setShowDecorations(false);
        }}
        onClose={() => setShowDecorations(false)}
      />
      <BannerPicker
        visible={showBanners}
        current={draft.bannerGifUrl ? { gifUrl: draft.bannerGifUrl, stillUrl: draft.bannerStillUrl ?? '' } : null}
        draft={draft}
        onPick={(choice) => {
          setDraft((p) => ({ ...p, bannerGifUrl: choice?.gifUrl ?? '', bannerStillUrl: choice?.stillUrl ?? '' }));
          setShowBanners(false);
        }}
        onSearchGifs={() => {
          setShowBanners(false);
          setGifTarget('banner');
        }}
        onClose={() => setShowBanners(false)}
      />
    </ScreenWrapper>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Section({ title, children, styles }: { title: string; children: React.ReactNode; styles: Styles }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({
  icon, label, onPress, right, styles, color, testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  right?: React.ReactNode;
  styles: Styles;
  color: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity style={styles.control} onPress={onPress} testID={testID} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.controlText, { color }]}>{label}</Text>
      {right ?? <Ionicons name="chevron-forward" size={16} color={color} />}
    </TouchableOpacity>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xxl },
    heading: { fontSize: FontSize.xl, fontWeight: FontWeight.heavy, color: Colors.text },
    subheading: { fontSize: FontSize.sm, color: Colors.textMuted, marginBottom: Spacing.sm },
    section: { marginTop: Spacing.md, gap: Spacing.xs },
    sectionTitle: {
      fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary,
      textTransform: 'uppercase', letterSpacing: 0.8,
    },
    sectionBody: { gap: Spacing.xs },
    control: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingVertical: Spacing.sm + 2,
      paddingHorizontal: Spacing.md,
      backgroundColor: Colors.surfaceRaised,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.border,
    },
    controlText: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.medium },
    hint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: Spacing.xs },
    apply: {
      marginTop: Spacing.lg, backgroundColor: Colors.primary, borderRadius: Radius.md,
      paddingVertical: Spacing.md, alignItems: 'center',
    },
    applyText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.bold },
    dim: { opacity: 0.6 },
  });
