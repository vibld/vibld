-- Where the owner has got with each response (docs/decisions.md D304):
-- 'new' until they mark a quote request 'quoted', then 'won' or 'lost'.
-- Every response has one; the builder's Forms tab shows it on the
-- responses to a quote form (`isQuoteForm` in @vibld/core).
ALTER TABLE form_submissions ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
