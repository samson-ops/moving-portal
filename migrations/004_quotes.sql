-- Every quote run through the portal's own quote form, kept under the moving company and the person who ran it.
-- This is how a referral is credited even when the company quotes on the shared Ship Guy key.
CREATE TABLE IF NOT EXISTS quotes (
  id            serial PRIMARY KEY,
  partner_id    integer REFERENCES partners(id),  -- null: an admin quoting on the shared key
  user_id       integer NOT NULL REFERENCES users(id),
  crm_lead_id   text,
  booking_link  text,
  price         integer,                 -- whole dollars, as the pricing service answered; null until priced
  status        text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','priced','manual','failed')),
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  origin_zip    text NOT NULL,
  destination_zip text NOT NULL,
  vehicle       text NOT NULL,
  transport     text NOT NULL CHECK (transport IN ('open','enclosed')),
  operable      boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  priced_at     timestamptz
);
CREATE INDEX IF NOT EXISTS quotes_partner ON quotes(partner_id, created_at DESC);
