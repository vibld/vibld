# Roadmap

The roadmap describes outcomes, not delivery dates. It follows the [accepted decisions](docs/decisions.md), the D and L series. The [implementation plan](docs/implementation-plan.md) orders the work and records release gates. GitHub milestones and issues hold execution status.

## Now: the sign-up sheet test (D318, D332)

Until the test ends, vibld is a sign-up sheet and event page builder for volunteer organizers, and the milestones below are frozen: no new features, and existing ones stay as they are ([PRODUCT.md](docs/PRODUCT.md), section 2). An exception needs Chris's decision, as D328 was.

- Started 2026-12-19. The product half shipped in PRs 493 to 499 and 507: the /for/sign-up-sheets page, the sign-up sheet design, the organizer composer, places that close when full, confirmation emails with a cancel link, and a roster by shift. A live sign-up on production passed on 2026-12-27.
- Outreach to organizers starts 2027-01-05, about 10 notes a day from Chris. The checks count from then (D332): day 30 is 2027-02-04, day 60 is 2027-03-06, day 90 is 2027-04-05.
- Kill criteria (D318), checked against production: by day 30, at least 5 outside users who built and published; by day 60, at least 150 real visitors and at least 20% of sign-ups reaching a published site; by day 90, at least 25 published outside sites with a real form response and at least 3 payments. Missing one moves vibld to maintenance mode.
- Held until day 30: event pages and local service work (D330). Event pages go first if organizers show up.
- Not on the table during the test: a revamp of the general builder (D318), paid ads (D244), video generation (D324).

## Open-source launch (D79-D81)

Decided 2026-09-30: new product work pauses until the open-source version is live. Live means all four of these, shipped in this order as each is proven:

- A clean clone generates a real project with only a provider key, proven in CI. **Done:** `pnpm generate`, proven weekly on a fresh clone of the public repository by `.github/workflows/clean-clone.yml` (D82).
- A validated self-hosting path on Cloudflare. Partly: the pieces are documented, and a workflow deploys a separately named copy from the docs, signs in to it with the owner's password and builds one site on it, on Cloudflare and under Docker; nobody outside the project has deployed a copy.
- A tagged release. **Done:** v0.1.0 was tagged by hand on 2026-09-27; releases now go through `.github/workflows/public-release.yml`, starting with v0.2.0 (D89, D99).
- An announcement. Not yet.

## M0: Foundation

Goal: establish the minimum enforced baseline before feature implementation.

- Product and technical charter
- Apache-2.0 licensing and governance
- Architecture decision process and initial decisions
- pnpm, Turborepo, and TypeScript workspace
- Repository quality baseline and contributor documentation
- Development and validation conventions
- Accepted decision register and preserved original blueprint
- DCO sign-off, named ownership and human review
- Verified private security-reporting route

Exit criterion: a contributor can install the locked workspace, run meaningful checks for the files present and begin a scoped M1 task using documented decisions. Quality enforcement and private reporting must be verified, not just described. Brand work and community templates are deferred under D28.

Track: M0 milestone and foundation tracker.

## M1: Hello Vibld

Goal: a signed-in user turns a prompt into a portable marketing site with a private working preview, a saved checkpoint and export.

- Hosted builder UI and API with sign-in and tenant authorization (Clerk; open sign-up since the public beta, with an invite-only mode kept for a deployment that closes)
- Structured plan and generation contracts
- Vibld-owned model clients (Anthropic, OpenAI, DeepSeek) and measured initial model selection
- Versioned React Router/TypeScript marketing template with static prerendering (`templates/marketing`, a starter a user can export; generated projects do not follow it: they are a Vite single-page app with no router and no prerendering, per `packages/ai/src/stack.ts` and `scaffold.ts`)
- Cloudflare Sandbox execution with curated dependencies and network/resource policy
- Preview lifecycle and streamed status
- Durable workflow, staged changes and bounded initial repair
- D1 metadata and durable R2 project objects with restore/export checks
- Scoped autonomy permissions and broker-first credentials
- GitHub connection, branches and PRs for Vibld-generated projects
- Revision-scoped repository indexing and semantic search
- Build, type, browser, accessibility, SEO and portability validation
- Explicit run budgets, privacy-conscious operational telemetry and cleanup

Exit criterion: the versioned evaluation suite meets its documented target, accepted exports build outside Vibld, and recovery, tenant-isolation, preview-access and budget tests pass. M1 is a hosted technical alpha. A working preview alone does not close this milestone.

Status: running at app.vibld.com as a public beta. Not built: revision-scoped repository indexing and semantic search (internal issue 12), and scoped autonomy permissions (internal issue 15). Not settled: the measured model selection, since the bakeoff has run but its evidence does not yet favor one model.

Track: M1 milestone and Hello Vibld tracker.

## M2: Reliable iteration

Conversation-driven changes to saved projects, persistent conversation history, targeted patches, regression checks, visible repair/recovery, change summaries and rollback, with a history view that lists every accepted checkpoint and restores one in a single step. Reuse the M1 writer, indexing and checkpoint boundaries. M1 plus M2 proves the first usable build/edit loop. Validate a non-Cloudflare execution path and self-hosting instructions before claiming a complete independent OSS builder.

Status: shipped: projects that keep their whole conversation and settings, follow-ups built as targeted patches, a build check with one visible repair (D69), and a History tab that lists every accepted checkpoint and restores one in a single step (D152). Not built: the non-Cloudflare execution path (L47), and a validated self-hosting path.

## M3: Publish

Ship to an approved Cloudflare target, with deployment status, logs, rollback and environment/secret handling behind an adapter. Published sites can use the owner's own domain as well as a `vibld-preview.dev` name. Verify an independent static-hosting path. GitHub branch and PR support is already part of M1; broader existing-repository workflows follow as scoped developer use cases.

Status: shipped: one-step publishing of a project to its own `<slug>.vibld-preview.dev` site, taking it down (`apps/publish`), and the owner's own domain on paid plans (D189). Also shipped: putting an earlier published version back (D219), SEO for published sites (D194) and invite-only sites (D196, D295). Not built: an independent static-hosting path. Backlog: cookieless analytics (D195).

## M4: One full-stack integration

Evaluate Supabase first for generated-app data, auth and storage. Keep customer application resources and credentials separate from Vibld platform resources. Deliver one complete flow with migrations, environment setup, authorization tests and export instructions before expanding providers.

The capabilities generated projects most often need follow on the same rules, each exportable and each behind an adapter:

- Authentication for the generated app's own users
- Working forms and email capture without the owner setting up a backend
- Payments in generated apps, starting with Stripe Checkout
- Content collections, such as a blog, that someone who does not write code can edit

Before the first integration: secure key entry, where the owner pastes a third-party key through a one-time link and the model sees only its variable's name (D193). The built-in backend stays as planned here (D197). Chosen to build (2026-10-11): content collections with a page per record, kept in the repository (D211), multi-language sites (D210), and automations next to the app's data once the backend exists (D216).

## M5: Visual iteration

Element selection, source mapping, text/style changes and responsive inspection. Changes continue to modify portable source code and use the validated patch workflow.

Status: shipped: Select and Annotate on the live preview, located to a file and line and sent as part of the message (D188), and Desktop, Tablet and Phone widths (D192). Also shipped: text editing without a model run (D209). Not built: direct style edits.

## M6: Start from anything

More ways to begin than a sentence. Each produces the same conventional project and the same spec (`DESIGN.md`), so everything after the first run is unchanged.

- Figma import: frames, components and variables become pages, components and design tokens
- Screenshot and image import: a mockup or a picture of a page, measured the way a reference URL already is
- Existing GitHub repositories, building on revision-scoped repository search
- A gallery of starter templates in the builder, beginning with `templates/marketing` and `templates/luminous`

## M7: Working your way

- Bring your own model API key in the hosted product, for cost control. A self-hosted copy already runs on its own provider keys (L45); the hosted product holds no user model keys until a credential vault exists (L31)
- Comments on shared previews, the first step toward working as a team
- A command-line tool that pulls a project into a local editor and pushes changes back as a checkpoint
- A vibld plugin for Claude Code, Codex and Cursor, so a person's own coding agent builds and edits vibld projects (D207), with a dry run for its writes (D212)

## Later: Broader use cases and managed teams

Expand to business apps, existing-repository editing, designers/marketing workflows and other demonstrated needs. Add templates, runtime/provider adapters and CLI/SDK capabilities when justified. Teams, collaboration, billing and advanced operations follow product evidence. Hosted accounts and project persistence are M1 capabilities, not a future standalone Cloud milestone.

## Not on the critical path

Marketplace, native mobile generation, enterprise governance, AI image generation, extensive branding and a full visual site editor remain deferred. Milestone numbers in the archived blueprint and initial repository plan are historical; use this sequence for new work.
