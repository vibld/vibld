/**
 * What each showcase prompt actually built (D225): the published site, a
 * screenshot of it, and the conversation that made it, the prompt sent as
 * typed and vibld's answer, unedited.
 *
 * Keyed by the prompt's id in `@vibld/ai/showcase`. A prompt with no entry
 * here shows its prompt alone, as before; an entry is added only from a
 * real build, never written by hand, so the page never claims a result
 * nobody got.
 */

export interface ShowcaseTurn {
  from: 'person' | 'vibld';
  text: string;
}

export interface ShowcaseResult {
  /** The published site, live on the web. */
  siteUrl: string;
  /** A screenshot under `public/showcase/`, from the site's root path. */
  screenshot: string;
  /** When the build was accepted, as an ISO date (`2026-10-11`). */
  builtOn: string;
  /** Every message, in order: the first is the prompt, exactly as sent. */
  conversation: readonly ShowcaseTurn[];
}

export const SHOWCASE_RESULTS: Readonly<Record<string, ShowcaseResult>> = {
  'showcase-atlas': {
    siteUrl: 'https://atlas-freight.vibld-preview.dev/',
    screenshot: '/showcase/atlas-freight.webp',
    builtOn: '2026-10-12',
    conversation: [
      {
        from: 'person',
        text: 'Build a landing page for Atlas Freight, a freight-forwarding platform that books ocean, air and road shipments in one place for mid-size importers.\n\nLook: deep navy background, crisp white type, one electric sky-blue accent and a warm amber second accent. A confident geometric sans for headlines, generous spacing.\n\nHero: headline "Every lane, one dashboard" with a short subhead and two buttons (Get a quote, See the platform). On the right, a spinning 3D globe with arcs of light between ports, tilting toward the pointer. On phones the globe sits above the text.\n\nThen:\n- A row of four stats that count up when scrolled into view (ports covered, shipments a month, on-time rate, carriers).\n- A bento grid of six features (instant quotes, live tracking, customs documents, carbon reports, team approvals, API), each card lifting slightly on hover.\n- "How it works" in three numbered steps that reveal in sequence.\n- One customer quote with a name, role and company.\n- A closing call to action band and a simple footer.\n\nMotion: calm and precise. Sections fade up as they enter, never bounce.',
      },
      {
        from: 'vibld',
        text: 'A single-page landing site for Atlas Freight on a deep navy canvas: a split hero with a WebGL globe of port arcs that tilts toward the pointer, four count-up stats, a six-cell bento of features, three sequenced steps, a customer quote, a closing call to action and a footer with photo credits.',
      },
    ],
  },
  'showcase-northlight': {
    siteUrl: 'https://northlight-app.vibld-preview.dev/',
    screenshot: '/showcase/northlight.webp',
    builtOn: '2026-10-12',
    conversation: [
      {
        from: 'person',
        text: 'Build a landing page for Northlight, a savings app that rounds up purchases and grows them in high-yield pots.\n\nLook: dark teal-black background, white type, aurora greens and violets as accents. A clean, trustworthy sans.\n\nHero: a slow aurora of the page\'s colors behind the hero, the headline "Watch your savings glow", a subhead, App Store and Google Play buttons, and a phone mockup showing a pot balance growing.\n\nThen:\n- Three steps (connect your card, choose a goal, watch it grow), each with a small illustration, revealed one by one on scroll.\n- A savings calculator: a slider for monthly round-ups and a live total after one, three and five years.\n- Security: four short points (bank-level encryption, FDIC-insured partner banks, no hidden fees, cancel anytime) with icons.\n- Three reviews with star ratings.\n- A closing call to action and a footer with legal links.\n\nMotion: gentle, numbers animate when they change, cards fade up in sequence.',
      },
      {
        from: 'vibld',
        text: 'A single-page dark landing site for Northlight, a round-up savings app: an aurora hero with an animated phone pot, three scroll-revealed steps, a live savings calculator, security points, a reviews section, a closing call to action and a legal footer.',
      },
    ],
  },
  'showcase-kinetic': {
    siteUrl: 'https://kinetic.vibld-preview.dev/',
    screenshot: '/showcase/kinetic.webp',
    builtOn: '2026-10-12',
    conversation: [
      {
        from: 'person',
        text: 'Build a website for Kinetic, a creative agency that makes launch campaigns for consumer brands.\n\nLook: black and white with one yellow accent. A huge, tight display face for headlines, a plain sans for body text.\n\nHero: the headline "We make launches move" assembles word by word, each word rising into place, with a short subhead fading in after it.\n\nThen:\n- A services section where the section title stays pinned while three service panels scroll past it.\n- Selected work as a horizontal gallery that moves sideways as you scroll down, six projects with a client name and a one-line result.\n- A stats row (campaigns launched, countries, awards) whose numbers count up.\n- A testimonial that fades between three quotes.\n- A big "Start a project" call to action and a footer.\n\nMotion: bold and choreographed, with scroll-linked movement and staggered reveals, and every effect off under reduced motion.',
      },
      {
        from: 'vibld',
        text: 'A single-page site for Kinetic, a launch-campaign agency, in black and white with one yellow accent: a word-by-word hero, pinned services, a scroll-driven horizontal work gallery, counting stats, a fading testimonial, a big call to action and a footer.',
      },
    ],
  },
};
