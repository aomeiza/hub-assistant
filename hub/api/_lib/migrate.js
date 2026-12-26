// Small idempotent column adds (run once per cold start).
import { sql } from './db.js';
let done = false;
export async function migrate() {
  if (done) return;
  await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS loc TEXT NOT NULL DEFAULT 'facility'`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS confirm TEXT`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS confirm_at TIMESTAMPTZ`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ`;
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS speed_credits INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS team_fid INT`;
  // second phone per family (e.g. the other parent): gets the same texts, can log in, has its own STOP
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS phone2 TEXT`;
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS phone2_name TEXT`;
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS phone2_sms BOOLEAN NOT NULL DEFAULT TRUE`;
  // bill after every N sessions (e.g. 4 or 8) instead of on a calendar day; NULL = calendar billing
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS bill_after INT`;
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS bill_start DATE`;      // plan: sessions counted from / monthly: first bill date
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS bill_covered INT`;     // plan: sessions already paid for at bill_start
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS no_bill BOOLEAN NOT NULL DEFAULT false`; // never charge
  await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS nl BOOLEAN NOT NULL DEFAULT true`;
  await sql`ALTER TABLE families ALTER COLUMN nl SET DEFAULT true`; // new families get the weekly tips (email only)
  // allow the Speed & Agility session type
  const [ck] = await sql`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname='sessions_kind_check'`;
  if (ck && !ck.d.includes('speed')) {
    await sql`ALTER TABLE sessions DROP CONSTRAINT sessions_kind_check`;
    await sql`ALTER TABLE sessions ADD CONSTRAINT sessions_kind_check CHECK (kind IN ('group','homeschool','private','speed'))`;
  }
  // Speed & Agility groups can hold up to 8 (other groups stay at 5, enforced in the app)
  const [cc] = await sql`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname='sessions_cap_check'`;
  if (cc && !cc.d.includes('8')) {
    await sql`ALTER TABLE sessions DROP CONSTRAINT sessions_cap_check`;
    await sql`ALTER TABLE sessions ADD CONSTRAINT sessions_cap_check CHECK (cap BETWEEN 1 AND 8)`;
  }
  done = true;
}
