import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AuthRequestError } from '@gym/core';

import { authClient } from '../../lib/account/authClient';
import { sanitizeCode } from '../../lib/account/code';
import {
  problemFromVerify,
  problemText,
  TOO_MANY_ATTEMPTS_HINT,
  type CodeProblem,
} from '../../lib/account/codeFeedback';
import { phoneLocale, SITE_URL } from '../../lib/account/config';
import { LOCKED_SECONDS, RESEND_SECONDS } from '../../lib/account/constants';
import { getDeviceId } from '../../lib/account/deviceId';
import { isPlausibleEmail, normalizeEmail } from '../../lib/account/email';
import { sidebarCompact } from '../../lib/panel/mode';
import { clearSessionExpired } from '../../lib/panel/sessionExpired';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';
import { AuthButton } from '../account/AuthButton';
import { AuthInlineError, AuthNotice } from '../account/AuthNotice';
import { CodeInput } from '../account/CodeInput';
import { EmailField } from '../account/EmailField';
import { ResendTimer } from '../account/ResendTimer';
import { KalkWordmark } from '../brand/KalkWordmark';
import { Text } from '../Text';

type EmailProblem = 'incomplete' | 'offline' | 'error' | null;

/**
 * Login of the panel (design/W1): half brand, half the same form as the app (A2 email, A3 code) in
 * a 520 panel. One path to enter or create the account; no 3-workout margin and no A4. Enter sends;
 * pasting a code spreads it over the six boxes and sends on the sixth.
 */
export function PanelLogin() {
  const { width } = useWindowDimensions();
  const engine = useSyncEngine();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [emailProblem, setEmailProblem] = useState<EmailProblem>(null);
  const [sending, setSending] = useState(false);
  const [testCode, setTestCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  const [retry, setRetry] = useState<'verify' | 'resend'>('verify');
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  const locked = problem?.kind === 'tooManyAttempts';
  const offline = problem?.kind === 'offline';

  async function sendCode(address: string, fromCodeStep: boolean) {
    setSending(true);
    try {
      const answer = await authClient.requestCode(address, phoneLocale());
      setTestCode(answer.testMode && answer.code ? answer.code : undefined);
      setEmail(address);
      setStep('code');
      setCode('');
      setProblem(null);
      setEmailProblem(null);
      setEndsAt(Date.now() + RESEND_SECONDS * 1000);
      if (fromCodeStep) setFocusSignal((n) => n + 1);
    } catch (error) {
      const kind =
        error instanceof AuthRequestError && error.kind === 'offline' ? 'offline' : 'error';
      if (fromCodeStep) setProblem({ kind });
      else setEmailProblem(kind);
    } finally {
      setSending(false);
    }
  }

  function submitEmail() {
    if (sending) return;
    if (!isPlausibleEmail(email)) {
      setEmailProblem('incomplete');
      return;
    }
    setEmailProblem(null);
    void sendCode(normalizeEmail(email), false);
  }

  const verify = useCallback(
    async (value: string) => {
      setVerifying(true);
      setProblem(null);
      setRetry('verify');
      try {
        // Each browser tab is its own device (getDeviceId keeps it per tab on the web).
        const result = await authClient.verify(email, value, await getDeviceId());
        if (result.ok) {
          clearSessionExpired();
          engine.login(result.session).catch((error: unknown) => {
            console.error('Login sync failed', error);
          });
          return;
        }
        const next = problemFromVerify(result);
        setProblem(next);
        if (next.kind === 'tooManyAttempts') {
          setCode('');
          setEndsAt(Date.now() + LOCKED_SECONDS * 1000);
        } else if (next.kind === 'wrong' || next.kind === 'error') setFocusSignal((n) => n + 1);
      } catch {
        setProblem({ kind: 'error' });
      } finally {
        setVerifying(false);
      }
    },
    [email, engine],
  );

  const boxState = verifying
    ? 'verifying'
    : problem && problem.kind !== 'offline' && !locked
      ? 'error'
      : 'idle';

  return (
    <View style={styles.root}>
      <View style={styles.brand}>
        <LinearGradient
          colors={[colors.accentMuted, colors.backgroundClear]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.5, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.wordmark}>
          <KalkWordmark height={34} />
          <Text variant="panelTag" color="accent" style={styles.tag}>
            PROFES
          </Text>
        </View>
        <View style={styles.pitch}>
          <Text
            variant={sidebarCompact(width) ? 'panelHeroCompact' : 'panelHero'}
            accessibilityRole="header"
          >
            {'Tus alumnos,\nen grande'}
          </Text>
          <Text variant="panelLead" color="textBody" style={styles.lead}>
            Armá los programas de la semana en la compu y mirá cómo entrena cada uno. Lo mismo que
            en la app, con pantalla y teclado.
          </Text>
        </View>
        <Text variant="caption" color="textTertiary">
          {'kalk.com.ar · '}
          <Text
            variant="caption"
            color="textTertiary"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${SITE_URL}/privacidad`)}
          >
            Política de privacidad
          </Text>
        </Text>
      </View>

      <View style={styles.form}>
        <View style={styles.formBody}>
          <Text variant="panelEyebrow" color="textSecondary">
            Entrar
          </Text>
          {step === 'email' ? (
            <>
              <Text variant="panelTitle" accessibilityRole="header">
                Tu email
              </Text>
              <Text variant="authBody" color="textBody">
                El mismo de la app. Te mandamos un código de 6 números.
              </Text>
              <EmailField
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (emailProblem === 'incomplete' || emailProblem === 'error')
                    setEmailProblem(null);
                }}
                onSubmit={submitEmail}
                editable={!sending}
                autoFocus
              />
              {emailProblem === 'incomplete' ? (
                <AuthInlineError text="Revisá el email: parece incompleto." />
              ) : null}
              {emailProblem === 'error' ? (
                <AuthInlineError text="No pudimos mandar el código. Probá de nuevo." />
              ) : null}
              {emailProblem === 'offline' ? (
                <AuthNotice
                  text="Sin señal. El código necesita internet; probá cuando vuelva."
                  actionLabel="Reintentar"
                  onAction={submitEmail}
                />
              ) : null}
              <AuthButton
                title="Mandar código"
                loading={sending}
                disabled={emailProblem === 'offline'}
                onPress={submitEmail}
              />
              <Text variant="caption" color="textTertiary">
                <Text variant="panelKey" style={styles.key}>
                  {' Enter '}
                </Text>
                {' manda el código.'}
              </Text>
            </>
          ) : (
            <>
              <Text variant="panelTitle" accessibilityRole="header">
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
                  onPress={() => {
                    setStep('email');
                    setProblem(null);
                  }}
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
                onComplete={(done) => void verify(done)}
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
                  text={problemText({ kind: 'offline' })}
                  actionLabel="Reintentar"
                  onAction={() =>
                    retry === 'resend' || code.length < 6
                      ? void sendCode(email, true)
                      : void verify(code)
                  }
                />
              ) : null}
              {!verifying && !offline ? (
                <ResendTimer
                  endsAt={endsAt}
                  onResend={() => {
                    setRetry('resend');
                    void sendCode(email, true);
                  }}
                  readyLabel={problem?.kind === 'expired' ? 'Mandar uno nuevo' : 'Reenviar código'}
                />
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
                  onPress={() => {
                    const clean = sanitizeCode(testCode);
                    setCode(clean);
                    void verify(clean);
                  }}
                >
                  <Text variant="tagSmall" color="record">
                    Modo prueba
                  </Text>
                  <Text variant="numRead">{testCode}</Text>
                </Pressable>
              ) : null}
              <Text variant="caption" color="textTertiary">
                {'Podés pegar el código con '}
                <Text variant="panelKey" style={styles.key}>
                  {' Ctrl '}
                </Text>{' '}
                <Text variant="panelKey" style={styles.key}>
                  {' V '}
                </Text>
                {' o '}
                <Text variant="panelKey" style={styles.key}>
                  {' ⌘ '}
                </Text>{' '}
                <Text variant="panelKey" style={styles.key}>
                  {' V '}
                </Text>
                {': se reparte solo en las casillas. Al completar la sexta, entra.'}
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  brand: {
    flex: 1.1,
    padding: 64,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
  tag: { marginTop: 6 },
  pitch: { gap: space.md + 2 },
  lead: { maxWidth: 440 },
  form: {
    width: 520,
    // At 1024 the form gives way to the brand half (design: 460 of 1024), so the hero stays on 2 lines.
    maxWidth: '45%',
    paddingHorizontal: 56,
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: colors.divider,
  },
  formBody: { gap: space.md },
  underline: { textDecorationLine: 'underline' },
  key: {
    backgroundColor: colors.border,
    borderRadius: radii.badge,
    overflow: 'hidden',
  },
  testMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.recordBorder,
  },
});
