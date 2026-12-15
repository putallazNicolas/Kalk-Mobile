import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AuthRequestError } from '@gym/core';

import { authClient } from '../../lib/account/authClient';
import { sanitizeCode } from '../../lib/account/code';
import { problemFromVerify, problemText, type CodeProblem } from '../../lib/account/codeFeedback';
import { phoneLocale } from '../../lib/account/config';
import { RESEND_SECONDS } from '../../lib/account/constants';
import { getDeviceId } from '../../lib/account/deviceId';
import { isPlausibleEmail, normalizeEmail } from '../../lib/account/email';
import { useSessionEmail } from '../../lib/panel/sessionEmail';
import { clearSessionExpired } from '../../lib/panel/sessionExpired';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';
import { AuthInlineError } from '../account/AuthNotice';
import { CodeInput } from '../account/CodeInput';
import { EmailField } from '../account/EmailField';
import { ResendTimer } from '../account/ResendTimer';
import { Button } from '../Button';
import { Text } from '../Text';

/**
 * «Tu sesión venció» (design/W5): a window over the page the coach was on, with the email already
 * there. The page underneath is not unmounted, so what was being built stays; entering the new code
 * closes the window and the coach is where they were. Each tab is its own device, so this is only
 * about this tab's session.
 */
export function SessionExpiredDialog() {
  const engine = useSyncEngine();
  const known = useSessionEmail();
  const [typed, setTyped] = useState('');
  const email = known || typed;
  const [step, setStep] = useState<'ask' | 'code'>('ask');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  async function send() {
    if (sending) return;
    if (!isPlausibleEmail(email)) {
      setProblem({ kind: 'error' });
      return;
    }
    setSending(true);
    try {
      await authClient.requestCode(normalizeEmail(email), phoneLocale());
      setStep('code');
      setCode('');
      setProblem(null);
      setEndsAt(Date.now() + RESEND_SECONDS * 1000);
      setFocusSignal((n) => n + 1);
    } catch (error) {
      setProblem({
        kind: error instanceof AuthRequestError && error.kind === 'offline' ? 'offline' : 'error',
      });
    } finally {
      setSending(false);
    }
  }

  const verify = useCallback(
    async (value: string) => {
      setVerifying(true);
      setProblem(null);
      try {
        const result = await authClient.verify(
          normalizeEmail(email),
          sanitizeCode(value),
          await getDeviceId(),
        );
        if (result.ok) {
          await engine.login(result.session).catch((error: unknown) => {
            console.error('Login sync failed', error);
          });
          clearSessionExpired();
          return;
        }
        setProblem(problemFromVerify(result));
        setFocusSignal((n) => n + 1);
      } catch {
        setProblem({ kind: 'error' });
      } finally {
        setVerifying(false);
      }
    },
    [email, engine],
  );

  return (
    <View style={styles.scrim} accessibilityViewIsModal>
      <View style={styles.card} accessibilityRole="alert">
        <Text variant="panelDialogTitle" accessibilityRole="header">
          Tu sesión venció
        </Text>
        <Text variant="authBody" color="textBody">
          {step === 'ask'
            ? 'Por seguridad, entrá de nuevo. Lo que estabas armando quedó guardado.'
            : `Mandamos un código a ${email}. Ponelo y seguís donde estabas.`}
        </Text>
        {step === 'ask' ? (
          <>
            <EmailField value={email} onChangeText={setTyped} onSubmit={send} editable={!known} />
            {problem ? <AuthInlineError text={problemText(problem)} /> : null}
            <Button
              title="Mandar código"
              size="md"
              fullWidth
              onPress={send}
              loading={sending}
              disabled={sending}
            />
          </>
        ) : (
          <>
            <CodeInput
              value={code}
              onChange={setCode}
              onComplete={(value) => void verify(value)}
              state={verifying ? 'verifying' : problem ? 'error' : 'idle'}
              editable={!verifying}
              autoFocus
              focusSignal={focusSignal}
            />
            {problem ? <AuthInlineError text={problemText(problem)} /> : null}
            <ResendTimer endsAt={endsAt} onResend={() => void send()} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    padding: 28,
    gap: 14,
    borderRadius: radii.sheet,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
