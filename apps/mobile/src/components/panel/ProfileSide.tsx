import { StyleSheet, View } from 'react-native';

import { colors, space } from '../../theme';
import { StudentProgress, StudentRecords } from '../coach/StudentProgress';
import { StudentRoutines } from '../coach/StudentRoutines';
import { Text } from '../Text';

/** Progress, records and routines of the student, read-only (design/W3 right column). */
export function ProfileSide({
  studentId,
  studentName,
  nowMs,
  topName,
}: {
  studentId: string;
  studentName: string;
  nowMs: number;
  topName?: string;
}) {
  return (
    <View style={styles.root}>
      <Section title={topName ? `PROGRESO · ${topName.toUpperCase()}` : 'PROGRESO'}>
        <StudentProgress studentId={studentId} nowMs={nowMs} />
      </Section>
      <Section title="RÉCORDS">
        <StudentRecords studentId={studentId} nowMs={nowMs} />
      </Section>
      <Section title="SUS RUTINAS">
        <StudentRoutines studentId={studentId} studentName={studentName} nowMs={nowMs} />
      </Section>
    </View>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="panelEyebrow" color="textSecondary">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
  section: { gap: space.sm + 2, borderColor: colors.border },
});
