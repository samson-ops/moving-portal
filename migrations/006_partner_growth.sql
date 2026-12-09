-- Email alerts, shipment milestones, shareable quote links, W-9 and payout details.

-- Who at a moving company gets email alerts. Owners on by default; anyone can switch it under My account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_alerts boolean NOT NULL DEFAULT false;
UPDATE users SET email_alerts = true WHERE is_owner;

-- Each milestone of a referred shipment, recorded the first time the portal sees it, so each alert goes out once.
CREATE TABLE IF NOT EXISTS referral_events (
  partner_id   integer NOT NULL REFERENCES partners(id),
  lead_number  bigint NOT NULL,
  event        text NOT NULL CHECK (event IN ('booked','dispatched','picked_up','delivered')),
  happened_at  timestamptz NOT NULL,
  notified_at  timestamptz,
  PRIMARY KEY (partner_id, lead_number, event)
);

-- A moving company's public quote page: /q/<slug>. Off until the owner turns it on.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS share_slug text UNIQUE;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS share_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE quotes ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'portal' CHECK (source IN ('portal','link'));
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS token text; -- lets the person on a public quote page read back only their own quote

-- W-9 (required once a company has earned $1,000) and how it wants to be paid. Tax ID and bank details are encrypted.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_legal_name text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_business_name text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_tax_class text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_tin_type text CHECK (w9_tin_type IN ('ssn','ein'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_tin_enc text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_tin_last4 text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_address text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_signed_name text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_signed_at timestamptz;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS w9_signed_by integer REFERENCES users(id);
ALTER TABLE partners ADD COLUMN IF NOT EXISTS payout_method text CHECK (payout_method IN ('ACH','Check','Zelle'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS payout_details_enc text;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS payout_summary text;
