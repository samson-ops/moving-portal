// Referral fees. Admin: what each moving company is owed, record a payment, void a fee, export.
// Partner owners: their earnings and payment history.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { one, q, tx } from '../db.js';
import { feePaidAlert } from '../alerts.js';
import { balances, syncFees } from '../fees.js';
import { InputError, optStr, required } from '../validate.js';
import { config } from '../config.js';
import { fmtDate, money, publicPage } from './html.js';
import { requireUser } from './auth.js';
import { sinceDate } from './partner-routes.js';
import { adminTaxPanel, earningsPanels, w9Pill, w9State } from './w9-routes.js';
import { emptyState, html, icon, intParam, kpi, raw, render, sel, val } from './ui.js';

export const fees = Router();

const $ = (cents: number) => money(cents);
const when = (t: string) => new Date(t).toLocaleDateString('en-US', { timeZone: config.businessTz(), month: 'short', day: 'numeric', year: 'numeric' });
const STATUS: Record<string, [string, string]> = { owed: ['Owed', 'st-quoting'], paid: ['Paid', 'st-closed'], void: ['Void', 'st-lost'] };
const statusPill = (s: string) => html`<span class="pill ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
const METHODS = ['ACH', 'Check', 'Zelle', 'Wire', 'Other'];
const crmNote = (ok: boolean) => (ok ? '' : html`<div class="flash err">${icon('alert', 18)}<span>The CRM couldn't be reached, so fees from the last few minutes may be missing. Try again shortly.</span></div>`);

function feeTable(rows: any[], opts: { admin?: boolean; partnerId?: number } = {}) {
  if (!rows.length) return html`<p class="muted">No referral fees yet.</p>`;
  return html`<div class="tw"><table class="stack"><tr>${opts.admin ? html`<th><input type="checkbox" checked disabled aria-label="Selected"></th>` : ''}<th>Customer paid</th><th>Lead #</th><th>Customer</th><th>Route</th><th class="num">Vehicles</th><th>Status</th><th class="num">Fee</th>${opts.admin ? html`<th></th>` : ''}</tr>
${rows.map((f) => html`<tr>${opts.admin ? html`<td>${f.status === 'owed' ? html`<input type="checkbox" name="fee" value="${f.id}" form="payform" checked aria-label="Include in payment">` : ''}</td>` : ''}
<td data-l="Customer paid" class="nowrap">${when(f.earned_at)}</td><td data-l="Lead #"><b>${f.lead_number}</b></td><td data-l="Customer">${f.customer}</td><td data-l="Route">${f.route}</td><td class="num" data-l="Vehicles">${f.vehicles}</td>
<td data-l="Status">${statusPill(f.status)}${f.status === 'paid' && f.paid_on ? html`<div class="muted">${fmtDate(f.paid_on)}${f.method ? ` · ${f.method}` : ''}</div>` : ''}${f.status === 'void' && f.void_reason ? html`<div class="muted">${f.void_reason}</div>` : ''}</td>
<td class="num"><b>${$(f.fee_cents)}</b></td>
${opts.admin ? html`<td>${f.status === 'owed' ? html`<form method="post" action="/admin/fees/${opts.partnerId}/void/${f.id}" class="inline"><button class="secondary">Void</button></form>` : f.status === 'void' ? html`<form method="post" action="/admin/fees/${opts.partnerId}/restore/${f.id}" class="inline"><button class="secondary">Restore</button></form>` : ''}</td>` : ''}</tr>`)}
</table></div>`;
}

const feeRows = (partnerId: number) =>
  q(`SELECT f.*, p.paid_on, p.method FROM referral_fees f LEFT JOIN referral_payouts p ON p.id = f.payout_id WHERE f.partner_id = $1 ORDER BY (f.status = 'owed') DESC, f.earned_at DESC LIMIT 500`, [partnerId]);
const payoutRows = (partnerId: number) =>
  q(`SELECT r.*, u.name AS by_name, (SELECT count(*) FROM referral_fees f WHERE f.payout_id = r.id)::int AS n FROM referral_payouts r LEFT JOIN users u ON u.id = r.created_by WHERE r.partner_id = $1 ORDER BY r.paid_on DESC, r.id DESC`, [partnerId]);

function payoutTable(rows: any[], admin = false) {
  if (!rows.length) return html`<p class="muted">No payments yet.</p>`;
  return html`<div class="tw"><table class="stack"><tr><th>Paid on</th><th>Method</th><th>Reference</th><th class="num">Shipments</th><th class="num">Amount</th>${admin ? html`<th>Recorded by</th>` : ''}</tr>
${rows.map((r) => html`<tr><td data-l="Paid on">${fmtDate(r.paid_on)}</td><td data-l="Method">${r.method}</td><td data-l="Reference">${r.reference ?? ''}${r.note ? html`<div class="muted">${r.note}</div>` : ''}</td><td class="num">${r.n}</td><td class="num"><b>${$(r.amount_cents)}</b></td>${admin ? html`<td data-l="By">${r.by_name ?? ''}</td>` : ''}</tr>`)}
</table></div>`;
}

// ---------- Admin ----------

fees.get('/admin/fees', requireUser('admin'), async (req, res) => {
  const partners = await q(`SELECT * FROM partners WHERE approved ORDER BY name`);
  const okAll = (await Promise.all(partners.map((p) => syncFees(p, sinceDate(12))))).every(Boolean);
  const rows = await Promise.all(partners.map(async (p) => ({ p, b: await balances(p.id), w: await w9State(p) })));
  const total = rows.reduce((a, r) => a + r.b.owed, 0);
  const paidYtd = (await one(`SELECT coalesce(sum(amount_cents),0)::int AS n FROM referral_payouts WHERE paid_on >= date_trunc('year', now())`)).n;
  render(
    req,
    res,
    'Referral fees',
    html`<div class="ph"><div><p class="eyebrow">Accounting</p><h1>Referral fees</h1><p class="lede">Each moving company earns its fee once the customer it referred pays Ship Guy. Refunded or canceled shipments are voided before payout.</p></div>
<div class="row"><a class="btn secondary" href="/admin/fees.csv">${icon('download', 16)}Export CSV</a><a class="btn secondary" href="/admin/fees/1099.csv?year=${new Date().getFullYear()}">${icon('download', 16)}1099 totals ${new Date().getFullYear()}</a></div></div>
${crmNote(okAll)}
<div class="kpis">${kpi({ color: 'amber', ico: 'dollar', label: 'Owed now', n: $(total), sub: `${rows.filter((r) => r.b.owed > 0).length} companies to pay` })}
${kpi({ color: 'green', ico: 'check', label: 'Paid this year', n: $(paidYtd), sub: 'Referral fee payments' })}</div>
<div class="tw"><table class="stack"><tr><th>Company</th><th>Fee</th><th class="num">Unpaid shipments</th><th class="num">Owed</th><th class="num">Paid to date</th><th>Last payment</th><th>W-9</th><th></th></tr>
${rows.map(({ p, b, w }) => html`<tr><td data-l="Company"><a href="/admin/fees/${p.id}"><b>${p.name}</b></a></td><td data-l="Fee">${p.referral_fee_cents == null ? html`<span class="muted">not set</span>` : 'Set'}</td>
<td class="num" data-l="Unpaid">${b.owed_n}</td><td class="num" data-l="Owed"><b>${$(b.owed)}</b></td><td class="num" data-l="Paid">${$(b.paid)}</td><td data-l="Last payment">${b.last ? html`${fmtDate(b.last.paid_on)} · ${$(b.last.amount_cents)}` : html`<span class="muted">none</span>`}</td><td data-l="W-9">${w9Pill(w)}</td>
<td><a class="btn ${b.owed > 0 ? '' : 'secondary'}" href="/admin/fees/${p.id}">${b.owed > 0 ? 'Pay' : 'Open'}</a></td></tr>`)}
${rows.length ? '' : html`<tr><td colspan="8" class="empty-cell">${emptyState('dollar', 'No moving companies yet', 'Approved companies show up here.')}</td></tr>`}
</table></div>
<p class="muted">Set each company's fee on its page under Moving companies. Fees are tracked from the company's CRM lead source.</p>`,
    { active: '/admin/fees' },
  );
});

async function adminPartnerPage(req: Request, res: Response, id: number, error?: string) {
  const p = await one('SELECT * FROM partners WHERE id = $1', [id]);
  if (!p) return res.status(404).send('Not found');
  const ok = await syncFees(p, sinceDate(12));
  const [b, rows, payouts, w] = await Promise.all([balances(id), feeRows(id), payoutRows(id), w9State(p)]);
  const v = (req.body ?? {}) as Record<string, unknown>;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: config.businessTz() });
  render(
    req,
    res,
    `${p.name} referral fees`,
    html`<div class="ph"><div><p class="eyebrow"><a href="/admin/fees">Referral fees</a></p><h1>${p.name}</h1><p class="lede">${p.referral_fee_cents == null ? 'No referral fee set.' : 'Fees are recorded once each customer pays.'}${p.lead_source_id ? '' : ' No CRM lead source is linked, so no fees can be tracked yet.'}</p></div>
<div class="row"><a class="btn secondary" href="/admin/partners/${p.id}">${icon('building', 16)}Company details</a></div></div>
${crmNote(ok)}
<div class="kpis">${kpi({ color: 'amber', ico: 'dollar', label: 'Owed now', n: $(b.owed), sub: `${b.owed_n} shipment${b.owed_n === 1 ? '' : 's'}` })}
${kpi({ color: 'green', ico: 'check', label: 'Paid to date', n: $(b.paid), sub: b.last ? `Last paid ${fmtDate(b.last.paid_on)}` : 'No payments yet' })}
${kpi({ color: 'blue', ico: 'list', label: 'Earned this year', n: $(b.ytd), sub: 'Not counting voided fees' })}</div>
${await adminTaxPanel(req, p, w)}
${b.owed_n && w === 'needed' ? html`<div class="flash err">${icon('alert', 18)}<span>${p.name} has earned over the W-9 limit without a W-9 on file, so payments are on hold. They add it under Earnings in their portal.</span></div>` : ''}
${b.owed_n && w !== 'needed' ? html`<h2>Record a payment</h2>
<form method="post" action="/admin/fees/${p.id}/pay" id="payform" class="grid">
<label for="pd">Paid on</label><input id="pd" name="paid_on" type="date" value="${val(v, 'paid_on') || today}" required>
<label for="pm">Method</label><select id="pm" name="method">${METHODS.map((m) => html`<option${sel(val(v, 'method') || 'ACH', m)}>${m}</option>`)}</select>
<label for="pr">Reference</label><input id="pr" name="reference" value="${val(v, 'reference')}" placeholder="Check number or transfer ID" maxlength="100">
<label for="pn">Note</label><input id="pn" name="note" value="${val(v, 'note')}" maxlength="300">
<span></span><div><button>Mark selected fees paid</button> <span class="hint">Untick any shipment below to leave it for a later payment.</span></div></form>` : ''}
${statementLinks(`/admin/fees/${p.id}/statement`)}
<h2>Fees</h2>${feeTable(rows, { admin: true, partnerId: p.id })}
<h2>Payments</h2>${payoutTable(payouts, true)}`,
    { active: '/admin/fees', error, status: error ? 400 : 200 },
  );
}

fees.get('/admin/fees/:id', requireUser('admin'), (req, res) => adminPartnerPage(req, res, intParam(req.params.id)));

fees.post('/admin/fees/:id/pay', requireUser('admin'), async (req, res) => {
  const id = intParam(req.params.id);
  try {
    const paidOn = required(req.body.paid_on, 'Paid on', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn))) throw new InputError('Enter the date it was paid.');
    const method = METHODS.includes(req.body.method) ? req.body.method : 'Other';
    const ids = ([] as unknown[]).concat(req.body.fee ?? []).map(intParam).filter(Boolean);
    if (!ids.length) throw new InputError('Tick at least one shipment to pay.');
    const partner = await one('SELECT * FROM partners WHERE id = $1', [id]);
    if (partner && (await w9State(partner)) === 'needed') throw new InputError('This company needs a W-9 on file before it can be paid.');
    const payout = await tx(async (c) => {
      const owed = await q(`SELECT id, fee_cents FROM referral_fees WHERE partner_id = $1 AND status = 'owed' AND id = ANY($2::int[]) FOR UPDATE`, [id, ids], c);
      if (!owed.length) throw new InputError('Those fees were already paid or voided.');
      const amount = owed.reduce((a, f) => a + f.fee_cents, 0);
      if (amount <= 0) throw new InputError('The selected fees add up to $0.');
      const r = await one(
        `INSERT INTO referral_payouts (partner_id, amount_cents, paid_on, method, reference, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, amount_cents`,
        [id, amount, paidOn, method, optStr(req.body.reference, 100), optStr(req.body.note, 300), req.user!.id],
        c,
      );
      await q(`UPDATE referral_fees SET status = 'paid', payout_id = $2 WHERE id = ANY($1::int[])`, [owed.map((f) => f.id), r.id], c);
      return { ...r, n: owed.length };
    });
    await feePaidAlert(id, payout.amount_cents, payout.n, method, fmtDate(paidOn));
    await audit(req.user!.id, 'fees.paid', 'partner', id, { payout: payout.id, amount_cents: payout.amount_cents, fees: payout.n, method }, req.ip);
    res.redirect(`/admin/fees/${id}?ok=fees_paid`);
  } catch (e) {
    if (e instanceof InputError) return adminPartnerPage(req, res, id, e.message);
    throw e;
  }
});

const voidOrRestore = (voiding: boolean) => async (req: Request, res: Response) => {
  const id = intParam(req.params.id), fee = intParam(req.params.fee);
  const r = await q(
    voiding
      ? `UPDATE referral_fees SET status = 'void', void_reason = 'Voided by Ship Guy' WHERE id = $1 AND partner_id = $2 AND status = 'owed' RETURNING id`
      : `UPDATE referral_fees SET status = 'owed', void_reason = NULL WHERE id = $1 AND partner_id = $2 AND status = 'void' RETURNING id`,
    [fee, id],
  );
  if (r.length) await audit(req.user!.id, voiding ? 'fees.voided' : 'fees.restored', 'referral_fee', fee, { partner_id: id }, req.ip);
  res.redirect(`/admin/fees/${id}`);
};
fees.post('/admin/fees/:id/void/:fee', requireUser('admin'), voidOrRestore(true));
fees.post('/admin/fees/:id/restore/:fee', requireUser('admin'), voidOrRestore(false));

fees.get('/admin/fees.csv', requireUser('admin'), async (_req, res) => {
  const rows = await q(
    `SELECT pa.name, f.lead_number, f.customer, f.route, f.vehicles, f.fee_cents, f.earned_at, f.status, p.paid_on, p.method, p.reference, f.void_reason
       FROM referral_fees f JOIN partners pa ON pa.id = f.partner_id LEFT JOIN referral_payouts p ON p.id = f.payout_id ORDER BY pa.name, f.earned_at`,
  );
  const cell = (v: unknown) => {
    let s = v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // keep spreadsheets from running it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [['Company', 'Lead #', 'Customer', 'Route', 'Vehicles', 'Fee', 'Customer paid', 'Status', 'Paid on', 'Method', 'Reference', 'Void reason']].concat(
    rows.map((r) => [r.name, r.lead_number, r.customer, r.route, r.vehicles, (r.fee_cents / 100).toFixed(2), r.earned_at, r.status, r.paid_on, r.method, r.reference, r.void_reason]),
  );
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="referral-fees.csv"').send(lines.map((l) => l.map(cell).join(',')).join('\n'));
});

// ---------- Moving company (owners) ----------

fees.get('/earnings', requireUser('partner'), async (req, res) => {
  if (!req.user!.is_owner) return res.status(403).send('Only your company\'s owner login can see earnings.');
  const p = await one('SELECT * FROM partners WHERE id = $1', [req.user!.partner_id]);
  const ok = p.approved ? await syncFees(p, sinceDate(12)) : true;
  const [b, rows, payouts] = await Promise.all([balances(p.id), feeRows(p.id), payoutRows(p.id)]);
  render(
    req,
    res,
    'Earnings',
    html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>Earnings</h1><p class="lede">${p.referral_fee_cents == null ? 'Your referral fee is being set up. Ship Guy will confirm it with you.' : 'You earn a referral fee on each shipment once the customer pays Ship Guy.'}</p></div></div>
${crmNote(ok)}
<div class="kpis">${kpi({ color: 'amber', ico: 'dollar', label: 'Owed to you', n: $(b.owed), sub: `${b.owed_n} shipment${b.owed_n === 1 ? '' : 's'} awaiting payment` })}
${kpi({ color: 'green', ico: 'check', label: 'Paid to you', n: $(b.paid), sub: b.last ? `Last paid ${fmtDate(b.last.paid_on)}` : 'No payments yet' })}
${kpi({ color: 'blue', ico: 'list', label: 'Earned this year', n: $(b.ytd), sub: 'Since January 1' })}</div>
${await earningsPanels(p)}
${statementLinks('/earnings/statement')}
<h2>Shipments</h2>${rows.length ? feeTable(rows) : emptyState('dollar', 'No earnings yet', 'When a customer you referred pays Ship Guy, your fee shows up here.', ['/quote', 'Get a quote'])}
<h2>Payments from Ship Guy</h2>${payoutTable(payouts)}`,
  );
});
void raw;

// ---------- Monthly statements (print or save as PDF) ----------

const monthOf = (v: unknown) => {
  const m = typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : new Date().toLocaleDateString('en-CA', { timeZone: config.businessTz() }).slice(0, 7);
  return m;
};
const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The last 12 months, newest first, as links to statements. */
export function statementLinks(base: string) {
  const out: [string, string][] = [];
  const d = new Date();
  for (let i = 0; i < 12; i++) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 15)).toISOString().slice(0, 7);
    out.push([m, monthLabel(m)]);
  }
  return html`<form class="filters" method="get" action="${base}"><label for="sm" class="muted" style="margin:0">Monthly statement</label><select id="sm" name="month">${out.map(([m, l]) => html`<option value="${m}">${l}</option>`)}</select><button class="secondary">Open</button></form>`;
}

async function statement(res: Response, partnerId: number, month: string, back: string) {
  const p = await one('SELECT * FROM partners WHERE id = $1', [partnerId]);
  if (!p) return res.status(404).send('Not found');
  const tz = config.businessTz();
  const earned = await q(
    `SELECT f.*, r.paid_on FROM referral_fees f LEFT JOIN referral_payouts r ON r.id = f.payout_id
      WHERE f.partner_id = $1 AND f.status <> 'void' AND to_char(f.earned_at AT TIME ZONE $3, 'YYYY-MM') = $2 ORDER BY f.earned_at`,
    [partnerId, month, tz],
  );
  const paid = await q(`SELECT * FROM referral_payouts WHERE partner_id = $1 AND to_char(paid_on, 'YYYY-MM') = $2 ORDER BY paid_on`, [partnerId, month]);
  const b = await balances(partnerId);
  const sum = (rows: any[], k: string) => rows.reduce((a, r) => a + r[k], 0);
  res.set('Cache-Control', 'no-store').send(
    publicPage(
      { title: `${p.name} statement ${monthLabel(month)}`, bare: true },
      html`<p class="print-note">Print this page, or save it as a PDF from your browser's Print menu. <a href="${back}">Back</a></p>
<div class="statement"><div class="st-head"><div><img src="/brand/ship-guy-logo.png" alt="Ship Guy"><p class="muted" style="margin:8px 0 0">Ship Guy Logistics · Moving partner program</p></div>
<div style="text-align:right"><h1>Referral fee statement</h1><p style="margin:6px 0 0"><b>${p.name}</b><br>${monthLabel(month)}</p></div></div>
<div class="st-sum"><div>Earned in ${monthLabel(month).split(' ')[0]}<b>${money(sum(earned, 'fee_cents'))}</b></div><div>Paid in ${monthLabel(month).split(' ')[0]}<b>${money(sum(paid, 'amount_cents'))}</b></div><div>Owed as of today<b>${money(b.owed)}</b></div></div>
<h3>Shipments</h3>${earned.length ? html`<table><tr><th>Customer paid</th><th>Lead #</th><th>Customer</th><th>Route</th><th class="num">Vehicles</th><th>Status</th><th class="num">Fee</th></tr>
${earned.map((f) => html`<tr><td>${when(f.earned_at)}</td><td>${f.lead_number}</td><td>${f.customer}</td><td>${f.route}</td><td class="num">${f.vehicles}</td><td>${f.status === 'paid' ? `Paid ${fmtDate(f.paid_on)}` : 'Owed'}</td><td class="num">${money(f.fee_cents)}</td></tr>`)}
<tr><td colspan="6"><b>Total</b></td><td class="num"><b>${money(sum(earned, 'fee_cents'))}</b></td></tr></table>` : html`<p class="muted">No fees earned this month.</p>`}
<h3>Payments</h3>${paid.length ? html`<table><tr><th>Paid on</th><th>Method</th><th>Reference</th><th class="num">Amount</th></tr>
${paid.map((r) => html`<tr><td>${fmtDate(r.paid_on)}</td><td>${r.method}</td><td>${r.reference ?? ''}</td><td class="num">${money(r.amount_cents)}</td></tr>`)}</table>` : html`<p class="muted">No payments this month.</p>`}
<p class="muted" style="margin-top:22px;font-size:12px">Questions about this statement? Contact Ship Guy${config.supportPhone() ? ` at ${config.supportPhone()}` : ''}.</p></div>`,
    ),
  );
}

fees.get('/earnings/statement', requireUser('partner'), (req, res) =>
  req.user!.is_owner ? statement(res, req.user!.partner_id!, monthOf(req.query.month), '/earnings') : res.status(403).send('Only your company\'s owner login can see statements.'),
);
fees.get('/admin/fees/:id/statement', requireUser('admin'), (req, res) => statement(res, intParam(req.params.id), monthOf(req.query.month), `/admin/fees/${intParam(req.params.id)}`));
