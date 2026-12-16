import { usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { useCoach } from '../../lib/coach/CoachProvider';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { weekStartIso } from '../../lib/coach/students';
import { useInvites } from '../../lib/coach/useInvites';
import { useOnCountersChanged } from '../../lib/panel/countersBus';
import { sidebarCompact } from '../../lib/panel/mode';
import { useOnline } from '../../lib/panel/online';
import { avatarInitials, displayLabel } from '../../lib/panel/profileName';
import { useSessionEmail } from '../../lib/panel/sessionEmail';
import { useSessionExpired } from '../../lib/panel/sessionExpired';
import { useSyncEngine, useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';
import { KalkWordmark } from '../brand/KalkWordmark';
import { Icon, type IconName } from '../icons';
import { Text } from '../Text';

import { OfflineBanner } from './OfflineBanner';
import { PanelLogin } from './PanelLogin';
import { PanelStudentNotice } from './PanelPhoneNotice';
import { SessionExpiredDialog } from './SessionExpiredDialog';

/** The sections of the panel (design/S13 §3) and where each one lives. */
export const PANEL_SECTIONS = [
  { key: 'alumnos', label: 'Alumnos', href: '/alumnos', icon: 'students' },
  { key: 'programas', label: 'Programas', href: '/programas', icon: 'routines' },
  { key: 'invitaciones', label: 'Invitaciones', href: '/invitaciones', icon: 'link' },
] as const satisfies readonly { key: string; label: string; href: string; icon: IconName }[];

type SectionKey = (typeof PANEL_SECTIONS)[number]['key'];

/** Which section a path belongs to; null for a path the panel does not have. */
export function sectionOf(pathname: string): SectionKey | null {
  return (
    PANEL_SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`))?.key ??
    null
  );
}

/**
 * WebShell (design/S13 §3): fixed sidebar (248, icons only at 72 between 1024 and 1279) plus the
 * content. Without a session it is the login (W1). The routes are placeholders for the next PRs.
 */
export function WebShell({ children }: { children: ReactNode }) {
  const snapshot = useSyncSnapshot();
  const { hasAccount } = snapshot;
  const { coachMode } = useCoach();
  const engine = useSyncEngine();
  const online = useOnline();
  const expired = useSessionExpired();
  const pathname = usePathname();
  const router = useRouter();
  const section = sectionOf(pathname);
  // The panel is not the phone app: anything else goes to the student list.
  useEffect(() => {
    if (section === null) router.replace('/alumnos');
  }, [section, router]);
  // The navigator (children) stays mounted behind the login, so the route is kept while signing in.
  if (!hasAccount) {
    return (
      <View style={styles.shell}>
        <PanelLogin />
        <View style={styles.hidden}>{children}</View>
      </View>
    );
  }
  // A student (the coach side is off for this account): their Kalk is the phone one (W-1a). While the
  // first download runs the setting may not have arrived yet, so nothing is decided until it ends.
  if (!coachMode) {
    return (
      <View style={styles.shell}>
        {snapshot.bootstrap ? null : <PanelStudentNotice />}
        <View style={styles.hidden}>{children}</View>
      </View>
    );
  }
  return (
    <View style={styles.shell}>
      {online ? null : <OfflineBanner onRetry={() => void engine.syncNow()} />}
      <View style={styles.body}>
        <Sidebar active={section ?? 'alumnos'} />
        <View style={styles.content}>{children}</View>
      </View>
      {expired ? <SessionExpiredDialog /> : null}
    </View>
  );
}

function Sidebar({ active }: { active: SectionKey }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = sidebarCompact(width);
  const { client } = useCoach();
  const snapshot = useSyncSnapshot();
  const repos = useRepositories();
  const weekStart = useMemo(() => weekStartIso(new Date()), []);
  const students = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const profile = useCoachLoad('profile', () => client.getProfile());
  const invites = useInvites();
  const reloadStudents = students.reload;
  const reloadInvites = invites.reload;
  const routines = useAsync(() => repos.routines.list(), [repos]);
  const reloadRoutines = routines.reload;
  useOnCountersChanged(
    useCallback(() => {
      reloadStudents();
      reloadInvites();
      reloadRoutines();
    }, [reloadStudents, reloadInvites, reloadRoutines]),
  );

  const counts: Record<SectionKey, number | null> = {
    alumnos: students.view?.data.students.length ?? null,
    programas: routines.data?.filter((r) => !r.readOnly).length ?? null,
    invitaciones: invites.invites?.filter((i) => i.status === 'pending').length ?? null,
  };
  const name = profile.view?.data.displayName ?? '';
  const email = useSessionEmail();
  const offline = snapshot.status === 'sinSeñal';

  return (
    <View style={[styles.side, compact && styles.sideCompact]} accessibilityRole="navigation">
      <View style={[styles.brand, compact && styles.brandCompact]}>
        <KalkWordmark height={compact ? 16 : 22} />
        {compact ? null : (
          <Text variant="panelTag" color="accent" style={styles.tag}>
            PROFES
          </Text>
        )}
      </View>
      {PANEL_SECTIONS.map((s) => {
        const on = s.key === active;
        const count = counts[s.key];
        return (
          <Pressable
            key={s.key}
            accessibilityRole="link"
            accessibilityLabel={compact ? s.label : undefined}
            accessibilityState={{ selected: on }}
            onPress={() => router.navigate(s.href)}
            style={[styles.item, compact && styles.itemCompact, on && styles.itemOn]}
          >
            {on ? <View style={[styles.bar, compact && styles.barCompact]} /> : null}
            <Icon name={s.icon} size={20} color={on ? 'textPrimary' : 'textSecondary'} />
            {compact ? null : (
              <>
                <Text
                  variant={on ? 'authRowTitle' : 'authRowTitleSemi'}
                  color={on ? 'textPrimary' : 'textSecondary'}
                  style={styles.flex}
                >
                  {s.label}
                </Text>
                {count === null ? null : (
                  <Text variant="panelCount" color="textTertiary">
                    {String(count)}
                  </Text>
                )}
              </>
            )}
          </Pressable>
        );
      })}
      <View style={styles.flex} />
      <View style={[styles.who, compact && styles.whoCompact]}>
        <View style={styles.avatar}>
          <Text variant="authRowTitle">{avatarInitials(name, email)}</Text>
        </View>
        {compact ? null : (
          <View style={styles.flex}>
            <Text variant="panelUser" numberOfLines={1}>
              {displayLabel(name, email)}
            </Text>
            <View style={styles.status}>
              <View style={[styles.dot, offline && styles.dotOffline]} />
              <Text variant="hintCompact" color={offline ? 'record' : 'success'}>
                {offline ? 'Sin conexión' : 'Conectado'}
              </Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, flexDirection: 'row' },
  content: { flex: 1, minWidth: 0 },
  hidden: { display: 'none' },
  flex: { flex: 1, minWidth: 0 },
  side: {
    width: 248,
    paddingVertical: 22,
    paddingHorizontal: space.lg,
    gap: 6,
    borderRightWidth: 1,
    borderRightColor: colors.divider,
  },
  sideCompact: { width: 72, paddingHorizontal: space.md, alignItems: 'stretch' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 4, marginBottom: 26 },
  brandCompact: { marginLeft: 0, justifyContent: 'center' },
  tag: { marginTop: 4 },
  item: {
    height: 44,
    paddingHorizontal: space.md,
    borderRadius: radii.lg - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  itemCompact: { justifyContent: 'center', paddingHorizontal: 0 },
  itemOn: { backgroundColor: colors.surfaceRaised },
  // 3 × 24 orange bar on the left edge of the sidebar (outside the item by its padding).
  bar: {
    position: 'absolute',
    left: -space.lg,
    top: 10,
    width: 3,
    height: 24,
    borderRadius: radii.xs,
    backgroundColor: colors.accent,
  },
  barCompact: { left: -space.md },
  who: {
    padding: space.md,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  whoCompact: { padding: space.sm, justifyContent: 'center' },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: radii.pill, backgroundColor: colors.success },
  dotOffline: { backgroundColor: colors.record },
});
