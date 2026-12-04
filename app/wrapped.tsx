import React, { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenWrapper from '../components/ScreenWrapper';
import OrbitLoader from '../components/motion/OrbitLoader';
import { fetchWrapped, shareMessage, type Wrapped } from '../lib/wrapped';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/** Your year in plans: what actually happened, who you saw most, and a card to share. */
export default function WrappedScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const params = useLocalSearchParams<{ year?: string }>();
  const [w, setW] = useState<Wrapped | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetchWrapped(params.year ? Number(params.year) : undefined)
      .then((r) => { if (live) setW(r); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [params.year]);

  const share = () => { if (w) Share.share({ message: shareMessage(w) }).catch(() => {}); };

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{w ? `Your ${w.year} in plans` : 'Your year in plans'}</Text>
        <View style={styles.headerSpacer} />
      </View>
      {!w ? (
        <View style={styles.center}>
          {failed ? <Text style={styles.sub}>Couldn’t load your year. Try again in a bit.</Text> : <OrbitLoader color={Colors.primary} />}
        </View>
      ) : w.happened === 0 ? (
        <View style={styles.center}>
          <Text style={styles.big}>0</Text>
          <Text style={styles.sub}>No plans have happened yet this year. Start one, and mark it as happened after.</Text>
          <TouchableOpacity style={styles.primary} onPress={() => router.push('/create-plan' as any)} accessibilityRole="button">
            <Text style={styles.primaryText}>Start a plan</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <Text style={styles.big}>{w.happened}</Text>
            <Text style={styles.heroLabel}>{w.happened === 1 ? 'plan' : 'plans'} that actually happened</Text>
          </View>
          <View style={styles.grid}>
            <Stat n={w.longestWeekStreak} label="week streak" styles={styles} />
            <Stat n={w.places} label={w.places === 1 ? 'place' : 'places'} styles={styles} />
            <Stat n={w.photos} label={w.photos === 1 ? 'photo' : 'photos'} styles={styles} />
            <Stat n={w.people} label={w.people === 1 ? 'person' : 'people'} styles={styles} />
          </View>
          {w.topPeople.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.label}>You saw most</Text>
              {w.topPeople.map((p, i) => (
                <Text key={p.uid} style={styles.row}>{i + 1}. {p.name} <Text style={styles.sub}>· {p.plans} {p.plans === 1 ? 'plan' : 'plans'}</Text></Text>
              ))}
            </View>
          )}
          {(w.topSquad || w.topCategory || w.busiestMonth) && (
            <View style={styles.card}>
              {w.topSquad?.name ? <Text style={styles.row}>Top squad: {w.topSquad.name} <Text style={styles.sub}>· {w.topSquad.plans}</Text></Text> : null}
              {w.topCategory ? <Text style={styles.row}>Favourite: {w.topCategory}</Text> : null}
              {w.busiestMonth ? <Text style={styles.row}>Busiest month: {w.busiestMonth.name} <Text style={styles.sub}>· {w.busiestMonth.plans}</Text></Text> : null}
            </View>
          )}
          {w.first && w.last && (
            <View style={styles.card}>
              <Text style={styles.label}>First and latest</Text>
              <Text style={styles.row}>{w.first.title}</Text>
              {w.last.title !== w.first.title || w.happened > 1 ? <Text style={styles.row}>{w.last.title}</Text> : null}
            </View>
          )}
          <TouchableOpacity style={styles.primary} onPress={share} accessibilityRole="button">
            <Ionicons name="share-outline" size={18} color={Colors.background} />
            <Text style={styles.primaryText}>Share my year</Text>
          </TouchableOpacity>
          <Text style={styles.note}>The shared card shows only your own numbers, never who you went with.</Text>
        </ScrollView>
      )}
    </ScreenWrapper>
  );
}

function Stat({ n, label, styles }: { n: number; label: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${n} ${label}`}>
      <Text style={styles.statN}>{n}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.container, paddingVertical: Spacing.sm },
  headerTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  headerSpacer: { width: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, padding: Spacing.xl },
  content: { padding: Spacing.container, gap: Spacing.md, paddingBottom: Spacing.xxl },
  hero: { alignItems: 'flex-start', paddingVertical: Spacing.md },
  big: { color: Colors.success, fontSize: 96, fontWeight: FontWeight.black, lineHeight: 100 },
  heroLabel: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.black, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: { flexBasis: '47%', flexGrow: 1, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt },
  statN: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: FontWeight.black },
  statLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textTransform: 'uppercase', letterSpacing: 1 },
  card: { padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, gap: 6 },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5, textTransform: 'uppercase' },
  row: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.regular, textAlign: 'center' },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 20, borderRadius: Radius.md, backgroundColor: Colors.primary },
  primaryText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  note: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center' },
});
