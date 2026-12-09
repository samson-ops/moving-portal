-- A moving company's owner login can add and manage its own team from the partner portal.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_owner boolean NOT NULL DEFAULT false;
-- Existing companies: their first login becomes the owner.
UPDATE users u SET is_owner = true
 WHERE u.role = 'partner'
   AND u.id = (SELECT min(id) FROM users x WHERE x.partner_id = u.partner_id)
   AND NOT EXISTS (SELECT 1 FROM users y WHERE y.partner_id = u.partner_id AND y.is_owner);
