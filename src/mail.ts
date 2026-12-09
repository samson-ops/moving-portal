// Sends email through Resend's HTTP API. Nothing is sent while RESEND_API_KEY is empty.
import { config } from './config.js';
import { esc } from './web/html.js';

export interface Mail { to: string[]; subject: string; text: string; html: string }
export type Mailer = (m: Mail) => Promise<void>;

const resend: Mailer = async (m) => {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.mailFrom(), to: m.to, subject: m.subject, text: m.text, html: m.html }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`Resend answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
};

let mailer: Mailer | null = null;
/** Tests swap in a fake. */
export function setMailer(m: Mailer | null) {
  mailer = m;
}
export const mailConfigured = () => Boolean(mailer || config.resendApiKey());

/** A plain, branded email: a heading, a few lines, an optional button. */
export function layout(o: { heading: string; lines: string[]; button?: [string, string]; footer?: string }) {
  const foot = o.footer ?? 'You get these because email alerts are on for your login. Turn them off under My account.';
  const text = [o.heading, '', ...o.lines, ...(o.button ? ['', `${o.button[0]}: ${o.button[1]}`] : []), '', foot].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f3f6fc;font-family:Arial,Helvetica,sans-serif;color:#0b1a3a">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0229a2;padding:20px 28px;color:#fff;font-size:20px;font-weight:bold">Ship Guy <span style="font-weight:normal;opacity:.8;font-size:14px">Moving partners</span></td></tr>
<tr><td style="padding:28px"><h1 style="font-size:21px;margin:0 0 14px">${esc(o.heading)}</h1>
${o.lines.map((l) => `<p style="font-size:15px;line-height:1.55;margin:0 0 10px">${esc(l)}</p>`).join('')}
${o.button ? `<p style="margin:22px 0 4px"><a href="${esc(o.button[1])}" style="background:#0229a2;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold;display:inline-block">${esc(o.button[0])}</a></p>` : ''}
</td></tr><tr><td style="padding:16px 28px;background:#f7f9fe;color:#6b7896;font-size:12px">${esc(foot)}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

export async function send(to: string[], subject: string, body: { text: string; html: string }) {
  if (!to.length) return false;
  const m = mailer ?? (config.resendApiKey() ? resend : null);
  if (!m) return false;
  try {
    await m({ to, subject, ...body });
    return true;
  } catch (e) {
    console.error('[mail]', subject, e);
    return false;
  }
}
