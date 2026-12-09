import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { KalkWordmark } from '../../components/brand/KalkWordmark';
import { Text } from '../../components/Text';
import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { appleSignIn, GUEST_ALLOWANCE } from '../../lib/account/constants';
import { PREVIEW_WORKOUT_COUNT } from '../../lib/account/previewParams';
import { space } from '../../theme';

/** A1 · Bienvenida (design/A1). Entry point of the account flow: first opening without a session. */
export default function WelcomeRoute() {
  const router = useRouter();
  const repos = useRepositories();
  // Someone coming from V1.1 has workouts only in this phone: the title says so.
  const { data: finished } = useAsync(() => repos.workouts.listFinished(), []);
  const workouts = PREVIEW_WORKOUT_COUNT ?? finished?.length ?? 0;
  const returning = workouts > 0;

  // TODO(cuenta-datos): also mark the welcome as seen (hasSeenWelcome) and count the guest workouts (PR 2).
  const skip = () => router.replace('/');

  return (
    <AuthScreen
      glow
      gutter={24}
      topSpace={72}
      footer={
        <KeyboardDock gutter={24} gap={12}>
          {appleSignIn ? (
            <AuthButton variant="apple" title="Continuar con Apple" onPress={() => undefined} />
          ) : null}
          <AuthButton
            title="Continuar con email"
            icon="mail"
            onPress={() => router.push('/cuenta/email')}
          />
          <Pressable accessibilityRole="button" onPress={skip} style={styles.skip}>
            <Text variant="authLink" style={styles.underline}>
              {returning ? 'Ahora no' : 'Entrenar ahora, registrarme después'}
            </Text>
          </Pressable>
          <Text variant="authHint" color="textTertiary" style={styles.hint}>
            {returning
              ? `Podés seguir hasta ${GUEST_ALLOWANCE} entrenos más sin cuenta.`
              : `Hasta ${GUEST_ALLOWANCE} entrenos sin cuenta. Después se guardan en tu cuenta.`}
          </Text>
        </KeyboardDock>
      }
    >
      <View style={styles.hero}>
        <KalkWordmark height={34} />
        <Text variant="authTitle" accessibilityRole="header">
          {returning
            ? `${workouts === 1 ? 'Tu entreno' : `Tus ${workouts} entrenos`},\na salvo`
            : 'Tu libreta de gym,\na salvo'}
        </Text>
        <Text variant="authLead" color="textBody">
          {returning
            ? workouts === 1
              ? 'Hoy está solo en este teléfono. Con una cuenta se respalda y lo ves en cualquier otro.'
              : 'Hoy están solo en este teléfono. Con una cuenta se respaldan y los ves en cualquier otro.'
            : 'Con una cuenta, tus entrenos quedan respaldados y los ves en cualquier teléfono.'}
        </Text>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 22 },
  skip: { height: 48, alignItems: 'center', justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  // 20 pt line box, 4 pt under the link (design/A1).
  hint: { textAlign: 'center', height: 20, marginTop: -space.sm },
});
