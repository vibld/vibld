-- Refunds of canceled pickup orders (docs/decisions.md D317).
--
-- When the owner marks a paid order canceled in the Forms inbox, vibld
-- refunds its Checkout Session's payment on the owner's Stripe account and
-- records when here. A refunded order stays canceled, and its refund is
-- never asked for twice. refund_attempts counts failed tries, so a retry
-- uses a fresh Stripe idempotency key instead of replaying the failure.
ALTER TABLE form_submissions ADD COLUMN refunded_at TEXT;
ALTER TABLE form_submissions ADD COLUMN refund_attempts INTEGER NOT NULL DEFAULT 0;
