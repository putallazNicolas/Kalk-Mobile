import { inviteLinkCode, normalizeInviteCode, type CoachFailure } from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthInlineError, AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Avatar } from '../../components/coach/Avatar';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { useCoach } from '../../lib/coach/CoachProvider';
import { joinNames } from '../../lib/coach/inviteFormat';
import { rememberCoach } from '../../lib/coach/cutNotice';
import { pendingInvite } from '../../lib/coach/pendingInvite';
import { useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { colors, radii, space, stroke } from '../../theme';

type Preview =
  | { kind: 'loading' }
  | { kind: 'ready'; coach: string; others: string[] }
  | { kind: 'expired' }
  | { kind: 'noSession' }
  | { kind: 'problem'; reason: CoachFailure };

const CAN = [
  {
    ok: true,
    text: 'Ver todos tus entrenos y tus rutinas, también las tuyas y las de otros profes',
  },
  { ok: true, text: 'Ver tus récords, progreso y notas del día' },
  { ok: true, text: 'Mandarte programas y comentar tus entrenos' },
  { ok: false, text: 'Cambiar tus rutinas: lo tuyo sigue siendo tuyo' },
] as const;

/**
 * AcceptInvite (design/S12 P3): who invites, what they will see, «Aceptar» (sends the consent) or
 * «No, gracias». Variants: no session (account first, then back here with the code), the student
 * already has another coach, and the invite is expired or unknown (nothing about the coach).
 */
export default function AcceptInviteRoute() {
  const router = useRouter();
  const { client, cache } = useCoach();
  const account = useSyncSnapshot();
  const params = useLocalSearchParams<{ codigo?: string }>();
  const chars = normalizeInviteCode(params.codigo ?? '');
  const [fetched, setPreview] = useState<Preview>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [acceptFailure, setAcceptFailure] = useState<CoachFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hasAccount = account.hasAccount;
  // No code, or no session, is known without asking the server.
  const preview: Preview =
    chars === null ? { kind: 'expired' } : !hasAccount ? { kind: 'noSession' } : fetched;

  useEffect(() => {
    if (chars === null || !hasAccount) return;
    let alive = true;
    void (async () => {
      const found = await client.previewInvite(inviteLinkCode(chars));
      if (!alive) return;
      if (!found.ok) {
        setPreview(
          found.reason === 'not_found'
            ? { kind: 'expired' }
            : found.reason === 'unauthorized'
              ? { kind: 'noSession' }
              : { kind: 'problem', reason: found.reason },
        );
        return;
      }
      // Other coaches are only a banner: not knowing them never blocks accepting.
      const links = await client.listLinks();
      if (!alive) return;
      setPreview({
        kind: 'ready',
        coach: found.value.coach.displayName,
        others: links.ok ? links.value.asStudent.map((l) => l.other.displayName) : [],
      });
    })();
    return () => {
      alive = false;
    };
  }, [chars, client, hasAccount, attempt]);

  const leave = useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/perfil');
  }, [router]);

  function toAccount() {
    if (chars !== null) pendingInvite.set(chars);
    router.push('/cuenta/email');
  }

  async function accept() {
    if (chars === null || busy) return;
    setBusy(true);
    setAcceptFailure(null);
    const result = await client.acceptInvite(inviteLinkCode(chars));
    setBusy(false);
    if (result.ok) {
      cache.invalidate('links');
      void rememberCoach({
        userId: result.value.link.other.userId,
        name: result.value.link.other.displayName,
      });
      pendingInvite.clear();
      if (router.canDismiss()) router.dismissAll();
      router.replace({
        pathname: '/profe/mis-profes',
        params: { nuevo: result.value.link.other.displayName },
      });
    } else if (result.reason === 'not_found') setPreview({ kind: 'expired' });
    else if (result.reason === 'unauthorized') setPreview({ kind: 'noSession' });
    else setAcceptFailure(result.reason);
  }

  async function decline() {
    if (chars !== null && preview.kind === 'ready') {
      // Best effort: with no signal the invite just expires on its own.
      await client.rejectInvite(inviteLinkCode(chars));
    }
    pendingInvite.clear();
    leave();
  }

  if (preview.kind === 'expired')
    return (
      <AuthScreen
        gutter={24}
        topSpace={67}
        footer={
          <KeyboardDock gutter={24} gap={12}>
            <AuthButton variant="secondary" title="Entendido" onPress={leave} />
          </KeyboardDock>
        }
      >
        <View style={styles.center}>
          <View style={styles.warnCircle}>
            <Icon name="warning" size={30} color="record" />
          </View>
          <Text variant="displayL" style={styles.centerText} accessibilityRole="header">
            Esta invitación venció
          </Text>
          <Text variant="authLead" color="textBody" style={styles.centerText}>
            Pedile a quien te invitó que te mande una nueva. Tarda un toque.
          </Text>
        </View>
      </AuthScreen>
    );

  if (preview.kind === 'loading') return <AuthScreen gutter={24}>{null}</AuthScreen>;

  const ready = preview.kind === 'ready' ? preview : null;
  const coach = ready?.coach ?? null;
  const first = coach?.split(/\s+/)[0] ?? null;
  const noSession = preview.kind === 'noSession';
  const others = ready?.others ?? [];

  return (
    <AuthScreen
      gutter={24}
      topSpace={0}
      footer={
        <KeyboardDock gutter={24} gap={12}>
          {preview.kind === 'problem' ? (
            <AuthNotice
              text={
                preview.reason === 'offline'
                  ? 'Sin señal. Para aceptar necesitás internet; probá cuando vuelva.'
                  : preview.reason === 'rate_limited'
                    ? 'Probaste muchos códigos seguidos. Esperá un rato y volvé a probar.'
                    : 'No pudimos ver la invitación. Probá de nuevo.'
              }
              actionLabel="Reintentar"
              onAction={() => {
                setPreview({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            />
          ) : null}
          {acceptFailure ? (
            <AuthInlineError
              text={
                acceptFailure === 'offline'
                  ? 'Sin señal. No pudimos aceptar; probá cuando vuelva.'
                  : acceptFailure === 'rate_limited'
                    ? 'Hiciste muchos intentos seguidos. Esperá un rato.'
                    : 'No pudimos aceptar. Probá de nuevo.'
              }
            />
          ) : null}
          {noSession ? (
            <>
              <Text variant="authHint" color="textTertiary" style={styles.centerText}>
                Después del código de tu email, volvés acá y aceptás. Es gratis.
              </Text>
              <AuthButton title="Crear cuenta para aceptar" onPress={toAccount} />
              <Pressable accessibilityRole="button" onPress={toAccount} style={styles.link}>
                <Text variant="authLink">Ya tengo cuenta</Text>
              </Pressable>
            </>
          ) : (
            <>
              <AuthButton
                title="Aceptar"
                loading={busy}
                disabled={ready === null}
                onPress={() => void accept()}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => void decline()}
                disabled={busy}
                style={styles.link}
              >
                <Text variant="authLink">No, gracias</Text>
              </Pressable>
            </>
          )}
        </KeyboardDock>
      }
    >
      <View style={styles.hero}>
        <Avatar name={coach ?? 'Tu profe'} size={84} />
        <Text variant="displayL" style={styles.centerText} accessibilityRole="header">
          {coach ? `${coach}\nte invita` : 'Te invitan a entrenar'}
        </Text>
        <Text variant="authLead" color="textBody" style={styles.centerText}>
          a entrenar en Kalk.
        </Text>
      </View>
      {others.length > 0 ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Icon name="students" size={20} color="textSecondary" />
          <Text variant="authNote" color="textBody" style={styles.flex}>
            {`Ya entrenás con ${joinNames(others)}. Podés tener ${others.length === 1 ? 'los dos' : 'varios'}: cada uno ve tus entrenos y te manda sus programas.`}
          </Text>
        </View>
      ) : null}
      <View style={styles.can}>
        <Text variant="label">{`Si aceptás, ${first ?? 'tu profe'} puede`}</Text>
        {CAN.map((row) => (
          <View key={row.text} style={styles.canRow}>
            <Icon
              name={row.ok ? 'check' : 'close'}
              size={row.ok ? 14 : 14}
              color={row.ok ? 'success' : 'textTertiary'}
              strokeWidth={row.ok ? 3 : 2.2}
            />
            <Text variant="bodyM" color="textBody" style={styles.flex}>
              {row.text}
            </Text>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', gap: space.md },
  centerText: { textAlign: 'center' },
  hero: { alignItems: 'center', gap: space.md, paddingTop: 31, paddingBottom: space.lg },
  link: { height: 48, alignItems: 'center', justifyContent: 'center' },
  warnCircle: {
    width: 72,
    height: 72,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    padding: 14,
    marginBottom: space.md,
    borderRadius: radii.lg,
    borderWidth: stroke.hairline,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  can: {
    gap: space.sm + 2,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  canRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm + 2 },
});
