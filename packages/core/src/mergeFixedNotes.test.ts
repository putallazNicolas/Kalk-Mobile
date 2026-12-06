import { mergeFixedNotes } from './mergeFixedNotes';

describe('mergeFixedNotes', () => {
  it('uses the text as is when the fixed note is empty', () => {
    expect(mergeFixedNotes(undefined, ['Agarre ancho'])).toBe('Agarre ancho');
    expect(mergeFixedNotes('', ['Agarre ancho'])).toBe('Agarre ancho');
    expect(mergeFixedNotes('   ', ['Agarre ancho'])).toBe('Agarre ancho');
  });

  it('appends to an existing note on a new line', () => {
    expect(mergeFixedNotes('Codos pegados', ['Agarre ancho'])).toBe('Codos pegados\nAgarre ancho');
  });

  it('adds the same text from several routines once', () => {
    expect(mergeFixedNotes(undefined, ['Pausa abajo', 'Pausa abajo', ' Pausa abajo '])).toBe(
      'Pausa abajo',
    );
  });

  it('skips a text equal to the whole note or to one of its lines', () => {
    expect(mergeFixedNotes('Codos pegados', ['Codos pegados'])).toBe('Codos pegados');
    expect(mergeFixedNotes('Uno\nDos', ['Dos'])).toBe('Uno\nDos');
    expect(mergeFixedNotes('Uno\nDos', ['Uno\nDos'])).toBe('Uno\nDos');
  });

  it('adds different notes from different routines in the given order', () => {
    expect(mergeFixedNotes('Base', ['Rutina A', 'Rutina B'])).toBe('Base\nRutina A\nRutina B');
    expect(mergeFixedNotes(undefined, ['Rutina A', 'Rutina B'])).toBe('Rutina A\nRutina B');
  });

  it('trims whitespace and ignores blank texts', () => {
    expect(mergeFixedNotes('  Base  ', ['  A  ', '   ', ''])).toBe('Base\nA');
  });

  it('returns undefined when there is nothing', () => {
    expect(mergeFixedNotes(undefined, [])).toBeUndefined();
    expect(mergeFixedNotes('  ', ['  '])).toBeUndefined();
  });
});
