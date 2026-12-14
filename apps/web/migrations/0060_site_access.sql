-- Who may open a published site (docs/decisions.md D196, D295): anyone,
-- anyone with its private link, or anyone with its password.
--
-- On the project, as the badge and the SEO fields are (0058, 0056), so the
-- choice is made before the first publish and survives a takedown, and
-- apps/publish reads it with the slug (`resolveSlug`), so a change shows on
-- the live site at once, with no publish.
--
-- `site_password_hash` is a PBKDF2 hash (`hashSitePassword` in
-- packages/core/src/site-access.ts), never the password. `site_link_key`
-- is the random key a private link carries; a new one turns every link
-- already sent off. Both are kept when the owner switches to another mode,
-- so switching back needs nothing set again.
ALTER TABLE projects ADD COLUMN site_access TEXT NOT NULL DEFAULT 'public';
ALTER TABLE projects ADD COLUMN site_password_hash TEXT;
ALTER TABLE projects ADD COLUMN site_link_key TEXT;
