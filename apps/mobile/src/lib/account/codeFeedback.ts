import type { AuthVerifyResult } from '@gym/core';

import { CODE_TTL_MINUTES } from './constants';

/** What the code screen (design/A3) is showing about the last attempt. */
export type CodeProblem =
  | { kind: 'wrong'; attemptsLeft: number | undefined }
  | { kind: 'expired' }
  | { kind: 'tooManyAttempts' }
  | { kind: 'offline' }
  | { kind: 'error' };

/** The answer of /auth/verify that is not a success, as the problem the screen shows. */
export function problemFromVerify(result: Exclude<AuthVerifyResult, { ok: true }>): CodeProblem {
  switch (result.reason) {
    case 'wrong':
      return {
        kind: 'wrong',
        attemptsLeft: 'attemptsLeft' in result ? result.attemptsLeft : undefined,
      };
    case 'expired':
      return { kind: 'expired' };
    case 'tooManyAttempts':
      return { kind: 'tooManyAttempts' };
    case 'offline':
      return { kind: 'offline' };
    case 'error':
      return { kind: 'error' };
  }
}

/** The line under the boxes for a problem (design/S11 §4, A3). */
export function problemText(problem: CodeProblem): string {
  switch (problem.kind) {
    case 'wrong':
      if (problem.attemptsLeft === undefined) return 'Ese código no es.';
      return problem.attemptsLeft === 1
        ? 'Ese código no es. Te queda 1 intento.'
        : `Ese código no es. Te quedan ${problem.attemptsLeft} intentos.`;
    case 'expired':
      return `Este código venció: dura ${CODE_TTL_MINUTES} minutos.`;
    case 'tooManyAttempts':
      return 'Demasiados intentos. Probá de nuevo en 15 minutos.';
    case 'offline':
      return `Sin señal. El código sigue sirviendo ${CODE_TTL_MINUTES} minutos: verificamos cuando vuelva.`;
    case 'error':
      return 'No pudimos verificar el código. Probá de nuevo.';
  }
}

/** Under "Demasiados intentos" (design/A3, "Demasiados intentos"). */
export const TOO_MANY_ATTEMPTS_HINT =
  'Mientras tanto podés entrenar sin cuenta si te queda margen, o cerrar la app: lo que anotaste no se pierde.';

/** "m:ss" of a number of seconds (design/A3: "Reenviar en 0:42", "14:52"). */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
