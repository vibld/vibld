# Security rules

Standing security and privacy rules drawn from [decisions.md](decisions.md).
How to report a vulnerability, and the invariants every feature must keep,
are in the repository's [SECURITY.md](../SECURITY.md). Each rule cites the
decisions behind it; the later decision wins a conflict. A rule marked
**(one decision)** is a precedent, not yet a settled pattern. How these rules
are applied is in [PRODUCT.md](PRODUCT.md), section 1.

## 1. Untrusted code

- **Generated code runs only in a sandbox with no credentials** and egress
  denied except the package registry (L11, ADR-0004).
- **Model-written code never runs in a job that holds secrets** (2026-09-27
  bakeoff).
- **A visitor-facing script vibld adds is served from the site's own
  origin** and never written into the project (D188, D281).

## 2. Credentials and keys

- **Provider and control-plane credentials stay in trusted services** (D16).
  The hosted product holds no person's model key until a credential vault
  exists (L31, L45, D95).
- **Stored keys are encrypted and shown only by their last four characters**
  (D127, D193).
- **The model sees a key's name, never its value**, and a key never reaches a
  checkpoint, export or push (D193).
- **A key-shaped string in generated source fails the build** (D213).
- **An encryption key is created once and never replaced** (D132).
- **A link that asks for a key grants nothing by itself**; it needs the owner
  signed in (D193).
- **The production Cloudflare token is never printed** (project rules).

## 3. Authorization

- **One authorization choke point, with a test that no query bypasses it**;
  no row-level security on the control plane (L28).
- **Row-level security is mandatory in generated Supabase code**, and tables
  without it are listed on sync (L28, D193).
- **Ownership keys on the sign-in user id; email is display only** (L3).
- **Another account's resource answers 404, not 403** (D152).
- **Admin status comes from a deploy secret, never from a session**, and the
  admin list is read-only (L4, D129).
- **Every admin action writes an append-only audit row** (D73).
- **The service enforces permissions; the model cannot grant itself any**
  (D14). Assistants get a capped scope and step up for editing (D185, D190).
- **Checks that guard access fail closed** (D73).

## 4. Payments

- **Card data never touches vibld's origin** (L12, D282).
- **The server prices every cart from what was published**; the browser
  sends only ids and quantities (D302).
- **Webhooks are signature-verified with a replay window before the body is
  parsed** (L30). Where no webhook exists, state is polled from Stripe
  (D282, D317).

## 5. Abuse

- **Everything a visitor can fill has a cap**: responses, unpaid orders,
  bookings and emails per address and per project (D281, D320, D328).
- **Rate limits key IPv6 visitors on their /64** (D320).
- **Forms carry a same-origin check, a honeypot and Turnstile where it can
  run** (D281, L29).
- **Sign-up keeps its anti-abuse settings**: disposable domains and
  subaddresses blocked, 15-character password minimum (L29, D252).
- **A private site never becomes public by itself** (D299, D321).

## 6. Privacy

- **Keep only what the feature needs.** Forms keep no address, cookie or
  browser detail (D281); reference screenshots are deleted after the build
  (D251); a confirmation email repeats nothing the visitor typed (D328).
- **Health sites collect no health information** (D303).
- **Analytics that set cookies load only after consent**, and withdrawal
  removes them (2026-09-16 consent, D260). Cloudflare's cookieless Web
  Analytics beacon runs without consent and is disclosed (D314).
- **The legal pages say what the code does.** Where they differ, the wording
  changes to match the code, and the change goes to Chris (D265, D314,
  D322).
- **A new third party is added to the Subprocessors page in the same change**
  (D176, D314).

## 7. Response headers

- **Safe default headers on every published response; nothing that restricts
  what a site may load** (D64).
- **No HSTS `includeSubDomains` or `preload`, and no unverified CSP** on
  vibld.com or app.vibld.com (2026-09-18).

## 8. Accepted risks

Recorded so they are not rediscovered as findings. Each was Chris's choice:

- the Docker socket mount for self-hosted previews (D137);
- a custom domain's TXT proof is fixed per account and hostname (D189);
- order and pay links stay open on invite-only sites (D323);
- moving an address onto a lapsed private site is not checked (D321).

## 9. Dependency patches

- **Security patches are prepared and recommended for merge on local checks
  when CI is unavailable** (D169, D242). The merge itself deploys production,
  so it is Chris's (PRODUCT.md, section 1).
