-- Moving partner portal: Ship Guy admins, moving companies (partners) and their staff logins.

-- A moving company that refers car shipments. Each one has its own lead source in the CRM,
-- so every lead its quote widget creates is credited to it.
CREATE TABLE IF NOT EXISTS partners (
  id              serial PRIMARY KEY,
  name            text NOT NULL,
  contact_name    text,
  contact_email   text,
  contact_phone   text,
  website         text,
  -- The CRM lead source (Settings > Lead Management > Lead sources) for this partner's leads.
  lead_source_id  integer UNIQUE,
  -- The quote widget key of that lead source (the api_key in the widget's address).
  widget_key      text,
  -- What we agreed to pay them per referral, in words, shown to the partner.
  commission_note text,
  notes           text,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id              serial PRIMARY KEY,
  email           text NOT NULL UNIQUE,
  name            text NOT NULL,
  role            text NOT NULL CHECK (role IN ('admin','partner')),
  partner_id      integer REFERENCES partners(id),
  password_hash   text NOT NULL,
  totp_secret_enc text,
  totp_enabled    boolean NOT NULL DEFAULT false,
  active          boolean NOT NULL DEFAULT true,
  failed_logins   integer NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_login_at   timestamptz,
  -- A partner login always belongs to a moving company; a Ship Guy admin never does.
  CHECK ((role = 'partner') = (partner_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS users_partner ON users(partner_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash   text PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_ok       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  user_id    integer REFERENCES users(id),
  action     text NOT NULL,
  entity     text,
  entity_id  integer,
  detail     jsonb,
  ip         text
);
CREATE INDEX IF NOT EXISTS audit_at ON audit_log(at DESC);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity, entity_id);
