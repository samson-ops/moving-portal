// Sign in, 2-step code, sign out, own account.
import bcrypt from 'bcryptjs';
import { Router, type Request } from 'express';
import QRCode from 'qrcode';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { decrypt, encrypt } from '../crypto.js';
import { one, q } from '../db.js';
import { newSecret, otpauthUrl, verifyCode } from '../totp.js';
import { checkMfaCode, enableMfa, endAllSessions, hashPassword, login, logout, markMfaOk, needsMfa, requireUser, setSessionCookie } from './auth.js';
import { bare, html, raw, render } from './ui.js';

export const sessionRoutes = Router();
const ip = (req: Request) => req.ip ?? null;

const loginForm = html`<h1>Sign in</h1><p class="muted">Use the email and password you were given.</p>
<form method="post" action="/login"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required autofocus>
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button></form>
<div class="login-foot">New moving company? <a href="/signup">Create a partner account</a><br>Forgot your password? Ask Ship Guy to reset it.</div>`;

sessionRoutes.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  bare(res, 'Sign in', loginForm);
});

// Per-IP throttle on top of the per-account lock in login().
const attempts = new Map<string, { n: number; until: number }>();
sessionRoutes.post('/login', async (req, res) => {
  const key = req.ip ?? 'unknown';
  const a = attempts.get(key);
  if (a && a.until > Date.now() && a.n >= 20) return bare(res, 'Sign in', loginForm, 'Too many attempts. Try again in 15 minutes.', 429);
  const r = await login(String(req.body.email ?? ''), String(req.body.password ?? ''), ip(req));
  if ('error' in r) {
    const cur = a && a.until > Date.now() ? a : { n: 0, until: Date.now() + 15 * 60_000 };
    cur.n++;
    attempts.set(key, cur);
    const msg = r.error === 'locked' ? 'This login is locked for 15 minutes after too many wrong passwords.' : 'Wrong email or password.';
    return bare(res, 'Sign in', loginForm, msg, 401);
  }
  attempts.delete(key);
  setSessionCookie(res, r.token);
  res.redirect('/');
});

sessionRoutes.post('/logout', async (req, res) => {
  await logout(req, res);
  res.redirect('/login');
});

const codeForm = (action: string, label: string) => html`<form method="post" action="${action}">
<label for="code">${label}</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus>
<button type="submit">Continue</button></form>`;

sessionRoutes.get('/2fa', (req, res) => {
  if (!req.user) return res.redirect('/login');
  if (!needsMfa(req.user)) return res.redirect('/');
  if (!req.user.totp_enabled) return res.redirect('/2fa/setup');
  bare(res, '2-step sign-in', html`<h1>Enter your code</h1><p class="muted">Open your authenticator app and type the 6-digit code for ${config.companyName()} Moving.</p>${codeForm('/2fa', '6-digit code')}`);
});

const mfaTries = new Map<number, { n: number; until: number }>();
sessionRoutes.post('/2fa', async (req, res) => {
  const u = req.user;
  if (!u || !u.totp_enabled) return res.redirect('/login');
  const t = mfaTries.get(u.id);
  if (t && t.until > Date.now() && t.n >= 5) {
    await logout(req, res);
    return bare(res, 'Sign in', loginForm, 'Too many wrong codes. Sign in again in a few minutes.', 429);
  }
  if (!(await checkMfaCode(u.id, String(req.body.code ?? ''), ip(req)))) {
    const cur = t && t.until > Date.now() ? t : { n: 0, until: Date.now() + 10 * 60_000 };
    cur.n++;
    mfaTries.set(u.id, cur);
    return bare(res, '2-step sign-in', html`<h1>Enter your code</h1>${codeForm('/2fa', '6-digit code')}`, 'That code didn\'t match. Check the time on your phone is set automatically.', 401);
  }
  mfaTries.delete(u.id);
  await markMfaOk(req);
  res.redirect('/');
});

async function setupPage(req: Request) {
  const u = req.user!;
  let row = await one('SELECT totp_secret_enc FROM users WHERE id = $1', [u.id]);
  if (!row?.totp_secret_enc) {
    await q('UPDATE users SET totp_secret_enc = $2 WHERE id = $1 AND NOT totp_enabled', [u.id, encrypt(newSecret(), 'user.totp')]);
    row = await one('SELECT totp_secret_enc FROM users WHERE id = $1', [u.id]);
  }
  const secret = decrypt(row!.totp_secret_enc, 'user.totp');
  const svg = await QRCode.toString(otpauthUrl(secret, u.email, `${config.companyName()} Moving`), { type: 'svg', margin: 1, width: 200 });
  return { secret, body: html`<h1>Turn on 2-step sign-in</h1>
<p class="muted">To keep your customers' details safe, ${u.role === 'admin' ? 'Ship Guy staff logins need' : 'every login needs'} a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or Authy).</p>
<p>1. In the app, add an account and scan this code:</p><div class="qr">${raw(svg)}</div>
<p class="muted" style="margin-top:10px">Can't scan? Type this key instead: <span class="secret">${secret.match(/.{1,4}/g)!.join(' ')}</span></p>
<p>2. Type the 6-digit code the app shows:</p>${codeForm('/2fa/setup', '6-digit code')}` };
}

sessionRoutes.get('/2fa/setup', async (req, res) => {
  if (!req.user) return res.redirect('/login');
  if (!needsMfa(req.user)) return res.redirect('/');
  // Once 2-step is on, it can't be re-enrolled from a password alone: an admin has to reset it.
  if (req.user.totp_enabled) return res.redirect('/2fa');
  bare(res, '2-step sign-in', (await setupPage(req)).body);
});

sessionRoutes.post('/2fa/setup', async (req, res) => {
  if (!req.user) return res.redirect('/login');
  if (!needsMfa(req.user)) return res.redirect('/');
  if (req.user.totp_enabled) return res.redirect('/2fa');
  const { secret, body } = await setupPage(req);
  if (!verifyCode(secret, String(req.body.code ?? ''))) return bare(res, '2-step sign-in', body, 'That code didn\'t match. Try the next one the app shows.', 401);
  await enableMfa(req.user.id, secret, ip(req));
  await markMfaOk(req);
  res.redirect('/account?ok=mfa_on');
});

sessionRoutes.get('/', requireUser(), (req, res) => res.redirect(req.user!.role === 'admin' ? '/admin' : '/quote'));

const accountPage = (req: Request, alerts = false) => html`<div class="ph"><div><p class="eyebrow">Settings</p><h1>My account</h1><p class="lede">Your sign-in details and password.</p></div></div>
<dl class="dl"><dt>Name</dt><dd>${req.user!.name}</dd><dt>Email</dt><dd>${req.user!.email}</dd>
<dt>2-step sign-in</dt><dd>${needsMfa(req.user!) ? (req.user!.totp_enabled ? 'On' : 'Required') : 'Off'}</dd></dl>
${req.user!.role === 'partner' ? html`<h2>Email alerts</h2>
<form method="post" action="/account/alerts" class="grid"><span></span><div><label class="check"><input type="checkbox" name="email_alerts" value="yes"${alerts ? raw(' checked') : ''}> Email me when a customer I referred books, gets a carrier, is picked up or delivered, and when Ship Guy pays our referral fees</label>
<div style="margin-top:10px"><button class="secondary">Save</button></div></div></form>` : ''}
<h2>Change password</h2>
<form method="post" action="/account/password" class="grid">
<label for="cur">Current password</label><input id="cur" name="current" type="password" autocomplete="current-password" required>
<label for="np">New password</label><input id="np" name="password" type="password" autocomplete="new-password" minlength="12" required>
<label for="np2">New password again</label><input id="np2" name="password2" type="password" autocomplete="new-password" minlength="12" required>
<span></span><div><button>Change password</button> <span class="hint muted">At least 12 characters. Signs you out on other devices.</span></div></form>`;

const alertsOn = async (req: Request) => Boolean((await one('SELECT email_alerts FROM users WHERE id = $1', [req.user!.id]))?.email_alerts);

sessionRoutes.get('/account', requireUser(), async (req, res) => render(req, res, 'My account', accountPage(req, await alertsOn(req))));

sessionRoutes.post('/account/alerts', requireUser('partner'), async (req, res) => {
  const on = req.body.email_alerts === 'yes';
  await q('UPDATE users SET email_alerts = $2 WHERE id = $1', [req.user!.id, on]);
  await audit(req.user!.id, on ? 'alerts.on' : 'alerts.off', 'user', req.user!.id, null, ip(req));
  res.redirect('/account?ok=alerts_saved');
});

sessionRoutes.post('/account/password', requireUser(), async (req, res) => {
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  const pw = String(req.body.password ?? '');
  let error = '';
  if (!(await bcrypt.compare(String(req.body.current ?? ''), u.password_hash))) error = 'Your current password is wrong.';
  else if (pw !== String(req.body.password2 ?? '')) error = 'The new passwords don\'t match.';
  else if (pw.length < 12) error = 'Passwords must be at least 12 characters.';
  if (error) return render(req, res, 'My account', accountPage(req, await alertsOn(req)), { error, status: 400 });
  await q('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user!.id, await hashPassword(pw)]);
  await q('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user!.id, req.user!.token_hash]);
  await audit(req.user!.id, 'password.changed', 'user', req.user!.id, null, ip(req));
  res.redirect('/account?ok=password_changed');
});

export { endAllSessions };
