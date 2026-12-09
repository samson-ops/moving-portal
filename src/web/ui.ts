// Shared bits for the screens: page frame, nav per role, flash messages, small formatters.
import type { Request, Response } from 'express';
import { DEFAULT_BRAND, esc, html, page, raw, type Raw } from './html.js';
import { icon } from './icons.js';
export { icon };

export { html, raw, esc };
export type { Raw };

const NAV: Record<'admin' | 'partner', [string, string][]> = {
  admin: [
    ['/admin', 'Dashboard'],
    ['/admin/pricing', 'Pricing'],
    ['/admin/partners', 'Moving companies'],
    ['/admin/fees', 'Referral fees'],
    ['/admin/users', 'Logins'],
    ['/admin/audit', 'Audit log'],
    ['/account', 'My account'],
  ],
  partner: [
    ['/quote', 'Get a quote'],
    ['/quotes', 'My referrals'],
    ['/earnings', 'Earnings'],
    ['/marketing', 'Marketing'],
    ['/team', 'My team'],
    ['/account', 'My account'],
  ],
};

// Fixed messages shown after a redirect (?ok=key), so the address bar can't inject text.
const FLASH: Record<string, string> = {
  partner_approved: 'Approved. They can quote now.',
  welcome: 'Welcome aboard! Your partner account is ready.',
  welcome_pending: 'Thanks for signing up! Your account was created.',
  partner_created: 'Moving company added. Now link its CRM lead source and add its logins.',
  partner_updated: 'Moving company updated.',
  user_updated: 'Login updated.',
  member_updated: 'Team member updated.',
  password_changed: 'Password changed.',
  mfa_on: '2-step sign-in is on.',
  alerts_saved: 'Email alert setting saved.',
  w9_saved: 'W-9 saved. Thank you!',
  payout_saved: 'Payout details saved.',
  fees_paid: 'Payment recorded. Those fees are marked paid.',
};

export function render(req: Request, res: Response, title: string, body: Raw, opts: { active?: string; error?: string; status?: number; head?: Raw } = {}) {
  const u = req.user!;
  const flashKey = typeof req.query.ok === 'string' ? req.query.ok : '';
  res.set('Cache-Control', 'no-store, no-transform'); // no-transform: stops Cloudflare rewriting emails to "[email protected]"
  res.status(opts.status ?? 200).send(
    page(
      {
        title,
        nav: u.role === 'partner' && !u.is_owner ? NAV.partner.filter(([h]) => h !== '/team' && h !== '/earnings') : NAV[u.role],
        active: opts.active ?? req.originalUrl.split('?')[0],
        who: u.name,
        whoSub: u.role === 'admin' ? 'Ship Guy' : (u.partner_name ?? 'Partner'),
        flash: FLASH[flashKey],
        error: opts.error ?? (typeof req.query.err === 'string' ? req.query.err.slice(0, 200) : undefined),
        brand: DEFAULT_BRAND,
        head: opts.head,
      },
      body,
    ),
  );
}

export function bare(res: Response, title: string, body: Raw, error?: string, status = 200) {
  res.set('Cache-Control', 'no-store, no-transform');
  res.status(status).send(page({ title, error, brand: DEFAULT_BRAND }, body));
}

export function emptyState(ico: string, title: string, text: string, cta?: [string, string]) {
  return html`<div class="empty"><div class="chip-ico c-blue">${icon(ico, 24)}</div><b>${title}</b><p>${text}</p>${cta ? html`<a class="btn" href="${cta[0]}">${icon('plus', 16)}${cta[1]}</a>` : ''}</div>`;
}

export function kpi(o: { href?: string; color: string; ico: string; label: string; n: unknown; sub?: unknown }) {
  const inner = html`<div class="kpi-top"><span class="l">${o.label}</span><span class="chip-ico c-${o.color}">${icon(o.ico, 18)}</span></div>
<span class="n">${o.n}</span>${o.sub !== undefined ? html`<span class="sub">${o.sub}${o.href ? html`<span class="go">${icon('arrow', 15)}</span>` : ''}</span>` : ''}`;
  return o.href ? html`<a class="kpi" href="${o.href}">${inner}</a>` : html`<div class="kpi">${inner}</div>`;
}

export const val = (body: Record<string, unknown> | undefined, k: string) => (body && body[k] != null ? String(body[k]) : '');
export const sel = (a: unknown, b: string) => (String(a ?? '') === b ? raw(' selected') : '');
export const intParam = (s: unknown) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
