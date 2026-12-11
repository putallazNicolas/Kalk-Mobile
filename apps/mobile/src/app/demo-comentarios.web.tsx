import type { CoachFailure, WorkoutComment } from '@gym/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ScreenContainer, Text } from '../components';
import { CommentBubble, CommentComposer } from '../components/coach/CommentComposer';
import { colors, space } from '../theme';

/**
 * Web preview only (`/demo-comentarios`, `?kb=291` for the keyboard, `?offline=1`: sin señal): the coach's
 * comment composer on a stand-in workout detail, to compare it with design/S12 until the real
 * detail (PR3) mounts it. The `.web` extension keeps it out of native builds.
 */
const params = new URLSearchParams(window.location.search);
const OFFLINE = params.get('offline') === '1';
const NOW = Date.now();

const comment = (id: string, text: string, minutesAgo: number): WorkoutComment => ({
  id,
  workoutId: 'w1',
  authorId: 'coach',
  authorName: 'Lucía Fernández',
  text,
  createdAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
  updatedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

export default function DemoComments() {
  const [list, setList] = useState<WorkoutComment[]>([
    comment('c1', 'Bien esa última de sentadilla. Probá 102,5 en las tres el jueves.', 200),
    comment('c2', 'Ojo con la camilla: no la saltees.', 20),
  ]);
  async function onSend(text: string): Promise<CoachFailure | null> {
    if (OFFLINE) return 'offline';
    setList((l) => [...l, comment(`c${l.length + 1}`, text, 0)]);
    return null;
  }
  return (
    <ScreenContainer edges={['top', 'left', 'right']} padded={false}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="label" color="textSecondary">
          Lun 8 dic · Juan Pérez
        </Text>
        <Text variant="displayL">Piernas A</Text>
        <View style={styles.list}>
          {list.map((c) => (
            <CommentBubble
              key={c.id}
              comment={c}
              nowMs={NOW}
              onDelete={() => setList((l) => l.filter((x) => x.id !== c.id))}
            />
          ))}
        </View>
      </ScrollView>
      <CommentComposer onSend={onSend} offline={OFFLINE} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md, padding: space.lg, backgroundColor: colors.background },
  list: { gap: space.sm },
});
