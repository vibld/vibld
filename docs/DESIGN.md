# Design rules

Standing rules for how vibld looks and reads, and for what generated sites
must look like, drawn from [decisions.md](decisions.md). Each rule cites the
decisions behind it; the later decision wins a conflict. A rule marked
**(one decision)** is a precedent, not yet a settled pattern. How these rules
are applied is in [PRODUCT.md](PRODUCT.md), section 1.

## 1. Brand

- **One mark, one color, on every surface:** the Signal chevron in vermilion
  on graphite and chalk, decided in `packages/brand` only (2026-09-16 logo,
  2026-09-27 brand; [brand.md](brand.md)).
- **The wordmark is lowercase `vibld` everywhere**, sentence starts included
  (2026-09-16, D96).
- **vibld.com serves its own fonts** and asks no font service for anything
  (2026-09-27, D104).
- **One canonical hostname per site**: `www` redirects to the apex
  (2026-09-16).

## 2. Words

- **US English** wherever a person reads it (D120); legal pages get spelling
  changes only (D121).
- **No em-dashes**, anywhere (D87, CLAUDE.md).
- **Counts round down** to a friendly "N+" (D105).
- **Plain sentences that say what happens.** Each option says in one line
  what it changes (2026-09-28 composer); a refusal says why and what to do
  next (D61, D66).
- **A call to action is two or three verb-first words**, repeated in the nav;
  the nav holds three to five links (D266).

## 3. The builder

- **One message box and one row of options.** Each option opens its panel in
  place, and anything not needed for a first build waits behind More options
  (2026-09-28 composer, D318).
- **The first-run path shows only the current focus**: what is being
  organized, sign-up examples, Publish first in Ship (D318).
- **Shipping lives in the Ship menu** beside Share (D72); it fits a phone
  (D328).
- **A step that loses work or access takes a second press or a typed
  confirmation** (D72, D73, D219, 2026-09-28 account deletion).
- **State is shown, not implied:** badges for checking, fixing, does not
  build and not checked (D69); a stale tab is told (D63); an option with a
  value says so on its button (2026-09-28).
- **Menus are accessible:** a real button with `aria-expanded`, Escape closes
  and returns focus (D72).

## 4. Generated sites: catalog and style

- **No dated tells.** No purple-to-blue gradient, hard offset shadow,
  testimonials above the fold, Inter alone, centered two-button hero with an
  icon grid under it, or gradients throughout; a near-twin of a kept style is
  hidden (D253, D254, D255).
- **Hide, never delete**, and redirect a hidden entry to its nearest kept one
  (D253, D254).
- **One design system per build.** A gallery style replaces the preset and
  palette; the request still outranks the style (D144, D146).
- **Every template has its own type set** (D103, D108).
- **Moods and suggestions never choose for the person** (D76, D250).

## 5. Generated sites: craft

- **Contrast is enforced, not advised.** Every color edit is checked against
  every measured pair (4.5:1 text, 3:1 UI and large text) and a failing edit
  is refused (D147). Decorative colors never carry text (D142, D146).
- **Type floor:** body text at 16px or more, nothing below 12px (D142, D146).
- **Every build is rendered at 1440 and 390 px and repaired for what the
  browser finds wrong.** A first build is also scored; under an average of
  8, or under 7 on any axis, it is repaired. An edit is not scored, so a
  small change cannot buy a redesign (D266, D315).
- **One signature element and at most one heavy technique**; media sets the
  section's background with copy in its empty zone, protected locally rather
  than by a wash (D266).
- **Motion respects the reader:** reduced motion holds still, animation
  pauses off screen, pixel ratio caps at 2, and a still or CSS fallback shows
  until it draws (D75, D77, D205, D206, D245).
- **Backgrounds are drawn in code**; the Cinematic designs' own video loops
  are the one exception (D77, D268).
- **Photos come from a stock API, credited as each service asks** (D176).
  Images vibld generates are template assets made once, with model, prompt
  and date recorded; builds do not generate images (D256, D259, D264).
- **A reference is for structure only**: never its words, logos, brand names
  or photos (D251).

## 6. Third parties on pages

- **Nothing that sets cookies or tracks a person loads before consent** on
  vibld.com (Google Analytics included), and a tool that would load early is
  used as a plain link instead (2026-09-16 consent, D260). Cloudflare's
  cookieless Web Analytics beacon, added at the edge, is the one accepted
  exception, and it is disclosed (D314).
- **Every script or beacon that runs is disclosed** in the Cookie Notice,
  Privacy Policy and Subprocessors page (D314, 2026-09-16).

## 7. vibld.com pages

- **Figures prerender as their still frame** and move only after hydration,
  on screen, without reduced motion (D245).
- **One showpiece per page**: a new figure goes where none is yet (D247).
  **(one decision)**
