import { COMMENT_MAX_LENGTH, type CoachFailure, type WorkoutComment } from '@gym/core';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputContentSizeChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgo } from '../../lib/coach/timeAgo';
import { DEV_KEYBOARD_HEIGHT } from '../../lib/devKeyboard';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { colors, inputType, radii, space, stroke } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { confirm } from '../ConfirmDialog';
import { Icon } from '../icons';
import { Text } from '../Text';

/** The send button of the design: round, 44 pt. */
const SEND_SIZE = 44;
/** The field grows to this many lines, then scrolls inside. */
export const COMPOSER_MAX_LINES = 5;
const LINE_HEIGHT = 22;
const FIELD_PADDING = 11;
const MIN_HEIGHT = SEND_SIZE;
const MAX_HEIGHT = LINE_HEIGHT * COMPOSER_MAX_LINES + FIELD_PADDING * 2;
/** Clear space between the bar and the keyboard (same as KeyboardDock). */
const GAP = space.md;

/** What the composer says when a send did not go through (the draft stays). */
export function sendFailureText(reason: CoachFailure): string {
  switch (reason) {
    case 'offline':
      return 'Sin señal: no se envió. Tu comentario queda acá para mandarlo cuando vuelva.';
    case 'unauthorized':
      return 'Tu sesión venció: entrá de nuevo desde Perfil. Tu comentario queda acá.';
    case 'not_found':
      return 'Este entreno o este alumno ya no está disponible. Tu comentario queda acá.';
    case 'rate_limited':
      return 'Demasiados pedidos: esperá un momento y probá de nuevo. Tu comentario queda acá.';
    default:
      return 'No pudimos enviar el comentario. Tu comentario queda acá: probá de nuevo.';
  }
}

interface CommentComposerProps {
  /** Sends the trimmed text. Resolves to null when it went, or why it did not (the draft stays). */
  onSend: (text: string) => Promise<CoachFailure | null>;
  /** Known to have no signal: says so and does not try (the draft stays). */
  offline?: boolean;
  placeholder?: string;
}

/**
 * The fixed bottom bar of the coach's workout detail (design/S12 CommentComposer): «Comentar este
 * entreno…». With the keyboard open it sits 12 pt above it and never behind (the strategy of
 * Entrenando: `useKeyboardHeight`; on Android the window resizes). The field grows to 5 lines and
 * then scrolls; the round 44 pt button is orange once there is text; 1.000 characters at most.
 */
export function CommentComposer({
  onSend,
  offline = false,
  placeholder = 'Comentar este entreno…',
}: CommentComposerProps) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [draft, setDraft] = useState('');
  const [height, setHeight] = useState(MIN_HEIGHT);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<CoachFailure | null>(null);

  const lifted = Platform.OS === 'ios' || DEV_KEYBOARD_HEIGHT !== null;
  const bottom = keyboard > 0 ? (lifted ? keyboard : 0) + GAP : Math.max(insets.bottom, GAP);
  const text = draft.trim();
  const canSend = text.length > 0 && !busy && !offline;
  const grown = height >= MAX_HEIGHT;

  function measure(e: TextInputContentSizeChangeEvent) {
    // Native reports the text only; the web textarea reports its scroll height, padding included
    // (and cannot report less than its own height, so there the field grows but never shrinks).
    const padding = Platform.OS === 'web' ? 0 : FIELD_PADDING * 2;
    const content = e.nativeEvent.contentSize.height + padding;
    setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(content))));
  }

  function change(next: string) {
    setDraft(next.slice(0, COMMENT_MAX_LENGTH));
    if (failure) setFailure(null);
    if (next === '') setHeight(MIN_HEIGHT);
  }

  async function send() {
    if (!canSend) return;
    setBusy(true);
    setFailure(null);
    const reason = await onSend(text);
    setBusy(false);
    if (reason) setFailure(reason);
    else {
      setDraft('');
      setHeight(MIN_HEIGHT);
    }
  }

  const notice = offline ? sendFailureText('offline') : failure ? sendFailureText(failure) : null;
  const near = draft.length >= COMMENT_MAX_LENGTH - 100;
  return (
    <View style={[styles.bar, { paddingBottom: bottom }]}>
      {notice ? <AuthNotice text={notice} /> : null}
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={placeholder}
          testID="comment-field"
          value={draft}
          onChangeText={change}
          onContentSizeChange={measure}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          multiline
          scrollEnabled={grown}
          maxLength={COMMENT_MAX_LENGTH}
          style={[styles.field, { height }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enviar comentario"
          accessibilityState={{ disabled: !canSend, busy }}
          disabled={!canSend}
          onPress={() => void send()}
          style={[styles.send, canSend && styles.sendOn]}
        >
          <Icon
            name="up"
            size={22}
            color={canSend ? 'onAccent' : 'textDisabled'}
            strokeWidth={2.6}
          />
        </Pressable>
      </View>
      {near ? (
        <Text variant="caption" color="textTertiary" style={styles.count}>
          {`${draft.length} / ${COMMENT_MAX_LENGTH}`}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A comment of the coach on the coach's own screen: the text, when, and «(editado)». A long press
 * deletes it (after asking) when `onDelete` is given.
 */
export function CommentBubble({
  comment,
  nowMs,
  onDelete,
}: {
  comment: Pick<WorkoutComment, 'text' | 'createdAt' | 'updatedAt'>;
  nowMs: number;
  onDelete?: () => void;
}) {
  async function ask() {
    const ok = await confirm({
      title: '¿Borrar el comentario?',
      message: 'Tu alumno deja de verlo.',
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (ok) onDelete?.();
  }
  const edited = comment.updatedAt !== comment.createdAt;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tu comentario, ${timeAgo(comment.createdAt, nowMs)}: ${comment.text}`}
      accessibilityHint={onDelete ? 'Mantené apretado para borrarlo' : undefined}
      onLongPress={onDelete ? () => void ask() : undefined}
      delayLongPress={350}
      style={styles.bubble}
    >
      <Text variant="bodyM">{comment.text}</Text>
      <Text variant="caption" color="textTertiary">
        {`${timeAgo(comment.createdAt, nowMs)}${edited ? ' · editado' : ''}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm + 2,
    backgroundColor: colors.background,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  field: {
    ...inputType.bodyInput,
    flex: 1,
    minWidth: 0,
    paddingHorizontal: space.lg,
    paddingTop: FIELD_PADDING,
    paddingBottom: FIELD_PADDING,
    borderRadius: radii.xl + 6,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    lineHeight: LINE_HEIGHT,
    textAlignVertical: 'top',
  },
  send: {
    width: SEND_SIZE,
    height: SEND_SIZE,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOn: { backgroundColor: colors.accent },
  count: { alignSelf: 'flex-end' },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    gap: space.xs,
    padding: space.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
});
