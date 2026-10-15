import React, { useEffect, useState } from 'react';
import { FlatList, Image, Modal, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight } from '../lib/theme';

export type ViewerPhoto = { id: string; url: string; by?: string };

/** The album full screen: swipe through the photos, see who added each one. */
export default function MomentViewer({
  photos,
  start,
  onClose,
}: {
  photos: ViewerPhoto[];
  /** Index to open at; null keeps the viewer closed. */
  start: number | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start ?? 0);
  useEffect(() => { if (start != null) setIndex(start); }, [start]);

  const current = photos[index];
  return (
    <Modal visible={start != null} transparent={false} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        {start != null ? (
          <FlatList
            data={photos}
            keyExtractor={(p) => p.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(start, Math.max(0, photos.length - 1))}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              <Image
                source={{ uri: item.url }}
                style={{ width, height }}
                resizeMode="contain"
                accessibilityLabel={`Photo ${i + 1} of ${photos.length}${item.by ? `, added by ${item.by}` : ''}`}
              />
            )}
          />
        ) : null}
        <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close photos" style={styles.close}>
            <Ionicons name="close" size={26} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.count}>{photos.length ? `${index + 1} / ${photos.length}` : ''}</Text>
          <View style={styles.close} />
        </View>
        {current?.by ? (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="none">
            <Text style={styles.by}>Added by {current.by}</Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: 12,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  count: { color: '#fff', fontSize: FontSize.sm, fontWeight: FontWeight.heavy, letterSpacing: 1 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  by: { color: '#fff', fontSize: FontSize.sm, fontWeight: FontWeight.bold, opacity: 0.85 },
});
