import type { AuthLocale } from '@gym/core';

export interface LoginEmail {
  to: string;
  locale: AuthLocale;
  code: string;
}

/** Sends the login code. Behind an interface so tests never send anything. */
export interface EmailSender {
  sendLoginCode(email: LoginEmail): Promise<void>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface Copy {
  subject: string;
  title: string;
  intro: string;
  expiry: string;
}

/**
 * Minimal self-contained HTML: one table, inline styles only, system fonts, no images,
 * no links and no remote resources, so it renders the same in Gmail and iCloud Mail.
 */
function renderHtml(locale: AuthLocale, copy: Copy, code: string): string {
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const mono = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(copy.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;">
<tr>
<td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:420px;background-color:#ffffff;border-radius:12px;">
<tr>
<td style="padding:32px 24px;font-family:${font};color:#18181b;text-align:center;">
<p style="margin:0 0 8px 0;font-size:20px;font-weight:700;">Kalk</p>
<p style="margin:0 0 24px 0;font-size:16px;line-height:24px;">${escapeHtml(copy.intro)}</p>
<p style="margin:0 0 24px 0;font-family:${mono};font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;color:#18181b;">${escapeHtml(code)}</p>
<p style="margin:0;font-size:14px;line-height:20px;color:#52525b;">${escapeHtml(copy.expiry)}</p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>
`;
}

export function renderLoginEmail({ locale, code }: Pick<LoginEmail, 'locale' | 'code'>): {
  subject: string;
  text: string;
  html: string;
} {
  if (!/^\d{6}$/.test(code)) throw new Error('Login code must be 6 digits');
  const spaced = code.split('').join(' ');
  if (locale === 'en') {
    const copy: Copy = {
      subject: `Your Kalk code: ${code}`,
      title: 'Your code to sign in to Kalk',
      intro: 'Your code to sign in to Kalk',
      expiry: 'It expires in 10 minutes. If you did not ask for it, ignore this email.',
    };
    return {
      subject: copy.subject,
      text: `Your Kalk login code is:\n\n    ${spaced}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.\n`,
      html: renderHtml(locale, copy, code),
    };
  }
  const copy: Copy = {
    subject: `Tu código de Kalk: ${code}`,
    title: 'Tu código para entrar a Kalk',
    intro: 'Tu código para entrar a Kalk',
    expiry: 'Vence en 10 minutos. Si no lo pediste vos, ignorá este email.',
  };
  return {
    subject: copy.subject,
    text: `Tu código para entrar a Kalk es:\n\n    ${spaced}\n\nVence en 10 minutos. Si no lo pediste vos, ignorá este email.\n`,
    html: renderHtml(locale, copy, code),
  };
}

/** Local and tests: the code goes to the Worker log. */
export const logEmailSender: EmailSender = {
  async sendLoginCode({ to, code }) {
    console.log(`[email:log] login code for ${to}: ${code}`);
  },
};

/** Cloudflare Email Service through the `EMAIL` send_email binding. */
export function cloudflareEmailSender(binding: SendEmail, from: string): EmailSender {
  return {
    async sendLoginCode(email) {
      const { subject, text, html } = renderLoginEmail(email);
      await binding.send({ from, to: email.to, subject, text, html });
    },
  };
}
