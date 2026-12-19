# @vibld/publish

Serves the primary, Vibld-subdomain path of Cloudflare auto-publish
(ADR-0010: [`docs/adr/0010-cloudflare-auto-publish.md`](../../docs/adr/0010-cloudflare-auto-publish.md);
docs/decisions.md L40). A published project gets a working
`<slug>.vibld-preview.dev` URL with no Cloudflare credential of
the user's involved at all -- this Worker runs entirely on infrastructure
Vibld already controls.

```bash
pnpm install
pnpm --filter @vibld/publish typecheck
pnpm --filter @vibld/publish test
```

## What this is

- **`worker/publish-store.ts`** -- `PublishStore`: a slug → `{projectId,
userId}` mapping in D1, and a project's built file content in R2, keyed
  `published/{slug}/{path}`. Taking a site down marks the row
  (`unpublished_at`) and deletes the R2 objects; it never deletes the row,
  so the name stays with its owner -- see "Taking a site down" below. Both the D1 database and the R2 bucket are the
  _same_ `vibld-control-plane` ones apps/web already binds (see
  `wrangler.jsonc`'s comment) -- one more table and one more key prefix, not
  a second database or bucket to provision.
- **`worker/index.ts`** -- routes two kinds of traffic on one Worker: an
  internal API (`/internal/publish` and `/internal/unpublish`, gated by a
  shared secret -- `internal-auth.ts`, the same shape apps/preview's own
  internal API uses) that apps/web calls once it has a project's
  _already-built_ static output ready to publish, or to take a published
  site off the web; and public, unauthenticated traffic for
  `<slug>.vibld-preview.dev`, resolved by slug and served straight out
  of R2 with static-hosting fallback semantics. This Worker has no route of
  its own: apps/preview owns the zone's wildcard route and forwards every
  host that is not a preview or a share here over its `PUBLISH` service
  binding (`apps/preview/worker/publish-route.ts`), one label deep because
  the zone's free Universal SSL certificate covers one level only.
  A site belongs to a project, one per project (`project_id` is UNIQUE),
  and a slug to one site across every account. apps/web sends the
  project's own id, so each project an account publishes has a site of its
  own and publishing one can never replace another's; until
  2026-09-28 it sent the caller's user id, which made one site per
  account, and every site published then is keyed by the id of the project
  apps/web's `0033` made from that account's work, so it is found at the
  same slug (`test/site-per-project.test.ts`).
- **`worker/slug.ts`** -- slug validation: a published slug becomes a DNS
  label, so it is checked as one (RFC 1035 shape, lowercase, a short
  reserved list) rather than accepted as free text.
- **`worker/resolve-path.ts`** -- the fallback order a request path is
  tried in: the literal path, then `path.html`, then `path/index.html` --
  the same "deep links and missing routes" concern ADR-0008 already raises
  for the generated template, applied here at serve time.
- **`worker/content-type.ts`** -- Content-Type by file extension. R2 holds
  no metadata of its own in this Worker's usage, so this is recovered from
  the path alone, same as any conventional static file server.

## Response headers

Every response carries `PUBLISHED_SITE_HEADERS` from
`@vibld/security-headers` (D64), added in `fetch` so a page, a fallback, a
404, media and the examples all get them:

- `Strict-Transport-Security: max-age=31536000`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), display-capture=()`

No CSP and no `X-Frame-Options`: a site's embeds, fonts, iframes and
third-party scripts are its own business, and so is who frames it. A header
the response already carries is kept, not replaced. Nothing a site ships
can set one yet: there is no `_headers` convention here, and a `_headers`
file in a build is served as an ordinary file.

## Forms (D281)

`worker/forms.ts` answers `/__vibld/forms/<name>` on every published site,
before the site's own files. A POST (a plain form, `FormData`, or JSON) is
checked for its origin, rate-limited per site and visitor address
(`FORM_SUBMIT_BURST`, 10 a minute), dropped silently when the `_gotcha`
honeypot is filled, checked with Cloudflare Turnstile on hosts under
`PUBLISH_HOSTNAME`, and stored in `form_submissions`. A sign-up sheet's
limits come from the revision's own `vibld.forms.json` and are enforced in
the INSERT. `GET /__vibld/forms/<name>/slots` returns what is left. On an
invite-only site (D295) forms sit behind the same link or password gate as
its pages.

Turnstile is on when the Worker has both `FORMS_TURNSTILE_SITE_KEY` and
`FORMS_TURNSTILE_SECRET_KEY`, Worker secrets set on the Worker itself
(Workers Builds deploys keep them and nothing syncs them, D310;
deploy-publish.yml, run by hand, still copies them from the GitHub secrets
of the same names). Each HTML page served under the publish domain
then gets a small loader that renders an invisible widget inside any form
posting to `/__vibld/forms/`. An owner's own domain gets no Turnstile,
since a widget names the hostnames it runs on.

## Taking a site down

`POST /internal/unpublish` with `{userId, projectId}` (ADR-0013:
[`docs/adr/0013-preview-and-publish-as-separate-verbs.md`](../../docs/adr/0013-preview-and-publish-as-separate-verbs.md)).
apps/web reaches it through `DELETE /api/publish`, which resolves a Clerk
principal first; this Worker checks ownership again, because apps/web knows
who is asking and only the store knows whose slug this is.

Two things happen, in this order:

1. The row is marked `unpublished_at`. `resolveSlug` (public serving) then
   refuses it, so the address stops working immediately.
2. Every R2 object under `published/{slug}/` is deleted, paging through the
   cursor rather than assuming one `list` call sees them all.

A failure between the two leaves the site down with some objects still in
R2 under a prefix nothing resolves to, and a repeat of the call clears them.
The other order would fail the other way: content gone while the row still
says live, so the site reads as up and serves nothing.

**The slug is never released.** ADR-0010 makes it a durable, semi-public
identifier: somebody has linked to it. Deleting the row would return the
name to the pool, and the next person to claim it would be served at an
address the previous owner advertised -- worse than a dead link, and the
shape of a takeover. So the row stays, the owner keeps the name, nobody
else can claim it, and publishing again under that name is what puts the
site back.

## An owner moving an address to another project

`POST /internal/move` with `{userId, projectId, slug}` (D238), reached
through apps/web's `POST /api/projects/:id/site/move`. The slug stays with
its owner and only changes project: `projectId` takes it, and if that
project already had an address, that one goes to the project the slug came
from, so no name is ever released. Both are then taken down (their bytes
deleted), since each was serving the other project's site. The receiving
project's next publish puts it up at the slug. Refused for another
account's slug, a held site on either side, or a slug the project already
has. Custom domains stay with their projects.

## An operator taking a site down

`POST /internal/hold` with `{slug, by, reason}`, and `POST /internal/release`
with `{slug, by}` (internal issue 172, `0018_operator_hold.sql`, `0020_hold_history.sql`). apps/web reaches both through
`/api/admin/publish/hold` and `/api/admin/publish/release`, behind the
platform-admin check. There is no ownership check here, which is the point of
the route rather than a gap in it: the caller has already been established as
a platform admin, which is stricter than owning the site.

Named by slug because that is what a report carries: somebody sends an
address.

**It is not the owner takedown with a different caller.** Publishing again is
what clears `unpublished_at`, by design, and an operator hold the owner could
lift by pressing Publish would be no hold at all. So `held_at` is its own
column, promoting a revision leaves it alone, and `handlePublish` refuses
with 409 while it is set. Only `/internal/release` clears it.

**The bytes stay.** The harm is the content being reachable, and the flag
ends that the moment it is written. Deleting is irreversible, destroys what
was served before anybody has looked at it, and makes a hold placed in haste
on a wrong report impossible to undo. An operator acting in minutes on
somebody else's account should not be making the irreversible call.

**And the owner cannot delete them either**, which took three goes to get
right. The first cut refused an owner takedown when the read said held, and
the read and the deletion are two round trips, so a hold arriving between
them lost. The refusal is now part of the write (`AND held_at IS NULL`), and
the same condition is re-asked between each listing and the deletion that
follows it. Publishing had the same shape and needed the layout below to fix
it: a republish begun before the hold used to overwrite the held revision in
place.

**Releasing does not republish.** A site whose owner had also taken it down
stays down; clearing the hold returns the decision to whoever else has a say
in it. The reply's `state` says which of `live`, `down` or `held` the site
ended in, so the operator is told rather than left assuming.

`held_by` and `held_reason` are recorded because SECURITY.md calls
security-sensitive actions auditable, and a takedown of work that is not
yours is the clearest case of one. The reason is required, not optional: a
hold nobody can review later is the half of "auditable" that cannot be added
afterwards.

**The state is not the record.** The columns above are what serving and the
republish refusal read, and `release` clears them; a first cut of this left
that as the only evidence, so after an ordinary hold-then-release there was
nothing to say the site had ever been taken down, by whom or why. So the
record lives in `published_site_holds`, appended and never updated, and
`release` carries a `by` for the same reason `hold` does: lifting a hold is
as much an action somebody took as placing it. Each write is one batch with
the state change it records, so neither can land without the other.

## Revisions

Each publish writes `published/<slug>/<generation>/`, and
`published_projects.generation` names the one the public gets
(`0021_publish_generations.sql`). Three are kept; promoting a fourth drops
the oldest.

**The pointer is what publishes.** Files first, then the row, so a revision
nothing points at is invisible and a failure between the two leaves the
previous one serving. Promotion is a compare-and-set on `held_at IS NULL`,
which is what makes the hold unraceable: the decision happens after the
bytes have landed, where it can still be taken back, rather than before they
are written, where the writing has already happened by the time anybody
disagrees.

**Why not overwrite in place.** That is what this used to do, and it made
the write itself the moment of change. There was nothing to be conditional
about and nothing to roll back to: one bad publish and the last good one was
gone.

**Why three.** More than one so there is something to go back to, and not
everything because R2 is not free and nobody is reading the eleventh.

**Putting an earlier publish back is not done here.** The builder's
"Published versions" list (D219) is kept by `apps/web` (`site_publishes`),
and putting one back is an ordinary publish of that checkpoint, rebuilt from
the project's history. The retained revisions here are this service's own
safety net, not that list.

**A takedown removes all of them.** Retention is for getting back to a
revision of a site you still have. An owner saying the work should not be
here is a different request, and leaving two older copies behind would be
answering it wrongly.

## Search engines and link previews

D194, filled in at serve time by `worker/seo.ts`, so every site already
published gets it without being built again:

- An HTML page served with 200 (a page, or the single-page app's shell for
  a client-side route) gains, at the end of its `<head>`, a canonical link
  and the Open Graph and Twitter card tags it does not already have. The
  preview text is the page's own `<title>` and meta description. A tag the
  page already carries is never added twice, and a page with no `<head>`
  is left as it is.
- `/robots.txt` allows every crawler and names the sitemap.
- `/sitemap.xml` lists the revision's HTML pages, without `404.html` and
  `__spa-fallback.html`; a single-page app lists its home page.
- A site that ships its own `robots.txt` or `sitemap.xml` has it served
  instead, since the site's own files are always tried first.

The canonical address is `<slug>.vibld-preview.dev` until the owner's own
domain (D189) serves, and the domain from then on, on both addresses: the
preview address keeps serving rather than redirecting. "Serves" is
recorded by the first request that reaches the site on the domain
(`custom_domains.served_at`, `0055_custom_domain_served.sql`), since
apps/preview forwards it only once Cloudflare has activated the domain;
apps/web clears it when Cloudflare reports the domain inactive, on the
owner's domain settings or the nightly domain check.

The owner can set their own words in the builder's Ship menu ("Search and
link previews"), saved on the project (`0056_project_seo.sql`) and read
here with the slug, so a change shows at once without publishing again:

- A title and description replace the page's own `<title>`, description and
  their Open Graph copies on the home page, which is also the shell every
  client-side route is served by. The site's other HTML pages keep theirs.
- A preview image (an https URL, or a path on the site made absolute on the
  canonical address) replaces every `og:image` and `twitter:image` tag and
  the Twitter card (made a large one) on every page served with 200. A
  404 page is left as it is, as it is without owner fields.
- Indexing is on by default (D202). Turned off, every response carries
  `X-Robots-Tag: noindex`, `/robots.txt` names no sitemap (crawlers are
  still let in, or they would never see the `noindex`), and `/sitemap.xml`
  is a 404 unless the site ships its own.

Every HTML page with a `<body>` gets a small "Built with vibld" link,
fixed to the bottom corner, as the last thing in its body (D237,
`worker/badge.ts`), 404 pages included. It is added here, not written into
the site's code. The owner switches it off in the Ship menu, saved on the
project (`badge_hidden`, `0058_project_badge.sql`) and read with the slug,
so the change shows at once. The page the prerenderer asks for is served
without it; the render gets it as it is served, like any page.

An owner can make the site invite-only (D196, D295, `worker/access.ts`):
open to anyone with its private link (the address with `?key=<key>`), or
to anyone with its password, chosen in the Ship menu and saved on the
project (`site_access`, `0060_site_access.sql`). The gate runs before
anything of the site is read, its media and robots.txt included. A visitor
with the link is redirected to the same address without the key; a visitor
without a password gets a form that posts to `/__vibld/access`, limited to
10 tries a minute per visitor and site (`SITE_ACCESS_ATTEMPTS`). Either
way they keep a cookie, an HMAC of the slug keyed by the link's key or the
password's hash, so this Worker keeps no session, and a new link or
password turns every earlier cookie off. Everything an invite-only site
answers is `noindex`, and `private, no-store`, so bots never get past the
gate and nothing is rendered for them.

Known crawlers and link unfurlers get pages rendered by a browser (D204,
`worker/prerender.ts`): search engines, the AI crawlers robots.txt
welcomes, and the preview fetchers of the apps people paste links into,
matched by User-Agent. People always get the site as it was built.

- Only a page served with 200 that loads a script file is rendered; a page
  without one already reads the same to a bot. Such a page answers with
  `Vary: User-Agent`, and a rendered one also with `X-Vibld-Prerendered: 1`.
- The render is Cloudflare Browser Rendering loading the page at the
  address the bot asked for (the site's address here or its own domain),
  waiting for its requests to settle, and
  keeping the HTML it drew. Its request for the page itself carries
  `X-Vibld-Render: 1` and is answered with the page as built, so the head
  this Worker adds to the render takes its preview text from the title and
  description the page's scripts wrote, and the owner's words go over
  those as on any page.
- It is kept beside the revision it was drawn from, in one of 64 slots
  (`__vibld/prerender/<n>.txt`, reserved: a site's own file there is
  dropped on publish and never served). Its name is the address asked for
  (origin, path and query), the page's canonical address and the owner's
  fields, so a new publish, a domain starting to serve or an edited title
  each get a new render, and a new render takes its slot from whatever was
  there, which bounds what one revision keeps. Pruning and takedowns
  delete renders with their revision. A site that fetches live data shows
  a bot what it showed when the page was rendered, until it is published
  again.
- Renders are limited to 6 a minute per site (`PRERENDER_SITE_BURST`,
  counted in each Cloudflare location) and 30 a minute in all
  (`RENDER_BUDGET`, one Durable Object that counts every location), since
  browser time is billed. Over a limit, without a browser (under Docker), or when the page
  does not load within 10 seconds, the bot gets the page as built.

## Why a separate package, not a folder in apps/web

Same first reason apps/preview gives for the same question: a published
site needs the isolated origin `vibld-preview.dev` already provides (ADR-0010
extends its existing cookie-isolation argument from ephemeral previews to
durable published output), which means a separate Worker regardless of
anything else. This package needs no container/Sandbox SDK, unlike
apps/preview, so it has no Docker build step at deploy time.

## What this does not do yet

`/internal/publish` itself only ever accepted already-built static files
(`ProjectFile[]`, the same shape apps/preview's `/internal/preview/start`
already takes) -- it has never run a build itself, by design (this
Worker's job is storing and serving, not building). `apps/web`'s
`POST /api/publish` now supplies that missing piece: it calls
apps/preview's `buildProject` first, then hands this Worker the result --
see `apps/web/README.md`'s "Cloudflare auto-publish" section for the full
path. `apps/web/worker/index.ts`'s `handlePublish` also gates that
endpoint with its own `PUBLISH_BURST` rate limit, the same shape
`PLAN_BURST` uses -- so the "no real caller yet to gate" reasoning this
section used to give is resolved.

An owner's own domain (D189) is served here too. apps/preview's route on
the zone is `*/*`, so a custom hostname Cloudflare for SaaS has activated
reaches it, and it forwards any host off the preview domain to this Worker
(`isCustomHost`). `route` then looks the host up in `custom_domains`
(apps/web's `0053_custom_domains.sql`) and serves that site's slug exactly
as it serves `<slug>.vibld-preview.dev`. apps/web makes and removes the
custom hostnames (`worker/custom-domain.ts`); this Worker only reads the
table. The slug `domains` is reserved: `domains.vibld-preview.dev` is the
fallback origin owners point their CNAME at.

Still not built, per ADR-0010's own scoping:

- Storage quota per user/plan tier (only a request-rate limit exists so
  far, not a cap on how much R2 storage one account may occupy).
- Slug release/reclaim rules after a project is deleted. Taking a site
  down settles half of this and settles it as "never released" (below);
  what happens to the name when the whole project is deleted is still
  open.
- Rolling back to a _previous_ published checkpoint. Taking the site down
  and publishing again is what exists; restoring the version before this
  one needs the retention decision ADR-0013 left open (how many published
  revisions are kept, and for how long).
- Binary assets (images, fonts): `apps/preview`'s `buildProject` skips
  them rather than mis-serve them, since this Worker's own R2 usage is
  text-only today (see `publish-store.ts`'s module comment). A build that
  emits any reports which paths were skipped in its response.

## Deploying

**No new Cloudflare resources to create.** This Worker binds the exact
`database_id`/`bucket_name` apps/web's `wrangler.jsonc` already uses;
Cloudflare allows the same D1 database and R2 bucket to be bound into more
than one Worker. The **Deploy publish service** workflow applies any pending
`migrations/` file against that database (`wrangler d1 migrations apply
--remote`, run from apps/web since that is where the migrations directory
lives) before it deploys the Worker -- no manual step needed. (0002 and 0003
themselves went unapplied against production for two days before this
automation existed -- see apps/web/README.md's "Deploying" section.)

One-time: add a **`PUBLISH_INTERNAL_SECRET`** secret (a long random value,
distinct from `PREVIEW_INTERNAL_SECRET` -- a leak of one must not
compromise the other) to the **`preview`** environment under **Settings →
Environments**, the same one `apps/web` and `apps/preview` already use.

The workflow uses the `preview` environment's `CLOUDFLARE_API_TOKEN`, the
one apps/web deploys with (**Workers Scripts: Edit**, **D1: Edit** and
**Workers R2 Storage: Edit**), which covers this Worker's deploy, its D1 and
R2 bindings and the migration step. It needs no DNS permission: this Worker
has no route of its own (`wrangler.jsonc`). The `vibld-preview.dev`
wildcard route is apps/preview's, and so is the **DNS: Edit** it needs.

Run the **Deploy publish service** workflow from the Actions tab
(`workflow_dispatch` only) before apps/web calls `/api/publish` for the
first time.

To deploy from a workstation instead:

```bash
pnpm --filter @vibld/publish deploy
```
