-- Pickup ordering on published sites (docs/decisions.md D302, D272).
--
-- `order_menus`: the site's menu (`src/content/order.json`) as it was last
-- published, which every order is priced from, so a visitor cannot send
-- their own prices. Written by a publish, removed by one whose code has
-- no menu.
CREATE TABLE order_menus (
  project_id TEXT PRIMARY KEY,
  menu TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- An order is a response to the `order` form (D272). It is written with
-- status `unpaid` when the visitor starts paying, and kept out of the
-- inbox, its counts, its export and its email until Stripe says the
-- Checkout Session is paid, when it becomes `new`. `checkout_account` is
-- the owner's Stripe account the session is on; `checkout_session` its id.
-- The partial index keeps the per-minute check to the orders still unpaid.
ALTER TABLE form_submissions ADD COLUMN checkout_account TEXT;
ALTER TABLE form_submissions ADD COLUMN checkout_session TEXT;

CREATE INDEX idx_form_submissions_unpaid
  ON form_submissions (created_at) WHERE status = 'unpaid';
