import { useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { Text } from '../../components/Text';
import { PRIVACY_URL } from '../../lib/account/constants';
import { colors, radii, space } from '../../theme';

/** The address as people read it: no scheme. */
const PRIVACY_LABEL = PRIVACY_URL.replace(/^https?:\/\//, '');

const POINTS = [
  { title: 'Qué guardamos', text: 'Tu email y lo que anotás: rutinas, entrenos, notas y ajustes.' },
  { title: 'Para qué', text: 'Para respaldarlo y mostrártelo en tus teléfonos. Nada más.' },
  { title: 'Qué no hacemos', text: 'No vendemos tus datos ni mostramos publicidad.' },
  { title: 'Dónde', text: 'En servidores de Cloudflare, cifrados.' },
  { title: 'Borrarlo', text: 'Desde Perfil → Cuenta → Borrar cuenta, cuando quieras.' },
] as const;

/** A9 · Privacidad (design/A9, PrivacyScreen): five short points and the full policy on the web. */
export default function PrivacyRoute() {
  const router = useRouter();
  return (
    <AuthScreen onBack={() => router.back()} topSpace={0}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text variant="displayL" accessibilityRole="header">
          Privacidad
        </Text>
        <Text variant="authBody" color="textBody">
          Lo importante, en corto. La versión completa está en la web.
        </Text>
        <View style={styles.card}>
          {POINTS.map((point, i) => (
            <View key={point.title} style={[styles.row, i > 0 && styles.rowDivider]}>
              <Text variant="authRowTitle">{point.title}</Text>
              <Text variant="authNote" color="textBody">
                {point.text}
              </Text>
            </View>
          ))}
        </View>
        <AuthButton
          variant="secondary"
          icon="external"
          title="Leer la política completa"
          onPress={() => void openBrowserAsync(PRIVACY_URL)}
        />
        <Text variant="authHint" color="textTertiary" style={styles.note}>
          Se abre en el navegador de la app, en {PRIVACY_LABEL}.
        </Text>
      </ScrollView>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: space.xxl },
  card: { borderRadius: radii.lg, backgroundColor: colors.surface },
  row: { paddingVertical: space.md, paddingHorizontal: 14, gap: 3 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
  note: { marginTop: -space.xs },
});
