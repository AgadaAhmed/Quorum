import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useUsers } from '../../hooks/useUsers';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

/** On a surprise plan: who it's for, and that they can't see it. */
export default function SurpriseBanner({ forUid, isHost }: { forUid?: string | null; isHost: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const users = useUsers(forUid ? [forUid] : []);
  if (!forUid) return null;
  const name = users[forUid]?.displayName?.split(' ')[0] || 'them';
  return (
    <View style={styles.banner} accessible accessibilityLabel={`A surprise for ${name}. They can't see this plan.`}>
      <Text style={styles.title}>🤫 A surprise for {name}</Text>
      <Text style={styles.body}>
        They can’t see this plan or join it. Keep the chat in here{isHost ? ', and set up chip in below if you’re getting a gift' : ''}.
      </Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  banner: { padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderStyle: 'dashed', borderColor: Colors.borderStrong, marginBottom: Spacing.md, gap: 4 },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  body: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
});
