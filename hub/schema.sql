-- Created automatically by /api/health on first run (safe to re-run).
CREATE TABLE IF NOT EXISTS families (
  id SERIAL PRIMARY KEY,
  parent TEXT NOT NULL,
  email TEXT UNIQUE,                       -- optional (phone-only families are fine)
  phone TEXT UNIQUE,                       -- stored as 10 digits
  credits INT NOT NULL DEFAULT 0,          -- group / homeschool session credits
  private_credits INT NOT NULL DEFAULT 0,  -- 1-on-1 credits
  waiver BOOLEAN NOT NULL DEFAULT FALSE,
  waiver_signed_at TIMESTAMPTZ,
  waiver_name TEXT,
  sms_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  stripe_customer TEXT,
  stripe_pm TEXT,                          -- saved card for automatic payments
  card_label TEXT,
  rate_cents INT,                          -- custom rate (NULL = standard pricing)
  rate_period TEXT CHECK (rate_period IN ('session','week','month')),
  pay_method TEXT NOT NULL DEFAULT 'outside' CHECK (pay_method IN ('card','link','outside')),
  bill_day INT NOT NULL DEFAULT 1 CHECK (bill_day BETWEEN 1 AND 28),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS players (
  id SERIAL PRIMARY KEY,
  family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INT NOT NULL CHECK (age BETWEEN 5 AND 14)
);
CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  date DATE NOT NULL,
  time TEXT NOT NULL,
  dur INT NOT NULL DEFAULT 60,
  kind TEXT NOT NULL DEFAULT 'group' CHECK (kind IN ('group','homeschool','private')),
  age_group TEXT NOT NULL CHECK (age_group IN ('5-7','8-10','11-14','all')),
  room TEXT NOT NULL DEFAULT 'Training Floor',
  coach TEXT NOT NULL DEFAULT 'Coach Omeiza',
  focus TEXT NOT NULL DEFAULT '',
  cap INT NOT NULL CHECK (cap BETWEEN 1 AND 5),
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (date, time, room)
);
-- Standing weekly spots for regular students (auto-booked every week)
CREATE TABLE IF NOT EXISTS standing (
  id SERIAL PRIMARY KEY,
  family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  weekday INT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  time TEXT NOT NULL,
  UNIQUE (player_id, weekday, time)
);
CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  session_id INT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  pay TEXT NOT NULL DEFAULT 'credit' CHECK (pay IN ('credit','plan','free','owed')),
  billed BOOLEAN NOT NULL DEFAULT FALSE,
  standing_id INT REFERENCES standing(id) ON DELETE SET NULL,
  checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, player_id)
);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  amount_cents INT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Paid','Due','Refunded')),
  method TEXT,                       -- Card / Zelle / Venmo / Cash
  period_key TEXT,                   -- billing period (prevents double-billing)
  booking_id INT,
  stripe_ref TEXT UNIQUE,            -- checkout session / payment intent (idempotency)
  stripe_payment_intent TEXT,
  last_notice TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, period_key)
);
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('out','in')),
  family_id INT REFERENCES families(id) ON DELETE SET NULL,
  audience TEXT,
  channel TEXT,
  body TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS login_codes (
  ident TEXT PRIMARY KEY,            -- email or 10-digit phone
  code_hash TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sms_log (
  id SERIAL PRIMARY KEY,
  sid TEXT,
  to_last4 TEXT,
  status TEXT,
  error_code TEXT,
  error_msg TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
