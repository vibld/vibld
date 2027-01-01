# Product rules

Standing rules drawn from the decisions in [decisions.md](decisions.md). Each
rule cites the decisions behind it. Where two decisions conflict, the later
one is the rule. A rule marked **(one decision)** rests on a single decision
and is a precedent, not yet a settled pattern: follow it, and say so when
leaning on it.

Design rules are in [DESIGN.md](DESIGN.md) and security rules in
[SECURITY.md](SECURITY.md). The decision register stays the record; these
files are its summary and change with it.

## 1. Who decides

- **A question one of these rules covers is decided by Claude and logged**
  as a numbered decision in decisions.md that names the rule it applied
  (D329). No card is posted for it.
- **Chris decides money, legal, publishing and irreversible changes**, on a
  decision card with a recommendation (D329). In practice:
- _Money:_ prices, plan allowances and limits, fees, spend on paid
  services or model runs beyond an approved amount (D155, D156, D286,
  D298, D153, D318).
- _Legal:_ any wording on a legal page, the Terms or the refund policy
  (D121, D166, D265, D288, D322), and licensing, where only the facts are
  stated (CLAUDE.md, D88, D143).
- _Publishing:_ a merge to `main`, which deploys production (D310, D312);
  releases and tags (D170, D174); any email, post, listing or account
  created in vibld's or Chris's name (D90, D154, D220, D231, D319).
- _Irreversible:_ anything that cannot be put back by another change, such
  as HSTS `preload`, a stricter DMARC policy, a deleted record, a moved
  published tag or a replaced encryption key (2026-09-18 headers, D171,
  D99, D132).
- **A reversible implementation detail is Claude's call**, said in the pull
  request and recorded as "decided while implementing it, and Chris's to
  reverse". Every call taken this way has been confirmed so far (D59 to D62,
  D82, D83 to D87, D142, D144, D146, D147, D264, D272).
- **Before saying something needs Chris, check whether a token, secret or
  connector lets Claude do it.** When Chris must act, give the exact URL and
  every field with its literal value (CLAUDE.md).
- **Standing limits hold until Chris lifts them by name:** no HeyGen activity
  of any kind (Chris, 2026-10-08); no paid ads until organic results are in
  (D244); no video generation work (D324); the D318 feature freeze (section
  2).

## 2. Focus

- **Until the D318 test ends, vibld is a sign-up sheet and event page
  builder for volunteer organizers.** No new features; existing ones stay as
  they are. An exception needs a Chris card, as D328 was (D318, D328).
- **Event pages and local service work wait for day 30** of the test
  (2027-02-04), then event pages go first if organizers show up (Chris
  card, 2026-12-19, recorded as D330; date from D332).
- **The kill criteria are checked against production at days 30, 60 and 90**,
  counted from the first outreach send on 2027-01-05: 2027-02-04,
  2027-03-06 and 2027-04-05. Missing one moves vibld to maintenance mode
  (D318, D332).
- **No revamp or rewrite of the general builder** (D318; both 2026-12-19
  councils were unanimous).
- **Distribution before features.** Launch work comes ahead of product work
  when both are open (D149, D79, D81), and a launch ships its smallest
  credible version first (D81).

## 3. Scope of the product

- **Audience order:** technical founders and small agencies first, then
  nontechnical owners (D1); among niches, community organizations first
  (D280), and organizers within that (D318).
- **Marketing sites first, apps after** (D2). Full-stack features run on the
  owner's own Supabase, behind exportable code (D23, D197, D232 to D235).
- **Backlog items stay in the backlog** until Chris reopens them or a later
  decision depends on them (D191, D195, D198, D199, D221, D223, D224, D226,
  D228, D306).

## 4. Open source and portability

- **The single-user builder is complete in open source.** Saving, Git,
  bring-your-own-key and export are never paid gates (D21). Billing code
  ships in the same repository, inert without secrets (L48).
- **A self-hosted copy needs no paid service** (D123, D124, D125, D141).
- **Generated code runs anywhere with nothing of vibld's present** (ADR-0002,
  D94, L52). Features that need vibld hosting (the badge, Turnstile, the
  preview inspector, affiliate tags) are added as pages are served, never
  written into the project (D188, D237, D281, D292).
- **Exports carry no secrets** (D193) and keep their forms, which then need
  the owner's own form service (D281).

## 5. What Vibld writes and what the model writes

- **A file with one right answer is a template Vibld writes**: scaffold,
  tokens, backgrounds, the 3D stage, shadcn/ui components, i18n, booking,
  menus, quotes, ordering (D71, D145, D205, D206, D210, D247, D300 to D304).
- **A template is added only when a project's file imports it.** The model
  never plans, writes or edits it, and a template imports no other template
  (D205, D206).
- **Vibld's files carry "Written by Vibld"**; a project's own file at the same
  path stays the project's (D145, D205).
- **Vibld's files never count against the project's limits** (D236).
- **A shipped migration is never edited.** A change is a new migration
  (D320).

## 6. Variety

- **The model designs each scene, figure and page itself.** Examples are "to
  learn the API from, not to copy"; no small library of repeated designs
  (D205, D247, D300).
- **Every template has its own type set** (D103, D108).

## 7. Money rules

- **Prices are cost plus a small margin.** Model spend is metered at cost
  (L35); a plan's margin is its price less its allowance and Stripe's fee
  (D155).
- **Hard stop at the allowance.** Nothing is charged automatically unless the
  account opted in, once, to that specific charge (L37, D166, D167).
- **A Free account's first build must fit its trial.** The Free default model
  is chosen so that the trial covers a whole build, and a test fails if it
  stops (D159, D313; replaces D66's code-only rule with the panel plus a
  default).
- **Charge what was used.** A stopped build pays for finished steps and the
  running step's worst case, never more than reserved (D65, replacing D60).
- **Fit before refusing.** A build the caller cannot fully fund starts smaller
  rather than being refused, above a floor (D59).
- **A refusal names the ceiling that refused and what is left** (D61).
- **A refund or lost dispute takes back exactly what the payment bought**,
  automatically (2026-09-28 refunds, D166, D297, D317).
- **Nobody is shown a debt vibld cannot collect.** Clawbacks floor at zero
  (2026-09-16 referral clawback, 2026-09-28 refunds).
- **An estimate errs high.** Price rises count at once, cuts only as old
  builds age out (D165).
- **Work done on the person's own key is not metered by vibld**; plan caps
  bound it instead (D201, D235). **(two decisions)**

## 8. Plans and lapses

- **Every plan gate is enforced by the Worker**, with the builder only
  showing it (D66, D133, D299).
- **A lapse never opens anything.** A private site stays private, and takes
  no new publish until a plan or pass is back (D299, D321). A custom domain
  is disconnected by the nightly pass when its plan or pass ends (D189,
  D297).
- **Admins can change plan figures in the panel**; vibld.com's copy is then
  updated to match by hand (D133, D134).

## 9. How features are built

- **Measure before changing.** A prompt, model or setting change is compared
  on the bakeoff or a real build first, and adopted only if no worse on the
  stated measure (D10, D18, D70, D175, D178).
- **Every build is checked, and repaired once for what fails** (D3, D266,
  2026-09-19). The visual review is spent on first builds only, so a small
  edit cannot buy a redesign (D315).
- **Show the result early and say what state it is in** (D69).
- **Offer a feature only where it can work.** Guidance and buttons appear
  only when the deployment and the owner's accounts can carry them through
  (D91, D141, D251, D316).
- **Nothing a person typed is lost silently.** A stale tab is told and
  reloads; a restore never deletes a checkpoint; leaving the page never
  cancels a build (D55, D63, D152).
- **One pull request at a time, in a stated order** (D126, D149, D204, the
  Turbofy order).

## 10. Integrations

- **Link out or embed before building native**, and keep gated partner
  programs in the backlog (D291, D293, D300, D284, D306).
- **The owner's data and money stay in the owner's accounts.** vibld holds no
  generated-app data and the money never passes through it (D232, D282,
  D287).
- **No listing data is fetched for a site** (D284). **(one decision)**

## 11. Honest content

- **Missing details become listed sample content**, never a hedge.
  Testimonials, reviews, ratings, logos, statistics and awards are never
  sample content (D177).
- **A template's sample facts are never offered as the person's facts**; the
  few facts a sign-up sheet needs are asked for first (D325, D328).
- **vibld.com describes vibld.** A competitor is named only on a comparison
  page, facts only, each with a public source (D214, narrowing D58).
- **Counts round down, prices and limits stay exact** (D105).

## 12. Assistants and crawlers

- **AI crawlers and assistants are welcome** on vibld.com (D56, D179); the
  builder stays out of search (D57).
- **Assistants act as the signed-in person**, through the same routes,
  prices and limits as the builder; no account is made by an agent (D180,
  D182, D185, D190).
- **Agent commerce protocols and A2A are not adopted** (D181, D183).

## 13. Models

- **New models are added as they ship; a project keeps the model it chose**
  (L39, D313, D327).
- **The paid default changes only after a comparison** (D178).
