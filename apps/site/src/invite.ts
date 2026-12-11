// /i/<code>: the page behind an invite link (docs/V3-PLAN.md "Página /i/"). Shows the code to type in the
// app; asks the APIs only whether it is still valid, so the page never knows or says who invites.
import { CSS as HOME_STYLES, FONTS_URL, LOCKUP, escapeText } from './home';

/** Same alphabet and shape as `normalizeInviteCode` in @gym/core (the site has no dependencies). */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const PREFIX = 'KLK';

/** The 4 characters of a code in any spelling ("KLK4829", "klk-4829", "4829"), or null. */
export function parseInviteCode(input: string): string | null {
  let code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.startsWith(PREFIX) && code.length === PREFIX.length + CODE_LENGTH) {
    code = code.slice(PREFIX.length);
  }
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!ALPHABET.includes(ch)) return null;
  return code;
}

export type InviteState = 'valid' | 'invalid' | 'unknown';

/** Copies the code (data-code of the button); the button starts hidden and shows only with scripts. */
export const COPY_SCRIPT = `var b=document.getElementById('copy');if(b){b.hidden=false;b.addEventListener('click',function(){var c=b.getAttribute('data-code');var done=function(){b.textContent='Copiado'};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(c).then(done,function(){})}else{var t=document.createElement('textarea');t.value=c;document.body.appendChild(t);t.select();try{document.execCommand('copy');done()}catch(e){}document.body.removeChild(t)}})}`;

export async function copyScriptHash(): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(COPY_SCRIPT));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export function inviteCsp(scriptHash: string): string {
  return `default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'sha256-${scriptHash}'`;
}

const CSS = `${HOME_STYLES}
.logo{width:120px;margin-bottom:32px}
.code{margin:8px 0 20px;font:600 64px/1 "Barlow Condensed",system-ui,sans-serif;letter-spacing:.08em;user-select:all}
button{min-height:48px;padding:0 28px;border:0;border-radius:12px;background:var(--accent);color:#0B0B0C;font:600 18px/1 "Barlow Condensed",system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
button[hidden]{display:none}
.steps{margin:28px 0 0;font-size:19px}
.hint{margin:12px 0 0;font-size:14px;color:var(--muted)}
@media(max-width:600px){.code{font-size:52px}}
`;

function body(state: InviteState, code: string): string {
  const shown = `${PREFIX}-${escapeText(code)}`;
  const codeBlock = `<p class="code" aria-label="Código de invitación">${shown}</p>
<button id="copy" type="button" data-code="${shown}" hidden>Copiar</button>
<p class="copy steps">Abrí Kalk → Mis profes → Escribir código</p>`;
  if (state === 'valid') {
    return `<p class="label">Invitación</p>
<h1>Tu código de profe</h1>
${codeBlock}
<p class="hint">El código vale por 24 horas.</p>`;
  }
  if (state === 'unknown') {
    return `<p class="label">Invitación</p>
<h1>No pudimos comprobar el código</h1>
<p class="copy">Probá de nuevo en un rato. Igual podés escribirlo en Kalk:</p>
${codeBlock}`;
  }
  return `<p class="label">Invitación</p>
<h1>Este código venció o no existe.</h1>
<p class="copy">Pedile a tu profe uno nuevo.</p>`;
}

export function invitePage(state: InviteState, code: string): string {
  return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Kalk · Invitación de tu profe</title>
<meta name="theme-color" content="#0B0B0C">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS_URL}">
<style>${CSS}</style>
</head>
<body>
<main>
${LOCKUP}
${body(state, code)}
</main>
<footer>
<a href="/privacidad">Privacidad</a><span aria-hidden="true">·</span><span>© ${new Date().getUTCFullYear()} Kalk</span>
</footer>
${state === 'invalid' ? '' : `<script>${COPY_SCRIPT}</script>`}
</body>
</html>
`;
}

/** Asks one API; `valid`/`invalid` only when it answered 200 with a boolean, otherwise `unknown`. */
async function ask(api: Fetcher, code: string, ip: string): Promise<InviteState> {
  try {
    const res = await api.fetch(`https://api.internal/invites/KLK${code}/status`, {
      headers: { 'CF-Connecting-IP': ip },
      signal: AbortSignal.timeout(3000),
    });
    if (res.status !== 200) {
      await res.body?.cancel();
      return 'unknown';
    }
    const json = (await res.json()) as { valid?: unknown };
    return typeof json.valid === 'boolean' ? (json.valid ? 'valid' : 'invalid') : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Valid if either API says so; invalid only if both answered "no"; otherwise we cannot tell. */
export async function checkInvite(
  apis: readonly Fetcher[],
  code: string,
  ip: string,
): Promise<InviteState> {
  const states = await Promise.all(apis.map((api) => ask(api, code, ip)));
  if (states.includes('valid')) return 'valid';
  return states.every((s) => s === 'invalid') ? 'invalid' : 'unknown';
}
