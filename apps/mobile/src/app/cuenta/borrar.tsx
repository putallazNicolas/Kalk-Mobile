import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthInlineError, AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { useRepositories, useServices } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { confirmsDeletion, deleteAccount, type DeleteResult } from '../../lib/account/accountFlows';
import { authClient } from '../../lib/account/authClient';
import { androidLook } from '../../lib/account/platformLook';
import { tokenStore } from '../../lib/account/tokenStore';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { colors, inputType, radii, space, stroke } from '../../theme';

const WORD = 'BORRAR';

/** Borrar cuenta (design/A6 phone 4) and "Cuenta borrada" (phone 5). */
export default function BorrarRoute() {
  const router = useRouter();
  const engine = useSyncEngine();
  const repos = useRepositories();
  const services = useServices();
  const [typed, setTyped] = useState('');
  const [focused, setFocused] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<Exclude<DeleteResult, 'deleted'> | null>(null);
  const [done, setDone] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  // The notice grows the dock and squeezes the form: bring the field back into view.
  useEffect(() => {
    if (problem) scroll.current?.scrollToEnd({ animated: true });
  }, [problem]);

  const counts = useAsync(async () => {
    const [recent, routines] = await Promise.all([
      services.getRecentWorkouts(100000),
      repos.routines.list(),
    ]);
    return { workouts: recent.length, routines: routines.length };
  }, []);

  async function remove() {
    if (deleting || !confirmsDeletion(typed)) return;
    setProblem(null);
    setDeleting(true);
    try {
      const result = await deleteAccount(engine, authClient, tokenStore);
      if (result === 'deleted') setDone(true);
      else setProblem(result);
    } finally {
      setDeleting(false);
    }
  }

  if (done) {
    return (
      <AuthScreen
        gutter={space.xxl}
        topSpace={120}
        footer={
          <KeyboardDock gutter={space.xxl}>
            <AuthButton
              title="Volver al inicio"
              variant="secondary"
              onPress={() => {
                if (router.canDismiss()) router.dismissAll();
                router.replace('/');
              }}
            />
          </KeyboardDock>
        }
      >
        <View style={styles.doneIcon}>
          <Icon name="shield" size={30} color="textPrimary" />
        </View>
        <Text variant="authTitleS" accessibilityRole="header" style={styles.doneTitle}>
          Cuenta borrada
        </Text>
        <Text variant="authLead" color="textBody" style={styles.doneBody}>
          Borramos tu cuenta y todos tus datos. Gracias por haber usado Kalk.
        </Text>
      </AuthScreen>
    );
  }

  const ready = confirmsDeletion(typed);
  const workouts = counts.data?.workouts;
  const routines = counts.data?.routines;
  const items = [
    workouts === undefined
      ? 'Tus entrenos, con sus series y notas'
      : `${workouts === 1 ? 'Tu 1 entreno' : `Tus ${workouts} entrenos`}, con sus series y notas`,
    routines === undefined
      ? 'Tus rutinas'
      : routines === 1
        ? 'Tu 1 rutina'
        : `Tus ${routines} rutinas`,
    'Accesorios y ajustes de Perfil',
    'Tu email y tu cuenta',
  ];

  return (
    <AuthScreen
      onBack={() => router.back()}
      barTitle="Borrar cuenta"
      topSpace={0}
      footer={
        <KeyboardDock>
          {problem === 'offline' ? (
            <AuthNotice
              text="Sin señal. Para borrar la cuenta hace falta internet; probá cuando vuelva."
              actionLabel="Reintentar"
              onAction={() => void remove()}
            />
          ) : null}
          {problem === 'unauthorized' ? (
            <AuthInlineError text="Tu sesión venció y no pudimos renovarla. Cerrá sesión, volvé a entrar y probá de nuevo." />
          ) : null}
          {problem === 'error' ? (
            <AuthInlineError text="No pudimos borrar la cuenta. No se borró nada; probá de nuevo." />
          ) : null}
          <AuthButton
            title="Borrar mi cuenta"
            variant="danger"
            loading={deleting}
            disabled={!ready || problem === 'offline'}
            onPress={() => void remove()}
          />
        </KeyboardDock>
      }
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {androidLook ? null : (
          <Text variant="displayL" accessibilityRole="header" style={styles.title}>
            Borrar tu cuenta
          </Text>
        )}
        <Text variant="authBody" color="textBody">
          Se borra todo, del servidor y de este teléfono.{' '}
          <Text variant="authBodyBold">No se puede deshacer.</Text>
        </Text>
        <View style={styles.list}>
          {items.map((item) => (
            <View key={item} style={styles.item}>
              <View style={styles.bullet} />
              <Text variant="authBody" color="textBody" style={styles.itemText}>
                {item}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="authNote" color="textBody" style={styles.prompt}>
          {'Para confirmar, escribí '}
          <Text variant="authConfirmWord">{WORD}</Text>
        </Text>
        <Pressable
          accessible={false}
          onPress={() => input.current?.focus()}
          style={[styles.field, focused && styles.focused]}
        >
          <Icon name="lock" size={20} color="textTertiary" strokeWidth={2.2} />
          <TextInput
            ref={input}
            value={typed}
            onChangeText={setTyped}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => void remove()}
            editable={!deleting}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            selectionColor={colors.accent}
            accessibilityLabel="Escribí BORRAR para confirmar"
            style={[inputType.emailInput, styles.input]}
          />
        </Pressable>
      </ScrollView>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  title: { marginBottom: 10 },
  list: {
    marginTop: 14,
    padding: 14,
    gap: space.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.dangerBorder,
  },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  bullet: {
    width: 6,
    height: 6,
    marginTop: 8,
    borderRadius: radii.xs,
    backgroundColor: colors.danger,
  },
  itemText: { flex: 1 },
  prompt: { marginTop: 18, marginBottom: 14 },
  field: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  focused: { borderWidth: stroke.thick, borderColor: colors.accent },
  input: {
    flex: 1,
    height: 56,
    color: colors.textPrimary,
    padding: 0,
    outlineWidth: 0,
    outlineStyle: 'solid',
  },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: { marginTop: 18 },
  doneBody: { marginTop: 18 },
});
