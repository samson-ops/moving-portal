import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { decrypt, encrypt, randomToken, sha256 } from '../crypto.js';
import { one, q } from '../db.js';
import { verifyCode } from '../totp.js';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'partner';
  /** The moving company a partner login belongs to (null for Ship Guy admins). */
  partner_id: number | null;
  partner_name: string | null;
  /** False while a self-signed-up company waits for Ship Guy's approval. */
  partner_approved: boolean | null;
  /** A moving company's owner login: manages its own team. */
  is_owner: boolean;
  totp_enabled: boolean;
  mfa_ok: boolean;
  token_hash: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

const COOKIE = 'mp_session';
const IDLE_MINUTES = 60;
const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;
// Used when an email isn't found, so the response time doesn't reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export async function hashPassword(pw: string) {
  if (pw.length < 12) throw new Error('Passwords must be at least 12 characters.');
  return bcrypt.hash(pw, 12);
}

export const needsMfa = (u: { role: string }) => (u.role === 'admin' ? config.admin2fa() : config.partner2fa());

export type LoginResult = { token: string } | { error: 'bad' | 'locked' };

export async function login(email: string, password: string, ip: string | null): Promise<LoginResult> {
  const u = await one(
    `SELECT u.* FROM users u LEFT JOIN partners p ON p.id = u.partner_id
      WHERE u.email = $1 AND u.active AND (u.partner_id IS NULL OR p.active)`,
    [email.trim().toLowerCase()],
  );
  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    await audit(u.id, 'login.locked', 'user', u.id, null, ip);
    return { error: 'locked' };
  }
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok) {
    if (u) {
      const r = await one(
        `UPDATE users SET failed_logins = failed_logins + 1,
           locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + ($3 || ' minutes')::interval ELSE locked_until END
         WHERE id = $1 RETURNING failed_logins`,
        [u.id, LOCK_AFTER, String(LOCK_MINUTES)],
      );
      await audit(u.id, 'login.failed', 'user', u.id, { failed_logins: r?.failed_logins }, ip);
    }
    return { error: 'bad' };
  }
  const token = randomToken();
  await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' hours')::interval)`, [sha256(token), u.id, String(config.sessionHours())]);
  await q('UPDATE users SET last_login_at = now(), failed_logins = 0, locked_until = NULL WHERE id = $1', [u.id]);
  await audit(u.id, 'login', 'user', u.id, null, ip);
  return { token };
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure(), maxAge: config.sessionHours() * 3600_000, path: '/' });
}

export async function logout(req: Request, res: Response) {
  if (req.user) await q('DELETE FROM sessions WHERE token_hash = $1', [req.user.token_hash]);
  res.clearCookie(COOKIE, { path: '/' });
}

/** Signs a person out everywhere (password reset, deactivation). */
export const endAllSessions = (userId: number) => q('DELETE FROM sessions WHERE user_id = $1', [userId]);

export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const t = req.cookies?.[COOKIE];
  if (typeof t === 'string' && /^[0-9a-f]{64}$/.test(t)) {
    const h = sha256(t);
    // Expired, or idle for an hour: signed out.
    const u = await one<SessionUser>(
      `UPDATE sessions s SET last_seen_at = now() FROM users u LEFT JOIN partners p ON p.id = u.partner_id
        WHERE s.token_hash = $1 AND u.id = s.user_id AND u.active AND s.expires_at > now()
          AND (u.partner_id IS NULL OR p.active)
          AND s.last_seen_at > now() - ($2 || ' minutes')::interval
        RETURNING u.id, u.email, u.name, u.role, u.is_owner, u.partner_id, p.name AS partner_name, p.approved AS partner_approved, u.totp_enabled, s.mfa_ok, s.token_hash`,
      [h, String(IDLE_MINUTES)],
    );
    if (u) req.user = u;
  }
  next();
}

export async function checkMfaCode(userId: number, code: string, ip: string | null) {
  const u = await one('SELECT totp_secret_enc FROM users WHERE id = $1', [userId]);
  if (!u?.totp_secret_enc) return false;
  const ok = verifyCode(decrypt(u.totp_secret_enc, 'user.totp'), code);
  await audit(userId, ok ? 'mfa.passed' : 'mfa.failed', 'user', userId, null, ip);
  return ok;
}

export async function markMfaOk(req: Request) {
  await q('UPDATE sessions SET mfa_ok = true WHERE token_hash = $1', [req.user!.token_hash]);
}

export async function enableMfa(userId: number, secret: string, ip: string | null) {
  await q('UPDATE users SET totp_secret_enc = $2, totp_enabled = true WHERE id = $1', [userId, encrypt(secret, 'user.totp')]);
  await audit(userId, 'mfa.enabled', 'user', userId, null, ip);
}

/** Blocks cross-site form posts: a POST must come from this site. */
export function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'POST') return next();
  const origin = req.get('origin') ?? req.get('referer');
  let host: string | null = null;
  try {
    host = origin ? new URL(origin).host : null;
  } catch {
    host = null;
  }
  if (!origin || host !== req.get('host')) {
    res.status(403).send('Cross-site request blocked.');
    return;
  }
  next();
}

/** Signed in, past the 6-digit code where one is needed, and (optionally) in the given role. */
export function requireUser(role?: 'admin' | 'partner') {
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.redirect('/login');
    if (needsMfa(u) && !u.mfa_ok) return res.redirect(u.totp_enabled ? '/2fa' : '/2fa/setup');
    if (role && u.role !== role) return res.status(403).send('Not allowed.');
    next();
  };
}
