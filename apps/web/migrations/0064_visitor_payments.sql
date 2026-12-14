-- Visitor payments on published sites (docs/decisions.md D282, D286, D287).
--
-- `payment_accounts`: the Stripe account an owner connected, one per vibld
-- account. The owner controls it (D287): Stripe's own dashboard, Stripe's
-- pricing, Stripe holding any negative balance, and it stays theirs if
-- they leave vibld. `charges_enabled` and `details_submitted` are Stripe's
-- own flags as last read, refreshed whenever the owner opens the Payments
-- tab.
CREATE TABLE payment_accounts (
  user_id TEXT PRIMARY KEY,
  stripe_account_id TEXT NOT NULL UNIQUE,
  charges_enabled INTEGER NOT NULL DEFAULT 0,
  details_submitted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- `payment_items`: what one project's site takes money for. `name` is the
-- browser key the code reads its link as (VITE_PAY_NAME); `id` is the
-- link's own path, /api/pay/<id>. A NULL `amount_cents` is an amount the
-- visitor chooses.
CREATE TABLE payment_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  label TEXT NOT NULL,
  amount_cents INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, name)
);
