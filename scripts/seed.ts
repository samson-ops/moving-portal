// Creates (or resets) the admin login: ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npm run seed
import { audit } from '../src/audit.js';
import { closeDb, migrate, one, q } from '../src/db.js';
import { hashPassword } from '../src/web/auth.js';

const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const name = process.env.ADMIN_NAME ?? 'Admin';
const password = process.env.ADMIN_PASSWORD ?? '';
if (!email || password.length < 12) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).');
  process.exit(1);
}
await migrate();
const hash = await hashPassword(password);
const u = await one(
  `INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, 'admin', $3)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', active = true, failed_logins = 0, locked_until = NULL
   RETURNING id`,
  [email, name, hash],
);
await q('DELETE FROM sessions WHERE user_id = $1', [u.id]);
await audit(null, 'user.seeded_admin', 'user', u.id, { email });
console.log(`Admin login ready: ${email}. You'll set up the 6-digit code on first sign-in.`);
await closeDb();
