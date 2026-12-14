-- A project's keys for third-party services (docs/decisions.md D193): the
-- browser keys its code reads as import.meta.env.VITE_NAME.
--
-- Stored as `provider_keys` stores the admin panel's (0042), only as their
-- AES-GCM encryption under the Worker secret VIBLD_KEY_ENCRYPTION_KEY,
-- sealed with the project and the name as additional data, so a row opens
-- only as the key it was entered as. `last4` is all anything shows.
--
-- Never part of a checkpoint: the values reach the code only as the
-- sandbox's `.env.local`, when a preview starts or a site is built.
CREATE TABLE project_keys (
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  last4 TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, name)
);
