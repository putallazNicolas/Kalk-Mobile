/**
 * Account flow constants (design/S11). One file for the switches and numbers the screens share.
 */

import { SITE_URL } from './config';

/**
 * "Continuar con Apple" (design/A1, A2). Off until the app has its own build and the Apple Developer
 * account: off, A1 and A2 are the "hoy" variant, without Apple. See docs/DECISIONS.md.
 */
export const appleSignIn = false;

/** Workouts that can be started without an account (design/A7). Only the copy uses it for now. */
export const GUEST_ALLOWANCE = 3;

/** Where "Leer la política completa" goes (design/A9). */
export const PRIVACY_URL = `${SITE_URL}/privacidad`;

/** Seconds between two code requests (ResendTimer, design/A3). */
export const RESEND_SECONDS = 60;
/** Wait after "Demasiados intentos" (design/A3): the server locks the code for 15 minutes. */
export const LOCKED_SECONDS = 15 * 60;
/** How long a code lives, for the texts (docs/V2-PLAN.md §3). */
export const CODE_TTL_MINUTES = 10;

/**
 * Exportar e importar datos en Perfil (el respaldo en archivo de la V1). Se quedan durante la beta
 * por decisión del dueño, aunque el diseño S11 los saca; **se apaga (`false`) al terminar la beta**,
 * cuando el respaldo en la cuenta ya es lo normal. Nunca aparecen en Cuenta (A6).
 */
export const MOSTRAR_RESPALDO_ARCHIVO = true;
