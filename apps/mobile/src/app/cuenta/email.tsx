import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AuthRequestError } from '@gym/core';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthInlineError, AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { EmailField } from '../../components/account/EmailField';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Text } from '../../components/Text';
import { appleSignIn, GUEST_ALLOWANCE } from '../../lib/account/constants';
import { pendingInvite } from '../../lib/coach/pendingInvite';
import { authClient } from '../../lib/account/authClient';
import { isPlausibleEmail, normalizeEmail } from '../../lib/account/email';
import { colors, space } from '../../theme';
import { phoneLocale } from '../../lib/account/config';

type Problem = 'incomplete' | 'offline' | 'error' | null;

/** A2 · Email (design/A2): asks for the address and sends the code. */
export default function EmailRoute() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<Problem>(null);
  const [sending, setSending] = useState(false);

  async function send() {
    if (sending) return;
    if (!isPlausibleEmail(email)) {
      setProblem('incomplete');
      return;
    }
    const address = normalizeEmail(email);
    setProblem(null);
    setSending(true);
    try {
      const answer = await authClient.requestCode(address, phoneLocale());
      const testCode = answer.testMode && answer.code ? answer.code : undefined;
      router.push({
        pathname: '/cuenta/codigo',
        params: { email: address, ...(testCode ? { testCode } : {}) },
      });
    } catch (error) {
      setProblem(
        error instanceof AuthRequestError && error.kind === 'offline' ? 'offline' : 'error',
      );
    } finally {
      setSending(false);
    }
  }

  const offline = problem === 'offline';
  return (
    <AuthScreen
      onBack={() => router.back()}
      footer={
        <KeyboardDock>
          {offline ? (
            <AuthNotice
              text="Sin señal. El código necesita internet; probá cuando vuelva."
              actionLabel="Reintentar"
              onAction={() => void send()}
            />
          ) : null}
          <AuthButton
            title="Mandar código"
            loading={sending}
            disabled={offline}
            onPress={() => void send()}
          />
          {offline && !pendingInvite.get() ? (
            // TODO(cuenta-datos): the remaining count comes from the guest margin (PR 2).
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/')}
              style={styles.guest}
            >
              <Text
                variant="authLinkS"
                style={styles.underline}
              >{`Entrenar sin cuenta · te quedan ${GUEST_ALLOWANCE}`}</Text>
            </Pressable>
          ) : (
            <Text variant="authHint" color="textTertiary" style={styles.terms}>
              {'Al seguir aceptás la '}
              <Text
                variant="authHint"
                color="textTertiary"
                accessibilityRole="link"
                style={styles.underline}
                onPress={() => router.push('/cuenta/privacidad')}
              >
                Política de privacidad
              </Text>
              .
            </Text>
          )}
        </KeyboardDock>
      }
    >
      <View style={styles.body}>
        <Text variant="displayL" accessibilityRole="header">
          Tu email
        </Text>
        <Text variant="authBody" color="textBody">
          Te mandamos un código de 6 números. Sirve para crear la cuenta o para entrar si ya tenés
          una.
        </Text>
        <EmailField
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (problem === 'incomplete' || problem === 'error') setProblem(null);
          }}
          onSubmit={() => void send()}
          autoFocus
        />
        {problem === 'incomplete' ? (
          <AuthInlineError text="Revisá el email: parece incompleto." />
        ) : null}
        {problem === 'error' ? (
          <AuthInlineError text="No pudimos mandar el código. Probá de nuevo." />
        ) : null}
        {appleSignIn ? <AppleOption /> : null}
      </View>
    </AuthScreen>
  );
}

/** "o" + the Apple button under the field (design/A2 "con Apple"). Off with `appleSignIn`. */
function AppleOption() {
  return (
    <>
      <View style={styles.or}>
        <View style={styles.rule} />
        <Text variant="authHint" color="textTertiary">
          o
        </Text>
        <View style={styles.rule} />
      </View>
      <AuthButton variant="apple" title="Continuar con Apple" onPress={() => undefined} />
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  underline: { textDecorationLine: 'underline' },
  terms: { textAlign: 'center', height: 20 },
  guest: { height: 40, alignItems: 'center', justifyContent: 'center' },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
});
