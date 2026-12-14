// The Cinematic Hero series (docs/decisions.md, D256): 24 single-page
// designs vibld wrote itself, each built around one full-bleed generated
// image. Written by hand, never by an importer. The series was planned from
// a teardown of public posts and a prompt library used as style reference
// only: every brand, headline, image description and word here is vibld's
// own, every brand is invented, and every face is on Google Fonts.
// `src/cinematic-hero.ts` turns each entry into a catalog design.
const data: unknown = [
  {
    id: 'ember-route',
    name: 'Ember Route',
    summary: 'Premium courier brand hero',
    useCase: 'small-business',
    purpose:
      'A brand page for a premium same-day courier that wants to feel like a craft service, not a logistics portal. One autumn road photograph carries the story; a tracking field is the only tool on the page.',
    audience: [
      'Boutiques and galleries shipping fragile goods',
      'Agencies that send same-day proofs',
      'Customers checking on a parcel',
    ],
    mood: 'Warm, confident, unhurried. Golden-hour light and a brand that takes care of things.',
    imagery:
      'A white delivery van on a road carpeted with fallen leaves between blazing orange trees, low sun behind it, 35mm, shallow depth of field. No lettering on the van and no text in the frame; open sky on the left for the headline.',
    imageAlt:
      'A white delivery van on a leaf-covered road between orange autumn trees, the low sun behind it',
    spacing:
      'Hero card inset 16px from the viewport on mobile and 24px on desktop, 24px radius; content on a 12-column grid with generous 96px section padding.',
    palette: [
      { role: 'accent ember orange', hex: '#d9601e' },
      { role: 'blurred background umber', hex: '#3a2418' },
      { role: 'text', hex: '#ffffff' },
      { role: 'deep shadow', hex: '#1e120b' },
    ],
    tokens: {
      background: '#1e120b',
      foreground: '#ffffff',
      primary: '#d9601e',
      card: '#3a2418',
    },
    display: {
      family: 'Unbounded',
      axis: 'wght@400;800',
      use: 'the two-word headline, uppercase, 800, sized so it runs past both edges of the card',
    },
    body: {
      family: 'Gabarito',
      axis: 'wght@400;500;600',
      use: 'nav links, subcopy and the tracking field',
    },
    typeWhy:
      'Unbounded is wide and loud enough to bleed off a card and still read; Gabarito is a compact, friendly grotesk that keeps the small print calm beside it.',
    headline: 'Carried Well',
    subcopy:
      'Same-day courier for things that matter. Handled by two people, from your door to theirs.',
    cta: 'Book a pickup',
    layout: [
      'Page background: the hero photo again, blurred 60px and darkened to the umber tone',
      'Hero card with 24px corners holding the photo, a tiny nav on top: wordmark left, four small links and a pill CTA right',
      'Two-word uppercase headline that overflows both edges of the card, set behind the van but in front of the sky',
      'A tracking-number chip below the subcopy: an input and a small arrow button',
      'One supporting section in the same style: three short service notes on glass chips beside a second, smaller photo crop',
    ],
    components: [
      'Tiny nav with pill CTA',
      'Tracking-number input chip',
      'Glass service chips',
      'Blurred hero echo background',
    ],
    interactions: [
      'Photo moves at 0.85x scroll speed for a gentle parallax',
      'Headline slides in from the left over 700ms on load',
      'A few leaves drift across the card on a slow loop',
      'Staggered reveal of subcopy, field and CTA, 80ms apart',
      'Tracking field validates the format and shows a status line',
    ],
    signatureMotion: 'Drifting leaves over a slow photo parallax.',
    avoid: 'A real carrier name or livery, warehouse or truck stock shots.',
  },
  {
    id: 'passcode-drop',
    name: 'Passcode Drop',
    summary: 'Password-gated streetwear drop',
    useCase: 'events',
    purpose:
      'A gate page for a limited streetwear release: visitors with the code get in early, everyone else joins the list. The page is loud, playful and one decision deep.',
    audience: [
      'Followers who received a drop code',
      'Collectors waiting for the next release',
      'Press previewing the collection',
    ],
    mood: 'Loud, cheeky, high-voltage. Acid lime on black with a mascot that looks like it knows the code.',
    imagery:
      'A stylized 3D fluffy mascot creature in a backwards cap and dark sunglasses, soft studio light, visible fur strands, plain dark backdrop. No text in the frame; space above it for the headline.',
    imageAlt:
      'A fluffy lime-green mascot in a black cap and dark sunglasses on a gray backdrop',
    spacing:
      'Black canvas with a centered card 520px wide on desktop and full width minus 16px on mobile; 32px card padding; straps cross the full viewport behind it.',
    palette: [
      { role: 'canvas', hex: '#000000' },
      { role: 'strap lime', hex: '#b7f000' },
      { role: 'card lime', hex: '#a8e000' },
      { role: 'ink on lime', hex: '#0a0a0a' },
    ],
    tokens: {
      background: '#000000',
      foreground: '#ffffff',
      primary: '#b7f000',
      card: '#a8e000',
      cardForeground: '#0a0a0a',
    },
    display: {
      family: 'Tomorrow',
      axis: 'wght@400;900',
      use: 'the headline in black weight and the repeated strap glyphs',
    },
    body: {
      family: 'Asta Sans',
      axis: 'wght@400;600',
      use: 'labels, helper text and the waitlist form',
    },
    typeWhy:
      'Tomorrow has the squared, technical cut a drop needs at heavy weights; Asta Sans is plain and legible at small sizes on bright lime.',
    headline: 'Got the Code?',
    subcopy:
      'Drop 07 opens early for code holders. No code, no problem: get on the list.',
    cta: 'GO',
    layout: [
      'Black page with two diagonal lime straps crossing behind the content, each repeating a small glyph',
      'Tiny nav: wordmark left, two links right',
      'Centered lime card: headline, mascot image, password field with a square GO button',
      'Waitlist link under the card for visitors without a code',
      'One supporting section: the release date and three product silhouettes on black with lime labels',
    ],
    components: [
      'Diagonal marquee straps',
      'Password field with GO button',
      'Waitlist form',
      'Blurred hero echo background',
    ],
    interactions: [
      'Straps scroll as slow marquees in opposite directions',
      'Mascot idles with a small up-and-down float, 3s loop',
      'Wrong code: the card shakes once and the field says why',
      'Right code: a short burst of confetti, then the shop opens',
      'Staggered reveal of headline, mascot and field',
    ],
    signatureMotion: 'Opposing marquee straps behind the card.',
    avoid: 'Thin weights, muted colors, a real brand mascot.',
  },
  {
    id: 'isle-of-dusk',
    name: 'Isle of Dusk',
    summary: 'Fantasy destination landing',
    useCase: 'small-business',
    purpose:
      'A destination page for an invented island that sells a world as much as a trip: a story-led tour operator, a game setting or a novel launch. The painting does the talking.',
    audience: [
      'Readers and players of a fantasy world',
      'Travelers drawn to themed trips',
      'Fans signing up for news of the world',
    ],
    mood: 'Dreamlike, hushed, romantic. Dusk blues with a blush of blossom.',
    imagery:
      'A white circular marble colonnade standing on still water, snowy peaks behind, cherry blossoms drifting, dusk light, painterly brushwork. No text in the frame; quiet water at the bottom for the wordmark.',
    imageAlt:
      'A white marble colonnade on still water below snowy peaks, cherry blossoms drifting at dusk',
    spacing:
      'Full-bleed painting at 100svh; content anchored lower-left with 8vw side padding; scroll cue centered at the bottom.',
    palette: [
      { role: 'dusk slate', hex: '#3a4a5e' },
      { role: 'lake blue', hex: '#6e8fb0' },
      { role: 'blossom pink', hex: '#e8a7b5' },
      { role: 'night water', hex: '#18202b' },
      { role: 'mist white', hex: '#f4f1f2' },
    ],
    tokens: {
      background: '#18202b',
      foreground: '#f4f1f2',
      primary: '#e8a7b5',
      card: '#3a4a5e',
    },
    display: {
      family: 'Cormorant Garamond',
      axis: 'ital,wght@1,700',
      use: 'the swash-like wordmark in bold italic, large enough to overlap the frame',
    },
    body: {
      family: 'Rokkitt',
      axis: 'wght@400;500',
      use: 'chapter labels, subcopy and buttons',
    },
    typeWhy:
      'Cormorant Garamond bold italic gives a calligraphic sweep without a paid display face; Rokkitt is a gentle slab that feels like a printed map legend.',
    headline: 'Isle of Dusk',
    subcopy:
      'A ring of marble on still water, where the snow meets the blossom.',
    cta: 'Explore the isle',
    layout: [
      'Background: a blurred reflection of the painting in the water tones',
      'Full-bleed painted hero with a tiny nav: wordmark left, three links right',
      'Huge italic wordmark overlapping the bottom of the frame, partly over the water',
      'Explore pill and a small scroll cue under the subcopy',
      'One supporting section: three places on the isle as tall painted crops with a line of story each',
    ],
    components: [
      'Tiny nav',
      'Explore pill',
      'Scroll cue',
      'Painted place cards',
      'Blurred hero echo background',
    ],
    interactions: [
      'Three painted layers parallax at different speeds',
      'Blossom petals fall slowly across the hero',
      'Scrolling past the hero zooms gently into the next section',
      'Staggered reveal of wordmark, subcopy and pill',
    ],
    signatureMotion: 'Layered parallax with falling petals.',
    avoid: 'Photoreal stock landscapes, fantasy clip-art.',
  },
  {
    id: 'curious-cat',
    name: 'Curious Cat',
    summary: 'Cheeky consumer app launch',
    useCase: 'saas-landing',
    purpose:
      'A launch page for a playful consumer app (a pet diary, a mood tracker, anything with personality). It asks one question, plays one short video and asks for one tap.',
    audience: [
      'People who download apps on a whim',
      'Pet owners',
      'Fans of the brand on social media',
    ],
    mood: 'Cheeky, cozy, a little grumpy in a lovable way.',
    imagery:
      'A photoreal fluffy white cat wearing a blue knit sweater, unimpressed expression, soft studio light on a teal backdrop; the same shot defocused for the background. No text in the frame; room on the left for the question.',
    imageAlt:
      'A fluffy white cat in a blue knit sweater on a teal backdrop, looking unimpressed',
    spacing:
      'Teal hero at 100svh with content in a 1200px container; big lowercase logo pinned bottom-left with 32px inset.',
    palette: [
      { role: 'teal deep', hex: '#4a8ba0' },
      { role: 'teal light', hex: '#7fb0c4' },
      { role: 'cream', hex: '#f5f0d0' },
      { role: 'play yellow', hex: '#f5c542' },
      { role: 'ink', hex: '#14262c' },
    ],
    tokens: {
      background: '#14262c',
      foreground: '#f5f0d0',
      primary: '#f5c542',
      card: '#4a8ba0',
    },
    display: {
      family: 'Fredoka',
      axis: 'wght@400;700',
      use: 'the chunky question headline and the lowercase logo',
    },
    body: {
      family: 'Nunito',
      axis: 'wght@400;600',
      use: 'subcopy, buttons and store labels',
    },
    typeWhy:
      'Fredoka is round and chunky, so a question in it sounds like a joke rather than a pitch; Nunito keeps the same soft corners at reading sizes.',
    headline: 'Who asked you?',
    subcopy: 'The diary app with opinions. Log the day, get a verdict.',
    cta: 'Get the app',
    layout: [
      'Teal page with the defocused cat as a soft background',
      'Tiny nav: three links right and a dark pill',
      'Chunky question headline on the left; cat on the right looking at it',
      'Dark pill CTA beside a round yellow play button',
      'Big lowercase logo bottom-left',
      'One supporting section: three short app moments on cream cards with one-line captions',
    ],
    components: [
      'Dark pill CTA',
      'Round play button opening a short video',
      'Oversized lowercase logo',
      'Blurred hero echo background',
    ],
    interactions: [
      'Buttons scale to 1.04 on hover with a soft spring',
      'The cat blinks every few seconds on a short loop',
      'Play button opens a 20-second video in a dialog',
      'Staggered reveal of headline, subcopy and buttons',
    ],
    signatureMotion: 'A slow blink loop on the cat.',
    avoid: 'Cartoon clip-art pets, emoji decoration.',
  },
  {
    id: 'phoenix-ignite',
    name: 'Phoenix Ignite',
    summary: 'Creative brand launch hero',
    useCase: 'events',
    purpose:
      'A launch page for a creative studio or brand relaunch: one fiery image, a whisper-thin headline, two glass cards with the dates and the offer.',
    audience: [
      'Clients of a creative studio',
      'Press covering the relaunch',
      'Fans signing up for the launch event',
    ],
    mood: 'Dramatic, smoky, ceremonial. Fire against cool gray.',
    imagery:
      'A phoenix made of flame and sparks rising against smoky gray-blue air, cinematic, embers in the foreground. No text in the frame; the center left open for a thin headline.',
    imageAlt:
      'A phoenix of flame and sparks rising from glowing embers through gray smoke',
    spacing:
      'Framed landscape card centered with 6vw margins on a blurred orange page; glass cards bottom-right, pill bottom-left, 24px inner padding.',
    palette: [
      { role: 'flame orange', hex: '#d2713a' },
      { role: 'ash brown', hex: '#8a5a48' },
      { role: 'text', hex: '#ffffff' },
      { role: 'smoke', hex: '#2b2522' },
    ],
    tokens: {
      background: '#2b2522',
      foreground: '#ffffff',
      primary: '#d2713a',
      card: '#8a5a48',
      onPrimary: '#000000',
    },
    display: {
      family: 'Syncopate',
      axis: 'wght@400;700',
      use: 'the thin, widely tracked uppercase headline, centered',
    },
    body: {
      family: 'Readex Pro',
      axis: 'wght@300;400;500',
      use: 'glass card copy, labels and the CTA',
    },
    typeWhy:
      'Syncopate is wide and geometric, so a light uppercase line can hold the center of a busy image; Readex Pro is a clean, slightly rounded sans that reads well on glass.',
    headline: 'Rise Again',
    subcopy: 'A studio reborn. Launch night, the work, and what comes next.',
    cta: 'Join launch night',
    layout: [
      'Page background: the phoenix blurred to warm orange',
      'Framed landscape card with 24px corners; tiny nav inside it',
      'Thin, widely spaced headline across the center',
      'Two glass cards bottom-right: launch date and a short offer',
      'Pill CTA bottom-left',
      'One supporting section: a short manifesto in large type over a dark crop of the smoke',
    ],
    components: [
      'Glass cards (20px blur, 12% white fill, 1px border at 30% white)',
      'Pill CTA',
      'Framed hero card',
      'Blurred hero echo background',
    ],
    interactions: [
      'Embers rise slowly through the hero as light particles',
      'Glass cards float a few pixels up and down out of phase',
      'Staggered reveal of headline letters, then cards',
    ],
    signatureMotion: 'Rising embers.',
    avoid: 'Heavy fills on glass, rainbow fire.',
  },
  {
    id: 'obsidian-ring',
    name: 'Obsidian Ring',
    summary: 'Smart ring product page',
    useCase: 'small-business',
    purpose:
      'A product page for a single piece of hardware: a matte black smart ring. One macro render, one frosted card with name, price and pre-order. Nothing else competes.',
    audience: [
      'Early adopters of wearables',
      'Design-minded buyers',
      'Reviewers looking for the spec line',
    ],
    mood: 'Precise, nocturnal, expensive. Black on black with one sweep of light.',
    imagery:
      'A macro render of a matte black ring with a glossy inner rim catching a single line of light, on pure black. No text in the frame; empty space on the left.',
    imageAlt:
      'A matte black ring on black, one line of light along its glossy inner rim',
    spacing:
      'Near-black page; ring centered left at 60vh; frosted product card on the right, 360px wide, 28px padding.',
    palette: [
      { role: 'black', hex: '#0b0b0c' },
      { role: 'graphite', hex: '#2a2a2c' },
      { role: 'text', hex: '#ededed' },
    ],
    tokens: {
      background: '#0b0b0c',
      foreground: '#ededed',
      primary: '#ededed',
      card: '#2a2a2c',
    },
    display: {
      family: 'Michroma',
      axis: '',
      use: 'product name and price, uppercase with wide tracking',
    },
    body: {
      family: 'Lexend Exa',
      axis: 'wght@300;400',
      use: 'spec lines, labels and the ghost button',
    },
    typeWhy:
      'Michroma reads like an engraved product mark; Lexend Exa is a wide, airy sans that matches its stance at small sizes.',
    headline: 'Obsidian',
    subcopy: 'Sleep, heart and recovery in 4 grams of titanium.',
    cta: 'Pre-order',
    layout: [
      'Near-black page with the render blurred into a faint gray halo behind',
      'Tiny nav: wordmark left, three links right',
      'Macro ring render filling the left two thirds',
      'Frosted card on the right: name, one-line pitch, price and a ghost Pre-order button',
      'One supporting section: three numbers (battery, weight, depth rating) in large type with hairline dividers',
    ],
    components: [
      'Frosted product card',
      'Ghost button',
      'Hairline stat row',
      'Blurred hero echo background',
    ],
    interactions: [
      'Ring turns a few degrees as the page scrolls',
      'A specular highlight sweeps across the rim every 6 seconds',
      'Staggered reveal of card lines',
    ],
    signatureMotion: 'A specular sweep across the rim.',
    avoid: 'Color accents, busy spec tables.',
  },
  {
    id: 'arched-retreat',
    name: 'Arched Retreat',
    summary: 'Boutique mountain retreat',
    useCase: 'small-business',
    purpose:
      'A booking page for a small mountain retreat: a single interior photograph sells the stay, a dates picker and a save button do the rest.',
    audience: [
      'Couples planning a quiet weekend',
      'Remote workers wanting a week away',
      'Guests returning to rebook',
    ],
    mood: 'Warm, intimate, slow. Lamp light and leaf shadows.',
    imagery:
      'A round arched window looking onto mountains, a woman reading in an armchair beside a glowing lamp, leaf shadows on the wall, warm evening light. No text in the frame; quiet wall above for the headline.',
    imageAlt:
      'A woman reading in an armchair beside a lamp, a round window onto mountains and leaf shadows on the wall',
    spacing:
      'Hero card with 28px corners inset 20px; headline top-center; avatar chip bottom-left and save pill bottom-right with 24px insets.',
    palette: [
      { role: 'walnut', hex: '#2b2018' },
      { role: 'lamp gold', hex: '#d9a25e' },
      { role: 'linen', hex: '#f6efe6' },
    ],
    tokens: {
      background: '#2b2018',
      foreground: '#f6efe6',
      primary: '#d9a25e',
    },
    display: {
      family: 'Marcellus',
      axis: '',
      use: 'the light, wide-tracked uppercase headline',
    },
    body: {
      family: 'Nanum Gothic',
      axis: 'wght@400;700',
      use: 'subcopy, chips, the dates picker',
    },
    typeWhy:
      'Marcellus has carved, classical capitals that feel like a sign over a door; Nanum Gothic is a quiet, even sans for everything practical.',
    headline: 'Stay a While',
    subcopy: 'Six rooms, one fire, a lot of mountain.',
    cta: 'Check dates',
    layout: [
      'Page background: the room blurred to walnut and gold',
      'Hero card with the photo, tiny nav on top',
      'Light, wide-tracked uppercase headline at the top center',
      'Avatar chip bottom-left ("Hosted by June"), glass Save for later pill bottom-right',
      'Dates picker under the hero card',
      'One supporting section: three rooms as photo crops with price per night',
    ],
    components: [
      'Avatar host chip',
      'Save for later pill',
      'Dates picker',
      'Room cards',
      'Blurred hero echo background',
    ],
    interactions: [
      'Leaf shadows sway slowly across the wall',
      'Lamp glow brightens slightly when the dates picker opens',
      'Save for later toggles with a short confirmation',
      'Staggered reveal of headline, chips and picker',
    ],
    signatureMotion: 'Swaying leaf shadows.',
    avoid: 'Bright flat hotel stock, pool-and-lounger shots.',
  },
  {
    id: 'gilded-drone-bee',
    name: 'Gilded Drone Bee',
    summary: 'Luxury tech object launch',
    useCase: 'small-business',
    purpose:
      'A launch page for a luxury tech object, here a jeweled mechanical bee drone. The page is about craft: one macro image, a few spec chips and an appointment request.',
    audience: [
      'Collectors of mechanical objects',
      'Luxury retail buyers',
      'Press and design writers',
    ],
    mood: 'Opulent, precise, low-key. Gold in a dark navy room.',
    imagery:
      'A hyper-detailed golden mechanical bee with a sapphire eye in the foreground, out-of-focus gold legs behind, low-key light on deep navy. No text in the frame; navy space on the right.',
    imageAlt: 'A golden mechanical bee with a sapphire eye on deep navy',
    spacing:
      'Deep navy hero at 100svh; subject anchored left; copy column right at 40% width; white logo bottom-left 32px in.',
    palette: [
      { role: 'navy', hex: '#0f2a4a' },
      { role: 'gold', hex: '#c9a24a' },
      { role: 'sapphire', hex: '#2f6fd6' },
      { role: 'text', hex: '#ffffff' },
      { role: 'midnight', hex: '#081627' },
    ],
    tokens: {
      background: '#081627',
      foreground: '#ffffff',
      primary: '#c9a24a',
      card: '#0f2a4a',
    },
    display: {
      family: 'Cinzel',
      axis: 'wght@400;600',
      use: 'the headline and spec labels in engraved capitals',
    },
    body: {
      family: 'Be Vietnam Pro',
      axis: 'wght@300;400;500',
      use: 'subcopy, chips and the appointment form',
    },
    typeWhy:
      'Cinzel brings inscriptional capitals for a crafted object; Be Vietnam Pro is a modern, even sans that keeps specs crisp.',
    headline: 'The Gilded Bee',
    subcopy:
      '412 hand-finished parts. One sapphire eye. Made in an edition of 88.',
    cta: 'Request a viewing',
    layout: [
      'Deep navy page with the bee blurred into a gold glow',
      'Tiny nav on top, white logo bottom-left',
      'Bee in the foreground on the left, copy on the right',
      'Three spec chips: parts, edition, flight time',
      'One supporting section: a single close-up of the wing mechanism with a short craft story',
    ],
    components: [
      'Spec chips',
      'Pill CTA',
      'Appointment request form',
      'Blurred hero echo background',
    ],
    interactions: [
      'Wings flutter in a short loop when the hero is in view',
      'Focus racks from the legs to the eye as the page scrolls',
      'Staggered reveal of headline, copy and chips',
    ],
    signatureMotion: 'A rack focus on scroll.',
    avoid: 'Cartoon bees, flat gold fills.',
  },
  {
    id: 'endless-run',
    name: 'Endless Run',
    summary: 'Runner game launch page',
    useCase: 'events',
    purpose:
      'A launch page for an endless-runner game: a stylized 3D hero mid-sprint, a player count, and one button into the game.',
    audience: [
      'Mobile and browser players',
      'Streamers looking for a new game',
      'Press covering the launch',
    ],
    mood: 'Fast, bright, euphoric. A red track running into pink sky.',
    imagery:
      'A stylized 3D runner in a cap sprinting down a red track toward pink clouds and red block buildings, motion streaks, low camera. No text in the frame; sky on the left for the headline.',
    imageAlt:
      'A stylized 3D runner in a cap sprinting down a red track toward pink clouds and red blocks',
    spacing:
      'Full-bleed hero at 100svh; headline left-aligned with 6vw padding; pill and avatar stack under it with 16px gap.',
    palette: [
      { role: 'night blue', hex: '#16163a' },
      { role: 'track red', hex: '#c8324a' },
      { role: 'cloud pink', hex: '#e86a8a' },
      { role: 'text', hex: '#ffffff' },
    ],
    tokens: {
      background: '#16163a',
      foreground: '#ffffff',
      primary: '#e86a8a',
      card: '#c8324a',
      onPrimary: '#16163a',
    },
    display: {
      family: 'Special Gothic Condensed One',
      axis: '',
      use: 'the bold condensed headline, left-aligned',
    },
    body: {
      family: 'Epilogue',
      axis: 'wght@400;600',
      use: 'subcopy, the player count and buttons',
    },
    typeWhy:
      'Special Gothic Condensed One stacks tall and fast like an arcade title; Epilogue is a sturdy grotesk that holds up over color.',
    headline: 'Never Stop Running',
    subcopy: 'One track. No finish line. Beat your friends by a step.',
    cta: 'Play now',
    layout: [
      'Background: the scene blurred into a deep blue to pink gradient',
      'Tiny nav on top',
      'Bold condensed headline left-aligned over the sky',
      'Play pill and an avatar stack reading "12k players"',
      'One supporting section: three short game modes on glass chips over a crop of the track',
    ],
    components: [
      'Pill CTA',
      'Avatar stack with player count',
      'Game mode chips',
      'Blurred hero echo background',
    ],
    interactions: [
      'The track texture scrolls endlessly under the runner',
      'Run cycle plays as a short loop',
      'Player count ticks up from a stored figure',
      'Staggered reveal of headline and buttons',
    ],
    signatureMotion: 'An endlessly scrolling track.',
    avoid: 'Screenshot collages, app-store badge walls.',
  },
  {
    id: 'neuro-gym',
    name: 'Neuro Gym',
    summary: 'Brain-training app landing',
    useCase: 'saas-landing',
    purpose:
      'A landing page for a brain-training app: a glass laptop and phone with a softly glowing brain between them, two stat cards that show what a streak looks like, one sign-up.',
    audience: [
      'Adults who want a daily mental workout',
      'Students preparing for exams',
      'Teams running wellbeing programs',
    ],
    mood: 'Calm, clever, bright. Periwinkle studio light with one warm accent.',
    imagery:
      'Translucent glass laptop and phone with a softly glowing 3D brain floating between them, periwinkle studio backdrop, soft reflections. No text in the frame; room on the left.',
    imageAlt:
      'A glowing 3D brain floating between a glass laptop and a glass phone on a periwinkle backdrop',
    spacing:
      'Split hero: copy left at 45%, devices right; stat cards overlapping the device edge; 1200px container.',
    palette: [
      { role: 'periwinkle', hex: '#a9bedf' },
      { role: 'ink navy', hex: '#243a5e' },
      { role: 'signal orange', hex: '#f0603a' },
      { role: 'white', hex: '#ffffff' },
    ],
    tokens: {
      background: '#a9bedf',
      foreground: '#243a5e',
      primary: '#243a5e',
      card: '#ffffff',
      accent: '#f0603a',
      onAccent: '#000000',
    },
    display: {
      family: 'Funnel Display',
      axis: 'wght@500;800',
      use: 'headline and stat numbers',
    },
    body: {
      family: 'Funnel Sans',
      axis: 'wght@400;500',
      use: 'subcopy, labels and buttons',
    },
    typeWhy:
      'Funnel Display and Funnel Sans are one family in two voices, so the bold headline and quiet UI copy feel like one product.',
    headline: 'Train Your Brain',
    subcopy: 'Five minutes a day of games built with cognitive scientists.',
    cta: 'Start free',
    layout: [
      'Periwinkle page with the devices blurred behind',
      'Tiny nav on top',
      'Headline and subcopy left; glass laptop, phone and glowing brain right',
      'Two glass stat cards over the device edge: streak and score',
      'One supporting section: one game shown large with a short note on what it trains',
    ],
    components: [
      'Glass stat cards',
      'Pill CTA',
      'Game spotlight',
      'Blurred hero echo background',
    ],
    interactions: [
      'Brain glow pulses slowly while the hero is in view',
      'Stat counters count up once when they appear',
      'Staggered reveal of headline, subcopy and cards',
    ],
    signatureMotion: 'Counters that tick up once.',
    avoid: 'Cartoon brains, gamey badges.',
  },
  {
    id: 'invisible-threat',
    name: 'Invisible Threat',
    summary: 'Enterprise security hero',
    useCase: 'saas-landing',
    purpose:
      'A homepage hero for an enterprise security company: a dark looping video of light moving through cables, a three-line statement and a live counter of blocked threats.',
    audience: ['Security leaders', 'IT directors', 'Compliance teams'],
    mood: 'Tense, controlled, serious. Darkness with a red pulse.',
    imagery:
      'Silver cables in darkness with red light pulses traveling along them, macro, cinematic, as a short seamless loop. No text in the frame; the left half dark for the headline.',
    imageAlt:
      'Braided silver cables in darkness with pulses of red light along them',
    spacing:
      'Black hero at 100svh; three-line headline left with 8vw padding; counter and pill under it.',
    palette: [
      { role: 'black', hex: '#000000' },
      { role: 'alert red', hex: '#e0213a' },
      { role: 'steel', hex: '#b8bcc2' },
      { role: 'white', hex: '#ffffff' },
    ],
    tokens: {
      background: '#000000',
      foreground: '#ffffff',
      primary: '#e0213a',
      onPrimary: '#ffffff',
      card: '#141516',
    },
    display: {
      family: 'Michroma',
      axis: '',
      use: 'the thin, wide uppercase three-line headline',
    },
    body: {
      family: 'Inter',
      axis: 'wght@400;500',
      use: 'subcopy, the counter label and the CTA',
    },
    typeWhy:
      'Michroma is wide and mechanical, which makes a short warning feel engineered; Inter keeps the operational text neutral.',
    headline: 'You Will Not See It Coming',
    subcopy:
      'We will. Detection and response for networks that cannot go down.',
    cta: 'Talk to an engineer',
    layout: [
      'Black page with the video blurred into a faint red haze behind the content',
      'Tiny nav on top',
      'Three-line uppercase headline left',
      'Live counter: "threats blocked today" with a number',
      'One red pill CTA',
      'One supporting section: three short capabilities in a single row of steel-gray text with hairlines',
    ],
    components: [
      'Background video loop with poster',
      'Live counter',
      'Pill CTA',
      'Blurred hero echo background',
    ],
    interactions: [
      'Background video loops silently; a poster image replaces it when motion is reduced',
      'Headline lines appear with a scanline sweep',
      'Counter increases from a stored figure at a steady rate',
    ],
    signatureMotion: 'A scanline reveal on the headline.',
    avoid: 'Padlocks, hooded hackers, green code rain.',
  },
  {
    id: 'neon-outrider',
    name: 'Neon Outrider',
    summary: 'Cyberpunk game key art',
    useCase: 'events',
    purpose:
      'A launch page for a cyberpunk action game built around one piece of key art: a character against a teal and orange sunset, platforms and a wishlist button.',
    audience: ['Players following the game', 'Streamers', 'Press'],
    mood: 'Charged, cinematic, rebellious.',
    imagery:
      'A cyberpunk rider character with a long coat against a teal and orange sunset sky, strong rim light, wind in the hair and cloth, cinematic. No text in the frame; sky on the right for the title.',
    imageAlt:
      'An illustrated rider in a long coat beside a motorcycle under a teal and orange sunset sky',
    spacing:
      'Key art full-bleed; title and CTA block on the right third; platform icons in a single row beneath.',
    palette: [
      { role: 'neon teal', hex: '#12c9e0' },
      { role: 'sunset orange', hex: '#f27a4a' },
      { role: 'night', hex: '#0d1420' },
      { role: 'white', hex: '#ffffff' },
    ],
    tokens: {
      background: '#0d1420',
      foreground: '#ffffff',
      primary: '#12c9e0',
      onPrimary: '#0d1420',
      accent: '#f27a4a',
      onAccent: '#0d1420',
    },
    display: {
      family: 'Archivo Black',
      axis: '',
      use: 'the title and the heavy CTA block',
    },
    body: {
      family: 'Chivo',
      axis: 'wght@400;600',
      use: 'subcopy, platform labels and the release date',
    },
    typeWhy:
      'Archivo Black is heavy and compact for a title lockup; Chivo is a firm grotesk that stays readable over a bright sky.',
    headline: 'Outrider',
    subcopy: 'Ride out at dusk. Out now on PC and consoles.',
    cta: 'Wishlist now',
    layout: [
      'Background: the key art blurred into teal and orange',
      'Tiny nav on top',
      'Character on the left, title on the right',
      'Heavy condensed CTA block with the release date',
      'Platform icons as plain monochrome marks',
      'One supporting section: a 16:9 trailer poster with a play button',
    ],
    components: [
      'Condensed CTA block',
      'Platform icon row',
      'Trailer poster with play button',
      'Blurred hero echo background',
    ],
    interactions: [
      'Hair and coat sway in a short loop',
      'Sky drifts slowly behind the character',
      'Trailer opens in a dialog',
      'Staggered reveal of title and CTA',
    ],
    signatureMotion: 'Hair and cloth sway in the wind.',
    avoid: 'Generic sci-fi stock, real platform logos in color.',
  },
  {
    id: 'berry-milk',
    name: 'Berry Milk',
    summary: 'Strawberry milk product launch',
    useCase: 'small-business',
    purpose:
      'A direct-to-consumer launch page for a flavored milk: one splash shot, a giant soft word and flavor tags that work as filters.',
    audience: [
      'Shoppers buying online',
      'Cafes ordering wholesale',
      'Fans of the brand',
    ],
    mood: 'Sweet, fresh, bouncy without being childish.',
    imagery:
      'A strawberry milk bottle with a frozen splash of milk arcing around it and fresh strawberries, rose studio backdrop. No text on the bottle and none in the frame; space behind for a giant word.',
    imageAlt:
      'A strawberry milk bottle wrapped in a frozen splash of milk, strawberries at its base, on rose pink',
    spacing:
      'Rose hero at 100svh; giant word centered behind the bottle; tags in a row under it with 8px gaps.',
    palette: [
      { role: 'rose', hex: '#c8606a' },
      { role: 'peach milk', hex: '#ffe2d2' },
      { role: 'white', hex: '#ffffff' },
      { role: 'berry ink', hex: '#4a1820' },
    ],
    tokens: {
      background: '#ffe2d2',
      foreground: '#4a1820',
      primary: '#4a1820',
      card: '#ffffff',
      accent: '#c8606a',
      onAccent: '#000000',
    },
    display: {
      family: 'Jomhuria',
      axis: '',
      use: 'the giant soft display word behind the bottle',
    },
    body: {
      family: 'Varela Round',
      axis: '',
      use: 'tags, subcopy and the buy pill',
    },
    typeWhy:
      'Jomhuria is tall and soft, so a giant word sits behind the bottle like a poster; Varela Round matches the rounded, friendly packaging.',
    headline: 'Berry',
    subcopy: 'Real strawberries, whole milk, nothing else.',
    cta: 'Buy a crate',
    layout: [
      'Peach page with the splash blurred into rose behind',
      'Tiny nav on top',
      'Giant soft word centered behind the bottle and splash',
      'Flavor tags under it (Strawberry, Banana, Matcha) and a buy pill',
      'One supporting section: the three flavors as bottles on colored grounds with prices',
    ],
    components: [
      'Flavor tags as filter pills',
      'Buy pill',
      'Flavor cards',
      'Blurred hero echo background',
    ],
    interactions: [
      'The splash freezes in place as the page scrolls past it',
      'Tags pop in one after another on load',
      'Choosing a tag swaps the hero tint to that flavor',
    ],
    signatureMotion: 'A splash that freezes on scroll.',
    avoid: 'Flat product cutouts on white, cartoon fruit.',
  },
  {
    id: 'stormline-drone',
    name: 'Stormline Drone',
    summary: 'Professional drone product page',
    useCase: 'small-business',
    purpose:
      'A product page for a professional drone that flies in bad weather: a stormy sky, the drone holding steady, and a stats block that proves it.',
    audience: [
      'Survey and inspection crews',
      'Filmmakers',
      'Emergency services',
    ],
    mood: 'Tough, cold, steady.',
    imagery:
      'A professional quadcopter drone hovering in a dark stormy sky, rain streaks, dramatic backlight through the clouds. No text in the frame; sky on the left for the headline.',
    imageAlt:
      'A quadcopter drone hovering in a dark storm, rain streaks and backlit clouds behind it',
    spacing:
      'Full-bleed sky hero; headline left; drone center-right; stats block along the bottom edge in four columns.',
    palette: [
      { role: 'storm black', hex: '#111820' },
      { role: 'slate', hex: '#667b88' },
      { role: 'rain gray', hex: '#9db0ba' },
      { role: 'white', hex: '#ffffff' },
    ],
    tokens: {
      background: '#111820',
      foreground: '#ffffff',
      primary: '#9db0ba',
      card: '#1e2a35',
    },
    display: {
      family: 'BBH Bartle',
      axis: '',
      use: 'the headline and stat numbers',
    },
    body: {
      family: 'Atkinson Hyperlegible',
      axis: 'wght@400;700',
      use: 'stat labels, subcopy and buttons',
    },
    typeWhy:
      'BBH Bartle is blunt and heavy like stenciled equipment marks; Atkinson Hyperlegible keeps numbers and labels clear at a glance.',
    headline: 'Built for Bad Weather',
    subcopy: 'Holds position in 45 km/h winds and keeps filming in the rain.',
    cta: 'Book a demo flight',
    layout: [
      'Background: the storm blurred to near black',
      'Tiny nav on top',
      'Headline left, drone center-right',
      'Stats block along the bottom: range, flight time, wind rating, ingress rating',
      'One supporting section: a split view of the camera feed and a short note on stabilization',
    ],
    components: [
      'Stats block',
      'Pill CTA',
      'Camera feed panel',
      'Blurred hero echo background',
    ],
    interactions: [
      'Drone bobs a few pixels as if holding against wind',
      'Clouds roll slowly behind it',
      'Staggered reveal of headline and stats',
    ],
    signatureMotion: 'Rolling storm clouds.',
    avoid: 'Bright sunny product shots, spec-sheet walls.',
  },
  {
    id: 'monolith-studio',
    name: 'Monolith Studio',
    summary: 'Sculpture-led creative agency',
    useCase: 'portfolio',
    purpose:
      'A homepage for a creative studio whose identity is a sculpted rock form: a textured maroon field, a bold expanded headline and an index of work instead of a grid.',
    audience: [
      'Brands hiring a studio',
      'Curators and collaborators',
      'Designers looking for work',
    ],
    mood: 'Bold, tactile, gallery-quiet.',
    imagery:
      'A sculptural rock form with smooth carved planes standing on a maroon textured backdrop, gallery spotlight from above. No text in the frame; space above and below the form.',
    imageAlt:
      'A carved stone form on a plinth against a maroon wall, lit from above',
    spacing:
      'Maroon field with grain; rock centered; headline spanning the width above it; index list in two columns below.',
    palette: [
      { role: 'maroon texture', hex: '#5a1e22' },
      { role: 'cobalt', hex: '#2f5bff' },
      { role: 'signal orange', hex: '#ff9a1a' },
      { role: 'cream', hex: '#fffde5' },
    ],
    tokens: {
      background: '#fffde5',
      foreground: '#5a1e22',
      primary: '#2f5bff',
      onPrimary: '#ffffff',
      card: '#5a1e22',
      cardForeground: '#fffde5',
    },
    display: {
      family: 'Krona One',
      axis: '',
      use: 'the bold expanded headline across the top',
    },
    body: {
      family: 'KoHo',
      axis: 'wght@400;500',
      use: 'the index list, subcopy and pill',
    },
    typeWhy:
      'Krona One is wide and solid, which matches a heavy carved object; KoHo is a slightly quirky sans that keeps the index list human.',
    headline: 'Heavy Ideas',
    subcopy: 'A studio for identity, space and objects.',
    cta: 'See the work',
    layout: [
      'Maroon textured hero card on a cream page, with the rock blurred into the cream at the edges',
      'Tiny nav on top',
      'Bold expanded headline across the width',
      'Sculptural rock centered; cobalt pill under it',
      'One supporting section: an index list of projects (year, client, discipline) that previews an image on hover',
    ],
    components: [
      'Cobalt pill',
      'Hover-preview index list',
      'Grain texture',
      'Blurred hero echo background',
    ],
    interactions: [
      'The rock turns very slowly as the page scrolls',
      'Film grain shimmers subtly over the maroon',
      'Index rows show a small image preview on hover or focus',
    ],
    signatureMotion: 'A slow rock rotation on scroll.',
    avoid: 'Busy portfolio grids, logo walls.',
  },
  {
    id: 'form-function',
    name: 'Form // Function',
    summary: 'Robotics company homepage',
    useCase: 'saas-landing',
    purpose:
      'A homepage for a robotics company: a chrome hand reaching toward the viewer in monochrome, a headline split by a double slash and a counter stepping through four capabilities.',
    audience: ['Manufacturing leads', 'Robotics engineers', 'Investors'],
    mood: 'Clinical, sculptural, calm. Monochrome only.',
    imagery:
      'A chrome robotic hand reaching toward the camera, monochrome studio light, soft reflections, black backdrop. No text in the frame; space either side of the hand.',
    imageAlt: 'A chrome robotic hand reaching forward on black',
    spacing:
      'Monochrome hero at 100svh; headline split either side of the hand; tags and counter along the bottom.',
    palette: [
      { role: 'black', hex: '#0e0e0e' },
      { role: 'gray', hex: '#9a9a9a' },
      { role: 'white', hex: '#f2f2f2' },
    ],
    tokens: {
      background: '#0e0e0e',
      foreground: '#f2f2f2',
      primary: '#f2f2f2',
      card: '#1c1c1c',
    },
    display: {
      family: 'Syne',
      axis: 'wght@500;700',
      use: 'the split headline either side of "//"',
    },
    body: {
      family: 'Hind',
      axis: 'wght@400;500',
      use: 'tags, counter and subcopy',
    },
    typeWhy:
      'Syne has an engineered, slightly wide stance that suits a split headline; Hind is a plain sans that keeps technical copy quiet.',
    headline: 'Form // Function',
    subcopy: 'Hands that pick, place and inspect at human speed.',
    cta: 'Meet the hand',
    layout: [
      'Background: the hand blurred into soft gray',
      'Tiny nav on top',
      'Headline split by "//" either side of the hand',
      'Outline pill tags for four capabilities and a counter reading 01/04',
      'One supporting section: one capability at a time, stepped by the counter, with a short clip poster',
    ],
    components: [
      'Outline pill tags',
      'Step counter',
      'Capability panel',
      'Blurred hero echo background',
    ],
    interactions: [
      'Fingers articulate in a short loop',
      'Counter steps 01 to 04 as the page scrolls',
      'Staggered reveal of the two headline halves',
    ],
    signatureMotion: 'A counter that steps on scroll.',
    avoid: 'Blue glow, humanoid robot faces.',
  },
  {
    id: 'airborne',
    name: 'Airborne',
    summary: 'Airy travel brand homepage',
    useCase: 'small-business',
    purpose:
      'A homepage for a travel brand that wants to feel light: a pale sky, a blurred blue bird crossing it, a light headline and one search chip.',
    audience: [
      'Travelers planning a trip',
      'Frequent flyers',
      'People browsing for ideas',
    ],
    mood: 'Light, open, high key.',
    imagery:
      'A motion-blurred blue bird gliding through a pale, almost white sky, airy, high key. No text in the frame; most of the sky empty.',
    imageAlt: 'A blue bird gliding across a pale, almost white sky',
    spacing:
      'Bright hero at 100svh; headline centered upper third; search chip below it; lots of air.',
    palette: [
      { role: 'sky white', hex: '#fafdff' },
      { role: 'haze blue', hex: '#c6dae3' },
      { role: 'flight blue', hex: '#0062d6' },
      { role: 'ink', hex: '#0d2233' },
    ],
    tokens: {
      background: '#fafdff',
      foreground: '#0d2233',
      primary: '#0062d6',
      onPrimary: '#ffffff',
      card: '#ffffff',
    },
    display: {
      family: 'Marcellus',
      axis: '',
      use: 'the light headline',
    },
    body: {
      family: 'Host Grotesk',
      axis: 'wght@400;500',
      use: 'search chip, subcopy and buttons',
    },
    typeWhy:
      'Marcellus gives the headline a calm, classical lift; Host Grotesk is a clean grotesk for a fast, practical search.',
    headline: 'Lighter Travel',
    subcopy: 'Fewer stops, better seats, no surprises at the gate.',
    cta: 'Find a flight',
    layout: [
      'Page background: the sky blurred to haze blue',
      'Tiny nav on top',
      'Light headline centered in the upper third',
      'Search chip: from, to, date and a blue pill',
      'One supporting section: three destinations as tall crops with a fare from',
    ],
    components: [
      'Search chip',
      'Pill CTA',
      'Destination cards',
      'Blurred hero echo background',
    ],
    interactions: [
      'The bird glides across the sky once on load',
      'Clouds parallax gently on scroll',
      'Search chip expands into a full form on focus',
    ],
    signatureMotion: 'One bird glide on load.',
    avoid: 'Dark heavy overlays, plane window clichés.',
  },
  {
    id: 'heatwave',
    name: 'Heatwave',
    summary: 'Music festival event page',
    useCase: 'events',
    purpose:
      'An event page for a summer music festival: a full-bleed heat-haze gradient with film grain, a tall condensed headline, a date chip and a ticket button.',
    audience: ['Festival-goers', 'Artists and agents', 'Local press'],
    mood: 'Hot, loud, nostalgic.',
    imagery:
      'An abstract heat-haze gradient from deep crimson through orange to amber, with soft film grain and gentle wave distortion. No text in the frame.',
    imageAlt:
      'A heat-haze gradient from crimson through orange to amber, with film grain',
    spacing:
      'Full-bleed gradient at 100svh; tall headline spanning most of the height on the left; chips and pill on the right.',
    palette: [
      { role: 'crimson', hex: '#9c0626' },
      { role: 'blaze', hex: '#dd4f02' },
      { role: 'amber', hex: '#f29900' },
      { role: 'cream', hex: '#f2e5dd' },
    ],
    tokens: {
      background: '#9c0626',
      foreground: '#f2e5dd',
      primary: '#f2e5dd',
      card: '#5c0417',
    },
    display: {
      family: 'Anton',
      axis: '',
      use: 'the tall condensed headline in cream',
    },
    body: {
      family: 'Lexend',
      axis: 'wght@400;600',
      use: 'chips, lineup and the ticket pill',
    },
    typeWhy:
      'Anton is tall and tight, so a headline can fill the height of a poster; Lexend is wide and clear for dates and names.',
    headline: 'Heatwave',
    subcopy: 'Three days, two stages, one long summer weekend.',
    cta: 'Get tickets',
    layout: [
      'The gradient itself is the hero and the page background',
      'Tiny nav on top',
      'Tall condensed headline on the left',
      'Date chip and location chip, then a ticket pill',
      'One supporting section: the lineup as large names in cream, ordered by day',
    ],
    components: ['Date chip', 'Ticket pill', 'Lineup list', 'Grain overlay'],
    interactions: [
      'The gradient shifts slowly, like air above hot ground',
      'Grain flickers subtly',
      'Staggered reveal of headline letters',
    ],
    signatureMotion: 'A breathing gradient.',
    avoid: 'Rainbow gradients, crowd stock photos.',
  },
  {
    id: 'quiet-editorial',
    name: 'Quiet Editorial',
    summary: 'Print-style journal homepage',
    useCase: 'portfolio',
    purpose:
      'A homepage for an independent journal that reads like a printed magazine: one muted photograph, a serif headline, an issue number and a short article list.',
    audience: [
      'Readers and subscribers',
      'Writers pitching stories',
      'Advertisers',
    ],
    mood: 'Muted, literate, patient.',
    imagery:
      'A muted teal and brown editorial photograph of a quiet interior or landscape, soft daylight, film grain. No text in the frame; space on the right for the headline.',
    imageAlt: 'A wooden chair by a curtained window in a muted teal room',
    spacing:
      '12-column grid with a 1280px measure; headline across columns 7 to 12; article list in two columns below.',
    palette: [
      { role: 'paper', hex: '#e9eef2' },
      { role: 'slate teal', hex: '#2f3f4c' },
      { role: 'ink', hex: '#080e1c' },
    ],
    tokens: {
      background: '#e9eef2',
      foreground: '#080e1c',
      primary: '#2f3f4c',
      card: '#ffffff',
    },
    display: {
      family: 'Gilda Display',
      axis: '',
      use: 'the serif headline and article titles',
    },
    body: {
      family: 'Wix Madefor Text',
      axis: 'wght@400;500',
      use: 'standfirsts, the issue number and the read pill',
    },
    typeWhy:
      'Gilda Display is a soft high-contrast serif that reads like a printed masthead; Wix Madefor Text is a quiet, open sans for standfirsts and labels.',
    headline: 'The Slow Issue',
    subcopy: 'Issue 14: on patience, repair and the long way round.',
    cta: 'Read the issue',
    layout: [
      'Paper page with the photo blurred into a pale teal wash at the edges',
      'Tiny nav on top',
      'Photo on the left half, serif headline and issue number on the right',
      'Read pill under the standfirst',
      'One supporting section: an article list in two columns, title and one line each',
    ],
    components: [
      'Issue number',
      'Read pill',
      'Article list',
      'Blurred hero echo background',
    ],
    interactions: [
      'Text fades up line by line',
      'The photo zooms in very slowly while in view',
    ],
    signatureMotion: 'A slow photo zoom.',
    avoid: 'Card-heavy blog layouts.',
  },
  {
    id: 'orbital',
    name: 'Orbital',
    summary: 'AI compute platform homepage',
    useCase: 'saas-landing',
    purpose:
      'A homepage for an AI compute platform: a chrome data monolith turning in fog, a headline in the bottom-left and a logo marquee pinned to the bottom edge.',
    audience: ['ML engineers', 'Platform teams', 'Technical founders'],
    mood: 'Quiet power, cold light, restraint.',
    imagery:
      'A slow-rotating chrome monolith of stacked data plates in fog, darkened by about 40%, vignette at the edges. No text in the frame; lower left kept dark.',
    imageAlt: 'A tower of stacked chrome plates in cold fog',
    spacing:
      '100svh hero; headline anchored bottom-left with 6vw padding; marquee strip 64px tall along the bottom.',
    palette: [
      { role: 'void', hex: '#07080b' },
      { role: 'frost', hex: '#e9ecf1' },
      { role: 'signal violet', hex: '#7c8bff' },
    ],
    tokens: {
      background: '#07080b',
      foreground: '#e9ecf1',
      primary: '#e9ecf1',
      card: '#14161c',
      accent: '#7c8bff',
      onAccent: '#07080b',
    },
    display: {
      family: 'Onest',
      axis: 'wght@400;600',
      use: 'the headline in 600 with tight tracking',
    },
    body: {
      family: 'Inter',
      axis: 'wght@400;500',
      use: 'subcopy, buttons and the marquee captions',
    },
    typeWhy:
      'Onest is a compact, confident grotesk for a short headline; Inter keeps the technical small print neutral.',
    headline: 'Compute, Composed',
    subcopy: 'GPUs on demand, scheduled like code.',
    cta: 'Start building',
    layout: [
      'Background: the monolith blurred into deep fog',
      'Tiny nav on top with a ghost Sign in and a pill Start building',
      'Headline bottom-left over the dark corner',
      'Logo marquee of invented customer wordmarks along the bottom edge',
      'One supporting section: a single code sample beside three numbers on cost and speed',
    ],
    components: [
      'Ghost Sign in',
      'Pill CTA',
      'Logo marquee',
      'Code sample panel',
      'Blurred hero echo background',
    ],
    interactions: [
      'Headline rises word by word',
      'Marquee loops every 40 seconds and pauses on hover',
      'The monolith turns slowly on a loop',
    ],
    signatureMotion: 'A slow logo marquee.',
    avoid: 'People stock, more than one primary action.',
  },
  {
    id: 'northbound',
    name: 'Northbound',
    summary: 'Expedition travel brand',
    useCase: 'small-business',
    purpose:
      'A homepage for a premium expedition company: a widescreen photograph of a lone figure on a snow ridge, a serif wordmark that bleeds off the edges behind them and coordinates in the corners.',
    audience: ['Experienced travelers', 'Mountaineers', 'Photographers'],
    mood: 'Cold, vast, quiet.',
    imagery:
      'A lone figure on a snow ridge at blue hour, tiny against the slope, long shadow, 21:9 frame. No text in the frame; the figure off center so a wordmark can pass behind it.',
    imageAlt:
      'A lone walker on a snow slope at blue hour, a long shadow beside them',
    spacing:
      '21:9 hero card; serif wordmark sized past both edges and masked behind the figure; mono meta labels in all four corners.',
    palette: [
      { role: 'snow', hex: '#dde6ec' },
      { role: 'night', hex: '#0e1418' },
      { role: 'flare orange', hex: '#e2672e' },
    ],
    tokens: {
      background: '#0e1418',
      foreground: '#dde6ec',
      primary: '#e2672e',
      onPrimary: '#000000',
      card: '#1a242b',
    },
    display: {
      family: 'Gloock',
      axis: '',
      use: 'the serif wordmark that runs behind the figure',
    },
    body: {
      family: 'Sometype Mono',
      axis: 'wght@400;500',
      use: 'coordinates, meta labels and the CTA',
    },
    typeWhy:
      'Gloock is a sharp, high-contrast serif that holds up huge and masked; Sometype Mono makes the corner coordinates feel like field notes.',
    headline: 'Northbound',
    subcopy: 'Small-group expeditions to places with no road in.',
    cta: 'Plan your route',
    layout: [
      'Background: the ridge blurred to blue-black',
      'Tiny nav on top',
      '21:9 hero card with the serif wordmark bleeding off both edges, masked behind the figure',
      'Coordinates and elevation in mono in the corners',
      'Pill CTA under the card',
      'One supporting section: three expeditions as a list with days, altitude and season',
    ],
    components: [
      'Masked wordmark',
      'Mono meta labels',
      'Pill CTA',
      'Expedition list',
      'Blurred hero echo background',
    ],
    interactions: [
      'Hero scales from 1.05 to 1.0 on load',
      'Photo and wordmark move at different speeds on scroll',
      'Staggered reveal of meta labels',
    ],
    signatureMotion: 'Settle-in scale with parallax.',
    avoid: 'Carousels, drop shadows.',
  },
  {
    id: 'halcyon',
    name: 'Halcyon',
    summary: 'Meditation app landing',
    useCase: 'saas-landing',
    purpose:
      'A landing page for a meditation app: a misty painted valley in a rounded inset container, a floating phone and store buttons.',
    audience: [
      'People new to meditation',
      'Busy professionals',
      'Sleep-trackers',
    ],
    mood: 'Soft, slow, restorative.',
    imagery:
      'A misty painterly valley at dawn, sage greens and warm haze. No text in the frame; mist on the left for the headline.',
    imageAlt:
      'A misty green valley at dawn with a winding river and a few trees',
    spacing:
      'Split hero inside a 32px rounded inset container; copy left, phone floating right; generous 120px vertical padding.',
    palette: [
      { role: 'sage', hex: '#a8b5a0' },
      { role: 'oat', hex: '#f3eee6' },
      { role: 'forest ink', hex: '#2f3a2e' },
    ],
    tokens: {
      background: '#f3eee6',
      foreground: '#2f3a2e',
      primary: '#2f3a2e',
      card: '#ffffff',
    },
    display: {
      family: 'Fraunces',
      axis: 'wght@400;600',
      use: 'the headline, soft and optical-sized',
    },
    body: {
      family: 'Spline Sans',
      axis: 'wght@400;500',
      use: 'eyebrow, subcopy and store buttons',
    },
    typeWhy:
      'Fraunces has a warm, soft serif voice for a calm promise; Spline Sans is a gentle grotesk for small interface copy.',
    headline: 'Breathe Out',
    subcopy: 'Ten-minute sessions for the start and end of the day.',
    cta: 'Download free',
    layout: [
      'Oat page with the valley blurred into sage at the edges',
      'Tiny nav on top',
      'Rounded inset container with the painted valley',
      'Eyebrow pill, headline and subcopy left; phone floating right',
      'App store and Play store buttons as plain monochrome pills',
      'One supporting section: three sessions with length and a short line each',
    ],
    components: [
      'Eyebrow pill',
      'Store buttons',
      'Floating phone',
      'Blurred hero echo background',
    ],
    interactions: [
      'Phone floats gently on a slow loop',
      'A soft gradient behind the phone breathes in and out over 8 seconds',
      'Staggered reveal of eyebrow, headline and buttons',
    ],
    signatureMotion: 'A breathing gradient behind the phone.',
    avoid: 'Neon colors, hard corners.',
  },
  {
    id: 'ledger-black',
    name: 'Ledger Black',
    summary: 'Metal card fintech landing',
    useCase: 'saas-landing',
    purpose:
      'A landing page for a fintech with a metal card: a centered headline, a tilted titanium card on a reflective floor and a row of trust numbers.',
    audience: ['High earners choosing a card', 'Founders', 'Travelers'],
    mood: 'Dark, exacting, premium.',
    imagery:
      'A brushed titanium card tilted on a black reflective floor, a single rim light along its edge. No text or numbers on the card face; space above for the headline.',
    imageAlt:
      'A brushed titanium card tilted on a black reflective floor, a rim light along its edge',
    spacing:
      'Centered layout in a 1000px measure; card below the headline; stats row in four columns under it.',
    palette: [
      { role: 'black', hex: '#000000' },
      { role: 'titanium', hex: '#9a9da3' },
      { role: 'acid lime', hex: '#c6ff3d' },
      { role: 'white', hex: '#ffffff' },
    ],
    tokens: {
      background: '#000000',
      foreground: '#ffffff',
      primary: '#c6ff3d',
      onPrimary: '#000000',
      card: '#151618',
    },
    display: {
      family: 'Red Hat Display',
      axis: 'wght@500;800',
      use: 'the centered headline in 800',
    },
    body: {
      family: 'Inter',
      axis: 'wght@400;500',
      use: 'subcopy and stats with tabular numbers',
    },
    typeWhy:
      'Red Hat Display at extra-bold is geometric and firm for a short promise; Inter has tabular figures for the trust numbers.',
    headline: 'Heavy Metal',
    subcopy: 'A titanium card with no fees abroad and 2% back on everything.',
    cta: 'Apply in minutes',
    layout: [
      'Black page with the card reflection blurred into a faint gray glow',
      'Tiny nav on top',
      'Centered headline and subcopy',
      'Tilted 3D card on a reflective floor',
      'Trust stats row: members, countries, uptime, rating',
      'One supporting section: one benefit at a time beside a close crop of the card edge',
    ],
    components: [
      'Pill CTA',
      'Tilted card',
      'Stats row with tabular numbers',
      'Blurred hero echo background',
    ],
    interactions: [
      'Card tilts toward the cursor, a few degrees at most',
      'Rim light sweeps along the edge every few seconds',
      'Stats count up once',
    ],
    signatureMotion: 'Cursor-driven card tilt.',
    avoid: 'More than one accent, clip-art icons.',
  },
  {
    id: 'groove-archive',
    name: 'Groove Archive',
    summary: 'Indie vinyl label homepage',
    useCase: 'small-business',
    purpose:
      'A homepage for an independent vinyl label: a broken-grid layout, a giant condensed headline with a record sleeve overlapping it, a metadata row and a tracklist.',
    audience: [
      'Record collectors',
      'Fans of the label artists',
      'Shops ordering stock',
    ],
    mood: 'Grainy, warm, a bit rebellious.',
    imagery:
      'A grainy 35mm photograph of a vinyl record sliding half out of a plain sleeve, warm light. No text on the sleeve and none in the frame.',
    imageAlt: 'A vinyl record sliding half out of a plain sleeve in warm light',
    spacing:
      'Broken grid: headline spans the full width, the sleeve photo overlaps it at an angle; metadata row and tracklist below in offset columns.',
    palette: [
      { role: 'paper', hex: '#efe9df' },
      { role: 'oxblood', hex: '#5b1a18' },
      { role: 'black', hex: '#111111' },
    ],
    tokens: {
      background: '#efe9df',
      foreground: '#111111',
      primary: '#5b1a18',
      card: '#ffffff',
    },
    display: {
      family: 'Big Shoulders Display',
      axis: 'wght@700;900',
      use: 'the giant condensed headline',
    },
    body: {
      family: 'Literata',
      axis: 'wght@400;500',
      use: 'metadata, liner notes and the tracklist',
    },
    typeWhy:
      'Big Shoulders Display is tall and condensed like a gig poster; Literata is a warm book face that suits liner notes.',
    headline: 'Side B Forever',
    subcopy: 'New pressing: twelve tracks recorded live to tape.',
    cta: 'Listen',
    layout: [
      'Paper page with the record photo blurred into warm brown at the margins',
      'Tiny nav on top',
      'Giant condensed headline across the width with the sleeve photo overlapping it',
      'Metadata row: catalog number, format, release date',
      'Listen pill',
      'One supporting section: the tracklist with durations and a short liner note',
    ],
    components: [
      'Metadata row',
      'Listen pill',
      'Tracklist',
      'Blurred hero echo background',
    ],
    interactions: [
      'Record spins slowly while hovered or focused',
      'Headline letters stagger in on load',
    ],
    signatureMotion: 'A record that spins on hover.',
    avoid: 'Glassmorphism, generic centered layouts.',
  },
];

export default data;
