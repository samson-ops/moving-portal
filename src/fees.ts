// Referral fees: a moving company earns its fee once the customer it referred pays Ship Guy.
// Fees are read from the company's CRM lead source and kept here, frozen at the rate of the day,
// so a later change of rate never reprices history. A refund or cancellation before payout voids the fee.
import { one, q } from './db.js';
import { crmConfigured, referralsFor, type Referral } from './referrals.js';
import { money } from './web/html.js';

export const feeEarned = (r: Referral) => Boolean(r.paid_at) && r.paid_total > 0 && r.stage !== 'lost';

export function feeFor(p: { referral_fee_cents: number | null; fee_per_vehicle: boolean }, r: Referral) {
  return (p.referral_fee_cents ?? 0) * (p.fee_per_vehicle ? Math.max(1, r.vehicles_count) : 1);
}

export function rateLabel(p: { referral_fee_cents: number | null; fee_per_vehicle: boolean }) {
  if (p.referral_fee_cents == null) return 'No referral fee set';
  return `${money(p.referral_fee_cents).replace(/\.00$/, '')} per ${p.fee_per_vehicle ? 'vehicle' : 'shipment'}, once the customer pays`;
}

/** Brings a company's fees up to date with the CRM. Returns false if the CRM couldn't be read. */
export async function syncFees(p: any, since: string): Promise<boolean> {
  if (!p.lead_source_id || p.referral_fee_cents == null || !crmConfigured()) return true;
  let rows: Referral[];
  try {
    rows = await referralsFor(p.lead_source_id, since);
  } catch (e) {
    console.error('[fees]', p.id, e);
    return false;
  }
  for (const r of rows) {
    if (feeEarned(r)) {
      await q(
        `INSERT INTO referral_fees (partner_id, lead_number, customer, route, vehicles, fee_cents, earned_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (partner_id, lead_number) DO NOTHING`,
        [p.id, r.lead_number, r.customer, r.route, Math.max(1, r.vehicles_count), feeFor(p, r), r.paid_at],
      );
    } else if (r.paid_at || r.stage === 'lost') {
      // Paid once, then refunded or canceled: an unpaid fee goes void. A fee already paid out is left for a person to sort out.
      await q(
        `UPDATE referral_fees SET status = 'void', void_reason = $3 WHERE partner_id = $1 AND lead_number = $2 AND status = 'owed'`,
        [p.id, r.lead_number, r.stage === 'lost' ? 'Shipment canceled' : 'Customer refunded'],
      );
    }
  }
  return true;
}

export async function balances(partnerId: number) {
  const r = await one(
    `SELECT coalesce(sum(fee_cents) FILTER (WHERE status = 'owed'), 0)::int AS owed,
            count(*) FILTER (WHERE status = 'owed')::int AS owed_n,
            coalesce(sum(fee_cents) FILTER (WHERE status = 'paid'), 0)::int AS paid,
            coalesce(sum(fee_cents) FILTER (WHERE status <> 'void' AND earned_at >= date_trunc('year', now())), 0)::int AS ytd
       FROM referral_fees WHERE partner_id = $1`,
    [partnerId],
  );
  const last = await one('SELECT paid_on, amount_cents FROM referral_payouts WHERE partner_id = $1 ORDER BY paid_on DESC, id DESC LIMIT 1', [partnerId]);
  return { ...r, last };
}
