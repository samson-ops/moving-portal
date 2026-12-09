// Public sign-up for moving companies: creates the company and its first login, then signs them in.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { one, tx } from '../db.js';
import { email as readEmail, InputError, optStr, required, website } from '../validate.js';
import { hashPassword, login, setSessionCookie } from './auth.js';
import { bare, html, sel, val } from './ui.js';

export const signup = Router();

const MOVES = ['1-10', '11-50', '51-200', '200+'];

const form = (v: Record<string, unknown> = {}) => html`<h1>Become a partner</h1>
<p class="muted">Get instant car shipping quotes for your moving customers, and earn on every referral.</p>
<form method="post" action="/signup" class="signup">
<label for="company">Moving company name</label><input id="company" name="company" value="${val(v, 'company')}" autocomplete="organization" required>
<div class="two"><div><label for="name">Your name</label><input id="name" name="name" value="${val(v, 'name')}" autocomplete="name" required></div>
<div><label for="phone">Phone</label><input id="phone" name="phone" type="tel" value="${val(v, 'phone')}" autocomplete="tel" required></div></div>
<label for="email">Work email</label><input id="email" name="email" type="email" value="${val(v, 'email')}" autocomplete="email" required>
<div class="two"><div><label for="website">Website <span class="muted">(optional)</span></label><input id="website" name="website" value="${val(v, 'website')}" autocomplete="url"></div>
<div><label for="city">City, state</label><input id="city" name="city_state" value="${val(v, 'city_state')}" placeholder="Dallas, TX" required></div></div>
<label for="moves">Moves per month</label><select id="moves" name="moves"><option value="">Choose one</option>${MOVES.map((m) => html`<option value="${m}"${sel(v.moves, m)}>${m}</option>`)}</select>
<div class="two"><div><label for="pw">Password</label><input id="pw" name="password" type="password" minlength="12" autocomplete="new-password" required></div>
<div><label for="pw2">Password again</label><input id="pw2" name="password2" type="password" minlength="12" autocomplete="new-password" required></div></div>
<p class="hint muted">At least 12 characters.</p>
<div class="hp" aria-hidden="true"><label for="fax">Leave this empty</label><input id="fax" name="fax" tabindex="-1" autocomplete="off"></div>
<button type="submit">Create partner account</button></form>
<div class="login-foot">Already a partner? <a href="/login">Sign in</a></div>`;

signup.get('/signup', (req, res) => {
  if (req.user) return res.redirect('/');
  bare(res, 'Become a partner', form());
});

// At most 5 sign-ups an hour from one address.
const recent = new Map<string, number[]>();
const throttled = (ip: string) => {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 3600_000);
  recent.set(ip, list);
  return list.length >= 5;
};

async function create(req: Request, res: Response) {
  const b = req.body ?? {};
  const ip = req.ip ?? 'unknown';
  // Bots fill every field; people never see this one.
  if (typeof b.fax === 'string' && b.fax.trim()) return res.redirect('/login');
  if (throttled(ip)) return bare(res, 'Become a partner', form(b), 'Too many sign-ups from this connection. Try again later or call Ship Guy.', 429);
  try {
    const company = required(b.company, 'Moving company name', 200);
    const name = required(b.name, 'Your name', 100);
    const phone = required(b.phone, 'Phone', 40);
    if (phone.replace(/\D/g, '').length < 10) throw new InputError('Enter a phone number with area code.');
    const email = readEmail(b.email, true)!;
    const site = website(b.website);
    const cityState = required(b.city_state, 'City, state', 100);
    const moves = MOVES.includes(String(b.moves)) ? String(b.moves) : null;
    const pw = String(b.password ?? '');
    if (pw.length < 12) throw new InputError('Passwords must be at least 12 characters.');
    if (pw !== String(b.password2 ?? '')) throw new InputError('The passwords don\'t match.');
    if (await one('SELECT 1 FROM users WHERE email = $1', [email])) throw new InputError('There is already an account with that email. Sign in instead, or ask Ship Guy to reset your password.');
    const approved = !config.signupApproval();
    const hash = await hashPassword(pw);
    const ids = await tx(async (c) => {
      const p = (await c.query(
        `INSERT INTO partners (name, contact_name, contact_email, contact_phone, website, city_state, moves_per_month, self_signup, approved, approved_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8, CASE WHEN $8 THEN now() END) RETURNING id`,
        [company, name, email, phone, site, cityState, moves, approved],
      )).rows[0];
      const u = (await c.query(`INSERT INTO users (email, name, role, partner_id, password_hash, is_owner, email_alerts) VALUES ($1,$2,'partner',$3,$4,true,true) RETURNING id`, [email, name, p.id, hash])).rows[0];
      return { partner: p.id as number, user: u.id as number };
    });
    recent.get(ip)!.push(Date.now());
    await audit(ids.user, 'partner.signed_up', 'partner', ids.partner, { name: company, email, approved }, ip);
    const r = await login(email, pw, ip);
    if ('token' in r) setSessionCookie(res, r.token);
    res.redirect(approved ? '/quote?ok=welcome' : '/quote?ok=welcome_pending');
  } catch (e) {
    if (e instanceof InputError) return bare(res, 'Become a partner', form(b), e.message, 400);
    throw e;
  }
}

signup.post('/signup', create);
