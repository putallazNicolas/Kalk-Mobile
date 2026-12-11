import { Tabs } from 'expo-router/js-tabs';

import { TabBar } from '../../components';
import { useCoach } from '../../lib/coach/CoachProvider';
import { colors } from '../../theme';

export default function TabLayout() {
  const { coachMode } = useCoach();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Hoy' }} />
      <Tabs.Screen name="rutinas" options={{ title: 'Rutinas' }} />
      <Tabs.Screen name="progreso" options={{ title: 'Progreso' }} />
      <Tabs.Screen
        name="alumnos"
        options={{ title: 'Alumnos', href: coachMode ? undefined : null }}
      />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}
