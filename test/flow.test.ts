// The portal through HTTP: admin sets up a moving company and its login; the partner quotes on its own
// widget key and sees only its own referrals; turning a company off signs its staff out.
import type { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, migrate, one, q } from '../src/db.js';
import { setReader, toReferral } from '../src/referrals.js';
import { setFetch } from '../src/lead-api.js';
import { setMailer } from '../src/mail.js';
import { runAlerts } from '../src/alerts.js';
import { createApp } from '../src/server.js';
import { hashPassword } from '../src/web/auth.js';

let server: Server;
let base: string;
const PW = 'correct horse battery';

function browser() {
  const agent = request.agent(base);
  return {
    get: (path: string) => agent.get(path),
    post: (path: string, form: Record<string, string> = {}) => agent.post(path).set('Origin', base).type('form').send(form),
  };
}
type Browser = ReturnType<typeof browser>;

async function signIn(email: string, password = PW): Promise<Browser> {
  const b = browser();
  const r = await b.post('/login', { email, password });
  expect(r.status).toBe(302);
  return b;
}

const lead = (n: number, source: number, extra: Record<string, unknown> = {}) => ({
  lead_number: n,
  first_name: 'Pat',
  last_name: `Customer${n}`,
  phone: '5550001111',
  email: 'pat@example.com',
  origin_city: 'Miami',
  origin_state: 'FL',
  destination_city: 'New York',
  destination_state: 'NY',
  vehicles_summary: 'Honda Accord 2021',
  vehicles_count: 1,
  trailer_type: 'open',
  total_price_open: 950,
  total_price_enclosed: 1400,
  contracted_total_price: null,
  stage: 'quoting',
  status: 'new',
  created_at: `2026-12-0${n % 9 || 1}T10:00:00+00:00`,
  carrier_fee_total: 700,
  money_record: { margin_cents: 25000 },
  _source: source,
  ...extra,
});

const FAKE = [
  lead(1, 101),
  lead(2, 101, { stage: 'booked', status: 'dispatched', contracted_total_price: 1000 }),
  lead(3, 101, { stage: 'closed', status: 'delivered', contracted_total_price: 900, delivered_at: '2026-12-05T00:00:00Z' }),
  lead(4, 202, { last_name: 'OtherCompanyCustomer' }),
];

beforeAll(async () => {
  await migrate();
  await q('TRUNCATE referral_events, referral_fees, referral_payouts, quotes, audit_log, sessions, users, partners RESTART IDENTITY CASCADE');
  await q(`INSERT INTO users (email, name, role, password_hash) VALUES ('boss@shipguy.test', 'Boss', 'admin', $1)`, [await hashPassword(PW)]);
  setReader(async (sourceId) => FAKE.filter((l) => l._source === sourceId));
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server?.close();
  await closeDb();
});

describe('moving partner portal', () => {
  let admin: Browser;
  let partnerPw = '';

  it('requires sign-in', async () => {
    const b = browser();
    expect((await b.get('/quote')).headers.location).toBe('/login');
    expect((await b.get('/admin')).headers.location).toBe('/login');
    expect((await b.post('/login', { email: 'boss@shipguy.test', password: 'wrong password!!' })).status).toBe(401);
  });

  it('blocks cross-site posts', async () => {
    const r = await request(base).post('/login').set('Origin', 'https://evil.test').type('form').send({ email: 'boss@shipguy.test', password: PW });
    expect(r.status).toBe(403);
  });

  it('lets the admin add a moving company and refuses a lead source used twice', async () => {
    admin = await signIn('boss@shipguy.test');
    expect((await admin.get('/admin')).status).toBe(200);
    let r = await admin.post('/admin/partners', { name: 'Two Men Moving', contact_name: 'Jo', lead_source_id: '101', widget_key: 'abc123def456', commission_note: '$50 per delivered vehicle' });
    expect(r.status).toBe(302);
    r = await admin.post('/admin/partners', { name: 'Copycat Movers', lead_source_id: '101' });
    expect(r.status).toBe(400);
    expect(r.text).toContain('already linked to Two Men Moving');
    r = await admin.post('/admin/partners', { name: 'Other Movers', lead_source_id: '202', widget_key: 'zzz999yyy888' });
    expect(r.status).toBe(302);
    r = await admin.post('/admin/partners', { name: 'Bad Key', widget_key: 'x"><script>' });
    expect(r.status).toBe(400);
  });

  it('creates a partner login with a one-time temporary password', async () => {
    const r = await admin.post('/admin/partners/1/users', { name: 'Jo Mover', email: 'jo@twomen.test' });
    expect(r.status).toBe(200);
    partnerPw = /class="secret">([a-z0-9-]{19})</.exec(r.text)![1];
    expect(partnerPw).toBeTruthy();
    const u = await one(`SELECT role, partner_id FROM users WHERE email = 'jo@twomen.test'`);
    expect(u).toEqual({ role: 'partner', partner_id: 1 });
  });

  it('shows the partner the widget on its own lead source key, with a policy that allows only that frame', async () => {
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/')).headers.location).toBe('/quote');
    const r = await jo.get('/quote');
    expect(r.status).toBe(200);
    expect(r.text).toContain('api_key=abc123def456');
    expect(r.text).not.toContain('zzz999yyy888');
    expect(r.headers['content-security-policy']).toContain('frame-src https://widget.berocker.com');
    expect(r.text).toContain('/assets/widget-resize.js');
    expect((await jo.get('/admin')).status).toBe(403);
    expect((await jo.get('/admin/partners/2')).status).toBe(403);
  });

  it('shows the partner only its own referrals, without contact details or our margin', async () => {
    const jo = await signIn('jo@twomen.test', partnerPw);
    const r = await jo.get('/quotes');
    expect(r.status).toBe(200);
    expect(r.text).toContain('Customer1');
    expect(r.text).toContain('Customer3');
    expect(r.text).not.toContain('OtherCompanyCustomer');
    expect(r.text).not.toContain('5550001111');
    expect(r.text).not.toContain('pat@example.com');
    expect(r.text).not.toContain('$50 per delivered vehicle'); // the commission note is staff-only now
    expect(r.text).toContain('$1,900'); // booked value: 1,000 + 900
    const booked = await jo.get('/quotes?stage=booked');
    expect(booked.text).toContain('Customer2');
    expect(booked.text).not.toContain('Customer1<');
  });

  it('keeps only partner-safe fields from a CRM lead', () => {
    const r = toReferral(lead(9, 101, { trailer_type: 'enclosed' })) as unknown as Record<string, unknown>;
    expect(r.price).toBe(1400);
    for (const k of ['phone', 'email', 'carrier_fee_total', 'money_record']) expect(r).not.toHaveProperty(k);
  });

  it('signs a moving company\'s staff out when the company is turned off', async () => {
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await admin.post('/admin/partners/1/active', { active: 'false' })).status).toBe(302);
    expect((await jo.get('/quote')).headers.location).toBe('/login');
    expect((await browser().post('/login', { email: 'jo@twomen.test', password: partnerPw })).status).toBe(401);
    await admin.post('/admin/partners/1/active', { active: 'true' });
    await signIn('jo@twomen.test', partnerPw);
  });

  it('falls back to the shared widget key for a company without its own, without claiming credit', async () => {
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    await admin.post('/admin/partners', { name: 'New Movers' });
    const np = await one(`SELECT id FROM partners WHERE name = 'New Movers'`);
    await admin.post(`/admin/partners/${np.id}/users`, { name: 'Al', email: 'al@new.test' });
    const pw = await hashPassword(PW);
    await q(`UPDATE users SET password_hash = $1 WHERE email = 'al@new.test'`, [pw]);
    const al = await signIn('al@new.test');
    const r = await al.get('/quote');
    expect(r.text).toContain('api_key=shared000key');
    expect(r.text).toContain('theme=default');
    expect(r.text).not.toContain('credited to New Movers');
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/quote')).text).toContain('api_key=abc123def456');
    process.env.WIDGET_DEFAULT_KEY = '';
    expect((await al.get('/quote')).text).toContain('Quoting is being set up');
  });

  it('lets a moving company sign up, waits for approval, then quotes', async () => {
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    expect((await browser().get('/login')).text).toContain('/signup');
    const form = { company: 'Fresh Start Movers', name: 'Sam Lee', phone: '(214) 555-0101', email: 'sam@fresh.test', city_state: 'Dallas, TX', moves: '11-50', password: PW, password2: PW };
    // Bots that fill the hidden field get nothing.
    const bot = browser();
    expect((await bot.post('/signup', { ...form, email: 'bot@spam.test', fax: 'x' })).headers.location).toBe('/login');
    expect(await one(`SELECT 1 FROM users WHERE email = 'bot@spam.test'`)).toBeUndefined();
    expect((await browser().post('/signup', { ...form, password2: 'something else!!' })).status).toBe(400);
    const sam = browser();
    const r = await sam.post('/signup', form);
    expect(r.headers.location).toBe('/quote?ok=welcome_pending');
    let page = await sam.get('/quote');
    expect(page.text).toContain('being reviewed');
    expect(page.text).not.toContain('api_key=');
    expect((await sam.get('/quotes')).text).toContain('being reviewed');
    expect((await browser().post('/signup', form)).text).toContain('already an account');
    const p = await one(`SELECT id, approved, self_signup, moves_per_month FROM partners WHERE name = 'Fresh Start Movers'`);
    expect(p).toMatchObject({ approved: false, self_signup: true, moves_per_month: '11-50' });
    const dash = await admin.get('/admin');
    expect(dash.text).toContain('New sign-ups');
    expect(dash.text).toContain('Fresh Start Movers');
    expect((await sam.post(`/admin/partners/${p.id}/approve`)).status).toBe(403);
    expect((await admin.post(`/admin/partners/${p.id}/approve`)).status).toBe(302);
    page = await sam.get('/quote');
    expect(page.text).toContain('api_key=shared000key');
    process.env.WIDGET_DEFAULT_KEY = '';
  });

  it('skips the approval step when SIGNUP_APPROVAL is false', async () => {
    process.env.SIGNUP_APPROVAL = 'false';
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    const b = browser();
    await b.post('/signup', { company: 'Quick Movers', name: 'Q', phone: '2145550102', email: 'q@quick.test', city_state: 'Austin, TX', password: PW, password2: PW });
    expect((await b.get('/quote')).text).toContain('api_key=shared000key');
    delete process.env.SIGNUP_APPROVAL;
    process.env.WIDGET_DEFAULT_KEY = '';
  });

  it('lets a company owner add and manage its own team, and nobody else', async () => {
    // Jo was the first login Ship Guy added to Two Men Moving, so Jo is its owner.
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/quote')).text).toContain('href="/team"');
    let r = await jo.post('/team', { name: 'Kim Helper', email: 'kim@twomen.test' });
    expect(r.status).toBe(200);
    const kimPw = /class="secret">([a-z0-9-]{19})</.exec(r.text)![1];
    expect(await one(`SELECT role, partner_id, is_owner FROM users WHERE email = 'kim@twomen.test'`)).toEqual({ role: 'partner', partner_id: 1, is_owner: false });
    expect((await jo.post('/team', { name: 'Dup', email: 'kim@twomen.test' })).status).toBe(400);

    // Kim quotes on the company's key, but can't manage the team.
    const kim = await signIn('kim@twomen.test', kimPw);
    expect((await kim.get('/quote')).text).toContain('api_key=abc123def456');
    expect((await kim.get('/quote')).text).not.toContain('href="/team"');
    expect((await kim.get('/team')).status).toBe(403);
    expect((await kim.post('/team', { name: 'X', email: 'x@twomen.test' })).status).toBe(403);

    // Another company's owner can't touch Kim.
    const kimId = (await one(`SELECT id FROM users WHERE email = 'kim@twomen.test'`)).id;
    const sam = await signIn('sam@fresh.test');
    expect((await sam.post(`/team/${kimId}`, { do: 'deactivate' })).status).toBe(404);
    // Nor can Jo turn off the owner login (themselves).
    const joId = (await one(`SELECT id FROM users WHERE email = 'jo@twomen.test'`)).id;
    expect((await jo.post(`/team/${joId}`, { do: 'deactivate' })).status).toBe(404);

    // Jo turns Kim off: Kim is signed out.
    expect((await jo.post(`/team/${kimId}`, { do: 'deactivate' })).status).toBe(302);
    expect((await kim.get('/quote')).headers.location).toBe('/login');
    r = await jo.post(`/team/${kimId}`, { do: 'reset_password' });
    expect(r.text).toContain('Temporary password');
  });

  it('keeps a company waiting for approval from adding its team', async () => {
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    const b = browser();
    await b.post('/signup', { company: 'Slow Movers', name: 'Sol', phone: '2145550103', email: 'sol@slow.test', city_state: 'Waco, TX', password: PW, password2: PW });
    expect((await b.get('/team')).text).toContain('once Ship Guy approves');
    expect((await b.post('/team', { name: 'Y', email: 'y@slow.test' })).status).toBe(400);
    process.env.WIDGET_DEFAULT_KEY = '';
  });

  it('gives admins a Pricing tab with the widget as each company sees it', async () => {
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    let r = await admin.get('/admin/pricing');
    expect(r.status).toBe(200);
    expect(r.text).toContain('api_key=shared000key');
    expect(r.headers['content-security-policy']).toContain('frame-src https://widget.berocker.com');
    r = await admin.get('/admin/pricing?partner=1');
    expect(r.text).toContain('api_key=abc123def456');
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/admin/pricing')).status).toBe(403);
    process.env.WIDGET_DEFAULT_KEY = '';
    expect((await admin.get('/admin/pricing')).text).toContain('No widget key to show');
  });

  it('quotes through the portal\'s own form: prices server side on the company key and credits the company', async () => {
    process.env.WIDGET_DEFAULT_KEY = 'shared000key';
    process.env.QUOTE_MODE = 'form';
    const calls: { url: string; body?: any }[] = [];
    let polls = 0;
    setFetch((async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url: String(url), body });
      const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
      if (String(url).includes('/vehicles/years')) return json({ data: [2025, 2024] });
      if (String(url).endsWith('/quote-config')) return json({ pickupTimeframes: [{ value: 'asap', label: 'ASAP', isDefault: true }] });
      if (String(url).endsWith('/save')) return body.first_name === 'Fail' ? json({ errors: { phone: ['The phone is invalid.'] } }, 422) : json({ id: 'L777', bookingLink: 'https://app.shipguy.com/book/abc' });
      if (String(url).endsWith('/L777/booking-status')) return json(++polls < 2 ? { priceReady: false } : { priceReady: true, price: 1125, bookingLink: 'https://app.shipguy.com/book/abc' });
      return json({}, 404);
    }) as typeof fetch);
    const jo = await signIn('jo@twomen.test', partnerPw);
    const page = await jo.get('/quote');
    expect(page.text).toContain('id="qf"');
    expect(page.text).toContain('/assets/quote.js');
    expect(page.text).not.toContain('abc123def456'); // the key stays on the server
    expect(page.headers['content-security-policy']).toContain("connect-src 'self'");
    expect((await jo.get('/quote/api/vehicles/years')).body).toEqual([2025, 2024]);
    expect((await jo.get('/quote/api/config')).body.pickupTimeframes[0].value).toBe('asap');

    const form = { origin_zip: '33101', destination_zip: '10001', timeframe: 'asap', transport: 'enclosed', year: '2024', make: 'Honda', model: 'Accord', vehicle_type: 'Car', operable: 'yes', customer_ref: 'Pat Lee job 4411', contact_name: 'Jo Smith', phone: '(305) 555-0199', email: 'jo@twomen.test' };
    const agent = request.agent(base);
    await agent.post('/login').set('Origin', base).type('form').send({ email: 'jo@twomen.test', password: partnerPw });
    let r = await agent.post('/quote/api/save').set('Origin', base).send({ ...form, email: '' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('your email');
    r = await agent.post('/quote/api/save').set('Origin', base).send({ ...form, contact_name: 'Fail Case' });
    expect(r.status).toBe(502);
    expect(r.body.error).toContain('The phone is invalid.');
    r = await agent.post('/quote/api/save').set('Origin', base).send(form);
    expect(r.status).toBe(200);
    const id = r.body.quote_id;
    const saved = calls.find((c) => c.url.endsWith('/save') && c.body.first_name === 'Jo')!;
    expect(saved.url).toContain('/webhooks/lead/abc123def456/save');
    expect(saved.body).toMatchObject({ origin_postal_code: '33101', destination_postal_code: '10001', transport_type: 'enclosed', pickup_timeframe: 'asap', vehicles: [{ vehicle_model_year: 2024, vehicle_make: 'Honda', vehicle_model: 'Accord', vehicle_inop: false }] });
    expect(saved.body).toMatchObject({ first_name: 'Jo', last_name: 'Smith', email: 'jo@twomen.test' });
    expect(saved.body.customer_comments).toContain('do not contact the end customer');
    expect(saved.body.customer_comments).toContain('Pat Lee job 4411');
    expect((await agent.get(`/quote/api/status/${id}`)).body.state).toBe('pending');
    r = await agent.get(`/quote/api/status/${id}`);
    expect(r.body).toEqual({ state: 'priced', price: 1125, bookingLink: 'https://app.shipguy.com/book/abc' });
    expect(await one('SELECT partner_id, status, price, crm_lead_id FROM quotes WHERE id = $1', [id])).toEqual({ partner_id: 1, status: 'priced', price: 1125, crm_lead_id: 'L777' });
    // Another company can't read it.
    const sam = await signIn('sam@fresh.test');
    expect((await sam.get(`/quote/api/status/${id}`)).status).toBe(404);
    // It shows on the company's referrals page.
    expect((await jo.get('/quotes')).text).toContain('Pat Lee job 4411');
    setFetch(fetch);
    process.env.QUOTE_MODE = 'widget';
    process.env.WIDGET_DEFAULT_KEY = '';
  });

  it('tracks referral fees once the customer pays, and records payouts', async () => {
    const before = await one('SELECT * FROM partners WHERE id = 1');
    let r = await admin.post('/admin/partners/1', { name: before.name, lead_source_id: '101', widget_key: before.widget_key, referral_fee: '$75', fee_per_vehicle: '' });
    expect(r.status).toBe(302);
    expect(await one('SELECT referral_fee_cents, fee_per_vehicle FROM partners WHERE id = 1')).toEqual({ referral_fee_cents: 7500, fee_per_vehicle: false });
    expect((await admin.post('/admin/partners/1', { name: before.name, lead_source_id: '101', widget_key: before.widget_key, referral_fee: 'lots' })).text).toContain('dollar amount');
    const added = [
      lead(7, 101, { stage: 'booked', status: 'paid', contracted_total_price: 1100, paid_at: '2026-12-07T15:00:00Z', customer_paid_total: 200 }),
      lead(8, 101, { stage: 'booked', status: 'paid', contracted_total_price: 1200, paid_at: '2026-12-08T15:00:00Z', customer_paid_total: 150, vehicles_count: 2 }),
      lead(9, 101, { stage: 'quoting', status: 'quotes', paid_at: null, customer_paid_total: 0 }),
    ];
    FAKE.push(...added);
    r = await admin.get('/admin/fees');
    expect(r.status).toBe(200);
    expect(r.text).toContain('$150.00'); // two paid shipments × $75
    const fees = await q('SELECT lead_number, fee_cents, status FROM referral_fees WHERE partner_id = 1 ORDER BY lead_number');
    expect(fees).toEqual([{ lead_number: 7, fee_cents: 7500, status: 'owed' }, { lead_number: 8, fee_cents: 7500, status: 'owed' }]);

    // Lead 8 is refunded before payout: its fee is voided on the next look.
    (added[1] as any).customer_paid_total = 0;
    await admin.get('/admin/fees/1');
    expect((await one(`SELECT status, void_reason FROM referral_fees WHERE lead_number = 8`))).toEqual({ status: 'void', void_reason: 'Customer refunded' });

    const f7 = await one(`SELECT id FROM referral_fees WHERE lead_number = 7`);
    expect((await admin.post('/admin/fees/1/pay', { paid_on: '2026-12-09', method: 'ACH', reference: 'TX-1' })).text).toContain('Tick at least one');
    r = await admin.post('/admin/fees/1/pay', { paid_on: '2026-12-09', method: 'ACH', reference: 'TX-1', fee: String(f7.id) });
    expect(r.headers.location).toBe('/admin/fees/1?ok=fees_paid');
    expect(await one('SELECT amount_cents, method, reference FROM referral_payouts WHERE partner_id = 1')).toEqual({ amount_cents: 7500, method: 'ACH', reference: 'TX-1' });
    expect((await one(`SELECT status FROM referral_fees WHERE lead_number = 7`)).status).toBe('paid');
    const csv = await admin.get('/admin/fees.csv');
    expect(csv.text).toContain('Two Men Moving,7,Pat Customer7');

    // The owner sees earnings; a team member who isn't the owner doesn't.
    await q(`UPDATE users SET is_owner = (email = 'jo@twomen.test') WHERE partner_id = 1`);
    const jo = await signIn('jo@twomen.test', partnerPw);
    const e = await jo.get('/earnings');
    expect(e.status).toBe(200);
    expect(e.text).toContain('You earn a referral fee on each shipment once the customer pays Ship Guy.');
    expect(e.text).not.toContain('per shipment, once the customer pays');
    expect(e.text).toContain('TX-1');
    expect(e.text).not.toContain('Mark selected fees paid');
    expect((await jo.post('/admin/fees/1/pay', { paid_on: '2026-12-09', fee: String(f7.id) })).status).toBe(403);
    FAKE.splice(FAKE.length - added.length, added.length);
  });

  it('emails movers about shipment milestones once, and about fee payments', async () => {
    const sent: { to: string[]; subject: string }[] = [];
    setMailer(async (m) => { sent.push({ to: m.to, subject: m.subject }); });
    const now = new Date().toISOString();
    const added = [
      lead(21, 101, { stage: 'shipping', status: 'picked_up', contracted_total_price: 1000, paid_at: now, dispatched_at: now, picked_up_at: now, customer_paid_total: 200 }),
      lead(22, 101, { stage: 'closed', status: 'delivered', contracted_total_price: 900, paid_at: '2026-01-02T00:00:00Z', delivered_at: '2026-01-09T00:00:00Z', customer_paid_total: 200 }),
    ];
    FAKE.push(...added);
    await q(`UPDATE users SET email_alerts = (email = 'jo@twomen.test') WHERE partner_id = 1`);
    const r1 = await runAlerts();
    expect(r1.sent).toBe(3); // lead 21: booked, carrier assigned, picked up. Lead 22 is old news.
    expect(sent.every((m) => m.to.join() === 'jo@twomen.test')).toBe(true);
    expect(sent.map((m) => m.subject)).toContain('Pat Customer21 was picked up · Miami, FL → New York, NY');
    expect((await runAlerts()).sent).toBe(0);
    // The tracker shows where each shipment is.
    const jo = await signIn('jo@twomen.test', partnerPw);
    const page = await jo.get('/quotes');
    expect(page.text).toContain('class="trk"');
    expect(page.text).toContain('Picked up ');
    // Alerts can be switched off.
    await jo.post('/account/alerts', {});
    expect((await one(`SELECT email_alerts FROM users WHERE email = 'jo@twomen.test'`)).email_alerts).toBe(false);
    await jo.post('/account/alerts', { email_alerts: 'yes' });
    // A fee payment is emailed too.
    sent.length = 0;
    const f = await one(`SELECT id FROM referral_fees WHERE lead_number = 21`);
    await admin.post('/admin/fees/1/pay', { paid_on: '2026-12-09', method: 'Zelle', fee: String(f.id) });
    expect(sent.map((m) => m.subject)).toEqual(['Ship Guy sent you $75.00 in referral fees']);
    FAKE.splice(FAKE.length - added.length, added.length);
    setMailer(null);
  });

  it('gives each mover a public quote link that never collects the customer\'s contact details', async () => {
    process.env.QUOTE_MODE = 'form';
    const calls: { url: string; body?: any }[] = [];
    setFetch((async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url: String(url), body });
      const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });
      if (String(url).endsWith('/save')) return json({ id: 'L900', bookingLink: 'https://app.shipguy.com/book/zz' });
      if (String(url).endsWith('/L900/booking-status')) return json({ priceReady: true, price: 990, bookingLink: 'https://app.shipguy.com/book/zz' });
      return json({});
    }) as typeof fetch);
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/marketing')).text).toContain('Add your company phone and email');
    await q(`UPDATE partners SET contact_name = 'Jo Mover', contact_phone = '(305) 555-0100', contact_email = 'office@twomen.test' WHERE id = 1`);
    await jo.post('/marketing/link', { on: 'yes' });
    const { share_slug: slug, share_enabled } = await one('SELECT share_slug, share_enabled FROM partners WHERE id = 1');
    expect(share_enabled).toBe(true);
    const mk = await jo.get('/marketing');
    expect(mk.text).toContain(`/q/${slug}`);
    expect(mk.text).toContain('<svg'); // QR code
    expect((await jo.get('/marketing/flyer')).text).toContain('ship your car too.');
    expect((await request(base).get(`/badge/${slug}.svg`)).headers['content-type']).toContain('image/svg+xml');

    const pub = await request(base).get(`/q/${slug}`);
    expect(pub.status).toBe(200);
    expect(pub.text).toContain('data-public="1"');
    expect(pub.text).not.toContain('Your phone');
    const form = { origin_zip: '33101', destination_zip: '10001', timeframe: 'asap', transport: 'open', year: '2023', make: 'Toyota', model: 'Camry', operable: 'yes', customer_ref: 'Dana' };
    expect((await request(base).post(`/q/${slug}/api/save`).set('Origin', base).send({ ...form, fax: 'bot' })).status).toBe(400);
    const r = await request(base).post(`/q/${slug}/api/save`).set('Origin', base).send(form);
    expect(r.status).toBe(200);
    const saved = calls.find((c) => c.url.endsWith('/save'))!;
    expect(saved.url).toContain('/lead/abc123def456/save');
    expect(saved.body).toMatchObject({ first_name: 'Jo', last_name: 'Mover', phone: '(305) 555-0100', email: 'office@twomen.test' });
    expect(saved.body.customer_comments).toContain('do not contact the end customer');
    const [qid] = String(r.body.quote_id).split('-');
    expect((await request(base).get(`/q/${slug}/api/status/${qid}-wrongtoken`)).status).toBe(404);
    expect((await request(base).get(`/q/${slug}/api/status/${r.body.quote_id}`)).body).toEqual({ state: 'priced', price: 990, bookingLink: null });
    expect((await jo.get('/quotes')).text).toContain('Dana (quote link)');
    // Only the owner switches it; switched off, the page is gone.
    await jo.post('/marketing/link', { on: 'no' });
    expect((await request(base).get(`/q/${slug}`)).status).toBe(404);
    setFetch(fetch);
    process.env.QUOTE_MODE = 'widget';
  });

  it('asks for a W-9 only after $1,000 is earned, then holds payments until it is on file', async () => {
    const jo = await signIn('jo@twomen.test', partnerPw);
    expect((await jo.get('/earnings/w9')).headers.location).toBe('/earnings');
    expect((await jo.get('/earnings')).text).not.toContain('Add your W-9');
    for (let n = 30; n < 44; n++) {
      await q(`INSERT INTO referral_fees (partner_id, lead_number, customer, route, fee_cents, earned_at) VALUES (1, $1, 'X', 'A → B', 7500, now())`, [n]);
    }
    expect((await jo.get('/earnings')).text).toContain('Add your W-9');
    const owed = await q(`SELECT id FROM referral_fees WHERE partner_id = 1 AND status = 'owed'`);
    const blocked = await admin.post('/admin/fees/1/pay', { paid_on: '2026-12-09', method: 'ACH', fee: String(owed[0].id) });
    expect(blocked.status).toBe(400);
    expect(blocked.text).toContain('W-9 on file');
    expect((await admin.get('/admin/fees/1')).text).toContain('payments are on hold');

    const w9 = { legal_name: 'Two Men Moving LLC', tax_class: 'C corporation', tin_type: 'ein', tin: '12-345678', address: '1 Main St\nMiami, FL 33101', certify: 'yes', signed_name: 'Jo Mover' };
    expect((await jo.post('/earnings/w9', w9)).text).toContain('9 digits');
    expect((await jo.post('/earnings/w9', { ...w9, tin: '12-3456789', certify: '' })).text).toContain('certification');
    expect((await jo.post('/earnings/w9', { ...w9, tin: '12-3456789' })).headers.location).toBe('/earnings?ok=w9_saved');
    const p = await one('SELECT w9_tin_enc, w9_tin_last4 FROM partners WHERE id = 1');
    expect(p.w9_tin_last4).toBe('6789');
    expect(p.w9_tin_enc).not.toContain('123456789');

    expect((await jo.post('/earnings/payout', { method: 'ACH', ach_name: 'Two Men Moving', ach_routing: '021000022', ach_account: '99887766' })).text).toContain('That routing number');
    await jo.post('/earnings/payout', { method: 'ACH', ach_name: 'Two Men Moving', ach_routing: '021000021', ach_account: '99887766' });
    expect((await one('SELECT payout_summary FROM partners WHERE id = 1')).payout_summary).toBe('ACH to checking account ending 7766');
    const page = await admin.get('/admin/fees/1');
    expect(page.text).toContain('99887766');
    expect(page.text).toContain('Record a payment');
    expect((await admin.post('/admin/fees/1/pay', { paid_on: '2026-12-09', method: 'ACH', fee: String(owed[0].id) })).status).toBe(302);
    const csv = await admin.get('/admin/fees/1099.csv?year=2026');
    expect(csv.text).toContain('Two Men Moving LLC');
    expect(csv.text).toContain('123456789');
    // Statements and the leaderboard.
    const st = await jo.get('/earnings/statement?month=2026-12');
    expect(st.text).toContain('Referral fee statement');
    expect(st.text).toContain('December 2026');
    expect((await admin.get('/admin')).text).toContain('Top moving companies in');
  });

  it('records changes in the audit log', async () => {
    const rows = await q(`SELECT action FROM audit_log ORDER BY id`);
    const actions = rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['partner.created', 'user.created', 'partner.deactivated', 'login', 'partner.signed_up', 'partner.approved', 'team.member_added', 'team.member_deactivated']));
  });
});
