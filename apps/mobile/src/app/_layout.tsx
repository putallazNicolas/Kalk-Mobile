import {
  BarlowCondensed_500Medium,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import {
  Barlow_400Regular,
  Barlow_400Regular_Italic,
  Barlow_500Medium,
  Barlow_600SemiBold,
  Barlow_700Bold,
  Barlow_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/barlow';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { preventAutoHideAsync } from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { BrandSplash, ConfirmHost, ErrorState, UndoToastHost } from '../components';
import { PreviewInsets } from '../components/PreviewInsets';

import { PanelGate } from '../components/panel/PanelGate';
import { WebShell } from '../components/panel/WebShell';
import { DataProvider } from '../data/DataProvider';
import { createAppData, type AppData } from '../data/createAppData';
import { installRestNotificationHandler } from '../lib/restNotifications';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { SyncProvider } from '../lib/sync/SyncProvider';
import { colors, motion } from '../theme';

export { ErrorBoundary } from 'expo-router';

/**
 * Edit sheets (design/S4 alternative): native page sheet (`presentation: 'modal'`), the same as
 * the other modal routes. Not `formSheet`: on iOS react-native-screens lays its content out with
 * no bottom edge and force-resizes the first ScrollView it finds, which hid the top of the edit
 * sheet (header and series stepper). See docs/DECISIONS.md.
 */
const sheetOptions = {
  presentation: 'modal',
  headerShown: false,
  contentStyle: { backgroundColor: colors.surfaceRaised },
} as const;

preventAutoHideAsync().catch(() => undefined);
// In the foreground the end-of-rest notification stays silent (design/S6 §6).
installRestNotificationHandler();

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.background,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.danger,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BarlowCondensed_500Medium,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold,
    Barlow_400Regular,
    Barlow_400Regular_Italic,
    Barlow_500Medium,
    Barlow_600SemiBold,
    Barlow_700Bold,
    Barlow_800ExtraBold,
  });
  const fontsReady = fontsLoaded || fontError !== null;
  const [appData, setAppData] = useState<AppData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    createAppData().then(
      (data) => {
        if (!cancelled) setAppData(data);
      },
      (error: unknown) => {
        console.error('Failed to open the database', error);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  // The brand splash replica (design/L2) covers the app until fonts and SQLite are ready, then
  // plays its exit while the app enters underneath.
  const [splashGone, setSplashGone] = useState(false);
  const onSplashGone = useCallback(() => setSplashGone(true), []);
  const ready = fontsReady && appData !== null;

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* Web preview only: an iPhone's safe-area insets, so safe-area bugs show up there too. */}
      <PreviewInsets>
        <StatusBar style="light" />
        {appData && fontsReady ? (
          <AppEnter>
            <App data={appData} />
          </AppEnter>
        ) : null}
        {splashGone ? null : (
          <BrandSplash leaving={ready} onGone={onSplashGone} canShowText={fontsReady}>
            {failed && fontsReady ? (
              <ErrorState message="No pudimos abrir tus datos." onRetry={retry} />
            ) : undefined}
          </BrandSplash>
        )}
      </PreviewInsets>
    </GestureHandlerRootView>
  );
}

/** The app after the splash: fades in and rises 8 pt (design/L2); reduced motion: fade only. */
function AppEnter({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(
      reduced
        ? withTiming(1, { duration: motion.reduced })
        : withDelay(
            motion.appEnterDelay,
            withTiming(1, { duration: motion.appEnter, easing: motion.easeOut }),
          ),
    );
  }, [progress, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: reduced ? 0 : (1 - progress.get()) * motion.appEnterOffset }],
  }));
  return <Animated.View style={[styles.root, style]}>{children}</Animated.View>;
}

function App({ data }: { data: AppData }) {
  return (
    <PanelGate
      panel={
        <Providers data={data}>
          <WebShell>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
          </WebShell>
          <ConfirmHost />
          <UndoToastHost />
        </Providers>
      }
      phone={<PhoneApp data={data} />}
    />
  );
}

function Providers({ data, children }: { data: AppData; children: ReactNode }) {
  return (
    <DataProvider repositories={data.repositories}>
      <SyncProvider engine={data.engine}>
        <CoachProvider engine={data.engine}>
          <ThemeProvider value={navigationTheme}>{children}</ThemeProvider>
        </CoachProvider>
      </SyncProvider>
    </DataProvider>
  );
}

function PhoneApp({ data }: { data: AppData }) {
  return (
    <DataProvider repositories={data.repositories}>
      <SyncProvider engine={data.engine}>
        <CoachProvider engine={data.engine}>
          <ThemeProvider value={navigationTheme}>
            {/*
             * Stack navigation, option A of design/L5 (S5 box "22:30"): native header with only the back
             * chevron, in bone, no title in the bar (the big title lives in the content) and no orange.
             * `title` on every screen is still set: VoiceOver and the long-press back menu read it.
             */}
            <Stack
              screenOptions={{
                headerBackButtonDisplayMode: 'minimal',
                headerTintColor: colors.textPrimary,
                headerTitle: '',
                headerShadowVisible: false,
                headerStyle: { backgroundColor: colors.background },
                contentStyle: { backgroundColor: colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="rutina/[routineId]" options={{ title: 'Rutina' }} />
              <Stack.Screen name="rutina/dia/[dayId]" options={{ title: 'Día' }} />
              <Stack.Screen
                name="rutina/ejercicio/[plannedId]"
                options={{ title: 'Editar ejercicio', ...sheetOptions }}
              />
              <Stack.Screen
                name="rutina/descanso/[plannedId]"
                options={{ title: 'Descanso', ...sheetOptions }}
              />
              <Stack.Screen
                name="rutina/grupo/[groupId]"
                options={{ title: 'Grupo', ...sheetOptions }}
              />
              {/* P6 board 2: the chooser is a sheet drawn by the screen itself (dimmed routine behind). */}
              <Stack.Screen
                name="asignar/[routineId]"
                options={{
                  title: 'Asignar a alumnos',
                  presentation: 'transparentModal',
                  animation: 'slide_from_bottom',
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.transparent },
                }}
              />
              {/* P6 board 3: a pushed screen. */}
              <Stack.Screen name="asignar/revisar" options={{ title: 'Revisar asignación' }} />
              <Stack.Screen name="agrupar-con" options={{ title: 'Agrupar', ...sheetOptions }} />
              <Stack.Screen name="elegir-ejercicio" options={{ title: 'Elegir ejercicio' }} />
              <Stack.Screen
                name="agregar-ejercicio"
                options={{ title: 'Agregar ejercicio', ...sheetOptions }}
              />
              <Stack.Screen name="ejercicio/nuevo" options={{ title: 'Crear ejercicio' }} />
              <Stack.Screen
                name="ejercicio/[exerciseId]/editar"
                options={{ title: 'Editar ejercicio' }}
              />
              <Stack.Screen name="elegir-dia" options={{ title: 'Elegir día' }} />
              <Stack.Screen
                name="accesorio/nuevo"
                options={{ title: 'Crear accesorio', ...sheetOptions }}
              />
              <Stack.Screen
                name="entrenando/[workoutId]"
                options={{
                  title: 'Entrenando',
                  headerShown: false,
                  gestureEnabled: false,
                  animation: 'fade',
                }}
              />
              {/* Account flow (design/S11): full screens, no native header, A1 is a root (no back). */}
              <Stack.Screen
                name="cuenta/bienvenida"
                options={{ title: 'Bienvenida', headerShown: false, gestureEnabled: false }}
              />
              <Stack.Screen name="cuenta/email" options={{ title: 'Email', headerShown: false }} />
              <Stack.Screen
                name="cuenta/codigo"
                options={{ title: 'Código', headerShown: false }}
              />
              <Stack.Screen
                name="cuenta/datos"
                options={{ title: 'Tus datos', headerShown: false, gestureEnabled: false }}
              />
              <Stack.Screen
                name="cuenta/pedido"
                options={{ title: 'Crear cuenta', headerShown: false, gestureEnabled: false }}
              />
              <Stack.Screen
                name="cuenta/privacidad"
                options={{ title: 'Privacidad', headerShown: false }}
              />
              <Stack.Screen name="cuenta/index" options={{ title: 'Cuenta', headerShown: false }} />
              <Stack.Screen
                name="cuenta/borrar"
                options={{ title: 'Borrar cuenta', headerShown: false }}
              />
              {/* Coach side (design/S12): the intro is a sheet, the rest are full screens with their own back. */}
              <Stack.Screen
                name="profe/intro"
                options={{ title: 'Entrenar a otros', ...sheetOptions }}
              />
              <Stack.Screen
                name="profe/invitar"
                options={{ title: 'Invitar alumno', headerShown: false }}
              />
              <Stack.Screen
                name="profe/codigo"
                options={{ title: 'Código de tu profe', headerShown: false }}
              />
              <Stack.Screen
                name="profe/aceptar"
                options={{ title: 'Invitación', headerShown: false }}
              />
              <Stack.Screen
                name="profe/mis-profes"
                options={{ title: 'Mis profes', headerShown: false }}
              />
              <Stack.Screen
                name="alumno/[studentId]/index"
                options={{ title: 'Alumno', headerShown: false }}
              />
              <Stack.Screen
                name="alumno/[studentId]/entreno/[workoutId]"
                options={{ title: 'Entreno del alumno', headerShown: false }}
              />
              <Stack.Screen name="resumen/[workoutId]" options={{ title: 'Resumen' }} />
              <Stack.Screen
                name="reordenar/[workoutId]"
                options={{ title: 'Reordenar ejercicios', ...sheetOptions }}
              />
            </Stack>
            <ConfirmHost />
            <UndoToastHost />
          </ThemeProvider>
        </CoachProvider>
      </SyncProvider>
    </DataProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
