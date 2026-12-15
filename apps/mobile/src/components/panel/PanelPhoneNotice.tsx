import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';

import { SITE_URL } from '../../lib/account/config';
import { useCoach } from '../../lib/coach/CoachProvider';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { firstNameOf } from '../../lib/panel/profileName';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';
import { Button } from '../Button';
import { Icon } from '../icons';
import { KalkWordmark } from '../brand/KalkWordmark';
import { Text } from '../Text';

import { QrCode } from './QrCode';

/** The panel on a narrow browser (design/S13 §2, W5 text adapted to the coach): the app is the phone one. */
export function PanelPhoneNotice() {
  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <KalkWordmark height={30} />
        <Text variant="displayL" style={styles.center} accessibilityRole="header">
          Tu Kalk está en el teléfono
        </Text>
        <Text variant="authLead" color="textBody" style={styles.center}>
          El panel está pensado para la compu; en el teléfono usá la app.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    backgroundColor: colors.background,
  },
  card: { width: '100%', maxWidth: 560, alignItems: 'center', gap: space.md + 2 },
  center: { textAlign: 'center' },
  studentRoot: { backgroundColor: colors.background },
  student: { width: '100%', maxWidth: 560, alignItems: 'center', gap: 18 },
  circle: {
    width: 84,
    height: 84,
    marginTop: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  qr: { padding: 12, borderRadius: radii.lg - 2, backgroundColor: colors.textPrimary },
  qrSide: { gap: space.sm, alignItems: 'flex-start', width: 300 },
  foot: { flexDirection: 'row', alignItems: 'center' },
  link: { textDecorationLine: 'underline' },
});

/**
 * W-1a (design/W5 «Un alumno entra al panel»): a student who logged into the panel. Their Kalk is the
 * phone one: a QR to the app (from configuration, not written here) and the way out for a coach who
 * signed up as a student («Soy profe»), which turns the coach side on so the panel shows up.
 */
export function PanelStudentNotice() {
  const { client, setCoachMode } = useCoach();
  const engine = useSyncEngine();
  const profile = useCoachLoad('profile', () => client.getProfile());
  const links = useCoachLoad('links', () => client.listLinks());
  const name = firstNameOf(profile.view?.data.displayName ?? '');
  const coach = firstNameOf(
    links.view?.data.asStudent.find((l) => l.status === 'active')?.other.displayName ?? '',
  );
  return (
    <View style={[styles.root, styles.studentRoot]}>
      <LinearGradient
        colors={[colors.accentMuted, colors.backgroundClear]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.35 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.student}>
        <KalkWordmark height={30} />
        <View style={styles.circle}>
          <Icon name="phone" size={34} color="textSecondary" />
        </View>
        <Text variant="panelStudentTitle" style={styles.center} accessibilityRole="header">
          {name ? `Hola, ${name}.\nTu Kalk está en el teléfono` : 'Tu Kalk está en el teléfono'}
        </Text>
        <Text variant="authLead" color="textBody" style={styles.center}>
          {`Este panel es para profes. Tus entrenos, tus programas y los comentarios de ${coach || 'tu profe'} están en la app, que anda sin señal en el gym.`}
        </Text>
        <View style={styles.qrRow}>
          <View style={styles.qr}>
            <QrCode value={SITE_URL} size={96} label="Código QR para abrir o bajar Kalk" />
          </View>
          <View style={styles.qrSide}>
            <Text variant="authNote" color="textBody">
              Escaneá con el teléfono para abrir o bajar Kalk.
            </Text>
            <Button
              title="Soy profe: quiero invitar alumnos"
              variant="secondary"
              size="sm"
              onPress={() => void setCoachMode(true)}
            />
          </View>
        </View>
        <View style={styles.foot}>
          <Text variant="caption" color="textTertiary">
            {name ? `¿No sos ${name}? ` : '¿No sos vos? '}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Salir"
            onPress={() => void engine.logout({ force: true })}
          >
            <Text variant="caption" color="textTertiary" style={styles.link}>
              Salir
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
