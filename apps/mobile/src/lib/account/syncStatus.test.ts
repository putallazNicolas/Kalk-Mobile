import { describe, expect, it } from '@jest/globals';

import { formatLastBackup, indicatorState, sheetCopy, syncSummary } from './syncStatus';

const base = { hasAccount: true, pending: 3 } as const;

describe('indicatorState (A5)', () => {
  it('shows for pendiente, sinSeñal and error', () => {
    expect(indicatorState({ ...base, status: 'pendiente' })).toEqual({
      kind: 'pendiente',
      count: 3,
    });
    expect(indicatorState({ ...base, status: 'sinSeñal' })).toEqual({ kind: 'sinSeñal', count: 3 });
    expect(indicatorState({ ...base, status: 'error' })).toEqual({ kind: 'error', count: 3 });
  });
  it('shows nothing when everything is uploaded', () => {
    expect(indicatorState({ ...base, status: 'todoSubido', pending: 0 })).toBeNull();
  });
  it('never shows during a workout', () => {
    for (const status of ['pendiente', 'sinSeñal', 'error'] as const) {
      expect(indicatorState({ ...base, status }, true)).toBeNull();
    }
  });
  it('shows nothing without an account', () => {
    expect(indicatorState({ hasAccount: false, pending: 2, status: 'sinSeñal' })).toBeNull();
  });
});

describe('syncSummary (A6)', () => {
  const now = new Date(2026, 11, 9, 15, 0);
  it('all uploaded with the last backup', () => {
    const iso = new Date(2026, 11, 9, 13, 42).toISOString();
    expect(syncSummary({ status: 'todoSubido', pending: 0, lastBackupAt: iso }, now)).toEqual({
      title: 'Todo subido',
      detail: 'Último respaldo: hoy, 13:42',
      tone: 'ok',
    });
  });
  it('no signal, with singular and 999', () => {
    expect(syncSummary({ status: 'sinSeñal', pending: 3 }, now).title).toBe('3 cambios sin subir');
    expect(syncSummary({ status: 'sinSeñal', pending: 1 }, now).title).toBe('1 cambio sin subir');
    expect(syncSummary({ status: 'sinSeñal', pending: 999 }, now).title).toBe(
      '999 cambios sin subir',
    );
  });
  it('error', () => {
    expect(syncSummary({ status: 'error', pending: 3 }, now)).toMatchObject({
      title: 'No pudimos subir 3 cambios',
      tone: 'error',
    });
    expect(syncSummary({ status: 'error', pending: 0 }, now).title).toBe('No pudimos sincronizar');
  });
});

describe('formatLastBackup', () => {
  const now = new Date(2026, 11, 9, 15, 0);
  it('says hoy, ayer or the date', () => {
    expect(formatLastBackup(new Date(2026, 11, 9, 11, 20).toISOString(), now)).toBe('hoy, 11:20');
    expect(formatLastBackup(new Date(2026, 11, 8, 23, 5).toISOString(), now)).toBe('ayer, 23:05');
    expect(formatLastBackup(new Date(2026, 9, 12, 8, 0).toISOString(), now)).toBe('12 oct, 08:00');
  });
});

describe('sheetCopy', () => {
  it('error matches the artboard', () => {
    expect(sheetCopy({ status: 'error', pending: 3 })).toMatchObject({
      title: 'No pudimos subir 3 cambios',
      action: 'Reintentar ahora',
    });
  });
});
