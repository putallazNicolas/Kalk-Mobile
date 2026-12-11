import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { Avatar } from '../../components/coach/Avatar';
import { SignalNotice } from '../../components/coach/SignalNotice';
import { LoadingState } from '../../components/LoadingState';
import { Text } from '../../components/Text';
import { Toast } from '../../components/Toast';
import { androidLook } from '../../lib/account/platformLook';
import { useCoach } from '../../lib/coach/CoachProvider';
import { sinceLabel } from '../../lib/coach/inviteFormat';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { useNow } from '../../lib/useNow';
import { colors, radii, space, stroke } from '../../theme';

/** MyCoaches (design/S12 P9 «Mis profes»): the coaches this person trains with. «Dejar» comes later. */
export default function MyCoachesRoute() {
  const router = useRouter();
  const { client } = useCoach();
  const params = useLocalSearchParams<{ nuevo?: string }>();
  const now = useNow(60_000);
  const load = useCoachLoad('links', () => client.listLinks());
  const [toast, setToast] = useState(params.nuevo ? params.nuevo : null);
  const coaches = load.view?.data.asStudent ?? null;

  return (
    <AuthScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/perfil'))}
      barTitle="Mis profes"
      topSpace={0}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        {androidLook ? null : (
          <Text variant="displayL" accessibilityRole="header">
            Mis profes
          </Text>
        )}
        {load.view?.stale ? (
          <SignalNotice fetchedAt={load.view.fetchedAt} onRetry={load.reload} nowMs={now} />
        ) : null}
        {coaches === null ? (
          load.loading ? (
            <LoadingState />
          ) : load.failure === 'offline' ? (
            <AuthNotice
              text="Sin señal. Tus profes se bajan de internet; probá cuando vuelva."
              actionLabel="Reintentar"
              onAction={load.reload}
            />
          ) : load.failure === 'unauthorized' ? (
            <Text variant="authBody" color="textBody">
              Entrá a tu cuenta para ver tus profes.
            </Text>
          ) : (
            <AuthNotice
              text="No pudimos cargar tus profes. Probá de nuevo."
              actionLabel="Reintentar"
              onAction={load.reload}
            />
          )
        ) : coaches.length === 0 ? (
          <View style={styles.gap}>
            <Text variant="authBody" color="textBody">
              Todavía no entrenás con ningún profe. Si te pasaron un código, ponelo acá.
            </Text>
            <AuthButton
              title="Tengo un código"
              variant="secondary"
              onPress={() => router.push('/profe/codigo')}
            />
          </View>
        ) : (
          <View style={styles.card}>
            {coaches.map((link, i) => (
              <View key={link.id} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.nameLine}>
                  <Avatar name={link.other.displayName} size={32} />
                  <Text
                    variant="bodyStrong"
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={styles.flex}
                  >
                    {link.other.displayName}
                  </Text>
                </View>
                <Text variant="caption" numberOfLines={1}>
                  {sinceLabel(link.consentAt)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      {toast !== null ? (
        <Toast message={`Ahora entrenás con ${toast}`} onDismiss={() => setToast(null)} />
      ) : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingBottom: space.xxl },
  gap: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  row: { gap: space.xs, padding: 14 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  divider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
});
