-- Refunds Stripe accepted but had not sent yet (docs/decisions.md D317).
--
-- A refund can come back `pending` (a low balance on the owner's account
-- holds it) and fail days later. The refund's id is kept so a sweep can ask
-- Stripe again; refund_pending marks the ones still to be asked about. A
-- refund that failed clears refunded_at, puts the order back to new so the
-- owner can cancel it again, and records when in refund_failed_at, which
-- the Forms inbox shows. refund_checked_at is when the sweep last asked,
-- so the refunds it asks about first are the ones asked about least
-- recently and a few that never settle cannot crowd out the rest.
ALTER TABLE form_submissions ADD COLUMN refund_id TEXT;
ALTER TABLE form_submissions ADD COLUMN refund_pending INTEGER NOT NULL DEFAULT 0;
ALTER TABLE form_submissions ADD COLUMN refund_failed_at TEXT;
ALTER TABLE form_submissions ADD COLUMN refund_checked_at TEXT;
CREATE INDEX form_submissions_refund_pending
  ON form_submissions (refund_checked_at)
  WHERE refund_pending = 1;
