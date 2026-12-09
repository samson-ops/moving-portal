// W-9 and payout details. A moving company is asked for its W-9 only once it has earned $1,000 in referral fees
// (W9_THRESHOLD); from then on Ship Guy can't record a payment to it until the W-9 is on file.
// The tax ID and bank details are encrypted at rest; the company only ever sees the last 4 digits back.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { decryptOpt, encrypt } from '../crypto.js';
import { one, q } from '../db.js';
import { InputError, required } from '../validate.js';
import { fmtDate, fmtTime, money } from './html.js';
import { requireUser } from './auth.js';
import { html, icon, raw, render, sel, val, type Raw } from './ui.js';

export const w9 = Router();

export const TAX_CLASSES = [
  'Individual / sole proprietor or single-member LLC',
  'C corporation',
  'S corporation',
  'Partnership',
  'LLC taxed as a C corporation',
  'LLC taxed as an S corporation',
  'LLC taxed as a partnership',
  'Other',
];

/** Referral fees earned all time, voided ones left out. */
export async function lifetimeEarned(partnerId: number): Promise<number> {
  return (await one(`SELECT coalesce(sum(fee_cents), 0)::int AS n FROM referral_fees WHERE partner_id = $1 AND status <> 'void'`, [partnerId])).n;
}

/** 'on_file', 'needed' (earned past the threshold without one) or 'not_yet'. */
export async function w9State(p: any): Promise<'on_file' | 'needed' | 'not_yet'> {
  if (p.w9_signed_at) return 'on_file';
  return (await lifetimeEarned(p.id)) >= config.w9ThresholdCents() ? 'needed' : 'not_yet';
}

const threshold = () => money(config.w9ThresholdCents()).replace(/\.00$/, '');

export function w9Pill(state: string) {
  return state === 'on_file' ? html`<span class="pill st-closed">W-9 on file</span>` : state === 'needed' ? html`<span class="pill st-lost">W-9 needed</span>` : html`<span class="muted">Not needed yet</span>`;
}

// ---------- What the company sees on its Earnings page ----------

export async function earningsPanels(p: any): Promise<Raw> {
  const state = await w9State(p);
  const w9Box =
    state === 'needed'
      ? html`<div class="flash err">${icon('alert', 18)}<span>You've earned over ${threshold()} in referral fees. Ship Guy needs your W-9 before it can send your next payment. <a href="/earnings/w9"><b>Add your W-9</b></a></span></div>`
      : state === 'on_file'
        ? html`<div class="mk-card"><h3>W-9 ${w9Pill(state)}</h3><p class="muted">${p.w9_legal_name}${p.w9_business_name ? ` (${p.w9_business_name})` : ''} · ${p.w9_tin_type === 'ein' ? 'EIN' : 'SSN'} ending ${p.w9_tin_last4} · signed ${fmtTime(p.w9_signed_at)} by ${p.w9_signed_name}</p><a class="btn secondary" href="/earnings/w9">Update W-9</a></div>`
        : '';
  const payout = html`<div class="mk-card"><h3>How you get paid</h3><p class="muted">${p.payout_summary ?? 'Not set yet. Tell Ship Guy how to send your referral fees.'}</p><a class="btn secondary" href="/earnings/payout">${p.payout_summary ? 'Change' : 'Add payout details'}</a></div>`;
  return html`${state === 'needed' ? w9Box : ''}<div class="mk-grid">${payout}${state === 'on_file' ? w9Box : ''}</div>`;
}

const ownerOnly = (req: Request, res: Response) => {
  if (req.user!.is_owner) return false;
  res.status(403).send('Only your company\'s owner login can change this.');
  return true;
};
const myPartner = (req: Request) => one('SELECT * FROM partners WHERE id = $1', [req.user!.partner_id]);

// ---------- W-9 form ----------

async function w9Page(req: Request, res: Response, error?: string) {
  const p = await myPartner(req);
  const v = (error ? req.body : { legal_name: p.w9_legal_name, business_name: p.w9_business_name, tax_class: p.w9_tax_class, tin_type: p.w9_tin_type ?? 'ein', address: p.w9_address }) as Record<string, unknown>;
  render(
    req,
    res,
    'W-9',
    html`<div class="ph"><div><p class="eyebrow"><a href="/earnings">Earnings</a></p><h1>W-9 for ${p.name}</h1><p class="lede">The IRS asks Ship Guy for this once you've earned ${threshold()} in referral fees, to report what we pay you. Your tax ID is encrypted.</p></div></div>
<form method="post" action="/earnings/w9" class="grid">
<label for="ln">Legal name</label><div><input id="ln" name="legal_name" value="${val(v, 'legal_name')}" required maxlength="200"><div class="hint muted">As shown on your income tax return.</div></div>
<label for="bn">Business name <small>(if different)</small></label><input id="bn" name="business_name" value="${val(v, 'business_name')}" maxlength="200">
<label for="tc">Tax classification</label><select id="tc" name="tax_class">${TAX_CLASSES.map((t) => html`<option${sel(val(v, 'tax_class'), t)}>${t}</option>`)}</select>
<label for="tt">Tax ID type</label><select id="tt" name="tin_type"><option value="ein"${sel(val(v, 'tin_type'), 'ein')}>EIN (business)</option><option value="ssn"${sel(val(v, 'tin_type'), 'ssn')}>SSN (individual)</option></select>
<label for="tin">Tax ID number</label><div><input id="tin" name="tin" inputmode="numeric" autocomplete="off" required maxlength="11" placeholder="9 digits"${p.w9_tin_last4 ? raw(` aria-describedby="tin-h"`) : ''}>${p.w9_tin_last4 ? html`<div class="hint muted" id="tin-h">On file: ending ${p.w9_tin_last4}. Enter it again to update your W-9.</div>` : ''}</div>
<label for="ad">Address</label><textarea id="ad" name="address" rows="3" required maxlength="400">${val(v, 'address')}</textarea>
<span></span><label class="check" style="align-items:flex-start"><input type="checkbox" name="certify" value="yes" required style="margin-top:3px"> <span>Under penalties of perjury, I certify that the number shown is my correct taxpayer identification number; that I am not subject to backup withholding (or the IRS has told me I'm no longer subject to it); and that I am a U.S. citizen or other U.S. person.</span></label>
<label for="sg">Your full name, as signature</label><input id="sg" name="signed_name" required maxlength="120" autocomplete="name">
<span></span><div><button>Sign and save W-9</button> <span class="hint muted">Signed electronically today by ${req.user!.name}.</span></div></form>`,
    { active: '/earnings', error, status: error ? 400 : 200 },
  );
}

w9.get('/earnings/w9', requireUser('partner'), async (req, res) => {
  if (ownerOnly(req, res)) return;
  const p = await myPartner(req);
  if ((await w9State(p)) === 'not_yet') return res.redirect('/earnings');
  await w9Page(req, res);
});

w9.post('/earnings/w9', requireUser('partner'), async (req, res) => {
  if (ownerOnly(req, res)) return;
  const p = await myPartner(req);
  if ((await w9State(p)) === 'not_yet') return res.redirect('/earnings');
  try {
    const b = req.body;
    const legal = required(b.legal_name, 'Legal name', 200);
    const business = String(b.business_name ?? '').trim().slice(0, 200) || null;
    const taxClass = TAX_CLASSES.includes(b.tax_class) ? b.tax_class : null;
    if (!taxClass) throw new InputError('Choose a tax classification.');
    const tinType = b.tin_type === 'ssn' ? 'ssn' : 'ein';
    const tin = String(b.tin ?? '').replace(/\D/g, '');
    if (tin.length !== 9) throw new InputError('The tax ID must be 9 digits.');
    const address = required(b.address, 'Address', 400);
    if (b.certify !== 'yes') throw new InputError('Tick the certification to sign your W-9.');
    const signed = required(b.signed_name, 'Your full name', 120);
    await q(
      `UPDATE partners SET w9_legal_name=$2, w9_business_name=$3, w9_tax_class=$4, w9_tin_type=$5, w9_tin_enc=$6, w9_tin_last4=$7, w9_address=$8,
         w9_signed_name=$9, w9_signed_at=now(), w9_signed_by=$10 WHERE id=$1`,
      [p.id, legal, business, taxClass, tinType, encrypt(tin, `w9:${p.id}`), tin.slice(-4), address, signed, req.user!.id],
    );
    await audit(req.user!.id, 'w9.signed', 'partner', p.id, { tin_type: tinType, last4: tin.slice(-4) }, req.ip);
    res.redirect('/earnings?ok=w9_saved');
  } catch (e) {
    if (e instanceof InputError) return w9Page(req, res, e.message);
    throw e;
  }
});

// ---------- Payout details ----------

async function payoutPage(req: Request, res: Response, error?: string) {
  const p = await myPartner(req);
  const v = (req.body && error ? req.body : { method: p.payout_method ?? 'ACH' }) as Record<string, unknown>;
  render(
    req,
    res,
    'Payout details',
    html`<div class="ph"><div><p class="eyebrow"><a href="/earnings">Earnings</a></p><h1>How you get paid</h1><p class="lede">Where Ship Guy sends ${p.name}'s referral fees. Bank details are encrypted, and only Ship Guy's accounting team can see them.</p></div></div>
${p.payout_summary ? html`<p class="muted">On file now: ${p.payout_summary}. Saving below replaces it.</p>` : ''}
<form method="post" action="/earnings/payout" class="grid">
<label for="pm">Method</label><select id="pm" name="method"><option${sel(val(v, 'method'), 'ACH')}>ACH</option><option${sel(val(v, 'method'), 'Check')}>Check</option><option${sel(val(v, 'method'), 'Zelle')}>Zelle</option></select>
<span></span><p class="muted" style="margin:0">Fill in the part for the method you chose.</p>
<label for="ah">ACH: account holder</label><input id="ah" name="ach_name" value="${val(v, 'ach_name')}" maxlength="120" autocomplete="off">
<label for="rt">ACH: routing number</label><input id="rt" name="ach_routing" inputmode="numeric" maxlength="9" autocomplete="off">
<label for="an">ACH: account number</label><input id="an" name="ach_account" inputmode="numeric" maxlength="17" autocomplete="off">
<label for="at">ACH: account type</label><select id="at" name="ach_type"><option>Checking</option><option${sel(val(v, 'ach_type'), 'Savings')}>Savings</option></select>
<label for="ck">Check: mail to</label><textarea id="ck" name="check_address" rows="3" maxlength="400">${val(v, 'check_address')}</textarea>
<label for="zl">Zelle: email or phone</label><input id="zl" name="zelle" value="${val(v, 'zelle')}" maxlength="120" autocomplete="off">
<span></span><div><button>Save payout details</button></div></form>`,
    { active: '/earnings', error, status: error ? 400 : 200 },
  );
}

w9.get('/earnings/payout', requireUser('partner'), (req, res) => (ownerOnly(req, res) ? undefined : payoutPage(req, res)));

w9.post('/earnings/payout', requireUser('partner'), async (req, res) => {
  if (ownerOnly(req, res)) return;
  const p = await myPartner(req);
  try {
    const b = req.body;
    const method = ['ACH', 'Check', 'Zelle'].includes(b.method) ? b.method : null;
    if (!method) throw new InputError('Choose a payout method.');
    let details: Record<string, string>;
    let summary: string;
    if (method === 'ACH') {
      const routing = String(b.ach_routing ?? '').replace(/\D/g, ''), account = String(b.ach_account ?? '').replace(/\D/g, '');
      const name = required(b.ach_name, 'Account holder', 120);
      if (routing.length !== 9) throw new InputError('The routing number must be 9 digits.');
      const w = [3, 7, 1];
      if ([...routing].reduce((a, d, i) => a + Number(d) * w[i % 3], 0) % 10 !== 0) throw new InputError('That routing number isn\'t valid. Check it against a check or your bank\'s website.');
      if (account.length < 4 || account.length > 17) throw new InputError('The account number must be 4 to 17 digits.');
      const type = b.ach_type === 'Savings' ? 'Savings' : 'Checking';
      details = { method, name, routing, account, type };
      summary = `ACH to ${type.toLowerCase()} account ending ${account.slice(-4)}`;
    } else if (method === 'Check') {
      const address = required(b.check_address, 'Mailing address', 400);
      details = { method, address };
      summary = `Check mailed to ${address.split('\n')[0].trim()}`;
    } else {
      const to = required(b.zelle, 'Zelle email or phone', 120);
      details = { method, to };
      summary = `Zelle to ${to.includes('@') ? to.replace(/^(.).*(@.*)$/, '$1•••$2') : `•••${to.replace(/\D/g, '').slice(-4)}`}`;
    }
    await q('UPDATE partners SET payout_method = $2, payout_details_enc = $3, payout_summary = $4 WHERE id = $1', [p.id, method, encrypt(JSON.stringify(details), `payout:${p.id}`), summary]);
    await audit(req.user!.id, 'payout.updated', 'partner', p.id, { method }, req.ip);
    res.redirect('/earnings?ok=payout_saved');
  } catch (e) {
    if (e instanceof InputError) return payoutPage(req, res, e.message);
    throw e;
  }
});

// ---------- Admin ----------

/** The W-9 and payout block on the admin's page for one company. Showing it is logged, since it holds bank details. */
export async function adminTaxPanel(req: Request, p: any, state: string): Promise<Raw> {
  const payout = p.payout_details_enc ? JSON.parse(decryptOpt(p.payout_details_enc, `payout:${p.id}`) ?? '{}') : null;
  if (payout) await audit(req.user!.id, 'payout.viewed', 'partner', p.id, null, req.ip);
  const lines =
    payout?.method === 'ACH'
      ? html`ACH · ${payout.name} · routing <b>${payout.routing}</b> · ${payout.type.toLowerCase()} account <b>${payout.account}</b>`
      : payout?.method === 'Check'
        ? html`Check mailed to <b>${payout.address}</b>`
        : payout?.method === 'Zelle'
          ? html`Zelle to <b>${payout.to}</b>`
          : html`<span class="muted">The company hasn't added payout details yet.</span>`;
  return html`<div class="mk-grid"><div class="mk-card"><h3>Pay to</h3><p>${lines}</p></div>
<div class="mk-card"><h3>W-9 ${w9Pill(state)}</h3>${p.w9_signed_at ? html`<p>${p.w9_legal_name}${p.w9_business_name ? html` · ${p.w9_business_name}` : ''}<br>${p.w9_tax_class}<br>${p.w9_tin_type === 'ein' ? 'EIN' : 'SSN'} ending ${p.w9_tin_last4}<br><span class="muted">Signed ${fmtTime(p.w9_signed_at)} by ${p.w9_signed_name}</span></p>` : html`<p class="muted">${state === 'needed' ? `They've earned over ${threshold()}. Payments are on hold until they add their W-9 under Earnings.` : `Asked for once they've earned ${threshold()}.`}</p>`}</div></div>`;
}

w9.get('/admin/fees/1099.csv', requireUser('admin'), async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const rows = await q(
    `SELECT p.id, p.name, p.w9_legal_name, p.w9_business_name, p.w9_tax_class, p.w9_tin_type, p.w9_tin_enc, p.w9_address, sum(r.amount_cents)::int AS paid
       FROM referral_payouts r JOIN partners p ON p.id = r.partner_id
      WHERE r.paid_on >= make_date($1, 1, 1) AND r.paid_on < make_date($1 + 1, 1, 1)
      GROUP BY p.id ORDER BY p.name`,
    [year],
  );
  await audit(req.user!.id, 'fees.1099_export', null, null, { year, companies: rows.length }, req.ip);
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [['Company', 'Legal name', 'Business name', 'Tax classification', 'TIN type', 'TIN', 'Address', `Paid in ${year}`, '1099-NEC needed ($600+)']].concat(
    rows.map((r) => [r.name, r.w9_legal_name, r.w9_business_name, r.w9_tax_class, r.w9_tin_type?.toUpperCase(), decryptOpt(r.w9_tin_enc, `w9:${r.id}`), r.w9_address, (r.paid / 100).toFixed(2), r.paid >= 60000 ? 'Yes' : 'No']),
  );
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="1099-referral-fees-${year}.csv"`).send(lines.map((l) => l.map(cell).join(',')).join('\n'));
});

export { fmtDate };
