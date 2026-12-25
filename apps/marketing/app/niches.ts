/**
 * The pages for the kinds of organization and person vibld is built for
 * (/for/<slug>, D285): churches, nonprofits, PTAs, HOAs, photographers,
 * authors, bands, events and real estate agents (D280, D283, D284), and
 * the celebration and local service designs, a page for each series and
 * one per kind (D296, D305, D262).
 *
 * Each page shows the catalog's designs written for that niche (the niche
 * site series, packages/ai/data/niche-sites.ts) as their own cards, so what
 * a reader sees is what the builder starts from. `templates` names those
 * designs by id, and `gallery` the template subcategory they are listed
 * under; the test beside this file fails if either stops existing.
 *
 * What a page says is held to what the product does: forms collect to the
 * builder's Forms inbox on a site published with vibld (D281), payments and
 * bookings link out to the tool the owner already uses, and listings come
 * from the agent or their IDX vendor, never from vibld (D284).
 */

export interface Niche {
  slug: string;
  /** Which list on /for it sits in. */
  kind: 'organization' | 'celebration' | 'service';
  /** Short, for chips, breadcrumbs and navigation. */
  label: string;
  title: string;
  description: string;
  lead: string;
  /** Designs in the catalog written for this niche, by id. */
  templates: string[];
  /** The template subcategory those designs are listed under. */
  gallery: string;
  /**
   * The design the page's own start button opens the builder with, by id
   * (D318): its brief goes in the composer, as "Start from this template"
   * does. One of `templates`.
   */
  start?: string;
  /** Other subcategories worth a look from this page. */
  also?: { label: string; href: string }[];
  /** What somebody might ask for, as they might write it. */
  asks: string[];
  /** What comes back, specific to this niche. */
  produces: string[];
  /** What to know before starting, stated plainly. */
  limits: string[];
  /**
   * A free guide for this kind of organizer, read in the builder with a
   * free account (D326): its path on the app's origin and what it covers.
   */
  guide?: { title: string; summary: string; path: string };
}

/** Said on every page: how a form on a published site reaches its owner. */
export const FORMS_LINE =
  'Forms on a site you publish with vibld send their responses to the Forms tab in the builder, with an email when one arrives. A preview keeps nothing, so testing a form there leaves the inbox empty.';

export const NICHES: Niche[] = [
  {
    slug: 'sign-up-sheets',
    kind: 'organization',
    label: 'Sign-up sheets',
    title: 'A sign-up sheet for your volunteers',
    description:
      'A volunteer sign-up sheet from one sentence: shifts that hold a set number of people and close when full, a bring list, and every response in your inbox, built by vibld.',
    lead: 'Shifts that fill and close on their own, a list of things to bring, and every name in one inbox. Share one link instead of keeping a spreadsheet.',
    templates: ['linden-creek-cleanup', 'maple-street-pta'],
    gallery: '/templates/websites/community',
    start: 'linden-creek-cleanup',
    asks: [
      'A sign-up sheet for our park cleanup on April 18 with three two-hour shifts of 12 people each.',
      'A potluck sign-up where people claim a main, a side, a dessert or drinks, with a few of each.',
      'A volunteer page for our food drive with shifts, a bring list and a note on where to park.',
      'A snack sign-up for the soccer team, one family per Saturday, that shows which weeks are taken.',
    ],
    produces: [
      'One page with the event facts, a row per shift with the places left, and the form right under it.',
      'Places that close themselves: each shift holds the number you set, and a full one is grayed out for the next person.',
      'A thank-you page that names the shift they picked, with a calendar file to add it.',
    ],
    limits: [
      'Places are counted and enforced on a site you publish with vibld, so two people cannot take the last spot.',
      'vibld emails you when someone signs up. It does not send reminders to your volunteers.',
      'Need to change the shifts later? Ask in the builder and publish again.',
      FORMS_LINE,
    ],
    guide: {
      title: 'The volunteer sign-up sheet playbook',
      summary:
        'How to plan shifts, write a sheet people fill in, share it and get everyone to show up. Free with a vibld account.',
      path: '/playbook/sign-up-sheets',
    },
  },
  {
    slug: 'churches',
    kind: 'organization',
    label: 'Churches',
    title: 'A website for your church',
    description:
      'A church website from one sentence: service times, a plan-your-visit page, sermons, groups and giving, built by vibld as a plain React project.',
    lead: 'Service times on the first screen, a page for first-time visitors, sermons and what is on this week.',
    templates: ['harbor-light-church'],
    gallery: '/templates/websites/community',
    asks: [
      'A site for our church with Sunday service times, a plan-your-visit page and the sermon archive.',
      'A church site with small groups, this week’s events and a way to tell us you are visiting.',
      'A parish site in English and Spanish with Mass times, a map and the bulletin.',
    ],
    produces: [
      'Pages for what you named: services, visiting, groups, events and sermons, with copy written for your church.',
      'A plan-your-visit form and a group sign-up, so a visitor can say they are coming before Sunday.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Giving opens the giving page you already use (Tithely, Zeffy, Givebutter, Pushpay or your bank). vibld does not take payments.',
      'Sermon audio and video play from where you host them, such as YouTube or a podcast host.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'nonprofits',
    kind: 'organization',
    label: 'Nonprofits',
    title: 'A website for your nonprofit',
    description:
      'A nonprofit website from one sentence: your mission, programs, a volunteer sign-up with shifts that fill, and a donate button, built by vibld.',
    lead: 'What you do, who it helps, how to volunteer, and a donate button that is never more than a scroll away.',
    templates: ['riverbend-food-collective'],
    gallery: '/templates/websites/community',
    asks: [
      'A site for our food bank with pantry hours, volunteer shifts and a donate button.',
      'A nonprofit site with our programs, impact numbers, partners and an annual report.',
      'A volunteer sign-up where each Saturday shift takes 12 people and closes when it is full.',
    ],
    produces: [
      'Pages for your mission, programs, impact and partners, with the numbers you give it.',
      'A volunteer sign-up sheet whose shifts each hold a set number of places and show how many are left.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Donations open your donation page (Zeffy, Givebutter, Donorbox or similar). vibld does not take payments.',
      'Put the real hours, numbers and partner names in the request. Anything you leave out, it has to invent.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'schools',
    kind: 'organization',
    label: 'PTAs and schools',
    title: 'A website for your PTA',
    description:
      'A PTA or school group website from one sentence: the month’s events, sign-up sheets that fill, meeting notes and a join page, in two languages if you need them.',
    lead: 'This month’s events, the sign-up sheets, how to join, and the same page in Spanish for the families who read it.',
    templates: ['maple-street-pta'],
    gallery: '/templates/websites/community',
    asks: [
      'A PTA site with this month’s events, volunteer sign-ups and meeting minutes.',
      'A sign-up sheet for the teacher appreciation lunch: 6 main dishes, 8 sides, 10 desserts.',
      'Our PTA site in English and Spanish, with a join page and the fundraiser.',
    ],
    produces: [
      'An events calendar, a page per sign-up sheet and a join page, with copy written for your school.',
      'Sign-up sheets whose choices each hold a set number of places, so two parents cannot take the last one.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Dues and fundraiser gifts open your payment page (your bank, Zeffy, MemberHub or Givebutter). vibld does not take payments.',
      'Leave children’s names and photos out of the request. A published site is public.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'hoas',
    kind: 'organization',
    label: 'HOAs',
    title: 'A website for your HOA',
    description:
      'A homeowners association website from one sentence: notices, meeting minutes, documents, an architectural request form and how to pay dues.',
    lead: 'The latest notices, the documents residents keep asking for, and the forms the board would rather not receive by text.',
    templates: ['cedar-hollow-hoa'],
    gallery: '/templates/websites/community',
    asks: [
      'An HOA site with notices, meeting minutes, the bylaws and how to pay dues.',
      'A neighborhood association site with an architectural request form and a maintenance report.',
      'A condo association site with the pool rules, board members and the next meeting.',
    ],
    produces: [
      'Notices, a documents page and meeting minutes, with the board and contacts you name.',
      'An architectural request form and a maintenance report, each its own inbox in the builder.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Dues open your management company’s resident portal. vibld does not take payments.',
      'Documents are files you upload. The site does not sign residents in.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'photographers',
    kind: 'organization',
    label: 'Photographers',
    title: 'A website for a photographer',
    description:
      'A photography website from one sentence: big galleries, packages, an inquiry form that asks for the date, and a link to your client galleries.',
    lead: 'The pictures first, then what you offer, what it costs, and a way to check a date.',
    templates: ['ines-marlowe-photography'],
    gallery: '/templates/websites/portfolio',
    asks: [
      'A wedding photography site with galleries, packages and an inquiry form that asks for the date and venue.',
      'A portrait photographer site with three sessions and prices, and an about page.',
      'A photography portfolio with a gallery per series and nothing else.',
    ],
    produces: [
      'Galleries laid out for your photographs, with packages and prices where you give them.',
      'An inquiry form that asks for the date, the venue and how they found you.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Client proofing and delivery stay with your gallery service (Pixieset, Pic-Time or ShootProof), linked as a client login.',
      'Upload your own photographs. Stock photos stand in only until you do.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'authors',
    kind: 'organization',
    label: 'Authors',
    title: 'A website for an author',
    description:
      'An author website from one sentence: the new book, the backlist, events, a newsletter sign-up and links to buy from an independent bookshop first.',
    lead: 'The new book up front, where to buy it, the books before it, and where you will be reading next.',
    templates: ['theo-achterberg-author'],
    gallery: '/templates/websites/portfolio',
    asks: [
      'An author site for my debut novel with a pre-order button, an excerpt and a newsletter sign-up.',
      'A site for my books, with a page per title, events and a press kit.',
      'A simple author page with my bio, my books and my agent’s contact.',
    ],
    produces: [
      'A page per book with its cover, copy and retailer links, and an events list.',
      'A newsletter sign-up and a contact form that send to your inbox in the builder.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Buying opens the retailers you list. vibld does not sell books.',
      'A newsletter sign-up collects addresses. Sending the newsletter is up to the tool you use for it.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'bands',
    kind: 'organization',
    label: 'Bands',
    title: 'A website for your band',
    description:
      'A band website from one sentence: tour dates with ticket links, releases with streaming links, a mailing list and a booking form.',
    lead: 'The next show, the latest record, where to listen, and how to book you.',
    templates: ['glasshouse-avenue'],
    gallery: '/templates/websites/music',
    asks: [
      'A site for my band with tour dates, ticket links and our new record.',
      'A musician site with releases, a mailing list and a booking form for venues.',
      'An EPK page with our bio, photos, a video and press quotes.',
    ],
    produces: [
      'A tour page, a page per release with streaming links, and a press kit.',
      'A mailing list sign-up and a booking form, each its own inbox in the builder.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Tickets open each show’s ticket page, and merch your store (Bandcamp or Shopify). vibld does not take payments.',
      'Music plays from Spotify, Apple Music, Bandcamp or YouTube, embedded or linked.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'events',
    kind: 'organization',
    label: 'Events',
    title: 'A website for your event',
    description:
      'An event website from one sentence: the schedule, speakers, venue, ticket tiers, sponsors and a volunteer sign-up with shifts that fill.',
    lead: 'When, where, who is speaking, how to get a ticket, and how to help.',
    templates: ['commons-day'],
    gallery: '/templates/websites/events',
    also: [{ label: 'Celebrations', href: '/templates/websites/celebrations' }],
    asks: [
      'A site for our one-day community conference with four tracks, speakers and tickets.',
      'An event site with the schedule, venue map, sponsors and a volunteer sign-up.',
      'A festival site with the lineup by day and a sponsor inquiry form.',
    ],
    produces: [
      'A schedule by track or day, speaker pages, the venue and a sponsors section.',
      'A volunteer sign-up whose shifts each hold a set number of places, and a sponsor inquiry form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Tickets open your ticketing page (Luma, Ticket Tailor or Eventbrite). vibld does not sell tickets.',
      'For a party, shower, reunion or memorial, the Celebrations templates are written for that, with an RSVP and a registry section.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'real-estate',
    kind: 'organization',
    label: 'Real estate agents',
    title: 'A website for a real estate agent',
    description:
      'A single-listing site or an agent site from one sentence: photos, details, showings and open house sign-in, or your team, neighborhoods and a home value request.',
    lead: 'One page for one house, or a site for you and your team. Listings are what you enter or your IDX vendor’s search.',
    templates: ['larkspur-lane-listing', 'fieldstone-home-group'],
    gallery: '/templates/websites/real-estate',
    asks: [
      'A site for 14 Larkspur Lane with photos, the floor plan, a showing request and open house sign-in.',
      'A site for our real estate team with our neighborhoods, sold homes and a home value request.',
      'An agent site that opens our IDX search from a Search homes button.',
    ],
    produces: [
      'A listing page with photos, details and a floor plan, or an agent site with neighborhoods and results.',
      'A showing request, an open house sign-in and a home value form, each its own inbox in the builder.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'vibld does not fetch MLS listings. A listing site shows what you enter; an agent site opens the IDX search you already have, framed where your vendor allows it.',
      'Disclosures and documents are files you upload.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'celebrations',
    kind: 'celebration',
    label: 'Celebrations',
    title: 'A website for a celebration',
    description:
      'A site for a shower, reunion, milestone birthday, anniversary, quinceañera, bat mitzvah, graduation party or memorial: the details, an RSVP, and registry or gift links.',
    lead: 'When and where, the day’s schedule, an RSVP, and the registry or gift fund, on one page guests can find again.',
    templates: [
      'little-fig-baby-shower',
      'garden-party-bridal-shower',
      'remembering-ruth-alvarez',
      'okafor-family-reunion',
      'westfield-class-of-2017',
      'jo-turns-forty',
      'ellen-and-walt-golden-anniversary',
      'valentina-quince',
      'noa-bat-mitzvah',
      'marcus-graduation-party',
    ],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A baby shower site with the date, an RSVP, our Babylist registry and a video link for family far away.',
      'A memorial page for my grandmother with the service details, a livestream link and a place to share memories.',
      'A quinceañera site in English and Spanish with the Mass, the reception and an RSVP.',
    ],
    produces: [
      'The details, a schedule and directions, written for your event, in two languages if you ask.',
      'An RSVP that sends to your inbox in the builder, with a place cap per choice where you need one.',
      'Registry links to the stores you use, and gift fund buttons for Venmo or PayPal and a Zelle copy button.',
    ],
    limits: [
      'Gifts are bought at the store or sent through the payment app. vibld does not take payments.',
      'Some registry links may earn vibld a commission, and the page says so where they do.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'local-services',
    kind: 'service',
    label: 'Local services',
    title: 'A website for a local service business',
    description:
      'A site for a studio, practice, contractor, cleaner, repair shop, food truck, med spa or cafe: services, prices, hours and a way to book, quote or order.',
    lead: 'What you do, what it costs, when you are open, and the one button that matters: book, call, quote or order.',
    templates: [
      'tempo-cycle-studio',
      'brightwater-dental',
      'northpoint-heating-air',
      'fresh-start-cleaning',
      'ironclad-auto-repair',
      'la-gordita-food-truck',
      'lumen-med-spa',
      'sparrow-corner-cafe',
    ],
    gallery: '/templates/websites/services',
    asks: [
      'A site for my HVAC company with services, service areas, a 24/7 call button and a quote form.',
      'A dental practice site with services, insurance we take, and a Book a visit button to our scheduler.',
      'A food truck site with this week’s stops, the menu and catering requests.',
    ],
    produces: [
      'Pages for your services, prices, hours and area, with copy written for your business.',
      'A quote, call-back or catering form that sends to your inbox in the builder.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Booking and ordering open the tool you already use (Mindbody, NexHealth, Square Online, Toast or similar). vibld does not take bookings or payments.',
      'Health and med spa sites collect no health information: intake and consent stay on your own secure forms.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'baby-showers',
    kind: 'celebration',
    label: 'Baby showers',
    title: 'A website for a baby shower',
    description:
      'A baby shower site from one sentence: the date and place, an RSVP, the registry and a diaper fund, and a video link for family far away.',
    lead: 'When and where, an RSVP, the registry, and a link for the people who cannot be there.',
    templates: ['little-fig-baby-shower'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A baby shower site with the date, an RSVP, our Babylist registry and a Zoom link for family abroad.',
      'A sprinkle for our second baby with a diaper fund and nothing else.',
    ],
    produces: [
      'The details, directions and an RSVP, written for your shower.',
      'Registry links to the stores you use, and gift fund buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'vibld does not take payments: gifts are bought at the store or sent through the payment app.',
      'Some registry links may earn vibld a commission, and the page says so where they do.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'bridal-showers',
    kind: 'celebration',
    label: 'Bridal showers',
    title: 'A website for a bridal shower',
    description:
      'A bridal shower site from one sentence: the day, the RSVP, the registry and a place for guests to send a favorite recipe.',
    lead: 'The day, the reply card, the registry, and a recipe box guests fill in.',
    templates: ['garden-party-bridal-shower'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A garden party bridal shower site with an RSVP by April 1, the schedule and our registries.',
      'A bridal shower page where guests send a recipe for the bride.',
    ],
    produces: [
      'The schedule, directions and an RSVP, written for your shower.',
      'A recipe form, and registry links to the stores you use.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'vibld does not take payments: gifts are bought at the store or sent through the payment app.',
      'Some registry links may earn vibld a commission, and the page says so where they do.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'memorials',
    kind: 'celebration',
    label: 'Memorials',
    title: 'A memorial website',
    description:
      'A memorial site from one sentence: the life, the service details, a livestream link, and a place for people to share a memory.',
    lead: 'Their story, the service, a livestream for those far away, and memories from the people who knew them.',
    templates: ['remembering-ruth-alvarez'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A memorial page for my grandmother with her story, the service details and a livestream link.',
      'A memorial site where friends can share a memory and see where to give in her name.',
    ],
    produces: [
      'Their story, the service details and directions, written with the care you ask for.',
      'A form to say you are attending and a form to share a memory, each its own inbox.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Donations in their name open the charity’s own donation page. vibld does not take payments.',
      'A published site is public. Leave out anything the family would rather keep private.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'family-reunions',
    kind: 'celebration',
    label: 'Family reunions',
    title: 'A website for a family reunion',
    description:
      'A family reunion site from one sentence: the weekend’s schedule, the hotel block, an RSVP for each household and how to pay dues.',
    lead: 'The weekend at a glance, where to stay, one RSVP per household, and the dues.',
    templates: ['okafor-family-reunion'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A three-day family reunion site with the schedule, the hotel block code and an RSVP per household.',
      'A reunion page with the family tree, the T-shirt order and how to pay dues.',
    ],
    produces: [
      'A schedule by day, the hotel and directions, written for your family.',
      'An RSVP per household, and dues as payment app buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Gift fund buttons open Venmo or PayPal, and a Zelle button copies the address or number. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'class-reunions',
    kind: 'celebration',
    label: 'Class reunions',
    title: 'A website for a class reunion',
    description:
      'A class reunion site from one sentence: the night, tickets, photos then and now, and a form for classmates to send their news.',
    lead: 'The night, the tickets, and a way to find the classmates nobody has heard from.',
    templates: ['westfield-class-of-2017'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A ten-year class reunion site with tickets, the venue and classmate updates.',
      'A reunion page with old photos and a form to tell us where a classmate is now.',
    ],
    produces: [
      'The details, the venue and a photo gallery, written for your class.',
      'A classmate update form and a tip form for finding lost classmates.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Tickets open your ticketing page (Eventbrite, Ticket Tailor or a payment app). vibld does not sell tickets.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'birthday-parties',
    kind: 'celebration',
    label: 'Birthday parties',
    title: 'A website for a milestone birthday',
    description:
      'A milestone birthday site from one sentence: the party, an RSVP, song requests and a gift fund for a cause they choose.',
    lead: 'The party, the RSVP, the playlist, and where the gifts go.',
    templates: ['jo-turns-forty'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A fortieth birthday party site with an RSVP and song requests.',
      'A surprise sixtieth page with the plan, the venue and a group gift fund.',
    ],
    produces: [
      'The details, the venue and an RSVP, written for the birthday.',
      'A song request form and gift fund buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Gift fund buttons open Venmo or PayPal, and a Zelle button copies the address or number. A charity gift opens the charity’s own page. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'anniversaries',
    kind: 'celebration',
    label: 'Anniversaries',
    title: 'A website for an anniversary party',
    description:
      'An anniversary party site from one sentence: the couple’s story, the day, an RSVP and a place for guests to write them a letter.',
    lead: 'Their story, the party, the reply card, and letters from the people who were there.',
    templates: ['ellen-and-walt-golden-anniversary'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A fiftieth anniversary party site for my parents with their story and an RSVP.',
      'An anniversary page where guests send a letter to the couple.',
    ],
    produces: [
      'Their story, the day’s schedule and directions, written for the couple.',
      'An RSVP and a letter form, each its own inbox.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'A published site is public. Leave out anything the family would rather keep private.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'quinceaneras',
    kind: 'celebration',
    label: 'Quinceañeras',
    title: 'A website for a quinceañera',
    description:
      'A quinceañera site from one sentence, in English and Spanish: the Mass, the reception, the court, an RSVP and the gift list.',
    lead: 'The Mass, the party, the court, and an RSVP, in both languages.',
    templates: ['valentina-quince'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A quinceañera site in English and Spanish with the Mass, the reception and an RSVP.',
      'A quince page with the court, the padrinos and directions to the church and the hall.',
    ],
    produces: [
      'The details, the court and directions, in English and Spanish.',
      'An RSVP, registry links and gift fund buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'vibld does not take payments: gifts are bought at the store or sent through the payment app.',
      'Some registry links may earn vibld a commission, and the page says so where they do.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'bar-and-bat-mitzvahs',
    kind: 'celebration',
    label: 'Bar and bat mitzvahs',
    title: 'A website for a bar or bat mitzvah',
    description:
      'A bar or bat mitzvah site from one sentence: the service, the party, the hotel block, an RSVP and the mitzvah project.',
    lead: 'The service, the celebration, where to stay, and the mitzvah project guests can give to.',
    templates: ['noa-bat-mitzvah'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A bat mitzvah site with the service, the party, the hotel block and an RSVP.',
      'A bar mitzvah page with his mitzvah project and the synagogue’s livestream.',
    ],
    produces: [
      'The schedule, the hotel and directions, written for your family.',
      'An RSVP, and tzedakah and gift fund buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Tzedakah opens the charity’s own donation page. Gift fund buttons open Venmo or PayPal, and a Zelle button copies the address or number. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'graduation-parties',
    kind: 'celebration',
    label: 'Graduation parties',
    title: 'A website for a graduation party',
    description:
      'A graduation party site from one sentence: the open house, an RSVP with arrival windows that fill, and a gift fund for college.',
    lead: 'The open house, when to come, and a gift for what comes next.',
    templates: ['marcus-graduation-party'],
    gallery: '/templates/websites/celebrations',
    asks: [
      'A graduation party site with an RSVP where each arrival window takes 30 guests.',
      'A grad open house page with the ceremony livestream and a college fund.',
    ],
    produces: [
      'The details and directions, written for the graduate.',
      'An RSVP whose arrival windows each hold a set number of places, and gift fund buttons.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Gift fund buttons open Venmo or PayPal, and a Zelle button copies the address or number. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'fitness-studios',
    kind: 'service',
    label: 'Fitness studios',
    title: 'A website for a fitness studio',
    description:
      'A fitness studio site from one sentence: classes, the timetable, coaches, pricing and the intro offer, with booking in the app you use.',
    lead: 'The classes, the timetable, the coaches, and the intro offer.',
    templates: ['tempo-cycle-studio'],
    gallery: '/templates/websites/services',
    asks: [
      'A cycling studio site with the class timetable, coaches, pricing and an intro offer.',
      'A yoga studio site with classes by level and a Book button to our booking app.',
    ],
    produces: [
      'Pages for classes, coaches and pricing, and a timetable from your content.',
      'A corporate wellness inquiry form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Booking opens your booking app (Mindbody, Momence, Glofox or Mariana Tek). vibld does not take bookings or payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'dentists',
    kind: 'service',
    label: 'Dentists',
    title: 'A website for a dental practice',
    description:
      'A dental practice site from one sentence: services, the team, insurance you take and a Book a visit button to your scheduler.',
    lead: 'Services, the team, insurance, and booking that opens your scheduler.',
    templates: ['brightwater-dental'],
    gallery: '/templates/websites/services',
    asks: [
      'A family dental practice site with services, the team, insurance we take and online booking.',
      'A dental site with new patient information and a call-back request.',
    ],
    produces: [
      'Pages for services, the team and insurance, written for your practice.',
      'A call-back request that asks for no health information.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Booking opens your scheduler (NexHealth, Zocdoc, LocalMed or your practice software). vibld does not take bookings.',
      'The site collects no health information: new patient forms stay on your practice’s secure forms link.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'hvac',
    kind: 'service',
    label: 'HVAC',
    title: 'A website for an HVAC company',
    description:
      'An HVAC site from one sentence: services, service areas, a 24/7 call button, financing and a quote form.',
    lead: 'A call button that is always in reach, then services, areas and a quote.',
    templates: ['northpoint-heating-air'],
    gallery: '/templates/websites/services',
    asks: [
      'A heating and air site with services, service areas, a 24/7 call button and a quote form.',
      'An HVAC site with maintenance plans, financing and reviews.',
    ],
    produces: [
      'Pages for services, areas and maintenance plans, written for your company.',
      'A quote request form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Financing opens your lender’s application page. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'cleaning-services',
    kind: 'service',
    label: 'Cleaning services',
    title: 'A website for a cleaning service',
    description:
      'A cleaning service site from one sentence: what you clean, prices by home size, service areas and a booking request.',
    lead: 'What you clean, what it costs, and a request in a minute.',
    templates: ['fresh-start-cleaning'],
    gallery: '/templates/websites/services',
    asks: [
      'A house cleaning site with prices by bedrooms, service areas and a booking request.',
      'A move-out cleaning site with a checklist and a quote form.',
    ],
    produces: [
      'Pages for services, prices and areas, written for your business.',
      'A booking request form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'A booking request is a request: you confirm the time yourself. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'auto-repair',
    kind: 'service',
    label: 'Auto repair',
    title: 'A website for an auto repair shop',
    description:
      'An auto repair site from one sentence: services, prices, hours, a service request and fleet accounts.',
    lead: 'Services, honest prices, hours, and a request for the next open slot.',
    templates: ['ironclad-auto-repair'],
    gallery: '/templates/websites/services',
    asks: [
      'An auto repair shop site with services, hours and a service request form.',
      'A repair shop site with fleet accounts and reviews.',
    ],
    produces: [
      'Pages for services, prices and hours, written for your shop.',
      'A service request and a fleet inquiry form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'A service request is a request: you confirm the time yourself. vibld does not take payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'food-trucks',
    kind: 'service',
    label: 'Food trucks',
    title: 'A website for a food truck',
    description:
      'A food truck site from one sentence: today’s stop, the week’s schedule, the menu, order ahead and catering requests.',
    lead: 'Where you are today, the menu, and catering.',
    templates: ['la-gordita-food-truck'],
    gallery: '/templates/websites/services',
    asks: [
      'A food truck site with this week’s stops, the menu and catering requests.',
      'A taco truck page with today’s location first and an Order ahead button.',
    ],
    produces: [
      'A schedule of stops, the menu and catering, written for your truck.',
      'A catering request form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Order ahead opens your online ordering page (Square Online, Toast or similar). vibld does not take orders or payments.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'med-spas',
    kind: 'service',
    label: 'Med spas',
    title: 'A website for a med spa',
    description:
      'A med spa site from one sentence: treatments, the providers, prices and a Book a consultation button to your booking tool.',
    lead: 'Treatments, providers, prices, and a consultation.',
    templates: ['lumen-med-spa'],
    gallery: '/templates/websites/services',
    asks: [
      'A med spa site with treatments, providers, prices and online booking.',
      'An aesthetics clinic site with a consultation call-back.',
    ],
    produces: [
      'Pages for treatments, providers and prices, written for your spa.',
      'A consultation call-back request that asks for no health information.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Booking opens your booking tool (Vagaro, Boulevard, Zenoti or similar). vibld does not take bookings.',
      'The site collects no health information: medical history and consent stay on your secure intake link.',
      FORMS_LINE,
    ],
  },
  {
    slug: 'cafes',
    kind: 'service',
    label: 'Cafes',
    title: 'A website for a cafe',
    description:
      'A cafe and bakery site from one sentence: the menu, hours, order ahead for pickup and custom cake orders.',
    lead: 'The menu, the hours, order ahead, and cakes to order.',
    templates: ['sparrow-corner-cafe'],
    gallery: '/templates/websites/services',
    asks: [
      'A cafe site with the menu, hours and an Order ahead button for pickup.',
      'A bakery site with custom cake orders and the week’s specials.',
    ],
    produces: [
      'Pages for the menu, hours and directions, written for your cafe.',
      'A custom cake order form.',
      'A conventional React and TypeScript project on Vite you can export, open as a pull request or publish.',
    ],
    limits: [
      'Order ahead opens your pickup ordering page (Square Online, Toast or similar). vibld does not take orders or payments.',
      FORMS_LINE,
    ],
  },
];

export function nicheFor(slug: string): Niche | undefined {
  return NICHES.find((niche) => niche.slug === slug);
}
