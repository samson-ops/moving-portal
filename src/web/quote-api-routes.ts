// JSON endpoints behind the portal's quote form. The browser only ever talks to these;
// they call the pricing service with the moving company's lead source key, server side.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { one, q } from '../db.js';
import { bookingStatus, LeadApiError, quoteConfig, safeBookingLink, saveLead, vehicles } from '../lead-api.js';
import { keyFor } from '../widget.js';
import { requireUser } from './auth.js';

export const quoteApi = Router();
quoteApi.use('/quote/api', requireUser());

/** Which company the quote is for, and the key to quote on. Partners: their own (approved) company. Admins: ?partner=ID or the shared key. */
async function context(req: Request): Promise<{ partner: any | null; key: string | null } | null> {
  const u = req.user!;
  if (u.role === 'partner') {
    const p = await one('SELECT * FROM partners WHERE id = $1 AND active AND approved', [u.partner_id]);
    return p ? { partner: p, key: keyFor(p) } : null;
  }
  const id = Number(req.query.partner);
  if (Number.isInteger(id) && id > 0) {
    const p = await one('SELECT * FROM partners WHERE id = $1', [id]);
    return p ? { partner: p, key: keyFor(p) } : null;
  }
  return { partner: null, key: config.widgetDefaultKey() || null };
}

const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

quoteApi.get('/quote/api/config', async (req, res) => {
  const c = await context(req);
  if (!c?.key) return fail(res, 403, 'Quoting is not set up for this account yet.');
  res.json((await quoteConfig(c.key).catch(() => null)) ?? {});
});

quoteApi.get('/quote/api/vehicles/:what', async (req, res) => {
  const what = req.params.what;
  if (what !== 'years' && what !== 'makes' && what !== 'models') return fail(res, 404, 'Not found');
  const params: Record<string, string> = {};
  for (const k of ['year', 'make']) if (typeof req.query[k] === 'string') params[k] = String(req.query[k]).slice(0, 60);
  try {
    res.set('Cache-Control', 'private, max-age=3600');
    res.json(await vehicles(what, params));
  } catch (e) {
    fail(res, 502, (e as Error).message);
  }
});

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

quoteApi.post('/quote/api/save', async (req, res) => {
  const c = await context(req);
  if (!c?.key) return fail(res, 403, 'Quoting is not set up for this account yet.');
  const b = req.body ?? {};
  const origin = str(b.origin_zip, 5), dest = str(b.destination_zip, 5);
  // Ship Guy never contacts the moving company's customer: the lead's contact is the person at the moving company.
  const contact = str(b.contact_name, 120), ref = str(b.customer_ref, 120), phone = str(b.phone, 30), email = str(b.email, 200).toLowerCase();
  const [first, ...rest] = contact.split(/\s+/);
  const last = rest.join(' ') || (c.partner?.name ?? 'Ship Guy');
  const year = Number(b.year), make = str(b.make, 60), model = str(b.model, 80);
  const transport = b.transport === 'enclosed' ? 'enclosed' : 'open';
  const timeframe = /^[a-z0-9_]{1,40}$/.test(str(b.timeframe, 40)) ? str(b.timeframe, 40) : null;
  const shipDate = /^\d{4}-\d{2}-\d{2}$/.test(str(b.ship_date, 10)) ? str(b.ship_date, 10) : null;
  const problems = [
    !/^\d{5}$/.test(origin) && 'pickup ZIP',
    !/^\d{5}$/.test(dest) && 'delivery ZIP',
    !(Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() + 2) && 'year',
    !make && 'make',
    !model && 'model',
    !first && 'your name',
    phone.replace(/\D/g, '').length < 10 && 'your phone',
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && 'your email',
  ].filter(Boolean);
  if (problems.length) return fail(res, 400, `Please check: ${problems.join(', ')}.`);
  const u = req.user!;
  const vehicle = `${year} ${make} ${model}`;
  const row = await one(
    `INSERT INTO quotes (partner_id, user_id, customer_name, customer_phone, customer_email, origin_zip, destination_zip, vehicle, transport, operable)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [c.partner?.id ?? null, u.id, ref || '', phone, email, origin, dest, vehicle, transport, b.operable !== 'no'],
  );
  const comments = c.partner
    ? `MOVING PARTNER QUOTE: do not contact the end customer. ${c.partner.name} handles their customer on Ship Guy's behalf; work only with ${contact} at ${phone} / ${email}. Quoted by ${u.name} in the moving partner portal.${ref ? ` Partner's reference: ${ref}.` : ''}`
    : `Quoted by ${u.name} (Ship Guy admin) in the moving partner portal.`;
  try {
    const lead = await saveLead(c.key, {
      first_name: first, last_name: last, phone, email, origin_zip: origin, destination_zip: dest, transport, timeframe, ship_date: timeframe ? null : shipDate,
      year, make, model, vehicle_type: str(b.vehicle_type, 40) || null, operable: b.operable !== 'no', comments,
    });
    await q('UPDATE quotes SET crm_lead_id = $2, booking_link = $3 WHERE id = $1', [row.id, lead.id, safeBookingLink(lead.bookingLink)]);
    await audit(u.id, 'quote.created', 'quote', row.id, { partner_id: c.partner?.id ?? null, lead: lead.id, vehicle }, req.ip);
    res.json({ quote_id: row.id });
  } catch (e) {
    await q(`UPDATE quotes SET status = 'failed' WHERE id = $1`, [row.id]);
    if (e instanceof LeadApiError) return fail(res, 502, `${e.message} Please try again, or call Ship Guy.`);
    throw e;
  }
});

quoteApi.get('/quote/api/status/:id', async (req, res) => {
  const u = req.user!;
  const id = Number(req.params.id);
  const qt = await one(
    `SELECT q.*, p.widget_key FROM quotes q LEFT JOIN partners p ON p.id = q.partner_id
      WHERE q.id = $1 AND ($2::int IS NULL OR q.partner_id = $2)`,
    [Number.isInteger(id) ? id : 0, u.role === 'partner' ? u.partner_id : null],
  );
  if (!qt) return fail(res, 404, 'Not found');
  const out = (state: string) => res.json({ state, price: qt.price, bookingLink: qt.booking_link });
  if (qt.status !== 'sent' || !qt.crm_lead_id) return out(qt.status === 'sent' ? 'failed' : qt.status);
  const key = qt.partner_id ? keyFor({ widget_key: qt.widget_key }) : config.widgetDefaultKey();
  const s = key ? await bookingStatus(key, qt.crm_lead_id).catch(() => null) : null;
  if (!s) return out('pending');
  const link = safeBookingLink(s.bookingLink) ?? qt.booking_link;
  const state = s.priceReady && s.price ? 'priced' : s.manualReview ? 'manual' : s.priceFailed ? 'failed' : 'pending';
  const r = await one(
    `UPDATE quotes SET booking_link = $2, price = coalesce($3, price), status = CASE WHEN $4 = 'pending' THEN status ELSE $4 END,
       priced_at = CASE WHEN $4 = 'priced' THEN now() ELSE priced_at END WHERE id = $1 RETURNING price, booking_link`,
    [qt.id, link, state === 'priced' ? s.price : null, state],
  );
  res.json({ state, price: r.price, bookingLink: r.booking_link });
});
