import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { AuthRequestError } from '@gym/core';

import { AuthInlineError, AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { CodeInput } from '../../components/account/CodeInput';
import { ResendTimer } from '../../components/account/ResendTimer';
import { Text } from '../../components/Text';
import { authClient } from '../../lib/account/authClient';
import { sanitizeCode } from '../../lib/account/code';
import {
  problemFromVerify,
  problemText,
  TOO_MANY_ATTEMPTS_HINT,
  type CodeProblem,
} from '../../lib/account/codeFeedback';
import { LOCKED_SECONDS, RESEND_SECONDS } from '../../lib/account/constants';
import { getDeviceId } from '../../lib/account/deviceId';
import { androidLook } from '../../lib/account/platformLook';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';
import { phoneLocale } from '../../lib/account/config';

const OFFLINE_TEXT = problemText({ kind: 'offline' });

/** A3 · Código (design/A3): six boxes that fill themselves, and what happens when something fails. */
export default function CodeRoute() {
  const router = useRouter();
  const engine = useSyncEngine();
  const params = useLocalSearchParams<{ email?: string; testCode?: string }>();
  const email = params.email ?? '';
  const [testCode, setTestCode] = useState(params.testCode);
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  /** Which request to repeat from "Reintentar" when there is no signal. */
  const [retry, setRetry] = useState<'verify' | 'resend'>('verify');
  const [endsAt, setEndsAt] = useState<number | null>(() => Date.now() + RESEND_SECONDS * 1000);
  const [pasteable, setPasteable] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  const locked = problem?.kind === 'tooManyAttempts';
  const offline = problem?.kind === 'offline';

  const submit = useCallback(
    async (value: string) => {
      setVerifying(true);
      setProblem(null);
      setRetry('verify');
      Keyboard.dismiss();
      try {
        const result = await authClient.verify(email, value, await getDeviceId());
        if (result.ok) {
          // Keeps the tokens, gives this phone's workouts to the account and starts the first
          // upload. Not awaited: it can take a while and never holds the screen.
          engine.login(result.session).catch((error: unknown) => {
            console.error('Login sync failed', error);
          });
          // A4 (design/A4) shows the first upload or download; it goes to Hoy by itself when there
          // is nothing to move.
          if (router.canDismiss()) router.dismissAll();
          router.replace('/cuenta/datos');
          return;
        }
        const next = problemFromVerify(result);
        setProblem(next);
        if (next.kind === 'tooManyAttempts') {
          // The server deleted the code: the boxes start empty again, locked for 15 minutes.
          setCode('');
          setEndsAt(Date.now() + LOCKED_SECONDS * 1000);
        } else if (next.kind === 'wrong' || next.kind === 'error') setFocusSignal((n) => n + 1);
      } catch {
        // Reading the device id or saving the session failed: the same as not being able to verify.
        setProblem({ kind: 'error' });
      } finally {
        setVerifying(false);
      }
    },
    [email, engine, router],
  );

  async function resend() {
    setProblem(null);
    setRetry('resend');
    try {
      const answer = await authClient.requestCode(email, phoneLocale());
      setCode('');
      setTestCode(answer.testMode && answer.code ? answer.code : undefined);
      setEndsAt(Date.now() + RESEND_SECONDS * 1000);
      setFocusSignal((n) => n + 1);
    } catch (error) {
      setProblem({
        kind: error instanceof AuthRequestError && error.kind === 'offline' ? 'offline' : 'error',
      });
    }
  }

  function fill(value: string) {
    const clean = sanitizeCode(value);
    setCode(clean);
    void submit(clean);
  }

  const showPaste = androidLook && pasteable !== null && !verifying && !locked && !offline;
  const boxState = verifying
    ? 'verifying'
    : problem && problem.kind !== 'offline' && !locked
      ? 'error'
      : 'idle';

  return (
    <AuthScreen onBack={() => router.back()}>
      <View style={styles.body}>
        <Text variant="displayL" accessibilityRole="header">
          Revisá tu email
        </Text>
        <Text variant="authBody" color="textBody">
          {'Mandamos un código a '}
          <Text variant="authBodyBold">{email}</Text>
          {' · '}
          <Text
            variant="authBody"
            style={styles.underline}
            accessibilityRole="link"
            onPress={() => router.back()}
          >
            Cambiar
          </Text>
        </Text>
        <CodeInput
          value={code}
          state={boxState}
          editable={!locked && !offline}
          onChange={(next) => {
            setCode(next);
            if (problem && problem.kind !== 'offline') setProblem(null);
          }}
          onComplete={(done) => void submit(done)}
          onClipboardCode={setPasteable}
          focusSignal={focusSignal}
        />
        {verifying ? (
          <Text variant="authNote" color="success">
            Verificando…
          </Text>
        ) : null}
        {problem && !offline ? <AuthInlineError text={problemText(problem)} /> : null}
        {offline ? (
          <AuthNotice
            text={OFFLINE_TEXT}
            actionLabel="Reintentar"
            onAction={() =>
              retry === 'resend' || code.length < 6 ? void resend() : void submit(code)
            }
          />
        ) : null}
        {!verifying && !offline ? (
          <View style={[styles.resendRow, showPaste && styles.resendRowPaste]}>
            <View style={styles.resendText}>
              <ResendTimer
                endsAt={endsAt}
                onResend={() => void resend()}
                readyLabel={problem?.kind === 'expired' ? 'Mandar uno nuevo' : 'Reenviar código'}
              />
            </View>
            {showPaste ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pegar"
                style={styles.paste}
                onPress={() => pasteable && fill(pasteable)}
              >
                <Text variant="authSmallButton">Pegar</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {locked ? (
          <Text variant="authHint" color="textTertiary">
            {TOO_MANY_ATTEMPTS_HINT}
          </Text>
        ) : null}
        {testCode && !verifying && !locked ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Modo prueba: usar el código ${testCode}`}
            style={styles.testMode}
            onPress={() => fill(testCode)}
          >
            <Text variant="tagSmall" color="record" style={styles.testMark}>
              Modo prueba
            </Text>
            <Text variant="numRead">{testCode}</Text>
            <Text variant="authNoteAction" color="textSecondary" style={styles.testUse}>
              Usar
            </Text>
          </Pressable>
        ) : null}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  underline: { textDecorationLine: 'underline' },
  resendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  resendRowPaste: { minHeight: 40 },
  resendText: { flex: 1 },
  paste: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.xl - 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.recordBorder,
  },
  testMark: {
    backgroundColor: colors.recordMuted,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radii.badge,
    overflow: 'hidden',
  },
  testUse: { marginLeft: 'auto' },
});
