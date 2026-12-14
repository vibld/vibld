-- Whether a published site shows the "Built with vibld" badge
-- (docs/decisions.md D237: on every site, and the owner can switch it off).
--
-- On the project, as the SEO fields are (0056_project_seo.sql), so the
-- choice is made before the first publish and survives a takedown. The
-- badge is not in the site's code: apps/publish adds it to each page as it
-- is served (`resolveSlug`), so switching it off shows at once.
ALTER TABLE projects ADD COLUMN badge_hidden INTEGER NOT NULL DEFAULT 0;
