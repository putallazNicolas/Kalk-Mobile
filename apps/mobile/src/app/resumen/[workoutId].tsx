import {
  formatDurationLabel,
  type PersonalRecord,
  type PlanChangeDecision,
  type PlanChanges,
  type WeightUnit,
  type WorkoutDetail,
  type WorkoutSummary,
} from '@gym/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';

import {
  AccessoryMark,
  Button,
  EditableTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  Text,
  TextField,
} from '../../components';
import { StudentComments } from '../../components/coach/StudentComments';
import { AuthNotice } from '../../components/account/AuthNotice';
import { GuestSavedBox } from '../../components/account/GuestSavedBox';
import { GroupBadge } from '../../components/GroupBadge';
import { ResultNote } from '../../components/ResultNote';
import { PlanChangesCard } from '../../components/summary/PlanChangesCard';
import { RecordLights } from '../../components/summary/RecordLights';
import { useRepositories, useServices } from '../../data/DataProvider';
import { useAccessoryNames } from '../../data/useAccessoryNames';
import { useAsync } from '../../data/useAsync';
import { useSettings } from '../../data/useSettings';
import { deleteFinishedWorkout } from '../../lib/deleteWorkout';
import { attempt } from '../../lib/errors';
import {
  formatDate,
  formatClock,
  formatNumber,
  formatTime,
  formatWeight,
  kgToUnit,
} from '../../lib/format';
import { formatSet } from '../../lib/formatSet';
import { PREVIEW_CLOUD, PREVIEW_CLOUD_STATE } from '../../lib/account/previewParams';
import { guestRemaining, marginNotice } from '../../lib/sync/margin';
import { useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { useIsOnline } from '../../lib/sync/useIsOnline';
import {
  ERROR_WORKOUT_TEXT,
  NOT_FOUND_WORKOUT_TEXT,
  OFFLINE_WORKOUT_TEXT,
  useWorkoutDownload,
} from '../../lib/sync/useWorkoutDownload';
import { formatTimeSet } from '../../lib/timeFormat';
import { colors, motion, radii, space, stroke } from '../../theme';

const STAT_STAGGER_MS = 60;
const ROW_FIRST_DELAY_MS = 900;
const ROW_STAGGER_MS = 120;
const RISE_MS = 360;
const COUNT_MS = 300;

function useEnter(kind: 'stat' | 'rise', index: number) {
  const reduced = useReducedMotion();
  if (reduced) return FadeIn.duration(motion.reduced);
  if (kind === 'stat')
    return FadeInDown.duration(COUNT_MS)
      .delay(index * STAT_STAGGER_MS)
      .easing(motion.easeOut);
  return FadeInDown.duration(RISE_MS)
    .delay(ROW_FIRST_DELAY_MS + index * ROW_STAGGER_MS)
    .easing(motion.easeOut);
}

function Stat({
  label,
  index,
  children,
}: {
  label: string;
  index: number;
  children: React.ReactNode;
}) {
  return (
    <Animated.View entering={useEnter('stat', index)} style={styles.stat}>
      <Text variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
      {children}
    </Animated.View>
  );
}

/** "1:07:42" -> "1:07" + a quieter ":42". */
function DurationValue({ seconds }: { seconds: number }) {
  const text = formatClock(seconds);
  const cut = text.lastIndexOf(':');
  return (
    <Text variant="numXL" numberOfLines={1} adjustsFontSizeToFit>
      {text.slice(0, cut)}
      <Text variant="numXL" color="textTertiary">
        {text.slice(cut)}
      </Text>
    </Text>
  );
}

interface PrRow {
  exerciseId: string;
  exerciseName: string;
  record: PersonalRecord;
  bestSet?: { weightKg: number; reps: number };
  /** AC-4b: the accessories of a combination record ("el mejor con straps"); [] otherwise. */
  accessories: string[];
}

type SummaryData = WorkoutSummary & {
  /** Heaviest completed set per exercise (ties: more reps), for weight records. */
  heaviest: Map<string, { weightKg: number; reps: number }>;
  /** What the workout changed in its routine day (the "Actualizar <día>" card). */
  plan: PlanChanges;
  /** The workout with its sets (and their accessoryIds), for the per-set detail (design/AC3). */
  detail: WorkoutDetail | null;
};

function heaviestSets(detail: WorkoutDetail | null): SummaryData['heaviest'] {
  const out: SummaryData['heaviest'] = new Map();
  for (const e of detail?.exercises ?? []) {
    for (const s of e.sets) {
      if (!s.completed || s.weightKg === undefined || s.reps === undefined || s.reps < 1) continue;
      const cur = out.get(e.exerciseId);
      if (!cur || s.weightKg > cur.weightKg || (s.weightKg === cur.weightKg && s.reps > cur.reps))
        out.set(e.exerciseId, { weightKg: s.weightKg, reps: s.reps });
    }
  }
  return out;
}

/** Absolute records first, then e1RM over weight (a combination record only when alone). */
function prRank(pr: PersonalRecord): number {
  return (pr.accessoryIds === undefined ? 0 : 2) + (pr.type === 'weight' ? 1 : 0);
}

/**
 * One row per exercise: the e1RM record when there is one, else the weight record. Records by
 * combination of accessories (AC-4b) count like the absolute ones, unless accessories are off.
 */
function prRows(
  summary: SummaryData,
  accessoriesOn: boolean,
  namesOf: (ids: readonly string[] | undefined) => string[],
): PrRow[] {
  const byExercise = new Map<string, PersonalRecord>();
  for (const pr of summary.personalRecords) {
    if (pr.accessoryIds !== undefined && !accessoriesOn) continue;
    const current = byExercise.get(pr.exerciseId);
    if (!current || prRank(pr) < prRank(current)) byExercise.set(pr.exerciseId, pr);
  }
  return [...byExercise.values()].map((record) => ({
    exerciseId: record.exerciseId,
    exerciseName: record.exerciseName,
    record,
    accessories: namesOf(record.accessoryIds),
    // A weight record shows the set that set it; an e1RM record, the best set by e1RM.
    bestSet:
      record.type === 'weight'
        ? summary.heaviest.get(record.exerciseId)
        : summary.exercises.find((e) => e.exerciseId === record.exerciseId)?.bestSet,
  }));
}

function PrRowView({ row, index, unit }: { row: PrRow; index: number; unit: WeightUnit }) {
  const { record, bestSet } = row;
  const delta = record.previousKg !== undefined ? record.valueKg - record.previousKg : undefined;
  return (
    <Animated.View entering={useEnter('rise', index)} style={styles.prRow}>
      <View style={styles.flex}>
        <Text variant="bodyMSemi" numberOfLines={2}>
          {row.exerciseName}
        </Text>
        <AccessoryMark names={row.accessories} />
        <View style={styles.inlineRow}>
          <Text variant="caption">{record.type === 'e1rm' ? 'e1RM' : 'Peso'}</Text>
          <Text variant="numS" color="textPrimary">
            {formatWeight(record.valueKg, unit)}
          </Text>
          {record.previousKg !== undefined ? (
            <Text variant="caption">
              {`· antes ${formatNumber(kgToUnit(record.previousKg, unit))}`}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.prValues}>
        {bestSet ? <Text variant="numD">{formatSet(bestSet, unit)}</Text> : null}
        {delta !== undefined && delta > 0 ? (
          <View style={styles.deltaTag}>
            <Text variant="badge" color="onAccent">
              +{formatWeight(delta, unit)}
            </Text>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** "Plancha · Tiempo 0:52 · antes 0:50" (with load: "10 kg · 0:40"); +m:ss over the previous best. */
function TimeRecordRow({ row, index, unit }: { row: PrRow; index: number; unit: WeightUnit }) {
  const { record } = row;
  const best = { durationSeconds: record.durationSeconds ?? 0, weightKg: record.valueKg };
  const gain = record.durationSeconds! - (record.previousTime?.durationSeconds ?? 0);
  return (
    <Animated.View entering={useEnter('rise', index)} style={styles.prRow}>
      <View style={styles.flex}>
        <Text variant="bodyMSemi" numberOfLines={2}>
          {row.exerciseName}
        </Text>
        <AccessoryMark names={row.accessories} />
        <View style={styles.inlineRow}>
          <Text variant="caption">Tiempo</Text>
          <Text variant="numS" color="textPrimary">
            {formatTimeSet(best, unit)}
          </Text>
          {record.previousTime ? (
            <Text variant="caption">{`· antes ${formatTimeSet(record.previousTime, unit)}`}</Text>
          ) : null}
        </View>
      </View>
      {record.previousTime && gain > 0 ? (
        <View style={styles.deltaTag}>
          <Text variant="badge" color="onAccent">
            +{formatDurationLabel(gain)}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Detail of the workout (design/AC3, phone 2): every completed set with its accessories at the
 * right, so a forgotten strap shows. Only for workouts that tracked accessories, with them on.
 */
function SetsWithAccessories({
  detail,
  exerciseNames,
  prSets,
  namesOf,
  show,
  unit,
}: {
  detail: WorkoutDetail | null;
  /** By workoutExerciseId. */
  exerciseNames: Map<string, string>;
  /** The set behind each exercise's new record, by exerciseId: its first match gets the PR tag. */
  prSets: Map<string, { weightKg: number; reps: number }>;
  namesOf: (ids: readonly string[] | undefined) => string[];
  show: boolean;
  unit: WeightUnit;
}) {
  if (!detail) return null;
  const exercises = detail.exercises
    .map((e) => ({ e, sets: e.sets.filter((s) => s.completed) }))
    .filter((x) => x.sets.length > 0);
  const hasAccessories =
    show && exercises.some((x) => x.sets.some((s) => (s.accessoryIds?.length ?? 0) > 0));
  const hasNotes = exercises.some((x) => (x.e.note?.trim() ?? '') !== '');
  if (!hasAccessories && !hasNotes) return null;
  return (
    <View
      style={styles.best}
      accessibilityLabel={hasAccessories ? 'Series con accesorios' : 'Series'}
    >
      <Text variant="label" style={styles.sectionLabel}>
        Series
      </Text>
      {exercises.map(({ e, sets }) => {
        const pr = prSets.get(e.exerciseId);
        const prSetId = pr
          ? sets.find((s) => s.weightKg === pr.weightKg && s.reps === pr.reps)?.id
          : undefined;
        return (
          <View key={e.id} style={styles.setsCard}>
            <Text variant="rowName" numberOfLines={2} style={styles.setsTitle}>
              {exerciseNames.get(e.id) ?? 'Ejercicio'}
            </Text>
            {sets.map((s, i) => (
              <View key={s.id} style={styles.setRow}>
                <Text variant="numS" color="textTertiary" style={styles.setIndex}>
                  {i + 1}
                </Text>
                <View style={[styles.flex, styles.nameCell]}>
                  <Text variant="numMd" numberOfLines={1}>
                    {s.durationSeconds !== undefined
                      ? formatTimeSet(
                          { durationSeconds: s.durationSeconds, weightKg: s.weightKg ?? 0 },
                          unit,
                        )
                      : formatSet({ weightKg: s.weightKg, reps: s.reps ?? 0 }, unit)}
                  </Text>
                  {s.id === prSetId ? <PrTag /> : null}
                </View>
                <View style={styles.setMarks}>
                  <AccessoryMark names={show ? namesOf(s.accessoryIds) : []} />
                </View>
              </View>
            ))}
            <ResultNote note={e.note} name={exerciseNames.get(e.id) ?? 'Ejercicio'} variant="box" />
          </View>
        );
      })}
    </View>
  );
}

function PrTag() {
  return (
    <View style={styles.prTag} accessibilityLabel="Récord personal">
      <Text variant="badge" color="onAccent">
        PR
      </Text>
    </View>
  );
}

export default function SummaryScreen() {
  const { workoutId, fresh } = useLocalSearchParams<{ workoutId: string; fresh?: string }>();
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const settings = useSettings();
  const accessories = useAccessoryNames();
  const sync = useSyncSnapshot();
  const { data, loading, error, reload } = useAsync(async (): Promise<SummaryData> => {
    const [summary, detail, plan] = await Promise.all([
      services.getWorkoutSummary(workoutId),
      repos.workouts.getById(workoutId),
      // A workout that is only in the account has no plan to compare (and no rows).
      services.getPlanChanges(workoutId).catch((): PlanChanges => ({ status: 'none', items: [] })),
    ]);
    return { ...summary, heaviest: heaviestSets(detail), plan, detail };
  }, [workoutId]);
  // Opening an old workout that is only in the account (the cloud in the history and in Progreso):
  // with signal it comes down complete; without, the digest view and a notice.
  const online = useIsOnline();
  const onlyInAccount =
    data?.workout.onlyInAccount === true || (PREVIEW_CLOUD && data !== undefined);
  const realDownload = useWorkoutDownload(workoutId, onlyInAccount, online, reload);
  const download = PREVIEW_CLOUD_STATE
    ? { ...realDownload, state: PREVIEW_CLOUD_STATE }
    : realDownload;
  const locked = onlyInAccount && download.state !== 'ready';
  const [notes, setNotes] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [planDecision, setPlanDecision] = useState<PlanChangeDecision | undefined>(undefined);
  const [deciding, setDeciding] = useState(false);

  if ((loading && !data) || download.state === 'downloading')
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        <LoadingState
          message={download.state === 'downloading' ? 'Bajando el entreno…' : undefined}
        />
      </ScreenContainer>
    );
  if (error || !data)
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        {error ? (
          <ErrorState message="No pudimos cargar el resumen." onRetry={reload} />
        ) : (
          <EmptyState title="Resumen no encontrado" />
        )}
        <Button title="Volver a Hoy" variant="secondary" onPress={() => router.dismissAll()} />
      </ScreenContainer>
    );

  const unit = settings.unit;
  const noteValue = notes ?? data.workout.notes ?? '';
  const rows = prRows(data, accessories.enabled, accessories.namesOf);
  const prIds = new Set(rows.map((r) => r.exerciseId));
  const groupById = new Map((data.groups ?? []).map((g) => [g.groupId, g]));
  const started = new Date(data.workout.startedAt);
  const dateText = formatDate(started);
  const timeRange = data.workout.finishedAt
    ? `${formatTime(started)} – ${formatTime(data.workout.finishedAt)}`
    : formatTime(started);

  async function saveAndExit() {
    setSaving(true);
    const trimmed = noteValue.trim();
    const ok = await attempt(() =>
      repos.workouts.update(workoutId, { notes: trimmed ? trimmed : null }),
    );
    setSaving(false);
    if (ok) router.dismissAll();
  }

  /** "Actualizar <día>" writes the changes into the routine; "Dejar la rutina como está" only remembers the answer. */
  async function decidePlan(decision: PlanChangeDecision) {
    setDeciding(true);
    const done = await attempt(async () => {
      if (decision === 'applied') await services.applyPlanChanges(workoutId);
      else await services.keepPlan(workoutId);
      return true;
    });
    setDeciding(false);
    if (done) setPlanDecision(decision);
  }

  /** Saves the new name of a free workout; EditableTitle keeps it on screen until the reload lands. */
  async function rename(name: string): Promise<boolean> {
    const saved = await attempt(() => repos.workouts.update(workoutId, { name }));
    if (!saved) return false;
    reload();
    return true;
  }

  /** Confirms (with what happens to the records), deletes and goes back to Hoy, where the undo toast shows. */
  async function removeWorkout() {
    const deleted = await deleteFinishedWorkout({ repos, services, unit }, workoutId);
    if (deleted) router.dismissAll();
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <Text variant="label" color="success">
            {data.workout.kind === 'free'
              ? 'Entrenamiento terminado · Libre'
              : 'Entrenamiento terminado'}
          </Text>
          {data.workout.kind === 'free' ? (
            // The automatic name ("Libre · Piernas") can be changed (design/F1 2E, S6 §1 decision 2).
            <EditableTitle
              label="Nombre del entreno"
              value={data.workout.name}
              onCommit={rename}
              placeholder="Nombre del entreno"
              idleHelper="Nombre automático según los grupos que entrenaste. Tocalo para cambiarlo."
            />
          ) : (
            <Text variant="displayXL" accessibilityRole="header">
              {data.workout.name}
            </Text>
          )}
          <Text variant="bodyS" color="textSecondary">
            {dateText.charAt(0).toUpperCase() + dateText.slice(1)} · {timeRange}
          </Text>
        </View>

        <StudentComments
          workoutId={workoutId}
          routineId={data.workout.routineId}
          finishedAt={data.workout.finishedAt}
        />

        {download.state === 'offline' ? <AuthNotice text={OFFLINE_WORKOUT_TEXT} /> : null}
        {download.state === 'notFound' ? <AuthNotice text={NOT_FOUND_WORKOUT_TEXT} /> : null}
        {download.state === 'error' ? (
          <AuthNotice
            text={ERROR_WORKOUT_TEXT}
            actionLabel="Reintentar"
            onAction={download.retry}
          />
        ) : null}

        <View style={styles.grid}>
          <Stat label="Duración" index={0}>
            <DurationValue seconds={data.durationSeconds} />
          </Stat>
          <Stat label="Series" index={1}>
            <Text variant="numXL" numberOfLines={1} adjustsFontSizeToFit>
              {data.completedSets}
              <Text variant="numXL" color="textTertiary">
                /{data.totalSets}
              </Text>
            </Text>
          </Stat>
          <Stat label="Volumen" index={2}>
            <Text variant="numXL" numberOfLines={1} adjustsFontSizeToFit>
              {formatNumber(kgToUnit(data.volumeKg, unit), 0)}
              <Text variant="numS" color="textTertiary">
                {' '}
                {unit}
              </Text>
            </Text>
          </Stat>
          <Stat label="Ejercicios" index={3}>
            <Text variant="numXL">{data.exerciseCount}</Text>
          </Stat>
          {data.timedSecondsTotal > 0 ? (
            <Stat label="En series por tiempo" index={4}>
              <Text variant="numXL">{formatDurationLabel(data.timedSecondsTotal)}</Text>
            </Stat>
          ) : null}
        </View>

        {fresh === '1' && marginNotice(sync) ? (
          <GuestSavedBox
            remaining={guestRemaining(sync)}
            onCreateAccount={() => router.push('/cuenta/bienvenida')}
          />
        ) : null}

        {rows.length > 0 ? (
          <View style={styles.records} accessibilityLabel="Récords nuevos">
            <LinearGradient
              colors={[colors.recordMuted, colors.surface]}
              locations={[0, 0.7]}
              style={styles.recordsFill}
            />
            <View style={styles.recordsHead}>
              <View>
                <Text variant="label" color="record">
                  Tres luces blancas
                </Text>
                <Text variant="displayL">
                  {rows.length} {rows.length === 1 ? 'PR nuevo' : 'PRs nuevos'}
                </Text>
              </View>
              <RecordLights />
            </View>
            <View style={styles.prList}>
              {rows.map((row, i) =>
                row.record.type === 'time' ? (
                  <TimeRecordRow key={row.exerciseId} row={row} index={i} unit={unit} />
                ) : (
                  <PrRowView key={row.exerciseId} row={row} index={i} unit={unit} />
                ),
              )}
            </View>
          </View>
        ) : null}

        {locked ? null : (
          <PlanChangesCard
            changes={data.plan}
            decision={planDecision}
            busy={deciding}
            onApply={() => void decidePlan('applied')}
            onKeep={() => void decidePlan('kept')}
          />
        )}

        <View style={styles.best}>
          <Text variant="label" style={styles.sectionLabel}>
            Mejor serie por ejercicio
          </Text>
          <View style={styles.tableHead}>
            <Text variant="label" color="textTertiary" style={styles.flex}>
              Ejercicio
            </Text>
            <Text variant="label" color="textTertiary" style={styles.colSet}>
              Serie
            </Text>
            <Text variant="label" color="textTertiary" style={styles.colE1rm}>
              e1RM
            </Text>
          </View>
          <View style={styles.table}>
            {data.exercises.map((e, i) => {
              const group = e.groupId ? groupById.get(e.groupId) : undefined;
              const first =
                group !== undefined && group.workoutExerciseIds[0] === e.workoutExerciseId;
              const last = i === data.exercises.length - 1;
              return (
                <View key={e.workoutExerciseId} style={!last && styles.tableRowBorder}>
                  {first ? (
                    <View style={styles.groupHead}>
                      <Text variant="label" color="accent" numberOfLines={1}>
                        {`${group.kind === 'circuit' ? 'CIRCUITO' : 'SUPERSERIE'} ${group.letter} · ${group.roundsDone} ${group.roundsDone === 1 ? 'VUELTA' : 'VUELTAS'}`}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.tableRow}>
                    <View style={[styles.flex, styles.nameColumn]}>
                      <View style={styles.nameCell}>
                        {group && e.groupLabel ? <GroupBadge label={e.groupLabel} /> : null}
                        <Text
                          variant="bodyM"
                          color={e.skipped ? 'textSecondary' : 'textPrimary'}
                          numberOfLines={2}
                          style={styles.shrink}
                        >
                          {e.exerciseName}
                        </Text>
                        {prIds.has(e.exerciseId) ? <PrTag /> : null}
                      </View>
                      <AccessoryMark names={accessories.namesOf(e.bestSetAccessoryIds)} />
                    </View>
                    <Text
                      variant="numMd"
                      style={styles.colSet}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {e.bestTimeSet
                        ? formatTimeSet(e.bestTimeSet, unit)
                        : e.bestSet
                          ? formatSet(e.bestSet, unit)
                          : e.skipped
                            ? 'Saltado'
                            : '—'}
                    </Text>
                    <Text variant="numMd" color="textSecondary" style={styles.colE1rm}>
                      {e.bestSet ? formatNumber(kgToUnit(e.bestSet.e1rmKg, unit), 0) : '—'}
                    </Text>
                  </View>
                  {e.note ? (
                    <View style={styles.tableNote}>
                      <ResultNote note={e.note} name={e.exerciseName} variant="inline" />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        <SetsWithAccessories
          detail={data.detail}
          exerciseNames={new Map(data.exercises.map((e) => [e.workoutExerciseId, e.exerciseName]))}
          prSets={
            new Map(rows.flatMap((r) => (r.bestSet ? [[r.exerciseId, r.bestSet] as const] : [])))
          }
          namesOf={accessories.namesOf}
          show={accessories.enabled && data.workout.accessoriesTracked === true}
          unit={unit}
        />

        {locked ? (
          data.workout.notes ? (
            <View style={styles.best}>
              <Text variant="label" style={styles.sectionLabel}>
                Notas
              </Text>
              <Text variant="bodyS">{data.workout.notes}</Text>
            </View>
          ) : null
        ) : (
          <View style={styles.notes}>
            <TextField
              label="Notas"
              value={noteValue}
              onChangeText={setNotes}
              placeholder="¿Cómo te sentiste? Técnica, molestias, sueño…"
              multiline
              style={styles.notesInput}
            />
          </View>
        )}
        {locked ? (
          <Button title="Volver" size="lg" variant="secondary" onPress={() => router.back()} />
        ) : (
          <>
            <Button title="Guardar y volver" size="lg" loading={saving} onPress={saveAndExit} />
            <Button
              title="Eliminar entrenamiento"
              variant="dangerGhost"
              icon="trash"
              onPress={removeWorkout}
            />
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md + 2, paddingVertical: space.lg, paddingBottom: space.xxl },
  flex: { flex: 1 },
  inlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: space.xs + 1,
  },
  shrink: { flexShrink: 1 },
  head: { gap: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    width: '48.5%',
    flexGrow: 1,
    gap: space.xs,
    paddingVertical: space.md,
    paddingHorizontal: space.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  records: {
    paddingTop: space.lg + 2,
    paddingHorizontal: space.lg,
    paddingBottom: space.md + 2,
    borderRadius: radii.xl + 2,
    borderWidth: stroke.hairline,
    borderColor: colors.recordBorder,
    overflow: 'hidden',
  },
  recordsFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  recordsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  prList: { marginTop: space.md + 2, gap: space.sm },
  prRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md + 2,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  prValues: { alignItems: 'flex-end', gap: 6 },
  deltaTag: {
    paddingHorizontal: space.xs + 3,
    borderRadius: space.xs + 1,
    backgroundColor: colors.record,
  },
  prTag: {
    paddingHorizontal: space.xs + 1,
    borderRadius: radii.xs * 2,
    backgroundColor: colors.record,
  },
  best: { gap: space.xs + 2 },
  sectionLabel: { paddingTop: space.xs + 2, paddingBottom: 2 },
  tableHead: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md + 2 },
  table: { borderRadius: radii.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  tableRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md + 2,
  },
  tableNote: { paddingHorizontal: space.md + 2, paddingBottom: space.md - 2, marginTop: -space.xs },
  groupHead: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs },
  tableRowBorder: { borderBottomWidth: stroke.hairline, borderBottomColor: colors.divider },
  nameColumn: { gap: 3, paddingVertical: space.xs + 2 },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  setsCard: {
    paddingTop: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: 2,
  },
  setsTitle: { paddingHorizontal: space.xs, paddingBottom: space.xs },
  setRow: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md - 2,
    paddingHorizontal: space.xs,
  },
  setIndex: { width: 24 },
  setMarks: { alignItems: 'flex-end' },
  colSet: { width: 112, textAlign: 'right' },
  colE1rm: { width: 64, textAlign: 'right' },
  notes: { paddingTop: space.xs },
  notesInput: {
    minHeight: 96,
    textAlignVertical: 'top',
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
});
