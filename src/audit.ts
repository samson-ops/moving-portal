import { q, type Db } from './db.js';

export async function audit(
  user_id: number | null,
  action: string,
  entity: string | null,
  entity_id: number | null,
  detail: Record<string, unknown> | null = null,
  ip: string | null = null,
  c?: Db,
) {
  await q(
    'INSERT INTO audit_log (user_id, action, entity, entity_id, detail, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [user_id, action, entity, entity_id, detail ? JSON.stringify(detail) : null, ip],
    c,
  );
}
