// A moving company's public quote page (/q/<slug>), and its marketing kit: the quote link, a QR code,
// ready-made texts, a website badge and a printable flyer.
// The public page never asks for the customer's phone or email: the lead goes in under the moving company's
// contact, with a note that Ship Guy doesn't contact the customer. The company books it with its customer.
import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import QRCode from 'qrcode';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { one, q } from '../db.js';
import { bookingStatus, LeadApiError, quoteConfig, saveLead, vehicles } from '../lead-api.js';
import { keyFor, quotePageCsp } from '../widget.js';
import { publicPage } from './html.js';
import { requireUser } from './auth.js';
import { quoteForm } from './quote-form.js';
import { html, icon, raw, render } from './ui.js';

export const share = Router();

const linkFor = (slug: string) => `${config.publicUrl()}/q/${slug}`;
const newSlug = () => randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8).padEnd(8, '7');

/** The company's contact for leads from its public page: its contact phone and email, else its owner's email. */
async function moverContact(p: any) {
  const owner = await one('SELECT name, email FROM users WHERE partner_id = $1 AND is_owner AND active ORDER BY id LIMIT 1', [p.id]);
  return { name: p.contact_name || owner?.name || p.name, phone: p.contact_phone || '', email: p.contact_email || owner?.email || '' };
}
const contactReady = (c: { phone: string; email: string }) => c.phone.replace(/\D/g, '').length >= 10 && /@/.test(c.email);

async function livePartner(slug: string) {
  if (!/^[a-z0-9]{6,16}$/.test(slug)) return null;
  const p = await one('SELECT * FROM partners WHERE share_slug = $1 AND share_enabled AND active AND approved', [slug]);
  return p && keyFor(p) ? p : null;
}

// ---------- Public quote page ----------

const notFound = (res: Response) =>
  res.status(404).send(publicPage({ title: 'Quote page not found · Ship Guy' }, html`<div class="pub-hero"><h1>This quote page isn't available</h1><p>Ask your moving company for a new link.</p></div>`));

share.get('/q/:slug', async (req, res) => {
  const p = await livePartner(req.params.slug);
  if (!p) return notFound(res);
  const c = await moverContact(p);
  res.set('Content-Security-Policy', quotePageCsp()).set('Cache-Control', 'no-store');
  res.send(
    publicPage(
      { title: `Car shipping quote · ${p.name} and Ship Guy`, partner: p.name, head: raw('<script src="/assets/quote.js" defer></script>') },
      html`<div class="pub-hero"><h1>Shipping your car with your move?</h1><p>${p.name} works with Ship Guy to ship vehicles door to door. Get your price in seconds.</p></div>
${quoteForm({ public: { api: `/q/${p.share_slug}/api`, mover: p.name, bookNote: `To book this shipment, contact ${p.name}${c.phone ? ` at ${c.phone}` : ''}. They'll set it up with Ship Guy for you.` } })}
<div class="trust" style="margin-top:18px"><span>${icon('shield', 16)}Licensed, insured carriers</span><span>${icon('car', 16)}Open and enclosed transport</span><span>${icon('check', 16)}Door to door, all 50 states</span></div>`,
    ),
  );
});

share.get('/q/:slug/api/config', async (req, res) => {
  const p = await livePartner(req.params.slug);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json((await quoteConfig(keyFor(p)!).catch(() => null)) ?? {});
});

share.get('/q/:slug/api/vehicles/:what', async (req, res) => {
  const what = req.params.what;
  if (!(await livePartner(req.params.slug)) || !['years', 'makes', 'models'].includes(what)) return res.status(404).json({ error: 'Not found' });
  const params: Record<string, string> = {};
  for (const k of ['year', 'make']) if (typeof req.query[k] === 'string') params[k] = String(req.query[k]).slice(0, 60);
  try {
    res.set('Cache-Control', 'public, max-age=3600').json(await vehicles(what as 'years' | 'makes' | 'models', params));
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// At most 8 quotes an hour from one connection, and 100 a day per company.
const recent = new Map<string, number[]>();
const throttled = (ip: string) => {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 3600_000);
  recent.set(ip, list);
  if (list.length >= 8) return true;
  list.push(now);
  return false;
};
export const resetShareThrottle = () => recent.clear();

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

share.post('/q/:slug/api/save', async (req, res) => {
  const p = await livePartner(req.params.slug);
  if (!p) return res.status(404).json({ error: 'This quote page isn\'t available.' });
  const b = req.body ?? {};
  if (str(b.fax, 50)) return res.status(400).json({ error: 'Please try again.' });
  if (throttled(req.ip ?? 'unknown')) return res.status(429).json({ error: `Too many quotes from this connection. Please contact ${p.name}.` });
  const day = await one(`SELECT count(*)::int AS n FROM quotes WHERE partner_id = $1 AND source = 'link' AND created_at > now() - interval '1 day'`, [p.id]);
  if (day.n >= 100) return res.status(429).json({ error: `Online quotes are busy right now. Please contact ${p.name}.` });
  const origin = str(b.origin_zip, 5), dest = str(b.destination_zip, 5), year = Number(b.year), make = str(b.make, 60), model = str(b.model, 80);
  const ref = str(b.customer_ref, 120);
  const timeframe = /^[a-z0-9_]{1,40}$/.test(str(b.timeframe, 40)) ? str(b.timeframe, 40) : null;
  const shipDate = /^\d{4}-\d{2}-\d{2}$/.test(str(b.ship_date, 10)) ? str(b.ship_date, 10) : null;
  const problems = [
    !/^\d{5}$/.test(origin) && 'pickup ZIP',
    !/^\d{5}$/.test(dest) && 'delivery ZIP',
    !(Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() + 2) && 'year',
    !make && 'make',
    !model && 'model',
  ].filter(Boolean);
  if (problems.length) return res.status(400).json({ error: `Please check: ${problems.join(', ')}.` });
  const c = await moverContact(p);
  if (!contactReady(c)) return res.status(503).json({ error: `Online quotes aren't set up yet. Please contact ${p.name}.` });
  const transport = b.transport === 'enclosed' ? 'enclosed' : 'open';
  const vehicle = `${year} ${make} ${model}`;
  const token = randomBytes(16).toString('hex');
  const row = await one(
    `INSERT INTO quotes (partner_id, user_id, customer_name, customer_phone, customer_email, origin_zip, destination_zip, vehicle, transport, operable, source, token)
     VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,'link',$10) RETURNING id`,
    [p.id, ref ? `${ref} (quote link)` : 'Quote link', c.phone, c.email, origin, dest, vehicle, transport, b.operable !== 'no', token],
  );
  const [first, ...rest] = c.name.split(/\s+/);
  try {
    const lead = await saveLead(keyFor(p)!, {
      first_name: first || p.name, last_name: rest.join(' ') || p.name, phone: c.phone, email: c.email,
      origin_zip: origin, destination_zip: dest, transport, timeframe, ship_date: timeframe ? null : shipDate,
      year, make, model, vehicle_type: str(b.vehicle_type, 40) || null, operable: b.operable !== 'no',
      comments: `MOVING PARTNER QUOTE: do not contact the end customer. A customer of ${p.name} priced this on the company's Ship Guy quote page${ref ? ` (gave the name "${ref}")` : ''}. ${p.name} books it with them; work only with ${c.name} at ${c.phone} / ${c.email}.`,
    });
    await q('UPDATE quotes SET crm_lead_id = $2 WHERE id = $1', [row.id, lead.id]);
    res.json({ quote_id: `${row.id}-${token}` });
  } catch (e) {
    await q(`UPDATE quotes SET status = 'failed' WHERE id = $1`, [row.id]);
    if (e instanceof LeadApiError) return res.status(502).json({ error: `We couldn't price this online. Please contact ${p.name}.` });
    throw e;
  }
});

share.get('/q/:slug/api/status/:id', async (req, res) => {
  const p = await livePartner(req.params.slug);
  const [id, token] = String(req.params.id).split('-');
  const qt = p && /^\d+$/.test(id) && token ? await one(`SELECT * FROM quotes WHERE id = $1 AND partner_id = $2 AND source = 'link' AND token = $3`, [Number(id), p.id, token]) : null;
  if (!qt) return res.status(404).json({ error: 'Not found' });
  // The booking link stays with the moving company: it books the shipment with its customer.
  const out = (state: string, price: number | null) => res.json({ state, price, bookingLink: null });
  if (qt.status !== 'sent' || !qt.crm_lead_id) return out(qt.status === 'sent' ? 'failed' : qt.status, qt.price);
  const s = await bookingStatus(keyFor(p)!, qt.crm_lead_id).catch(() => null);
  if (!s) return out('pending', null);
  const state = s.priceReady && s.price ? 'priced' : s.manualReview ? 'manual' : s.priceFailed ? 'failed' : 'pending';
  if (state !== 'pending') {
    await q(`UPDATE quotes SET status = $2, price = coalesce($3, price), priced_at = CASE WHEN $2 = 'priced' THEN now() ELSE priced_at END WHERE id = $1`, [qt.id, state, state === 'priced' ? s.price : null]);
  }
  out(state, state === 'priced' ? s.price : null);
});

// ---------- Marketing kit (signed-in moving company) ----------

const myPartner = (req: Request) => one('SELECT * FROM partners WHERE id = $1', [req.user!.partner_id]);
const qrSvg = (text: string, width = 180) => QRCode.toString(text, { type: 'svg', margin: 1, width, color: { dark: '#0229a2', light: '#ffffff' } });

share.get('/marketing', requireUser('partner'), async (req, res) => {
  const p = await myPartner(req);
  const owner = req.user!.is_owner;
  const c = await moverContact(p);
  const on = Boolean(p.approved && p.share_enabled && p.share_slug && keyFor(p));
  const link = p.share_slug ? linkFor(p.share_slug) : '';
  const text = `Moving soon? We can ship your car too. Get an instant car shipping price from our partner Ship Guy: ${link}`;
  const email = `Subject: Shipping your car with your move\n\nHi,\n\nIf you'd like your vehicle shipped to your new home, our partner Ship Guy moves cars door to door in all 50 states, on open or enclosed trailers.\n\nGet your price in seconds here: ${link}\n\nReply to this email or call us when you're ready to book, and we'll set it up for you.\n\n${p.name}`;
  const badge = `<a href="${link}" target="_blank" rel="noopener"><img src="${config.publicUrl()}/badge/${p.share_slug ?? ''}.svg" alt="Car shipping by Ship Guy" width="270" height="64"></a>`;
  render(
    req,
    res,
    'Marketing',
    html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>Marketing kit</h1><p class="lede">Give your customers a way to price their car shipment themselves. Every quote from your link is credited to ${p.name}, and Ship Guy never contacts your customer.</p></div></div>
<div class="mk-card"><div class="mk-row"><div style="flex:1;min-width:260px"><h3>Your quote link ${on ? html`<span class="pill st-closed">On</span>` : html`<span class="pill st-lost">Off</span>`}</h3>
${on ? html`<p class="muted">Share it in texts, emails, estimates and on your website. Customers see the price; to book, they come back to you.</p><input readonly value="${link}" aria-label="Your quote link">
<p><a class="btn secondary" href="${link}" target="_blank" rel="noopener">${icon('arrow', 16)}Open it</a> <a class="btn secondary" href="/marketing/flyer">${icon('list', 16)}Printable flyer</a></p>`
      : html`<p class="muted">${!p.approved ? 'Available once Ship Guy approves your account.' : !keyFor(p) ? 'Available once Ship Guy finishes setting up your account.' : !contactReady(c) ? 'Add your company phone and email (ask Ship Guy) to turn it on: that\'s who Ship Guy works with on these quotes.' : 'Turn it on to get a link you can share with your customers.'}</p>`}
${owner && p.approved && keyFor(p) ? html`<form method="post" action="/marketing/link" class="inline"><input type="hidden" name="on" value="${on ? 'no' : 'yes'}"><button class="${on ? 'secondary' : ''}"${!on && !contactReady(c) ? raw(' disabled') : ''}>${on ? 'Turn the link off' : 'Turn on my quote link'}</button></form>` : !owner ? html`<p class="muted">Your company's owner login can turn the link on or off.</p>` : ''}</div>
${on ? html`<div class="mk-qr">${raw(await qrSvg(link))}<div class="muted" style="text-align:center;font-size:12px">Scan to get a price</div></div>` : ''}</div></div>
${on ? html`<div class="mk-grid">
<div class="mk-card"><h3>Text message</h3><textarea rows="4" readonly>${text}</textarea></div>
<div class="mk-card"><h3>Email to your customer</h3><textarea rows="9" readonly>${email}</textarea></div>
<div class="mk-card"><h3>Badge for your website</h3><p><img src="/badge/${p.share_slug}.svg" alt="Car shipping by Ship Guy" width="270" height="64"></p><p class="muted">Paste this into your site's HTML:</p><textarea rows="4" readonly>${badge}</textarea></div>
<div class="mk-card"><h3>What to say on the phone</h3><p>"Are you bringing a car with you? We partner with Ship Guy, a licensed and insured auto transporter. I can get you a price right now, and we'll handle the booking with your move."</p></div>
</div>` : ''}`,
    { active: '/marketing' },
  );
});

share.post('/marketing/link', requireUser('partner'), async (req, res) => {
  if (!req.user!.is_owner) return res.status(403).send('Only your company\'s owner login can change this.');
  const p = await myPartner(req);
  const on = req.body.on === 'yes';
  if (on && (!p.approved || !keyFor(p) || !contactReady(await moverContact(p)))) return res.redirect('/marketing');
  await q('UPDATE partners SET share_enabled = $2, share_slug = coalesce(share_slug, $3) WHERE id = $1', [p.id, on, newSlug()]);
  await audit(req.user!.id, on ? 'share.on' : 'share.off', 'partner', p.id, null, req.ip);
  res.redirect('/marketing');
});

share.get('/marketing/flyer', requireUser('partner'), async (req, res) => {
  const p = await myPartner(req);
  if (!p.share_enabled || !p.share_slug) return res.redirect('/marketing');
  const c = await moverContact(p);
  const link = linkFor(p.share_slug);
  res.send(
    publicPage(
      { title: `Car shipping flyer · ${p.name}`, bare: true },
      html`<p class="print-note">Print this page, or save it as a PDF from your browser's Print menu. <a href="/marketing">Back to the marketing kit</a></p>
<div class="flyer"><div class="flyer-top"><img src="/brand/ship-guy-logo.png" alt="Ship Guy"><h1>Moving? We'll ship your car too.</h1><p>${p.name} partners with Ship Guy for door-to-door vehicle shipping.</p></div>
<div class="flyer-body"><ul><li><b>Instant price</b>: scan the code or visit the link</li><li><b>Licensed, insured carriers</b> in all 50 states</li><li><b>Open or enclosed</b> trailers, running or not</li><li><b>One call</b>: we book it together with your move</li></ul>
<div class="flyer-qr">${raw(await qrSvg(link, 190))}<div>${link.replace(/^https?:\/\//, '')}</div></div></div>
<div class="flyer-foot"><b>${p.name}</b><span>${c.phone}${c.phone && c.email ? ' · ' : ''}${c.email}</span></div></div>`,
    ),
  );
});

// A small badge a moving company can put on its website.
share.get('/badge/:file', async (req, res) => {
  const slug = String(req.params.file).replace(/\.svg$/, '');
  const p = /^[a-z0-9]{6,16}$/.test(slug) ? await one('SELECT name FROM partners WHERE share_slug = $1', [slug]) : null;
  if (!p) return res.status(404).send('Not found');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="270" height="64" viewBox="0 0 270 64"><rect width="270" height="64" rx="12" fill="#0229a2"/><text x="18" y="27" font-family="Arial,Helvetica,sans-serif" font-size="12" fill="#c8d4ff">Moving your car too?</text><text x="18" y="47" font-family="Arial,Helvetica,sans-serif" font-size="17" font-weight="bold" fill="#fff">Car shipping by Ship Guy</text><path d="M244 26l8 6-8 6" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  res.set('Content-Type', 'image/svg+xml').set('Cache-Control', 'public, max-age=86400').set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'").send(svg);
});
