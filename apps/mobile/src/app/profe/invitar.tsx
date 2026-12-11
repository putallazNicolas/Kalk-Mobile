import {
  DISPLAY_NAME_MAX_LENGTH,
  INVITE_LABEL_MAX_LENGTH,
  type CoachFailure,
  type CoachInvite,
} from '@gym/core';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthInlineError, AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { Toast } from '../../components/Toast';
import { androidLook } from '../../lib/account/platformLook';
import { useCoach } from '../../lib/coach/CoachProvider';
import { expiresIn, inviteMessage, shortLink } from '../../lib/coach/inviteFormat';
import { useNow } from '../../lib/useNow';
import { colors, inputType, radii, space, stroke } from '../../theme';

const PROBLEM_TEXT: Partial<Record<CoachFailure, string>> = {
  rate_limited: 'Hiciste muchas invitaciones seguidas. Probá de nuevo en un rato.',
  invalid: 'Revisá los nombres: parece que alguno no sirve.',
  error: 'No pudimos crear la invitación. Probá de nuevo.',
};

/** InviteScreen (design/S12 P2): optional name, code card, WhatsApp, copy link / code. */
export default function InviteRoute() {
  const router = useRouter();
  const { client, cache } = useCoach();
  const [label, setLabel] = useState('');
  const [myName, setMyName] = useState('');
  const [knownName, setKnownName] = useState<string | null | undefined>(undefined);
  const [invite, setInvite] = useState<CoachInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CoachFailure | null>(null);
  const [toast, setToast] = useState<number | null>(null);

  // Ask for the name only when the server has none (no signal: not asked, the invite will say so).
  useEffect(() => {
    let alive = true;
    void client.getProfile().then((profile) => {
      if (!alive) return;
      setKnownName(profile.ok ? (profile.value.displayName ?? null) : '');
    });
    return () => {
      alive = false;
    };
  }, [client]);

  const now = useNow(60_000);
  const askName = knownName === null;
  const missingName = askName && myName.trim().length === 0;

  async function generate() {
    if (busy || knownName === undefined || missingName) return;
    setBusy(true);
    setProblem(null);
    try {
      if (askName) {
        const saved = await client.setProfile(myName.trim());
        if (!saved.ok) {
          setProblem(saved.reason);
          return;
        }
        setKnownName(myName.trim());
      }
      const trimmed = label.trim();
      const created = await client.createInvite(trimmed.length > 0 ? trimmed : undefined);
      if (!created.ok) {
        setProblem(created.reason);
        return;
      }
      cache.invalidate('invites');
      setInvite(created.value);
    } finally {
      setBusy(false);
    }
  }

  function copied() {
    setToast((n) => (n ?? 0) + 1);
  }

  const left = invite ? expiresIn(invite.expiresAt, now) : null;
  const person = (invite?.label ?? label).trim();

  return (
    <AuthScreen
      onBack={() => router.back()}
      barTitle="Invitar alumno"
      topSpace={0}
      footer={
        invite ? undefined : (
          <KeyboardDock>
            {problem === 'offline' ? (
              <AuthNotice
                text="Sin señal. La invitación necesita internet; probá cuando vuelva."
                actionLabel="Reintentar"
                onAction={() => void generate()}
              />
            ) : null}
            {problem === 'unauthorized' ? (
              <AuthNotice
                text="Necesitás una cuenta para invitar alumnos."
                actionLabel="Crear cuenta"
                onAction={() => router.push('/cuenta/email')}
              />
            ) : null}
            <AuthButton
              title="Generar código"
              loading={busy}
              disabled={missingName || knownName === undefined}
              onPress={() => void generate()}
            />
          </KeyboardDock>
        )
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
        {androidLook ? null : (
          <Text variant="displayL" accessibilityRole="header">
            Invitar alumno
          </Text>
        )}
        <Text variant="authBody" color="textBody">
          Es para una sola persona. Cuando acepte, vas a ver sus entrenos y le vas a poder asignar
          programas.
        </Text>

        {askName && !invite ? (
          <NameField
            label="Tu nombre"
            hint="Así te ve tu alumno cuando le llega la invitación."
            value={myName}
            onChangeText={setMyName}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            placeholder="Lucía Fernández"
            icon="profile"
          />
        ) : null}

        {invite ? (
          person ? (
            <View style={styles.nameRow}>
              <Icon name="students" size={20} color="textTertiary" />
              <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                {person}
              </Text>
            </View>
          ) : null
        ) : (
          <NameField
            label="Nombre del alumno (opcional)"
            hint="Solo lo ves vos: te ayuda a reconocer la invitación."
            value={label}
            onChangeText={setLabel}
            maxLength={INVITE_LABEL_MAX_LENGTH}
            placeholder="Juan Pérez"
            icon="students"
          />
        )}

        {problem && problem !== 'offline' && problem !== 'unauthorized' ? (
          <AuthInlineError text={PROBLEM_TEXT[problem] ?? PROBLEM_TEXT.error ?? ''} />
        ) : null}

        {invite ? (
          <>
            <View style={styles.codeCard}>
              <Text variant="label" numberOfLines={1}>
                {person ? `Código para ${person.split(/\s+/)[0]}` : 'Código'}
              </Text>
              <Text
                variant="inviteCode"
                accessibilityLabel={`Código ${invite.code}`}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {invite.code}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {`${shortLink(invite.url)}${left ? ` · vence en ${left}` : ''}`}
              </Text>
            </View>
            <AuthButton
              title="Compartir por WhatsApp"
              icon="upload"
              onPress={() =>
                void Share.share({ message: inviteMessage(invite) }).catch(() => undefined)
              }
            />
            <View style={styles.pair}>
              <View style={styles.flex}>
                <AuthButton
                  variant="secondary"
                  title="Copiar link"
                  icon="link"
                  onPress={() => void Clipboard.setStringAsync(invite.url).then(copied)}
                />
              </View>
              <View style={styles.flex}>
                <AuthButton
                  variant="secondary"
                  title="Copiar código"
                  icon="copy"
                  onPress={() => void Clipboard.setStringAsync(invite.code).then(copied)}
                />
              </View>
            </View>
            <Text variant="authHint" color="textTertiary">
              {`El mensaje dice: «Te invito a entrenar conmigo en Kalk. Tocá el link o poné el código ${invite.code}».`}
            </Text>
          </>
        ) : null}
      </ScrollView>
      {toast !== null ? (
        <Toast key={toast} message="Copiado" onDismiss={() => setToast(null)} />
      ) : null}
    </AuthScreen>
  );
}

function NameField({
  label,
  hint,
  icon,
  ...input
}: {
  label: string;
  hint: string;
  icon: 'profile' | 'students';
  value: string;
  onChangeText: (value: string) => void;
  maxLength: number;
  placeholder: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <View style={[styles.input, focused && styles.inputFocused]}>
        <Icon name={icon} size={20} color="textTertiary" />
        <TextInput
          {...input}
          accessibilityLabel={label}
          placeholderTextColor={colors.textDisabled}
          selectionColor={colors.accent}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.text}
        />
      </View>
      <Text variant="authHint" color="textTertiary">
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingBottom: space.xxl },
  flex: { flex: 1 },
  field: { gap: space.xs + 2 },
  input: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  inputFocused: { borderColor: colors.accent, borderWidth: stroke.regular },
  text: {
    flex: 1,
    ...inputType.emailInput,
    color: colors.textPrimary,
    padding: 0,
    outlineWidth: 0,
  },
  nameRow: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  codeCard: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
    borderRadius: radii.xxl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.borderStrong,
  },
  pair: { flexDirection: 'row', gap: space.sm + 2 },
});
