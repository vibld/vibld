-- Responses to the forms on published sites (docs/decisions.md D281).
--
-- apps/publish writes a row when a visitor sends a form to
-- `/__vibld/forms/<form>` on a site; apps/web reads them for the owner's
-- inbox and export, and emails the owner about new ones. Keyed on the
-- project, as every per-site row is, so a site keeps its responses across
-- a takedown and a move of its address, and loses them with the project.
--
-- `data` is the response as a JSON object of field name to text, or to a
-- list of text where a name repeats. `slot` is the option a sign-up sheet
-- response takes (`public/vibld.forms.json`); counting rows per slot is what
-- enforces the limit, inside the INSERT, so two visitors cannot both take
-- the last place. No address, cookie or browser detail is kept.
--
-- `notified_at` is set once the owner has been emailed about the row, or it
-- has been decided they will not be (the email is off, or the row is too
-- old to be news). `notify_after` holds a row back from the sweep for a
-- while after its email failed, so one owner whose email keeps failing
-- does not take every sweep's turn from the others. The partial index keeps
-- the per-minute sweep to the rows still waiting.
CREATE TABLE form_submissions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  form TEXT NOT NULL,
  data TEXT NOT NULL,
  slot TEXT,
  created_at TEXT NOT NULL,
  notified_at TEXT,
  notify_after TEXT
);

CREATE INDEX idx_form_submissions_project
  ON form_submissions (project_id, form, created_at);

CREATE INDEX idx_form_submissions_unnotified
  ON form_submissions (created_at) WHERE notified_at IS NULL;

-- Whether the owner is emailed about new responses. On unless switched off,
-- like the badge (0058_project_badge.sql).
ALTER TABLE projects ADD COLUMN form_email_off INTEGER NOT NULL DEFAULT 0;
