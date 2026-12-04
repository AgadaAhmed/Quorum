import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import { clearPlaylist, savePlaylist } from '../../lib/playlist';
import { SERVICE_LABEL, playlistName, playlistServiceOf, type Playlist } from '../../lib/playlistCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** The plan's playlist: a Spotify / YouTube / Apple Music / Deezer link anyone in the plan adds. */
export default function PlaylistCard({ planId, playlist, uid, isHost, startAdding = false }: {
  planId: string;
  playlist: Playlist | null | undefined;
  uid: string;
  isHost: boolean;
  startAdding?: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [adding, setAdding] = useState(startAdding);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!playlistServiceOf(url)) {
      showToast('Paste a Spotify, YouTube, Apple Music or Deezer playlist link', 'info');
      return;
    }
    setBusy(true);
    try {
      await savePlaylist(planId, uid, url);
      setAdding(false);
      setUrl('');
    } catch {
      showToast('Couldn’t add that playlist', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (playlist?.url) {
    const canRemove = playlist.addedBy === uid || isHost;
    return (
      <View style={styles.row}>
        <TouchableOpacity
          style={styles.main}
          onPress={() => Linking.openURL(playlist.url).catch(() => showToast('Couldn’t open the playlist', 'error'))}
          accessibilityRole="link"
          accessibilityLabel={`Open ${playlistName(playlist)} in ${SERVICE_LABEL[playlist.service]}`}
        >
          {playlist.image ? (
            <Image source={{ uri: playlist.image }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={[styles.cover, styles.coverEmpty]}><Ionicons name="musical-notes" size={22} color={Colors.text} /></View>
          )}
          <View style={styles.flex}>
            <Text style={styles.label}>PLAYLIST · {SERVICE_LABEL[playlist.service].toUpperCase()}</Text>
            <Text style={styles.title} numberOfLines={2}>{playlistName(playlist)}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        {canRemove ? (
          <TouchableOpacity onPress={() => clearPlaylist(planId).catch(() => showToast('Couldn’t remove it', 'error'))} hitSlop={10}
            accessibilityRole="button" accessibilityLabel="Remove the playlist">
            <Ionicons name="close" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  if (!adding) {
    return (
      <TouchableOpacity style={styles.addRow} onPress={() => setAdding(true)} accessibilityRole="button" accessibilityLabel="Add a playlist for this plan">
        <Ionicons name="musical-notes-outline" size={18} color={Colors.text} />
        <Text style={styles.addText}>Add a playlist</Text>
        <Text style={styles.addHint}>Spotify, YouTube, Apple Music, Deezer</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.form}>
      <TextInput
        style={styles.input}
        value={url}
        onChangeText={setUrl}
        placeholder="Paste a playlist link"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        autoFocus
        onSubmitEditing={add}
      />
      <TouchableOpacity style={[styles.save, busy && styles.dim]} onPress={add} disabled={busy} accessibilityRole="button" accessibilityLabel="Add playlist">
        <Text style={styles.saveText}>{busy ? '…' : 'Add'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => { setAdding(false); setUrl(''); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel">
        <Ionicons name="close" size={18} color={Colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cover: { width: 56, height: 56, borderRadius: Radius.sm, borderWidth: 2, borderColor: Colors.border },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceRaised },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1 },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy, marginTop: 2 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  addText: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  addHint: { color: Colors.textMuted, fontSize: FontSize.xs },
  form: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  input: {
    flex: 1, borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.sm,
    paddingVertical: 9, color: Colors.text, fontSize: FontSize.sm, backgroundColor: Colors.background,
  },
  save: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: Colors.primary },
  saveText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.5 },
});
