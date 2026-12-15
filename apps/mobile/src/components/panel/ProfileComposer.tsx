import { COMMENT_MAX_LENGTH, type CoachFailure } from '@gym/core';
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputContentSizeChangeEvent,
  type TextInputKeyPressEvent,
} from 'react-native';

import { OFFLINE_WRITE_TEXT, useOnline } from '../../lib/panel/online';
import { isSendShortcut } from '../../lib/panel/profile';
import { colors, inputType, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { COMPOSER_MAX_LINES, fieldLines, sendFailureText } from '../coach/CommentComposer';
import { Icon } from '../icons';
import { Text } from '../Text';

const LINE_HEIGHT = 22;

/**
 * The comment box of the panel (design/W3): inline under the comments, grows to 5 lines, Ctrl/⌘ +
 * Enter sends. One comment per send; the draft stays when it does not go through.
 */
export function ProfileComposer({
  onSend,
  placeholder = 'Comentar este entreno…',
}: {
  onSend: (text: string) => Promise<CoachFailure | null>;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const [lines, setLines] = useState(1);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<CoachFailure | null>(null);
  const text = draft.trim();
  const online = useOnline();
  const canSend = text.length > 0 && !busy && online;
  const scrolls = lines > COMPOSER_MAX_LINES;

  async function send() {
    if (!canSend) return;
    setBusy(true);
    setFailure(null);
    const reason = await onSend(text);
    setBusy(false);
    if (reason) setFailure(reason);
    else {
      setDraft('');
      setLines(1);
    }
  }
  function onKey(e: TextInputKeyPressEvent) {
    const ev = e.nativeEvent as {
      ctrlKey?: boolean;
      metaKey?: boolean;
    };
    if (isSendShortcut(ev)) {
      (e as { preventDefault?: () => void }).preventDefault?.();
      void send();
    }
  }
  return (
    <View style={styles.root}>
      {failure ? <AuthNotice text={sendFailureText(failure)} /> : null}
      {online ? null : (
        <Text variant="authNote" color="record" accessibilityLiveRegion="polite">
          {OFFLINE_WRITE_TEXT}
        </Text>
      )}
      <View style={styles.row}>
        <View style={styles.box}>
          <TextInput
            accessibilityLabel={placeholder}
            testID="comment-field"
            value={draft}
            onChangeText={(next) => {
              setDraft(next.slice(0, COMMENT_MAX_LENGTH));
              if (failure) setFailure(null);
              if (next === '') setLines(1);
            }}
            onContentSizeChange={(e: TextInputContentSizeChangeEvent) =>
              setLines(fieldLines(e.nativeEvent.contentSize.height))
            }
            onKeyPress={onKey}
            placeholder={placeholder}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            multiline
            scrollEnabled={scrolls}
            maxLength={COMMENT_MAX_LENGTH}
            style={[styles.field, { height: Math.min(lines, COMPOSER_MAX_LINES) * LINE_HEIGHT }]}
          />
        </View>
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
      <Text variant="caption" color="textTertiary">
        <Text variant="panelKey" style={styles.key}>
          {' Ctrl '}
        </Text>{' '}
        <Text variant="panelKey" style={styles.key}>
          {' Enter '}
        </Text>
        {' envía. Un comentario por envío; sin chat.'}
        {draft.length >= COMMENT_MAX_LENGTH - 100
          ? `  ${draft.length} / ${COMMENT_MAX_LENGTH}`
          : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm + 2 },
  box: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: space.lg,
    paddingVertical: 11,
    borderRadius: radii.xl + 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  field: {
    ...inputType.bodyInput,
    padding: 0,
    color: colors.textPrimary,
    lineHeight: LINE_HEIGHT,
    textAlignVertical: 'top',
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOn: { backgroundColor: colors.accent },
  key: { backgroundColor: colors.border, borderRadius: radii.badge, overflow: 'hidden' },
});
