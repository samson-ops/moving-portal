// Ship Guy admin: dashboard, moving companies, logins, audit log.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { tempPassword } from '../passwords.js';
import { one, q } from '../db.js';
import { crmConfigured, referralsFor, summarize, type Referral } from '../referrals.js';
import { email as readEmail, InputError, optInt, optStr, required, website, widgetKey } from '../validate.js';
import { config } from '../config.js';
import { keyFor, quotePageCsp, widgetOrigin, widgetSrc } from '../widget.js';
import { fmtTime, money, pill } from './html.js';
import { endAllSessions, hashPassword, requireUser } from './auth.js';
import { referralsTable, sinceDate } from './partner-routes.js';
import { quoteForm } from './quote-form.js';
import { emptyState, html, icon, intParam, kpi, raw, render, sel, val } from './ui.js';

export const admin = Router();
admin.use(requireUser('admin'));

const dollars = (n: number) => money(n * 100).replace(/\.00$/, '');

/** Each active partner's referral summary; a CRM failure for one partner doesn't break the page. */
async function partnerStats(partners: any[]) {
  return Promise.all(
    partners.map(async (p) => {
      if (!p.lead_source_id || !crmConfigured()) return { p, s: null, rows: [] as Referral[], err: false };
      try {
        const rows = await referralsFor(p.lead_source_id, sinceDate(12));
        return { p, s: summarize(rows), rows, err: false };
      } catch (e) {
        console.error('[referrals]', p.id, e);
        return { p, s: null, rows: [] as Referral[], err: true };
      }
    }),
  );
}

const setupState = (p: any) =>
  !p.active ? pill('inactive', 'off') : !p.approved ? pill('submitted', 'awaiting approval') : p.lead_source_id && p.widget_key ? pill('active', 'live') : keyFor(p) ? pill('pending', 'shared key') : pill('pending', 'needs setup');

/** This month, per company: quotes (CRM leads plus portal quotes that never reached the CRM), shipments paid for, conversion, fees earned. */
async function leaderboard(stats: { p: any; rows: Referral[] }[]) {
  const start = new Date(new Date().toLocaleString('en-US', { timeZone: config.businessTz() }));
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const since = start.getTime();
  const local = await q(`SELECT partner_id, count(*)::int AS n FROM quotes WHERE partner_id IS NOT NULL AND crm_lead_id IS NULL AND created_at >= date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1 GROUP BY partner_id`, [config.businessTz()]);
  const fees = await q(`SELECT partner_id, coalesce(sum(fee_cents), 0)::int AS c FROM referral_fees WHERE status <> 'void' AND earned_at >= date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1 GROUP BY partner_id`, [config.businessTz()]);
  return stats
    .map(({ p, rows }) => {
      const quotes = rows.filter((r) => Date.parse(r.created_at) >= since).length + (local.find((l) => l.partner_id === p.id)?.n ?? 0);
      const paid = rows.filter((r) => r.paid_at && Date.parse(r.paid_at) >= since && r.stage !== 'lost');
      return { p, quotes, booked: paid.length, value: paid.reduce((a, r) => a + (r.price ?? 0), 0), fees: fees.find((f) => f.partner_id === p.id)?.c ?? 0 };
    })
    .filter((r) => r.quotes || r.booked)
    .sort((a, b) => b.booked - a.booked || b.value - a.value || b.quotes - a.quotes);
}

admin.get('/', async (req, res) => {
  const partners = await q(`SELECT p.*, (SELECT count(*) FROM users u WHERE u.partner_id = p.id AND u.active) AS logins FROM partners p WHERE p.active ORDER BY p.name`);
  const stats = await partnerStats(partners.filter((p) => p.approved));
  const waiting = partners.filter((p) => !p.approved);
  const recentSignups = await q(`SELECT id, name, contact_name, contact_phone, city_state, moves_per_month, approved, created_at FROM partners WHERE self_signup AND created_at > now() - interval '30 days' ORDER BY created_at DESC LIMIT 10`);
  const board = await leaderboard(stats);
  const month = new Date().toLocaleDateString('en-US', { timeZone: config.businessTz(), month: 'long' });
  const tot = stats.reduce((a, x) => (x.s ? { total: a.total + x.s.total, booked: a.booked + x.s.booked, delivered: a.delivered + x.s.delivered, value: a.value + x.s.bookedValue } : a), { total: 0, booked: 0, delivered: 0, value: 0 });
  render(
    req,
    res,
    'Dashboard',
    html`<div class="ph"><div><p class="eyebrow">Moving partners</p><h1>Referrals</h1><p class="lede">Quotes and shipments from your moving companies over the last 12 months.</p></div>
<div class="row"><a class="btn" href="/admin/partners/new">${icon('plus', 16)}Add a moving company</a></div></div>
${crmConfigured() ? '' : html`<div class="flash err">${icon('alert', 18)}<span>The CRM connection isn't set (CRM_MCP_URL and CRM_MCP_KEY), so referral numbers can't be shown. Quoting still works.</span></div>`}
<div class="kpis">
${kpi({ href: '/admin/partners', color: 'blue', ico: 'building', label: 'Moving companies', n: partners.length - waiting.length, sub: waiting.length ? `${waiting.length} awaiting approval` : 'Active' })}
${kpi({ color: 'violet', ico: 'list', label: 'Quotes', n: tot.total, sub: 'Last 12 months' })}
${kpi({ color: 'amber', ico: 'car', label: 'Booked', n: tot.booked, sub: dollars(tot.value) + ' booked value' })}
${kpi({ color: 'green', ico: 'check', label: 'Delivered', n: tot.delivered, sub: 'Completed shipments' })}
</div>
${recentSignups.length ? html`<h2>New sign-ups</h2>
<table class="stack"><tr><th>Signed up</th><th>Company</th><th>Contact</th><th>Where</th><th>Moves / month</th><th></th></tr>
${recentSignups.map((s) => html`<tr><td data-l="Signed up" class="nowrap">${fmtTime(s.created_at)}</td><td data-l="Company"><a href="/admin/partners/${s.id}"><b>${s.name}</b></a></td><td data-l="Contact">${s.contact_name}<div class="muted">${s.contact_phone}</div></td><td data-l="Where">${s.city_state ?? ''}</td><td data-l="Moves">${s.moves_per_month ?? ''}</td>
<td>${s.approved ? pill('active', 'approved') : html`<form method="post" action="/admin/partners/${s.id}/approve" class="inline"><button>Approve</button></form>`}</td></tr>`)}</table>` : ''}
<h2>Top moving companies in ${month}</h2>
${board.length ? html`<div class="tw"><table class="stack"><tr><th>#</th><th>Company</th><th class="num">Quotes</th><th class="num">Booked</th><th class="num">Conversion</th><th class="num">Booked value</th><th class="num">Fees earned</th></tr>
${board.map((r, i) => html`<tr><td data-l="#"><span class="rank r${i + 1}">${i + 1}</span></td><td data-l="Company"><a href="/admin/partners/${r.p.id}"><b>${r.p.name}</b></a></td><td class="num">${r.quotes}</td><td class="num"><b>${r.booked}</b></td>
<td class="num">${r.quotes ? `${Math.round((r.booked / r.quotes) * 100)}%` : '–'}</td><td class="num">${dollars(r.value)}</td><td class="num">${money(r.fees)}</td></tr>`)}</table></div>` : html`<p class="muted">No quotes from moving companies yet this month.</p>`}
<h2>By moving company</h2>
<table class="stack"><tr><th>Company</th><th>Setup</th><th class="num">Logins</th><th class="num">Quotes</th><th class="num">Booked</th><th class="num">Delivered</th><th class="num">Booked value</th></tr>
${stats.map(({ p, s, err }) => html`<tr><td data-l="Company"><a href="/admin/partners/${p.id}"><b>${p.name}</b></a></td><td data-l="Setup">${setupState(p)}</td><td class="num">${p.logins}</td>
${s ? html`<td class="num">${s.total}</td><td class="num">${s.booked}</td><td class="num">${s.delivered}</td><td class="num">${dollars(s.bookedValue)}</td>` : html`<td colspan="4" class="muted">${err ? 'CRM unavailable' : 'No lead source linked'}</td>`}</tr>`)}
${partners.length ? '' : html`<tr><td colspan="7" class="empty-cell">${emptyState('building', 'No moving companies yet', 'Add your first referral partner to give them a login.', ['/admin/partners/new', 'Add a moving company'])}</td></tr>`}</table>`,
  );
});

// ---------- Pricing: the quote widget exactly as a moving company sees it ----------

admin.get('/pricing', async (req, res) => {
  const partners = await q(`SELECT id, name, widget_key FROM partners WHERE active AND approved ORDER BY name`);
  const pick = intParam(req.query.partner);
  const chosen = pick ? partners.find((p) => p.id === pick) : null;
  const key = chosen ? keyFor(chosen) : config.widgetDefaultKey() || null;
  const whose = chosen ? (chosen.widget_key ? `${chosen.name}'s own lead source` : 'the shared Ship Guy key (this company has no key of its own yet)') : 'the shared Ship Guy key';
  const picker = html`<form class="filters" method="get" action="/admin/pricing"><label for="pp" class="muted" style="margin:0">See it as</label>
<select id="pp" name="partner"><option value="">Shared Ship Guy key</option>${partners.map((p) => html`<option value="${p.id}"${sel(pick, String(p.id))}>${p.name}</option>`)}</select><button class="secondary">Show</button></form>`;
  if (!key) {
    return render(req, res, 'Pricing', html`<div class="ph"><div><p class="eyebrow">Pricing</p><h1>Quote widget</h1></div></div>${picker}
${emptyState('dollar', 'No widget key to show', 'Set WIDGET_DEFAULT_KEY in Render, or pick a moving company that has its own widget key.')}`, { active: '/admin/pricing' });
  }
  res.set('Content-Security-Policy', quotePageCsp());
  render(
    req,
    res,
    'Pricing',
    html`<div class="ph"><div><p class="eyebrow">Pricing</p><h1>Quote widget</h1>
<p class="lede">Exactly what a moving company sees on its Get a quote page, on ${whose}.</p></div></div>
${picker}
<div class="flash err">${icon('alert', 18)}<span>These are live prices. A quote you complete here creates a real lead in the CRM under ${chosen?.widget_key ? `${chosen.name}'s lead source` : 'the shared lead source'}. Use a test name if you're only checking prices.</span></div>
${config.quoteMode() === 'form' ? quoteForm({ apiQuery: chosen ? `partner=${chosen.id}` : '', partnerName: chosen?.name, contact: { name: req.user!.name, email: req.user!.email } }) : html`<div class="quote-wrap"><div class="qw-head"><b>Instant car shipping quote</b><span class="live">Live pricing</span></div><iframe class="quote-widget" src="${widgetSrc(key)}" data-origin="${widgetOrigin()}" title="Ship Guy car shipping quote" width="100%"></iframe></div>`}`,
    { active: '/admin/pricing', head: raw(config.quoteMode() === 'form' ? '<script src="/assets/quote.js" defer></script>' : '<script src="/assets/widget-resize.js" defer></script>') },
  );
});

// ---------- Moving companies ----------

admin.get('/partners', async (req, res) => {
  const partners = await q(`SELECT p.*, (SELECT count(*) FROM users u WHERE u.partner_id = p.id AND u.active) AS logins FROM partners p ORDER BY p.active DESC, p.name`);
  render(
    req,
    res,
    'Moving companies',
    html`<div class="ph"><div><p class="eyebrow">Partners</p><h1>Moving companies</h1><p class="lede">Each one quotes on its own CRM lead source, so every lead is credited to it.</p></div>
<div class="row"><a class="btn" href="/admin/partners/new">${icon('plus', 16)}Add a moving company</a></div></div>
<table class="stack"><tr><th>Company</th><th>Contact</th><th>CRM lead source</th><th>Setup</th><th class="num">Logins</th></tr>
${partners.map((p) => html`<tr><td data-l="Company"><a href="/admin/partners/${p.id}"><b>${p.name}</b></a></td><td data-l="Contact">${p.contact_name ?? ''}<div class="muted">${p.contact_phone ?? ''} ${p.contact_email ?? ''}</div></td>
<td data-l="Lead source">${p.lead_source_id ? `#${p.lead_source_id}` : html`<span class="muted">not linked</span>`}</td><td data-l="Setup">${setupState(p)}</td><td class="num">${p.logins}</td></tr>`)}
${partners.length ? '' : html`<tr><td colspan="5" class="empty-cell">${emptyState('building', 'No moving companies yet', 'Add your first referral partner.', ['/admin/partners/new', 'Add a moving company'])}</td></tr>`}</table>`,
    { active: '/admin/partners' },
  );
});

function partnerForm(action: string, v: Record<string, unknown>, submit: string) {
  return html`<form method="post" action="${action}" class="grid">
<label for="name">Company name</label><input id="name" name="name" value="${val(v, 'name')}" required>
<label for="cn">Contact name</label><input id="cn" name="contact_name" value="${val(v, 'contact_name')}">
<label for="ce">Contact email</label><input id="ce" name="contact_email" type="email" value="${val(v, 'contact_email')}">
<label for="cp">Contact phone</label><input id="cp" name="contact_phone" value="${val(v, 'contact_phone')}">
<label for="web">Website</label><input id="web" name="website" value="${val(v, 'website')}">
<label for="ls">CRM lead source ID</label><div><input id="ls" name="lead_source_id" inputmode="numeric" value="${val(v, 'lead_source_id')}">
<div class="hint muted">In the CRM: Settings › Lead Management › Lead sources. Make one source per moving company and enter its ID here.</div></div>
<label for="wk">Quote widget key</label><div><input id="wk" name="widget_key" value="${val(v, 'widget_key')}" autocomplete="off">
<div class="hint muted">That lead source's widget key: the part after <code class="key">api_key=</code> in its widget address.</div></div>
<label for="fee">Referral fee ($)</label><div><input id="fee" name="referral_fee" inputmode="decimal" value="${'referral_fee' in v ? val(v, 'referral_fee') : v.referral_fee_cents != null ? (Number(v.referral_fee_cents) / 100).toFixed(2).replace(/\.00$/, '') : ''}" placeholder="For example: 50">
<label class="check"><input type="checkbox" name="fee_per_vehicle" value="yes"${v.fee_per_vehicle === true || v.fee_per_vehicle === 'yes' ? raw(' checked') : ''}> Per vehicle (otherwise per shipment)</label>
<div class="hint muted">Earned once the customer pays Ship Guy. Shown under Referral fees and on the company's Earnings page. A change applies to new fees only.</div></div>
<label for="cm">Commission note</label><div><input id="cm" name="commission_note" value="${val(v, 'commission_note')}" placeholder="For example: $50 per delivered vehicle">
<div class="hint muted">Shown to the moving company on their referrals page. Leave empty to hide it.</div></div>
<label for="nt">Private notes</label><textarea id="nt" name="notes" rows="3">${val(v, 'notes')}</textarea>
<span></span><div><button>${submit}</button></div></form>`;
}

function feeCents(v: unknown) {
  const s = typeof v === 'string' ? v.trim().replace(/^\$/, '').replace(/,/g, '') : '';
  if (!s) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw new InputError('Referral fee must be a dollar amount, like 50 or 75.50.');
  return Math.round(Number(s) * 100);
}

function readPartner(b: any) {
  return {
    name: required(b.name, 'Company name', 200),
    contact_name: optStr(b.contact_name, 200),
    contact_email: readEmail(b.contact_email),
    contact_phone: optStr(b.contact_phone, 40),
    website: website(b.website),
    lead_source_id: optInt(b.lead_source_id, 'CRM lead source ID'),
    widget_key: widgetKey(b.widget_key),
    commission_note: optStr(b.commission_note, 200),
    referral_fee_cents: feeCents(b.referral_fee),
    fee_per_vehicle: b.fee_per_vehicle === 'yes',
    notes: optStr(b.notes, 2000),
  };
}

async function sourceTaken(leadSourceId: number | null, exceptId = 0) {
  if (!leadSourceId) return;
  const other = await one('SELECT name FROM partners WHERE lead_source_id = $1 AND id <> $2', [leadSourceId, exceptId]);
  if (other) throw new InputError(`Lead source #${leadSourceId} is already linked to ${other.name}. Each moving company needs its own.`);
}

const newPage = (req: Request, res: Response, v: Record<string, unknown> = {}, error?: string) =>
  render(req, res, 'Add a moving company', html`<div class="ph"><div><p class="eyebrow">Partners</p><h1>Add a moving company</h1></div></div>${partnerForm('/admin/partners', v, 'Add moving company')}`, { active: '/admin/partners', error, status: error ? 400 : 200 });

admin.get('/partners/new', (req, res) => newPage(req, res));

admin.post('/partners', async (req, res) => {
  try {
    const p = readPartner(req.body);
    await sourceTaken(p.lead_source_id);
    const r = await one(
      `INSERT INTO partners (name, contact_name, contact_email, contact_phone, website, lead_source_id, widget_key, commission_note, notes, referral_fee_cents, fee_per_vehicle)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [p.name, p.contact_name, p.contact_email, p.contact_phone, p.website, p.lead_source_id, p.widget_key, p.commission_note, p.notes, p.referral_fee_cents, p.fee_per_vehicle],
    );
    await audit(req.user!.id, 'partner.created', 'partner', r.id, { name: p.name, lead_source_id: p.lead_source_id }, req.ip);
    res.redirect(`/admin/partners/${r.id}?ok=partner_created`);
  } catch (e) {
    if (e instanceof InputError) return newPage(req, res, req.body, e.message);
    throw e;
  }
});


async function partnerPage(req: Request, res: Response, id: number, opts: { error?: string; values?: Record<string, unknown>; shown?: { email: string; password: string } } = {}) {
  const p = await one('SELECT * FROM partners WHERE id = $1', [id]);
  if (!p) return res.status(404).send('Not found');
  const users = await q('SELECT * FROM users WHERE partner_id = $1 ORDER BY active DESC, name', [id]);
  let refs: Referral[] | null = null;
  let refErr = '';
  if (p.lead_source_id && crmConfigured()) {
    try {
      refs = await referralsFor(p.lead_source_id, sinceDate(12));
    } catch (e) {
      console.error('[referrals]', e);
      refErr = 'The CRM could not be reached, so referrals can\'t be shown right now.';
    }
  }
  render(
    req,
    res,
    p.name,
    html`<div class="ph"><div><p class="eyebrow"><a href="/admin/partners">Moving companies</a></p><h1>${p.name} ${setupState(p)}</h1>
<p class="lede">${p.contact_name ?? ''}${p.contact_phone ? ` · ${p.contact_phone}` : ''}${p.contact_email ? ` · ${p.contact_email}` : ''}</p></div>
<div class="row">${keyFor(p) ? html`<a class="btn secondary" href="${widgetSrc(keyFor(p)!)}" target="_blank" rel="noopener">${icon('car', 16)}Open their quote widget</a>` : ''}
<form method="post" action="/admin/partners/${p.id}/active" class="inline"><input type="hidden" name="active" value="${p.active ? 'false' : 'true'}"><button class="${p.active ? 'danger' : 'secondary'}">${p.active ? 'Turn off' : 'Turn on'}</button></form></div></div>
${!p.approved ? html`<div class="flash err">${icon('alert', 18)}<span>${p.name} signed up on ${fmtTime(p.created_at)}${p.city_state ? ` from ${p.city_state}` : ''}${p.moves_per_month ? `, ${p.moves_per_month} moves a month` : ''}. Their staff can sign in but can't quote until you approve.</span>
<form method="post" action="/admin/partners/${p.id}/approve" class="inline" style="margin-left:auto"><button>Approve</button></form></div>` : ''}
${opts.shown ? html`<div class="flash"><div>Temporary password for ${opts.shown.email}: <span class="secret">${opts.shown.password}</span><br>
It's shown once. Give it to them by phone; they change it under My account after signing in.</div></div>` : ''}
${!p.lead_source_id || !p.widget_key ? html`<div class="flash err">${icon('alert', 18)}<span>${config.widgetDefaultKey() && !p.widget_key ? 'This company quotes on the shared Ship Guy widget, so its leads aren\'t credited to it. Enter its own CRM lead source and widget key below to track its referrals.' : 'Until a CRM lead source and its widget key are entered below, this company\'s staff can sign in but can\'t quote or see referrals.'}</span></div>` : ''}
<h2>Logins</h2>
<p class="muted">The owner can add and manage the rest of their team from their own portal, under My team.</p>
<table class="stack"><tr><th>Name</th><th>Email</th><th>2-step</th><th>Last sign-in</th><th></th></tr>
${users.map((u) => html`<tr><td data-l="Name">${u.name} ${u.is_owner ? pill('approved', 'owner') : ''} ${u.active ? '' : pill('inactive')}</td><td data-l="Email">${u.email}</td><td data-l="2-step">${u.totp_enabled ? 'On' : 'Off'}</td><td data-l="Last sign-in">${fmtTime(u.last_login_at) || 'never'}</td>
<td>${userButtons(u, `/admin/partners/${p.id}`)}</td></tr>`)}
${users.length ? '' : html`<tr><td colspan="5" class="muted">No logins yet. Add one below.</td></tr>`}</table>
<form method="post" action="/admin/partners/${p.id}/users" class="grid" style="margin-top:14px">
<label for="un">Name</label><input id="un" name="name" value="${val(opts.values, 'name')}" required>
<label for="ue">Email</label><input id="ue" name="email" type="email" value="${val(opts.values, 'email')}" required>
<span></span><div><button>Add login</button> <span class="hint">A temporary password is made for them.</span></div></form>
<h2>Referrals, last 12 months</h2>
${refErr ? html`<p class="muted">${refErr}</p>` : refs ? (refs.length ? referralsTable(refs) : html`<p class="muted">No leads from this source yet.</p>`) : html`<p class="muted">Link a CRM lead source to see their referrals here.</p>`}
<h2>Details</h2>
${partnerForm(`/admin/partners/${p.id}`, opts.values && 'lead_source_id' in opts.values ? opts.values : p, 'Save changes')}`,
    { active: '/admin/partners', error: opts.error, status: opts.error ? 400 : 200 },
  );
}

admin.get('/partners/:id', (req, res) => partnerPage(req, res, intParam(req.params.id)));

admin.post('/partners/:id', async (req, res) => {
  const id = intParam(req.params.id);
  if (!(await one('SELECT 1 FROM partners WHERE id = $1', [id]))) return res.status(404).send('Not found');
  try {
    const p = readPartner(req.body);
    await sourceTaken(p.lead_source_id, id);
    await q(
      `UPDATE partners SET name=$2, contact_name=$3, contact_email=$4, contact_phone=$5, website=$6, lead_source_id=$7, widget_key=$8, commission_note=$9, notes=$10, referral_fee_cents=$11, fee_per_vehicle=$12 WHERE id=$1`,
      [id, p.name, p.contact_name, p.contact_email, p.contact_phone, p.website, p.lead_source_id, p.widget_key, p.commission_note, p.notes, p.referral_fee_cents, p.fee_per_vehicle],
    );
    await audit(req.user!.id, 'partner.updated', 'partner', id, { name: p.name, lead_source_id: p.lead_source_id }, req.ip);
    res.redirect(`/admin/partners/${id}?ok=partner_updated`);
  } catch (e) {
    if (e instanceof InputError) return partnerPage(req, res, id, { error: e.message, values: req.body });
    throw e;
  }
});

admin.post('/partners/:id/active', async (req, res) => {
  const id = intParam(req.params.id);
  const on = req.body.active === 'true';
  const r = await one('UPDATE partners SET active = $2 WHERE id = $1 RETURNING id', [id, on]);
  if (!r) return res.status(404).send('Not found');
  if (!on) await q('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE partner_id = $1)', [id]);
  await audit(req.user!.id, on ? 'partner.activated' : 'partner.deactivated', 'partner', id, null, req.ip);
  res.redirect(`/admin/partners/${id}?ok=partner_updated`);
});

admin.post('/partners/:id/approve', async (req, res) => {
  const id = intParam(req.params.id);
  const r = await one('UPDATE partners SET approved = true, approved_at = now() WHERE id = $1 AND NOT approved RETURNING id', [id]);
  if (r) await audit(req.user!.id, 'partner.approved', 'partner', id, null, req.ip);
  res.redirect(`/admin/partners/${id}?ok=partner_approved`);
});

admin.post('/partners/:id/users', async (req, res) => {
  const id = intParam(req.params.id);
  if (!(await one('SELECT 1 FROM partners WHERE id = $1', [id]))) return res.status(404).send('Not found');
  try {
    const name = required(req.body.name, 'Name', 100);
    const email = readEmail(req.body.email, true)!;
    if (await one('SELECT 1 FROM users WHERE email = $1', [email])) throw new InputError('There is already a login with that email.');
    const password = tempPassword();
    // The company's first login is its owner: it can add the rest of the team itself.
    const u = await one(
      `WITH o AS (SELECT NOT EXISTS (SELECT 1 FROM users WHERE partner_id = $3 AND is_owner AND active) AS first)
       INSERT INTO users (email, name, role, partner_id, password_hash, is_owner, email_alerts)
       SELECT $1,$2,'partner',$3,$4, o.first, o.first FROM o RETURNING id`,
      [email, name, id, await hashPassword(password)],
    );
    await audit(req.user!.id, 'user.created', 'user', u.id, { email, role: 'partner', partner_id: id }, req.ip);
    await partnerPage(req, res, id, { shown: { email, password } });
  } catch (e) {
    if (e instanceof InputError) return partnerPage(req, res, id, { error: e.message, values: { name: req.body.name, email: req.body.email } });
    throw e;
  }
});

// ---------- Logins (shared actions) ----------

function userButtons(u: any, back: string) {
  return html`<div class="row">
${u.role === 'partner' ? html`<form method="post" action="/admin/users/${u.id}" class="inline"><input type="hidden" name="back" value="${back}"><input type="hidden" name="do" value="${u.is_owner ? 'unowner' : 'owner'}"><button class="secondary">${u.is_owner ? 'Remove owner' : 'Make owner'}</button></form>` : ''}
<form method="post" action="/admin/users/${u.id}" class="inline"><input type="hidden" name="back" value="${back}"><input type="hidden" name="do" value="reset_password"><button class="secondary">Reset password</button></form>
${u.totp_enabled ? html`<form method="post" action="/admin/users/${u.id}" class="inline"><input type="hidden" name="back" value="${back}"><input type="hidden" name="do" value="reset_2fa"><button class="secondary">Reset 2-step</button></form>` : ''}
<form method="post" action="/admin/users/${u.id}" class="inline"><input type="hidden" name="back" value="${back}"><input type="hidden" name="do" value="${u.active ? 'deactivate' : 'activate'}"><button class="${u.active ? 'danger' : 'secondary'}">${u.active ? 'Turn off' : 'Turn on'}</button></form></div>`;
}

async function usersPage(req: Request, res: Response, opts: { error?: string; values?: Record<string, unknown>; shown?: { email: string; password: string } } = {}) {
  const users = await q(`SELECT u.*, p.name AS partner_name FROM users u LEFT JOIN partners p ON p.id = u.partner_id ORDER BY u.active DESC, u.role, p.name NULLS FIRST, u.name`);
  render(
    req,
    res,
    'Logins',
    html`<div class="ph"><div><p class="eyebrow">Team</p><h1>Logins</h1><p class="lede">Ship Guy admins and every moving company login. Add a moving company's staff from its own page.</p></div></div>
${opts.shown ? html`<div class="flash"><div>Temporary password for ${opts.shown.email}: <span class="secret">${opts.shown.password}</span><br>It's shown once. Give it to them by phone or in person.</div></div>` : ''}
<table class="stack"><tr><th>Name</th><th>Email</th><th>Company</th><th>2-step</th><th>Last sign-in</th><th></th></tr>
${users.map((u) => html`<tr><td data-l="Name">${u.name} ${u.active ? '' : pill('inactive')}${u.locked_until && new Date(u.locked_until) > new Date() ? html` ${pill('pending', 'locked')}` : ''}</td>
<td data-l="Email">${u.email}</td><td data-l="Company">${u.partner_id ? html`<a href="/admin/partners/${u.partner_id}">${u.partner_name}</a>` : 'Ship Guy (admin)'}</td><td data-l="2-step">${u.totp_enabled ? 'On' : 'Off'}</td><td data-l="Last sign-in">${fmtTime(u.last_login_at) || 'never'}</td>
<td>${u.id === req.user!.id ? html`<span class="muted">you</span>` : userButtons(u, '/admin/users')}</td></tr>`)}
</table>
<h2>Add a Ship Guy admin</h2>
<form method="post" action="/admin/users" class="grid">
<label for="n">Name</label><input id="n" name="name" value="${val(opts.values, 'name')}" required>
<label for="e">Email</label><input id="e" name="email" type="email" value="${val(opts.values, 'email')}" required>
<span></span><div><button>Create admin login</button> <span class="hint">Admins see every moving company and its referrals.</span></div></form>`,
    { active: '/admin/users', error: opts.error, status: opts.error ? 400 : 200 },
  );
}

admin.get('/users', (req, res) => usersPage(req, res));

admin.post('/users', async (req, res) => {
  try {
    const name = required(req.body.name, 'Name', 100);
    const email = readEmail(req.body.email, true)!;
    if (await one('SELECT 1 FROM users WHERE email = $1', [email])) throw new InputError('There is already a login with that email.');
    const password = tempPassword();
    const u = await one(`INSERT INTO users (email, name, role, password_hash) VALUES ($1,$2,'admin',$3) RETURNING id`, [email, name, await hashPassword(password)]);
    await audit(req.user!.id, 'user.created', 'user', u.id, { email, role: 'admin' }, req.ip);
    await usersPage(req, res, { shown: { email, password } });
  } catch (e) {
    if (e instanceof InputError) return usersPage(req, res, { error: e.message, values: req.body });
    throw e;
  }
});

admin.post('/users/:id', async (req, res) => {
  const id = intParam(req.params.id);
  const u = await one('SELECT * FROM users WHERE id = $1', [id]);
  if (!u || id === req.user!.id) return res.status(400).send('Not allowed.');
  const back = /^\/admin\/(users|partners\/\d+)$/.test(String(req.body.back)) ? String(req.body.back) : '/admin/users';
  switch (req.body.do) {
    case 'reset_password': {
      const password = tempPassword();
      await q('UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL WHERE id = $1', [id, await hashPassword(password)]);
      await endAllSessions(id);
      await audit(req.user!.id, 'user.password_reset', 'user', id, null, req.ip);
      return u.partner_id && back !== '/admin/users' ? partnerPage(req, res, u.partner_id, { shown: { email: u.email, password } }) : usersPage(req, res, { shown: { email: u.email, password } });
    }
    case 'owner':
    case 'unowner':
      if (u.role !== 'partner') return res.status(400).send('Not allowed.');
      await q('UPDATE users SET is_owner = $2 WHERE id = $1', [id, req.body.do === 'owner']);
      await audit(req.user!.id, `user.${req.body.do === 'owner' ? 'made_owner' : 'removed_owner'}`, 'user', id, null, req.ip);
      break;
    case 'reset_2fa':
      await q('UPDATE users SET totp_secret_enc = NULL, totp_enabled = false WHERE id = $1', [id]);
      await endAllSessions(id);
      await audit(req.user!.id, 'user.2fa_reset', 'user', id, null, req.ip);
      break;
    case 'deactivate':
    case 'activate':
      await q('UPDATE users SET active = $2 WHERE id = $1', [id, req.body.do === 'activate']);
      if (req.body.do === 'deactivate') await endAllSessions(id);
      await audit(req.user!.id, `user.${req.body.do}d`, 'user', id, null, req.ip);
      break;
    default:
      return res.status(400).send('Unknown action.');
  }
  res.redirect(`${back}?ok=user_updated`);
});

// ---------- Audit log ----------

admin.get('/audit', async (req, res) => {
  const rows = await q(`SELECT l.*, u.name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 300`);
  const link = (e: string | null, id: number | null) => (e === 'partner' ? html`<a href="/admin/partners/${id}">partner ${id}</a>` : e ? `${e} ${id ?? ''}` : '');
  render(
    req,
    res,
    'Audit log',
    html`<div class="ph"><div><p class="eyebrow">Security</p><h1>Audit log</h1><p class="lede">Every sign-in and change. Entries can't be edited or deleted.</p></div></div>
<table class="stack"><tr><th>When</th><th>Who</th><th>What</th><th>On</th><th>Detail</th><th>IP</th></tr>
${rows.map((r) => html`<tr><td data-l="When" class="nowrap">${fmtTime(r.at)}</td><td data-l="Who">${r.name ?? 'system'}</td><td data-l="What">${r.action}</td><td data-l="On">${link(r.entity, r.entity_id)}</td><td data-l="Detail" class="muted">${r.detail ? JSON.stringify(r.detail) : ''}</td><td data-l="IP" class="muted">${r.ip ?? ''}</td></tr>`)}
</table>`,
    { active: '/admin/audit' },
  );
});
