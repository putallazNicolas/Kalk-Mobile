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

export function renderLoginEmail({ locale, code }: Pick<LoginEmail, 'locale' | 'code'>): {
  subject: string;
  text: string;
} {
  const spaced = code.split('').join(' ');
  if (locale === 'en') {
    return {
      subject: `Your Kalk code: ${code}`,
      text: `Your Kalk login code is:\n\n    ${spaced}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.\n`,
    };
  }
  return {
    subject: `Tu código de Kalk: ${code}`,
    text: `Tu código para entrar a Kalk es:\n\n    ${spaced}\n\nVence en 10 minutos. Si no lo pediste vos, ignorá este email.\n`,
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
      const { subject, text } = renderLoginEmail(email);
      await binding.send({ from, to: email.to, subject, text });
    },
  };
}
