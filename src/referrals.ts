// The leads a moving company referred, read back from the CRM by its lead source.
// Only the fields a partner should see are kept: never the customer's phone or email beyond the name,
// the carrier's pay, our margin or anything about other sources.
import { config } from './config.js';
import { CrmClient } from './crm-client.js';

export interface Referral {
  lead_number: number;
  created_at: string;
  customer: string;
  route: string;
  vehicles: string;
  vehicles_count: number;
  trailer: string;
  /** What the customer was quoted (or booked at, once contracted), in dollars. */
  price: number | null;
  booked: boolean;
  status: string;
  stage: 'quoting' | 'booked' | 'shipping' | 'closed' | 'lost' | string;
  pickup_date: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  /** When the customer first paid Ship Guy, and what they've paid net of refunds (dollars). */
  paid_at: string | null;
  paid_total: number;
  /** When a carrier was assigned. */
  dispatched_at: string | null;
}

/** Reads every lead of one CRM lead source since a date. Replaceable in tests. */
export type LeadSourceReader = (leadSourceId: number, since: string) => Promise<any[]>;

const MAX_PAGES = 25; // 25 × 200 = 5,000 leads: far more than one moving company sends in a year

export const crmReader: LeadSourceReader = async (leadSourceId, since) => {
  const crm = new CrmClient(config.crmMcpUrl(), config.crmMcpKey());
  await crm.connect();
  const rows: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await crm.call('search-leads', { lead_provider_id: leadSourceId, date_from: since, limit: 200, ...(cursor ? { cursor } : {}) });
    rows.push(...(r.leads ?? []));
    if (r.stop_reason !== 'limit' || !r.next_cursor) break;
    cursor = r.next_cursor;
  }
  return rows;
};

let reader: LeadSourceReader = crmReader;
/** Tests swap in a fake CRM. */
export function setReader(r: LeadSourceReader) {
  reader = r;
  cache.clear();
}

const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const place = (city: unknown, state: unknown) => [city, state].filter(Boolean).join(', ');

export function toReferral(l: any): Referral {
  const contracted = num(l.contracted_total_price);
  const live = l.trailer_type === 'enclosed' ? num(l.total_price_enclosed) : num(l.total_price_open);
  return {
    lead_number: Number(l.lead_number),
    created_at: String(l.created_at ?? ''),
    customer: [l.first_name, l.last_name].filter(Boolean).join(' '),
    route: `${place(l.origin_city, l.origin_state)} → ${place(l.destination_city, l.destination_state)}`,
    vehicles: String(l.vehicles_summary ?? ''),
    vehicles_count: Number(l.vehicles_count ?? 0),
    trailer: l.trailer_type === 'enclosed' ? 'Enclosed' : 'Open',
    price: contracted ?? live,
    booked: contracted !== null,
    status: String(l.status ?? ''),
    stage: String(l.stage ?? ''),
    pickup_date: l.pickup_date_effective ?? l.pickup_date ?? null,
    picked_up_at: l.effective_picked_up_at ?? l.picked_up_at ?? null,
    delivered_at: l.delivered_at ?? l.completed_at ?? null,
    paid_at: l.paid_at ?? null,
    paid_total: num(l.customer_paid_total) ?? 0,
    dispatched_at: l.dispatched_at ?? null,
  };
}

const cache = new Map<string, { at: number; rows: Referral[] }>();

/** A partner's referrals, newest first. Cached for a couple of minutes so page loads don't hammer the CRM. */
export async function referralsFor(leadSourceId: number, since: string): Promise<Referral[]> {
  const key = `${leadSourceId}|${since}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < config.crmCacheSeconds() * 1000) return hit.rows;
  const rows = (await reader(leadSourceId, since)).map(toReferral).sort((a, b) => b.created_at.localeCompare(a.created_at));
  cache.set(key, { at: Date.now(), rows });
  return rows;
}

export const crmConfigured = () => Boolean(config.crmMcpUrl() && config.crmMcpKey());

export const STAGE_LABEL: Record<string, string> = {
  quoting: 'Quoted',
  booked: 'Booked',
  shipping: 'In transit',
  closed: 'Delivered',
  lost: 'Not booked',
};

export function summarize(rows: Referral[]) {
  const by = (s: string) => rows.filter((r) => r.stage === s).length;
  return {
    total: rows.length,
    quoting: by('quoting'),
    booked: by('booked') + by('shipping'),
    delivered: by('closed'),
    lost: by('lost'),
    bookedValue: rows.filter((r) => r.booked && r.stage !== 'lost').reduce((a, r) => a + (r.price ?? 0), 0),
  };
}
