// The BeRocker Lead Source API on app.shipguy.com, the same one shipguy.com's own quote form uses
// (Cloudflare function functions/api/quote2 in the shipguy repo). Called only from the server,
// so the lead source key never reaches the browser.
//   GET  {base}/{key}/quote-config            which pickup question to ask
//   POST {base}/{key}/save                    creates the lead, answers {id, bookingLink}
//   GET  {base}/{key}/{id}/booking-status     {priceReady, price, manualReview, priceFailed, bookingLink}
// Vehicle lists come from the BeRocker vehicle database (years, makes, models).
import { config } from './config.js';

export class LeadApiError extends Error {}

type Fetch = typeof fetch;
let fetcher: Fetch = (...a) => fetch(...a);
/** Tests swap in a fake. */
export const setFetch = (f: Fetch) => {
  fetcher = f;
};

const leadBase = (key: string) => `${config.widgetApiBase().replace(/\/$/, '')}/api/v1/auto-logistics/client/webhooks/lead/${encodeURIComponent(key)}`;

async function call(url: string, init?: RequestInit) {
  let res: Response;
  try {
    res = await fetcher(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new LeadApiError(`The pricing service did not answer (${(e as Error).message}).`);
  }
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { ok: res.ok, status: res.status, body };
}

export async function quoteConfig(key: string) {
  const r = await call(`${leadBase(key)}/quote-config`);
  return r.ok ? r.body : null;
}

export interface LeadInput {
  first_name: string;
  last_name: string;
  phone: string;
  email: string | null;
  origin_zip: string;
  destination_zip: string;
  transport: 'open' | 'enclosed';
  timeframe: string | null;
  ship_date: string | null;
  year: number;
  make: string;
  model: string;
  vehicle_type: string | null;
  operable: boolean;
  comments: string;
}

export async function saveLead(key: string, l: LeadInput): Promise<{ id: string; bookingLink: string | null }> {
  const payload: Record<string, unknown> = {
    first_name: l.first_name,
    last_name: l.last_name,
    phone: l.phone,
    email: l.email ?? undefined,
    transport_type: l.transport,
    secondary_id: `MOVE-${Date.now()}`,
    customer_comments: l.comments,
    origin_postal_code: l.origin_zip,
    destination_postal_code: l.destination_zip,
    vehicles: [{ vehicle_model_year: l.year, vehicle_make: l.make, vehicle_model: l.model, vehicle_type: l.vehicle_type ?? undefined, vehicle_inop: !l.operable }],
  };
  if (l.timeframe) payload.pickup_timeframe = l.timeframe;
  else if (l.ship_date) payload.ship_date = l.ship_date;
  const r = await call(`${leadBase(key)}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok || !r.body?.id) {
    const first = r.body?.errors ? String(Object.values(r.body.errors)[0]) : r.body?.message;
    throw new LeadApiError(first || `The pricing service refused the quote (HTTP ${r.status}).`);
  }
  return { id: String(r.body.id), bookingLink: typeof r.body.bookingLink === 'string' ? r.body.bookingLink : null };
}

export interface BookingStatus {
  priceReady: boolean;
  price: number | null;
  manualReview: boolean;
  priceFailed: boolean;
  bookingLink: string | null;
}

export async function bookingStatus(key: string, leadId: string): Promise<BookingStatus | null> {
  const r = await call(`${leadBase(key)}/${encodeURIComponent(leadId)}/booking-status`);
  if (!r.ok || !r.body) return null;
  const b = r.body;
  const price = Number(b.price);
  return {
    priceReady: Boolean(b.priceReady),
    price: Number.isFinite(price) && price > 0 ? Math.round(price) : null,
    manualReview: Boolean(b.manualReview),
    priceFailed: Boolean(b.priceFailed),
    bookingLink: typeof b.bookingLink === 'string' ? b.bookingLink : null,
  };
}

// ---------- Vehicle database ----------

const vehCache = new Map<string, { at: number; data: unknown }>();
export async function vehicles(path: 'years' | 'makes' | 'models', params: Record<string, string>) {
  const u = new URL(`${config.vehicleApiUrl().replace(/\/$/, '')}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const ck = u.toString();
  const hit = vehCache.get(ck);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.data;
  const r = await call(ck, { headers: { 'X-Api-Key': config.vehicleApiKey() } });
  if (!r.ok) throw new LeadApiError(`Vehicle list unavailable (HTTP ${r.status}).`);
  const data = r.body?.data ?? [];
  vehCache.set(ck, { at: Date.now(), data });
  return data;
}

/** Only booking links on these hosts are passed on to the browser. */
export function safeBookingLink(link: string | null) {
  if (!link) return null;
  try {
    const u = new URL(link);
    const ok = u.protocol === 'https:' && config.bookingHosts().some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}
