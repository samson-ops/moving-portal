-- Moving companies can sign up themselves. A sign-up waits for a Ship Guy admin's approval
-- (unless SIGNUP_APPROVAL=false); companies added by an admin are approved from the start.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS approved boolean NOT NULL DEFAULT true;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS self_signup boolean NOT NULL DEFAULT false;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS moves_per_month text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS city_state text;
