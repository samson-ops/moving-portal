// Shipment milestone alerts. Every few minutes, read each company's referrals from the CRM, record each
// milestone the first time it's seen, and email the company's alert recipients about the new ones.
// A milestone older than two days when first seen (say, on the first run) is recorded without an email.
import { config } from './config.js';
import { q } from './db.js';
import { syncFees } from './fees.js';
import { layout, mailConfigured, send } from './mail.js';
import { crmConfigured, referralsFor, type Referral } from './referrals.js';
import { sinceDate } from './web/partner-routes.js';

const EVENTS = [
  ['booked', (r: Referral) => r.paid_at, 'booked their shipment', 'Your customer is booked with Ship Guy.'],
  ['dispatched', (r: Referral) => r.dispatched_at, 'has a carrier assigned', 'A carrier has been assigned to your customer\'s shipment.'],
  ['picked_up', (r: Referral) => r.picked_up_at, 'was picked up', 'Your customer\'s vehicle has been picked up.'],
  ['delivered', (r: Referral) => r.delivered_at, 'was delivered', 'Your customer\'s vehicle has been delivered.'],
] as const;

const FRESH_MS = 2 * 86400e3;

/** Everyone at a moving company who wants email alerts. */
export async function alertRecipients(partnerId: number) {
  return (await q('SELECT email FROM users WHERE partner_id = $1 AND active AND email_alerts', [partnerId])).map((u) => u.email as string);
}

export async function runAlerts(now = Date.now()) {
  if (!crmConfigured()) return { partners: 0, sent: 0 };
  const partners = await q(`SELECT * FROM partners WHERE active AND approved AND lead_source_id IS NOT NULL`);
  let sent = 0;
  for (const p of partners) {
    let rows: Referral[];
    try {
      rows = await referralsFor(p.lead_source_id, sinceDate(12));
    } catch (e) {
      console.error('[alerts]', p.id, e);
      continue;
    }
    await syncFees(p, sinceDate(12));
    const to = mailConfigured() ? await alertRecipients(p.id) : [];
    for (const r of rows) {
      if (r.stage === 'lost') continue;
      for (const [event, at, verb, line] of EVENTS) {
        const when = at(r);
        if (!when) continue;
        const fresh = now - Date.parse(when) < FRESH_MS;
        const ins = await q(
          `INSERT INTO referral_events (partner_id, lead_number, event, happened_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING lead_number`,
          [p.id, r.lead_number, event, when],
        );
        if (!ins.length || !fresh || !to.length) continue;
        const name = r.customer || `Lead #${r.lead_number}`;
        const fee = event === 'booked' && p.referral_fee_cents ? ['Your referral fee for this shipment now shows under Earnings.'] : [];
        const ok = await send(to, `${name} ${verb} · ${r.route}`, layout({
          heading: `${name} ${verb}`,
          lines: [line, `Route: ${r.route}`, `Vehicle: ${r.vehicles}${r.vehicles_count > 1 ? ` (${r.vehicles_count})` : ''}`, `Ship Guy lead #${r.lead_number}`, ...fee],
          button: ['See your referrals', `${config.publicUrl()}/quotes`],
        }));
        if (ok) {
          sent++;
          await q(`UPDATE referral_events SET notified_at = now() WHERE partner_id = $1 AND lead_number = $2 AND event = $3`, [p.id, r.lead_number, event]);
        }
      }
    }
  }
  return { partners: partners.length, sent };
}

/** Emails a company's alert recipients that a referral fee payment was sent. */
export async function feePaidAlert(partnerId: number, amountCents: number, n: number, method: string, paidOn: string) {
  // Money emails go to the company's owner logins only, never to its staff (sales agents).
  const to = (await q('SELECT email FROM users WHERE partner_id = $1 AND active AND email_alerts AND is_owner', [partnerId])).map((u) => u.email as string);
  const amount = `$${(amountCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return send(to, `Ship Guy sent you ${amount} in referral fees`, layout({
    heading: `${amount} in referral fees is on its way`,
    lines: [`Ship Guy paid ${amount} for ${n} shipment${n === 1 ? '' : 's'} by ${method} on ${paidOn}.`, 'Thank you for sending your customers our way.'],
    button: ['See your earnings', `${config.publicUrl()}/earnings`],
  }));
}

let timer: NodeJS.Timeout | null = null;
export function startAlerts() {
  const mins = config.alertMinutes();
  if (!mins || timer) return;
  const tick = () => runAlerts().catch((e) => console.error('[alerts]', e));
  timer = setInterval(tick, mins * 60e3);
  timer.unref();
  setTimeout(tick, 30e3).unref();
}
