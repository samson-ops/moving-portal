// Moving company screens: get a quote (the shipguy.com widget, on the partner's own lead source) and their referrals.
import { Router, type Request } from 'express';
import { config } from '../config.js';
import { one } from '../db.js';
import { crmConfigured, referralsFor, STAGE_LABEL, summarize, type Referral } from '../referrals.js';
import { keyFor, quotePageCsp, widgetOrigin, widgetSrc } from '../widget.js';
import { fmtDate, money } from './html.js';
import { requireUser } from './auth.js';
import { emptyState, html, icon, kpi, raw, render, sel } from './ui.js';

export const partner = Router();
partner.use(requireUser('partner'));

const myPartner = (req: Request) => one('SELECT * FROM partners WHERE id = $1', [req.user!.partner_id]);

const help = () =>
  config.supportPhone()
    ? html`Questions about a quote? Call Ship Guy at <a href="tel:${config.supportPhone().replace(/[^\d+]/g, '')}">${config.supportPhone()}</a>.`
    : html`Questions about a quote? Contact your Ship Guy rep.`;

const pending = (req: Request, title: string, name: string) =>
  html`<div class="ph"><div><p class="eyebrow">${name}</p><h1>${title}</h1></div></div>
${emptyState('clock', 'Thanks for signing up! Your account is being reviewed', `Ship Guy is reviewing ${name}'s partner account, usually within one business day. We'll call you when it's ready, and you can start quoting right here.`)}
<p class="muted" style="text-align:center">${help()}</p>`;

partner.get('/quote', async (req, res) => {
  const p = await myPartner(req);
  if (!p.approved) return render(req, res, 'Get a quote', pending(req, 'Get a quote', p.name));
  const key = keyFor(p);
  if (!key) {
    return render(req, res, 'Get a quote', html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>Get a quote</h1></div></div>
${emptyState('car', 'Quoting is being set up', 'Ship Guy is finishing your account. You will be able to quote here shortly.')}`);
  }
  res.set('Content-Security-Policy', quotePageCsp());
  render(
    req,
    res,
    'Get a quote',
    html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>Get a car shipping quote</h1>
<p class="lede">Enter your customer's pickup and delivery, their vehicle and dates. The price is live${p.widget_key ? html`, and when your customer books, the shipment is credited to ${p.name}` : ''}.</p></div>
</div>
<div class="trust"><span>${icon('shield', 16)}Licensed, insured carriers</span><span>${icon('car', 16)}Open and enclosed transport</span><span>${icon('check', 16)}Door to door, all 50 states</span><span>${icon('dollar', 16)}Free, no-obligation quotes</span></div>
<ol class="steps"><li><span>1</span><div><b>Quote</b>Enter the move and the vehicle for a live price.</div></li>
<li><span>2</span><div><b>Your customer books</b>They confirm online or with a Ship Guy agent.</div></li>
<li><span>3</span><div><b>We ship, you're credited</b>Track it under My referrals, from pickup to delivery.</div></li></ol>
<div class="quote-wrap"><div class="qw-head"><b>Instant car shipping quote</b><span class="live">Live pricing</span></div><iframe class="quote-widget" src="${widgetSrc(key)}" data-origin="${widgetOrigin()}" title="Ship Guy car shipping quote" width="100%"></iframe></div>
<p class="muted">${help()}</p>`,
    { head: raw('<script src="/assets/widget-resize.js" defer></script>') },
  );
});

const STAGES = ['all', 'quoting', 'booked', 'shipping', 'closed', 'lost'] as const;

export function referralsTable(rows: Referral[], tz = config.businessTz()) {
  const created = (t: string) => (t ? new Date(t).toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric' }) : '');
  return html`<table class="stack"><tr><th>Quoted</th><th>Lead #</th><th>Customer</th><th>Route</th><th>Vehicle</th><th>Pickup</th><th>Status</th><th class="num">Price</th></tr>
${rows.map((r) => html`<tr><td data-l="Quoted" class="nowrap">${created(r.created_at)}</td><td data-l="Lead #"><b>${r.lead_number}</b></td><td data-l="Customer">${r.customer}</td>
<td data-l="Route">${r.route}</td><td data-l="Vehicle">${r.vehicles}${r.vehicles_count > 1 ? html` <span class="muted">(${r.vehicles_count})</span>` : ''}<div class="muted">${r.trailer}</div></td>
<td data-l="Pickup" class="nowrap">${r.delivered_at ? html`Delivered ${fmtDate(r.delivered_at)}` : r.picked_up_at ? html`Picked up ${fmtDate(r.picked_up_at)}` : fmtDate(r.pickup_date)}</td>
<td data-l="Status"><span class="pill st-${r.stage}">${STAGE_LABEL[r.stage] ?? r.status}</span></td>
<td class="num">${r.price !== null ? money(r.price * 100).replace(/\.00$/, '') : ''}${r.booked ? '' : html`<div class="muted">quote</div>`}</td></tr>`)}
</table>`;
}

/** Start of the window shown: the last 12 months by default. */
export const sinceDate = (months: number) => {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
};

partner.get('/quotes', async (req, res) => {
  const p = await myPartner(req);
  if (!p.approved) return render(req, res, 'My referrals', pending(req, 'My referrals', p.name));
  const stage = (STAGES as readonly string[]).includes(String(req.query.stage)) ? String(req.query.stage) : 'all';
  const head = html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>My referrals</h1><p class="lede">Every customer you quoted through the portal in the last 12 months, and where their shipment is now.</p></div>
<div class="row"><a class="btn" href="/quote">${icon('plus', 16)}New quote</a></div></div>`;
  if (!p.lead_source_id || !crmConfigured()) {
    return render(req, res, 'My referrals', html`${head}${emptyState('list', 'Nothing to show yet', 'Your referrals will appear here once Ship Guy finishes setting up your account.')}`);
  }
  let rows: Referral[];
  try {
    rows = await referralsFor(p.lead_source_id, sinceDate(12));
  } catch (e) {
    console.error('[referrals]', e);
    return render(req, res, 'My referrals', html`${head}${emptyState('alert', 'Referrals are unavailable right now', 'We could not reach Ship Guy\'s system. Try again in a few minutes.')}`, { status: 503 });
  }
  const s = summarize(rows);
  const shown = stage === 'all' ? rows : rows.filter((r) => r.stage === stage);
  render(
    req,
    res,
    'My referrals',
    html`${head}<div class="kpis">
${kpi({ href: '/quotes', color: 'blue', ico: 'list', label: 'Quotes', n: s.total, sub: 'Last 12 months' })}
${kpi({ href: '/quotes?stage=booked', color: 'violet', ico: 'car', label: 'Booked', n: s.booked, sub: 'Booked or in transit' })}
${kpi({ href: '/quotes?stage=closed', color: 'green', ico: 'check', label: 'Delivered', n: s.delivered, sub: 'Completed shipments' })}
${kpi({ color: 'amber', ico: 'dollar', label: 'Booked value', n: money(s.bookedValue * 100).replace(/\.00$/, ''), sub: p.commission_note ? `Your commission: ${p.commission_note}` : 'Shipments booked' })}
</div>
<form class="filters" method="get"><select name="stage">${STAGES.map((st) => html`<option value="${st}"${sel(stage, st)}>${st === 'all' ? 'All statuses' : STAGE_LABEL[st]}</option>`)}</select><button class="secondary">Show</button></form>
${shown.length ? referralsTable(shown) : emptyState('car', stage === 'all' ? 'No quotes yet' : 'None in this status', 'Quotes you run for your customers show up here, with their status.', ['/quote', 'Get a quote'])}`,
  );
});
