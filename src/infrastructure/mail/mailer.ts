import type { MailMessage, Mailer } from '../../shared/application/ports'

/** Tanpa penyedia email: undangan dibagikan lewat tautan yang disalin admin. */
export class NoopMailer implements Mailer {
  readonly enabled = false
  async send(_m: MailMessage) {
    throw new Error('Pengiriman email belum diatur (RESEND_API_KEY kosong)')
  }
}

/** Kirim email lewat API Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendMailer implements Mailer {
  readonly enabled = true
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send(m: MailMessage) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
    })
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`)
  }
}
