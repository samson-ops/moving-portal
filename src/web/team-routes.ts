// A moving company's owner manages its own team: add people, reset their passwords, turn logins off.
import { Router, type Request, type Response } from 'express';
import { audit } from '../audit.js';
import { one, q } from '../db.js';
import { tempPassword } from '../passwords.js';
import { email as readEmail, InputError, required } from '../validate.js';
import { fmtTime, pill } from './html.js';
import { endAllSessions, hashPassword, requireUser } from './auth.js';
import { html, intParam, render, val } from './ui.js';

export const team = Router();
team.use('/team', requireUser('partner'), (req, res, next) => {
  if (!req.user!.is_owner) return res.status(403).send('Only your company\'s owner login can manage the team. Ask them, or Ship Guy.');
  next();
});

async function teamPage(req: Request, res: Response, opts: { error?: string; values?: Record<string, unknown>; shown?: { email: string; password: string } } = {}) {
  const me = req.user!;
  const p = await one('SELECT name, approved FROM partners WHERE id = $1', [me.partner_id]);
  const users = await q('SELECT * FROM users WHERE partner_id = $1 ORDER BY active DESC, is_owner DESC, name', [me.partner_id]);
  render(
    req,
    res,
    'My team',
    html`<div class="ph"><div><p class="eyebrow">${p.name}</p><h1>My team</h1><p class="lede">Give everyone who quotes for your customers their own login. Every quote they run is credited to ${p.name}.</p></div></div>
${opts.shown ? html`<div class="flash"><div>Login created for ${opts.shown.email}. Temporary password: <span class="secret">${opts.shown.password}</span><br>
It's shown only once. Give it to them in person or by phone; they can change it under My account after signing in.</div></div>` : ''}
<table class="stack"><tr><th>Name</th><th>Email</th><th>Last sign-in</th><th></th></tr>
${users.map((u) => html`<tr><td data-l="Name">${u.name} ${u.is_owner ? pill('approved', 'owner') : ''} ${u.active ? '' : pill('inactive', 'off')}</td><td data-l="Email">${u.email}</td><td data-l="Last sign-in">${fmtTime(u.last_login_at) || 'never'}</td>
<td>${u.id === me.id ? html`<span class="muted">you</span>` : u.is_owner ? '' : html`<div class="row">
<form method="post" action="/team/${u.id}" class="inline"><input type="hidden" name="do" value="reset_password"><button class="secondary">Reset password</button></form>
<form method="post" action="/team/${u.id}" class="inline"><input type="hidden" name="do" value="${u.active ? 'deactivate' : 'activate'}"><button class="${u.active ? 'danger' : 'secondary'}">${u.active ? 'Turn off' : 'Turn on'}</button></form></div>`}</td></tr>`)}
</table>
<h2>Add a team member</h2>
${p.approved
      ? html`<form method="post" action="/team" class="grid">
<label for="n">Name</label><input id="n" name="name" value="${val(opts.values, 'name')}" required>
<label for="e">Work email</label><input id="e" name="email" type="email" value="${val(opts.values, 'email')}" required>
<span></span><div><button>Add team member</button> <span class="hint">They get a temporary password, shown to you once.</span></div></form>`
      : html`<p class="muted">You can add your team once Ship Guy approves your account.</p>`}`,
    { active: '/team', error: opts.error, status: opts.error ? 400 : 200 },
  );
}

team.get('/team', (req, res) => teamPage(req, res));

team.post('/team', async (req, res) => {
  const me = req.user!;
  try {
    const p = await one('SELECT approved FROM partners WHERE id = $1', [me.partner_id]);
    if (!p.approved) throw new InputError('You can add your team once Ship Guy approves your account.');
    const name = required(req.body.name, 'Name', 100);
    const email = readEmail(req.body.email, true)!;
    if (await one('SELECT 1 FROM users WHERE email = $1', [email])) throw new InputError('There is already a login with that email.');
    const n = await one('SELECT count(*) AS n FROM users WHERE partner_id = $1 AND active', [me.partner_id]);
    if (Number(n.n) >= 50) throw new InputError('Your company has 50 active logins, the most allowed. Turn one off first, or call Ship Guy.');
    const password = tempPassword();
    const u = await one(`INSERT INTO users (email, name, role, partner_id, password_hash) VALUES ($1,$2,'partner',$3,$4) RETURNING id`, [email, name, me.partner_id, await hashPassword(password)]);
    await audit(me.id, 'team.member_added', 'user', u.id, { email, partner_id: me.partner_id }, req.ip);
    await teamPage(req, res, { shown: { email, password } });
  } catch (e) {
    if (e instanceof InputError) return teamPage(req, res, { error: e.message, values: req.body });
    throw e;
  }
});

team.post('/team/:id', async (req, res) => {
  const me = req.user!;
  const id = intParam(req.params.id);
  // Only people in the owner's own company, never the owner logins themselves.
  const u = await one('SELECT * FROM users WHERE id = $1 AND partner_id = $2 AND NOT is_owner', [id, me.partner_id]);
  if (!u || id === me.id) return res.status(404).send('Not found');
  switch (req.body.do) {
    case 'reset_password': {
      const password = tempPassword();
      await q('UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL WHERE id = $1', [id, await hashPassword(password)]);
      await endAllSessions(id);
      await audit(me.id, 'team.password_reset', 'user', id, null, req.ip);
      return teamPage(req, res, { shown: { email: u.email, password } });
    }
    case 'deactivate':
    case 'activate':
      await q('UPDATE users SET active = $2 WHERE id = $1', [id, req.body.do === 'activate']);
      if (req.body.do === 'deactivate') await endAllSessions(id);
      await audit(me.id, `team.member_${req.body.do}d`, 'user', id, null, req.ip);
      return res.redirect('/team?ok=member_updated');
    default:
      return res.status(400).send('Unknown action.');
  }
});
