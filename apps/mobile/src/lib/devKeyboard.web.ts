/**
 * Web preview only: `?kb=291` simulates an open iOS keyboard of that height (the browser has none),
 * to compare screens with the keyboard up (CLAUDE.md, "Verificación contra el diseño"). Not
 * shipped in native: `devKeyboard.ts` exports `null`.
 */
function read(): number | null {
  if (typeof window === 'undefined') return null;
  const n = Number(new URLSearchParams(window.location.search).get('kb'));
  return Number.isFinite(n) && n > 0 ? n : null;
}
export const DEV_KEYBOARD_HEIGHT: number | null = read();
