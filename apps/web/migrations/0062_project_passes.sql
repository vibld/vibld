-- The Event pass (docs/decisions.md D297, D298): one payment, no renewal,
-- that gives one project 12 months of what a paid plan gives a site: its
-- own domain (D189), and it does not count toward Free's active projects.
--
-- One row per purchase, keyed on its Checkout Session, so Stripe's
-- redelivery and the nightly replay land on the same row. A second pass on
-- the same project starts where the first ends (`EventPassStore.record`),
-- so buying again adds 12 months. The credit the pass includes is an
-- ordinary top-up row (`billing_topups`) under the same session id, so a
-- refund takes it back as it takes any top-up back, and `revoked_at` ends
-- the pass with it.
CREATE TABLE project_passes (
  stripe_checkout_session_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  -- ISO 8601. The pass is in force from `starts_at`, inclusive, to
  -- `ends_at`, exclusive.
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- A refund or a lost dispute.
  revoked_at TEXT,
  -- When the owner was told it ends in 30 days, and in 7.
  reminded_30_at TEXT,
  reminded_7_at TEXT
);

-- The hot read: is this project's pass in force.
CREATE INDEX idx_project_passes_project ON project_passes (project_id, ends_at);
-- The account's passes, for the project limit and account deletion.
CREATE INDEX idx_project_passes_user ON project_passes (user_id, ends_at);
