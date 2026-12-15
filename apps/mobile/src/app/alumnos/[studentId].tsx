import { useLocalSearchParams } from 'expo-router';

import { PanelSection } from '../../components/panel/PanelSection';

/** Panel · ficha del alumno (design/W3): comes in a later PR. The phone has its own at /alumno/:id. */
export default function AlumnoPanelRoute() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  return (
    <PanelSection
      eyebrow="Alumno"
      title="Alumno"
      fallback={{ pathname: '/alumno/[studentId]', params: { studentId } }}
    />
  );
}
