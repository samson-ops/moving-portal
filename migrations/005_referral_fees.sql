-- Referral fees: what Ship Guy pays a moving company for each shipment its customers pay for.
ALTER TABLE partners ADD COLUMN IF NOT EXISTS referral_fee_cents integer CHECK (referral_fee_cents >= 0);
ALTER TABLE partners ADD COLUMN IF NOT EXISTS fee_per_vehicle boolean NOT NULL DEFAULT false;

-- One payment Ship Guy sent a moving company, covering one or more fees.
CREATE TABLE IF NOT EXISTS referral_payouts (
  id           serial PRIMARY KEY,
  partner_id   integer NOT NULL REFERENCES partners(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  paid_on      date NOT NULL,
  method       text NOT NULL,
  reference    text,
  note         text,
  created_by   integer REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- One fee per shipment, frozen at the rate in force when the customer paid.
CREATE TABLE IF NOT EXISTS referral_fees (
  id           serial PRIMARY KEY,
  partner_id   integer NOT NULL REFERENCES partners(id),
  lead_number  bigint NOT NULL,
  customer     text NOT NULL DEFAULT '',
  route        text NOT NULL DEFAULT '',
  vehicles     integer NOT NULL DEFAULT 1,
  fee_cents    integer NOT NULL CHECK (fee_cents >= 0),
  earned_at    timestamptz NOT NULL,          -- when the customer paid Ship Guy
  status       text NOT NULL DEFAULT 'owed' CHECK (status IN ('owed','paid','void')),
  payout_id    integer REFERENCES referral_payouts(id),
  void_reason  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, lead_number)
);
CREATE INDEX IF NOT EXISTS referral_fees_partner ON referral_fees(partner_id, status, earned_at DESC);
