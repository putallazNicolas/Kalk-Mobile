import { DISPLAY_NAME_MAX_LENGTH, INVITE_LABEL_MAX_LENGTH, type CoachFailure } from '@gym/core';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { expiresIn, inviteMessage, shortLink } from '../../lib/coach/inviteFormat';
import { useInviteFlow } from '../../lib/coach/useInviteFlow';
import { notifyCountersChanged } from '../../lib/panel/countersBus';
import { useNow } from '../../lib/useNow';
import { colors, inputType, radii, space, stroke } from '../../theme';
import { OFFLINE_WRITE_TEXT, useOnline } from '../../lib/panel/online';
import { Button } from '../Button';
import { Icon } from '../icons';
import { Text } from '../Text';

const PROBLEM_TEXT: Partial<Record<CoachFailure, string>> = {
  offline: 'Sin señal. La invitación necesita internet; probá cuando vuelva.',
  unauthorized: 'Necesitás una cuenta para invitar alumnos.',
  rate_limited: 'Hiciste muchas invitaciones seguidas. Probá de nuevo en un rato.',
  invalid: 'Revisá los nombres: parece que alguno no sirve.',
  error: 'No pudimos crear la invitación. Probá de nuevo.',
};

/**
 * InviteDialog (design/W2 «Invitar»): P2 as a 520 window. Same code and rules as the phone (one
 * person, 24 hours); on the computer there is no share sheet, so «Copiar mensaje para WhatsApp»
 * leaves the text with the link ready to paste.
 */
export function InviteDialog({ onClose }: { onClose: () => void }) {
  const flow = useInviteFlow();
  const online = useOnline();
  const now = useNow(60_000);
  const [copied, setCopied] = useState<'message' | 'link' | null>(null);
  const { invite } = flow;
  useEffect(() => {
    if (invite) notifyCountersChanged();
  }, [invite]);
  const person = (invite?.label ?? flow.label).trim();
  const left = invite ? expiresIn(invite.expiresAt, now) : null;

  const copy = (what: 'message' | 'link', text: string) =>
    void Clipboard.setStringAsync(text).then(() => setCopied(what));

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.center}>
        <Pressable
          accessibilityLabel="Cerrar"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.scrim]}
        />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.titleRow}>
            <Text variant="displayL" accessibilityRole="header" style={styles.flex}>
              Invitar alumno
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" size={18} />
            </Pressable>
          </View>
          <Text variant="bodyM" color="textBody">
            Es para una sola persona y vence en 24 horas.
          </Text>

          {flow.askName && !invite ? (
            <Field
              label="Tu nombre"
              hint="Así te ve tu alumno cuando le llega la invitación."
              value={flow.myName}
              onChangeText={flow.setMyName}
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              placeholder="Lucía Fernández"
              icon="profile"
              autoFocus
            />
          ) : null}

          {invite ? (
            person ? (
              <View style={styles.input}>
                <Icon name="students" size={20} color="textTertiary" />
                <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                  {person}
                </Text>
              </View>
            ) : null
          ) : (
            <Field
              label="Nombre del alumno (opcional)"
              hint="Solo lo ves vos: te ayuda a reconocer la invitación."
              value={flow.label}
              onChangeText={flow.setLabel}
              maxLength={INVITE_LABEL_MAX_LENGTH}
              placeholder="Juan Pérez"
              icon="students"
              autoFocus={!flow.askName}
              onSubmit={() => void flow.generate()}
            />
          )}

          {flow.problem ? (
            <Text variant="authNote" color="danger">
              {PROBLEM_TEXT[flow.problem] ?? PROBLEM_TEXT.error}
            </Text>
          ) : null}

          {invite ? (
            <>
              <View style={styles.codeCard}>
                <Text variant="panelEyebrow" color="textSecondary" numberOfLines={1}>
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
                <Text variant="bodyS" color="textSecondary" numberOfLines={1}>
                  {`${shortLink(invite.url)}${left ? ` · vence en ${left}` : ''}`}
                </Text>
              </View>
              <View style={styles.buttons}>
                <View style={styles.flex}>
                  <Button
                    size="sm"
                    icon="copy"
                    title="Copiar mensaje para WhatsApp"
                    onPress={() => copy('message', inviteMessage(invite))}
                  />
                </View>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="link"
                  title="Copiar link"
                  fullWidth={false}
                  onPress={() => copy('link', invite.url)}
                />
              </View>
              <Text variant="hint" color="textTertiary" accessibilityLiveRegion="polite">
                {copied === 'message'
                  ? 'Mensaje copiado: pegalo en WhatsApp Web.'
                  : copied === 'link'
                    ? 'Link copiado.'
                    : 'En la compu no hay hoja de compartir: «Copiar mensaje» deja listo el texto con el link para pegar en WhatsApp Web.'}
              </Text>
            </>
          ) : (
            <Button
              size="sm"
              title="Generar código"
              loading={flow.busy}
              disabled={flow.missingName || !flow.ready || !online}
              onPress={() => void flow.generate()}
            />
          )}
          {invite || online ? null : (
            <Text variant="authNote" color="record" accessibilityLiveRegion="polite">
              {OFFLINE_WRITE_TEXT}
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  hint,
  icon,
  onSubmit,
  ...input
}: {
  label: string;
  hint: string;
  icon: 'profile' | 'students';
  value: string;
  onChangeText: (value: string) => void;
  maxLength: number;
  placeholder: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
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
          onSubmitEditing={onSubmit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.text}
        />
      </View>
      <Text variant="hint" color="textTertiary">
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  scrim: { backgroundColor: colors.scrim },
  card: {
    width: '100%',
    maxWidth: 520,
    padding: 28,
    gap: space.lg,
    borderRadius: radii.sheet,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.borderRaised,
  },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  close: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: space.xs + 2 },
  input: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.background,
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
  codeCard: {
    alignItems: 'center',
    gap: space.sm,
    padding: 18,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.regular,
    borderColor: colors.borderStrong,
  },
  buttons: { flexDirection: 'row', gap: space.sm + 2 },
});
