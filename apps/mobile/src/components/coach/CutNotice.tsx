import { StyleSheet, View } from 'react-native';

import type { KnownCoach } from '../../lib/coach/cutNotice';
import { joinNames } from '../../lib/coach/inviteFormat';
import { colors, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

/** «Lucía Fernández dejó de ser tu profe. «Fuerza 4 días» ahora es tuya…» (design/S12 P9), once. */
export function CutNotice({
  coaches,
  programNames,
  onDismiss,
}: {
  coaches: readonly KnownCoach[];
  /** Names of the routines that came from them, found on this phone. */
  programNames: readonly string[];
  onDismiss: () => void;
}) {
  const names = joinNames(coaches.map((c) => c.name));
  const plural = coaches.length > 1;
  const program =
    programNames.length === 0
      ? plural
        ? 'Lo que armaron para vos ahora es tuyo'
        : 'Lo que armó para vos ahora es tuyo'
      : programNames.length === 1
        ? `«${programNames[0] ?? ''}» ahora es tuya`
        : `${joinNames(programNames.map((n) => `«${n}»`))} ahora son tuyas`;
  return (
    <View style={styles.card} accessibilityRole="alert">
      <Icon name="cloudUp" size={20} color="textBody" />
      <Text variant="authNote" color="textBody" style={styles.text}>
        {`${names} ${plural ? 'dejaron' : 'dejó'} de ser ${plural ? 'tus profes' : 'tu profe'}. ${program} y ${plural || programNames.length > 1 ? 'las' : 'la'} podés editar.`}
      </Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="OK"
        onPress={onDismiss}
        hitSlop={8}
      >
        <Text variant="authNoteAction">OK</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: 14,
    marginBottom: space.md,
    borderRadius: radii.lg,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  text: { flex: 1 },
});
