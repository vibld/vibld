-- Whether a published site's registry links carry vibld's affiliate tags
-- (docs/decisions.md D292, D263: on, and the owner can switch them off).
--
-- Beside the badge's switch (0058_project_badge.sql), and read the same
-- way: apps/publish tags registry links and adds the disclosure line as
-- each page is served (`resolveSlug`), so switching it off shows at once.
ALTER TABLE projects ADD COLUMN affiliate_off INTEGER NOT NULL DEFAULT 0;
