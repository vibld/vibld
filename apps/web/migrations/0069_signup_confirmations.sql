-- Confirmations for sign-up sheets (docs/decisions.md D328).
--
-- When a visitor takes a place on a sign-up sheet and gives an email
-- address, apps/publish adds the first three columns to their response:
-- `cancel_token` is the secret in the link that gives the place back,
-- `confirm_to` the address, lowercased, and `site_origin` the address of the
-- site they signed up on, for that link. A response without them is never
-- emailed about to the visitor, which is every one sent before this.
--
-- apps/web's every-minute sweep sends the email. `confirm_state` is NULL
-- while it waits, then 'sent' or 'skipped' (the owner switched them off, a
-- limit was reached, or it was too old), at `confirm_at`. `confirm_after`
-- holds a row back for a while after its email failed.
--
-- `canceled_at` is when the visitor gave the place back. The row stays, so
-- the owner can see who canceled, and its `slot` is cleared, which is what
-- frees the place.
ALTER TABLE form_submissions ADD COLUMN cancel_token TEXT;
ALTER TABLE form_submissions ADD COLUMN confirm_to TEXT;
ALTER TABLE form_submissions ADD COLUMN site_origin TEXT;
ALTER TABLE form_submissions ADD COLUMN confirm_state TEXT;
ALTER TABLE form_submissions ADD COLUMN confirm_at TEXT;
ALTER TABLE form_submissions ADD COLUMN confirm_after TEXT;
ALTER TABLE form_submissions ADD COLUMN canceled_at TEXT;

CREATE UNIQUE INDEX idx_form_submissions_cancel_token
  ON form_submissions (cancel_token) WHERE cancel_token IS NOT NULL;

CREATE INDEX idx_form_submissions_unconfirmed
  ON form_submissions (created_at)
  WHERE cancel_token IS NOT NULL AND confirm_state IS NULL;

-- The limits: how many one address, and one project, were sent in a day.
CREATE INDEX idx_form_submissions_confirm_to
  ON form_submissions (confirm_to, confirm_at) WHERE confirm_state = 'sent';
CREATE INDEX idx_form_submissions_confirm_project
  ON form_submissions (project_id, confirm_at) WHERE confirm_state = 'sent';

-- Whether visitors are sent confirmations. On unless switched off, like the
-- owner's own email (0061_form_submissions.sql).
ALTER TABLE projects ADD COLUMN confirm_email_off INTEGER NOT NULL DEFAULT 0;
