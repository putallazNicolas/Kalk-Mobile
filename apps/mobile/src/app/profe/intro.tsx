import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, SheetGrabber, Text } from '../../components';
import { useCoach } from '../../lib/coach/CoachProvider';
import { colors, radii, space } from '../../theme';

const STEPS = [
  ['Invitás', 'Con un código o un link por WhatsApp.'],
  ['Armás y asignás', 'Con el mismo armador de rutinas, con semanas.'],
  ['Seguís', 'Ves sus entrenos, récords y notas, y les comentás.'],
] as const;

/**
 * ProfeIntroSheet (design/S12 P1): what coach mode adds. Either button turns it on (the sheet
 * already says «se suma una pestaña»); «Ahora no» only skips inviting the first student.
 */
export default function ProfeIntroSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setCoachMode } = useCoach();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function go(target: '/profe/invitar' | '/alumnos') {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await setCoachMode(true);
      router.replace(target);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.sheet}>
      <SheetGrabber />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, space.lg) }]}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="sheetTitle" accessibilityRole="header">
          Entrenar a otros
        </Text>
        <Text variant="authBody" color="textBody">
          Tus entrenos siguen igual. Se suma una pestaña «Alumnos», solo para vos.
        </Text>
        <View style={styles.steps}>
          {STEPS.map(([title, text], i) => (
            <View key={title} style={styles.step}>
              <View style={styles.badge}>
                <Text variant="groupBadge" style={styles.badgeText}>
                  {i + 1}
                </Text>
              </View>
              <View style={styles.stepTexts}>
                <Text variant="bodyStrong">{title}</Text>
                <Text variant="bodyS" color="textSecondary">
                  {text}
                </Text>
              </View>
            </View>
          ))}
        </View>
        {failed ? (
          <Text variant="authNote" color="danger">
            No pudimos activarlo. Probá de nuevo.
          </Text>
        ) : null}
        <Button
          title="Invitar a mi primer alumno"
          size="lg"
          loading={busy}
          onPress={() => void go('/profe/invitar')}
        />
        <Button
          title="Ahora no"
          variant="ghost"
          disabled={busy}
          onPress={() => void go('/alumnos')}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  body: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  steps: { gap: space.md, marginVertical: space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  badge: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { textAlign: 'center' },
  stepTexts: { flex: 1, gap: 2 },
});
