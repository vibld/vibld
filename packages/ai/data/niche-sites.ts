// The niche site series (docs/decisions.md, D283 to D285, D291, D293,
// D296, D303, D305), written by vibld with invented names. Read by
// src/niche-sites.ts, which turns each entry into a catalog design.
// The list page index beside it, niche-sites-index.ts, follows this order.

export default [
  // Community organizations (D280, D283)
  {
    id: 'harbor-light-church',
    name: 'Harbor Light Church',
    summary: 'Neighborhood church site with sermons and giving',
    category: 'community',
    useCase: 'small-business',
    purpose:
      'a site for a neighborhood church of about two hundred people that tells a first-time visitor exactly what Sunday is like, keeps every sermon a click away, and makes giving and joining a group easy.',
    audience: [
      'First-time visitors deciding whether to come on Sunday',
      'Members looking for last week’s sermon or this week’s events',
      'Volunteers and group leaders',
    ],
    mood: 'Warm, unhurried and grounded, like a well-kept parish hall in afternoon light: limestone, wood and terracotta, with generous margins and nothing shouting.',
    imagery:
      'The building and the people in it at ease: the doors open on a Sunday, a coffee table after the service, hands on a hymnal. Framed in an arched window shape echoing the sanctuary.',
    spacing:
      'Generous: 96 to 128px between sections, a 68ch reading measure for sermon notes.',
    palette: [
      { role: 'limestone', hex: '#f4efe6' },
      { role: 'pew ink', hex: '#24302b' },
      { role: 'terracotta', hex: '#a4432a' },
      { role: 'sage', hex: '#dfe6d9' },
    ],
    tokens: {
      background: '#f4efe6',
      foreground: '#24302b',
      primary: '#a4432a',
      accent: '#dfe6d9',
    },
    corners: [6, 14, 999],
    display: {
      family: 'Young Serif',
      axis: '',
      use: 'headlines, sermon titles and service times',
    },
    body: {
      family: 'Sofia Sans',
      axis: 'wght@400;600',
      use: 'body copy, schedules and forms',
    },
    typeWhy:
      'Young Serif has the round, friendly weight of a printed bulletin without feeling antique; Sofia Sans keeps times and addresses crisp at small sizes.',
    headline: 'Come as you are. You are welcome.',
    subcopy:
      'Sundays at 9:00 and 11:00 on Alder Street. Coffee is on, kids have their own space, and nobody will put you on the spot.',
    cta: 'Plan your visit',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'service times band, hero, what to expect, latest sermon, this week, groups, giving',
      },
      {
        path: '/visit',
        title: 'Plan your visit',
        sections:
          'what happens on a Sunday in order, parking, kids, accessibility, a plan-a-visit form',
      },
      {
        path: '/sermons',
        title: 'Sermons',
        sections: 'series filter, newest first, with audio and notes',
      },
      {
        path: '/events',
        title: 'Events',
        sections: 'upcoming by month, each with its page',
      },
      {
        path: '/groups',
        title: 'Groups',
        sections: 'small groups by day and neighborhood, with an interest form',
      },
      {
        path: '/give',
        title: 'Give',
        sections:
          'why and how the church uses gifts, the giving tool framed or linked, other ways to give',
      },
      {
        path: '/about',
        title: 'About',
        sections: 'beliefs in plain words, staff, history',
      },
    ],
    layout: [
      'Top bar: wordmark, Sermons, Events, Groups, Give, and a Plan your visit pill',
      'Thin service times band above the hero with this Sunday’s times and address',
      'Split hero: serif headline and subcopy left, a photo in an arched window frame right',
      'What to expect: three numbered steps (arrive, the service, after) with plain answers',
      'Latest sermon card: series, title, speaker, date, scripture and a play button',
      'This week list: the next four events with day, time and place',
      'Groups grid: four cards by day of week',
      'Giving band: one sentence, a Give button and the other ways to give',
      'Footer with address, map link, service times and staff email',
    ],
    collections: [
      {
        file: 'sermons',
        record:
          'a sermon: title, series, speaker, date, scripture, audio URL, video URL, notes in Markdown',
        page: '/sermons/<slug>',
      },
      {
        file: 'events',
        record:
          'an event: title, start, end, place, summary, details, sign-up form name if any',
        page: '/events/<slug>',
      },
      {
        file: 'groups',
        record:
          'a group: name, day, time, neighborhood, leader first name, what it is',
      },
    ],
    forms: [
      {
        name: 'plan-a-visit',
        purpose: 'A visitor says they are coming so someone can meet them.',
        fields:
          'name, email, which Sunday (date), which service (9:00 or 11:00), number of adults, ages of kids, anything we should know',
      },
      {
        name: 'group-interest',
        purpose: 'Someone asks to join a group.',
        fields: 'name, email, group (select from groups), message',
      },
    ],
    outbound: [
      'Giving: the church’s giving page (Tithely, Zeffy, Givebutter, Pushpay or its bank), framed on /give when the tool allows framing, otherwise a Give button that opens it.',
      'Sermon audio and video: the podcast host or YouTube link on each sermon.',
    ],
    components: [
      'Arched photo frame (CSS mask) used on the hero and the visit page',
      'Sermon player: native audio element with a styled play button, speed and a notes toggle',
      'Series filter as chips on /sermons',
      'Event row with a date block (weekday, day number, month)',
    ],
    interactions: [
      'Sermon filter updates the list without a page load and keeps the series in the address',
      'The service times band notes "Today" on Sundays',
    ],
    signatureMotion:
      'the arched photo frame’s light shifts slowly from warm to bright as the hero scrolls, as morning light moves across a window.',
    avoid:
      'Stained-glass clip art, dove or cross icons as decoration, a slideshow hero, a wall of staff headshots on the home page, and church jargon a visitor would not know.',
  },
  {
    id: 'riverbend-food-collective',
    name: 'Riverbend Food Collective',
    summary:
      'Food bank nonprofit site with impact numbers and volunteer shifts',
    category: 'community',
    useCase: 'small-business',
    purpose:
      'a site for a volunteer-run food bank that shows what each dollar and each shift does, fills its volunteer shifts, and sends donors to its giving page in two clicks.',
    audience: [
      'Neighbors who want to give money, food or time',
      'Families looking for food this week',
      'Local businesses considering a food drive or sponsorship',
    ],
    mood: 'Bold, civic and hopeful, like a community poster on a market wall: big numbers, short sentences, color with purpose.',
    imagery:
      'Real work in progress: crates of produce, volunteers sorting, a pickup line on a bright morning. Cropped tight and set in thick color blocks.',
    spacing:
      'Punchy: 72 to 96px between sections, oversized numerals with tight leading.',
    palette: [
      { role: 'paper', hex: '#fbfaf5' },
      { role: 'river ink', hex: '#10221b' },
      { role: 'tomato', hex: '#c8371c' },
      { role: 'leaf', hex: '#c7e36b' },
    ],
    tokens: {
      background: '#fbfaf5',
      foreground: '#10221b',
      primary: '#c8371c',
      accent: '#c7e36b',
    },
    corners: [4, 8, 20],
    display: {
      family: 'Anek Latin',
      axis: 'wght@500;800',
      use: 'headlines and impact numbers',
    },
    body: {
      family: 'Radio Canada',
      axis: 'wght@400;600',
      use: 'body, shift lists and forms',
    },
    typeWhy:
      'Anek Latin in its heaviest weight makes numbers read like a headline; Radio Canada, drawn for a public broadcaster, reads plainly at any size.',
    headline: 'No one in Riverbend goes hungry',
    subcopy:
      'We rescue surplus food and hand it out four days a week. Every shift and every dollar goes straight to the pantry shelves.',
    cta: 'Give now',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero with impact numbers, three ways to help, get food, open shifts, stories, partners',
      },
      {
        path: '/get-food',
        title: 'Get food',
        sections:
          'pantry hours and locations, what to bring (nothing), languages spoken, a map link per site',
      },
      {
        path: '/volunteer',
        title: 'Volunteer',
        sections:
          'what each shift does, the shift sign-up form with places left',
      },
      {
        path: '/give',
        title: 'Give',
        sections:
          'what a gift buys, the giving tool framed or linked, food drive kit, employer matching',
      },
      {
        path: '/stories',
        title: 'Stories',
        sections: 'news and stories, each with its page',
      },
      {
        path: '/about',
        title: 'About',
        sections: 'mission, board, annual report download, contact form',
      },
    ],
    layout: [
      'Top bar: wordmark, Get food, Volunteer, Stories, About, and a Give now button',
      'Hero: big headline on paper, one cropped photo in a tomato block, and three impact stats (meals this year, families each week, volunteers)',
      'Three ways to help: give, volunteer, run a food drive, as large color cards',
      'Get food strip: today’s pantry hours and the nearest site, in plain words',
      'Open shifts list: the next six shifts with places left',
      'Stories grid: three latest stories',
      'Partners: a text list of partner names, no logo wall',
      'Footer with address, EIN, hours, and contact form link',
    ],
    collections: [
      {
        file: 'stories',
        record: 'a story: title, date, photo, summary, body in Markdown',
        page: '/stories/<slug>',
      },
      {
        file: 'sites',
        record:
          'a pantry site: name, address, days and hours, languages, notes',
      },
      {
        file: 'impact',
        record: 'an impact number: label, value, as of (date)',
      },
    ],
    forms: [
      {
        name: 'volunteer-shift',
        purpose: 'A volunteer picks a shift.',
        fields:
          'name, email, phone, shift (radio), first time (yes or no), group size',
        slots: {
          field: 'shift',
          options: {
            'Saturday 8-11 sort': 12,
            'Saturday 11-2 pantry': 10,
            'Tuesday 4-7 pantry': 8,
            'Thursday 9-12 delivery': 6,
          },
        },
      },
      {
        name: 'contact',
        purpose: 'A general question or a food drive request.',
        fields: 'name, email, topic (select), message',
      },
    ],
    outbound: [
      'Giving: the collective’s donation page (Zeffy, Givebutter or Donorbox), framed on /give, with suggested amounts as buttons that open it.',
      'Annual report: a PDF the owner uploads.',
    ],
    components: [
      'Impact stat: oversized numeral, a short label and an "as of" date from impact.json',
      'Shift row: day, time, task, places left from the slots endpoint, and a full state',
      'Three-ways card in tomato, leaf and ink',
    ],
    interactions: [
      'Shift list reads places left on load and disables full shifts with "Full, thank you"',
      'Suggested amount buttons open the giving page in a new tab',
    ],
    signatureMotion:
      'the impact numbers count up once, quickly, the first time they come into view, then hold.',
    avoid:
      'Pity imagery, a donation thermometer that is never updated, stock photos of hands holding a heart, and percentages without a source.',
  },
  {
    id: 'maple-street-pta',
    name: 'Maple Street PTA',
    summary: 'School PTA site with sign-up sheets and a fundraiser',
    category: 'community',
    useCase: 'small-business',
    purpose:
      'a site for an elementary school PTA that replaces the paper flyers: what is happening this month, sign-up sheets that fill themselves, the fundraiser, and how to join, in English and Spanish.',
    audience: [
      'Parents and caregivers, often on a phone at pickup',
      'Teachers asking for help in class',
      'PTA board members who post updates',
    ],
    mood: 'Cheerful, practical and legible, like a bulletin board somebody keeps tidy: notebook paper, a school-bus yellow highlight, a navy that means business.',
    imagery:
      'Hand-drawn feel without clip art: crayon-textured shapes, kids’ artwork the PTA uploads, a photo of the school front. Never posed stock families.',
    spacing:
      'Comfortable and scannable: 64 to 88px between sections, cards with clear headings.',
    palette: [
      { role: 'notebook paper', hex: '#fffdf6' },
      { role: 'navy', hex: '#1d2a44' },
      { role: 'classroom blue', hex: '#1f5fbf' },
      { role: 'bus yellow', hex: '#ffd23f' },
    ],
    tokens: {
      background: '#fffdf6',
      foreground: '#1d2a44',
      primary: '#1f5fbf',
      accent: '#ffd23f',
    },
    corners: [10, 18, 28],
    display: {
      family: 'Baloo 2',
      axis: 'wght@500;700',
      use: 'headlines and card titles',
    },
    body: {
      family: 'Atkinson Hyperlegible',
      axis: 'wght@400;700',
      use: 'everything parents read: dates, slots, forms',
    },
    typeWhy:
      'Baloo 2 is round and friendly without being babyish; Atkinson Hyperlegible was designed for readers with low vision, which suits a parent reading a slot list in the car line.',
    headline: 'Everything happening at Maple Street this month',
    subcopy:
      'Sign up to help, see what is coming, and find out where your fundraiser dollars go.',
    cta: 'See sign-up sheets',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'next meeting ribbon, hero with this month, open sign-ups, calendar, fundraiser, join',
      },
      {
        path: '/sign-ups',
        title: 'Sign-up sheets',
        sections: 'every open sheet with its slots and places left',
      },
      {
        path: '/calendar',
        title: 'Calendar',
        sections: 'events by month, each with its page',
      },
      {
        path: '/fundraiser',
        title: 'Fundraiser',
        sections: 'what it pays for, how to give, thank-you list',
      },
      {
        path: '/meetings',
        title: 'Meetings',
        sections: 'next meeting, minutes archive',
      },
      {
        path: '/join',
        title: 'Join the PTA',
        sections: 'why join, dues, board contacts, join form',
      },
    ],
    layout: [
      'Ribbon above the nav: next general meeting date, time and room',
      'Nav: wordmark, Sign-ups, Calendar, Fundraiser, Meetings, Join, and an EN / ES switch',
      'Split hero: headline left, a "This month" card right listing the next five dates',
      'Open sign-ups grid: cards for each sheet with slots filled out of total',
      'Calendar list grouped by week',
      'Fundraiser stats: amount raised as words, what it buys this year, with a give link',
      'Join form band with dues and one sentence on what the PTA pays for',
      'Footer with school address, PTA email and board names',
    ],
    collections: [
      {
        file: 'events',
        record:
          'an event: title, date, start, end, room, summary, sign-up form name if any',
        page: '/calendar/<slug>',
      },
      {
        file: 'minutes',
        record: 'meeting minutes: date, title, summary, PDF URL',
      },
      {
        file: 'board',
        record: 'a board member: role, first name, email alias',
      },
    ],
    forms: [
      {
        name: 'teacher-appreciation-lunch',
        purpose: 'Parents sign up to bring something for the staff lunch.',
        fields: 'name, email, item (radio), child’s classroom, note',
        slots: {
          field: 'item',
          options: {
            'Main dish': 6,
            Salad: 4,
            Dessert: 5,
            Drinks: 3,
            'Paper goods': 2,
          },
        },
      },
      {
        name: 'field-day-volunteer',
        purpose: 'Volunteers pick a field day station.',
        fields: 'name, email, phone, station (select), shirt size',
        slots: {
          field: 'station',
          options: {
            'Water station 9-11': 4,
            'Sack race 9-11': 3,
            'Water station 11-1': 4,
            'Clean-up 1-2': 6,
          },
        },
      },
      {
        name: 'join',
        purpose: 'A parent joins the PTA.',
        fields:
          'name, email, children’s grades (checkboxes), how you would like to help (checkboxes), preferred language',
      },
    ],
    outbound: [
      'Dues and fundraiser gifts: the PTA’s payment page (its bank, Zeffy, MemberHub or Givebutter), linked from Join and Fundraiser.',
    ],
    languages: ['Spanish'],
    components: [
      'Sign-up sheet card: title, date, a row per slot option with "3 of 6 taken" and a progress pip row',
      'This month card with date chips in bus yellow',
      'Language switch that keeps the current page',
    ],
    interactions: [
      'Each sign-up card reads the slots endpoint and grays out full options',
      'After a sign-up the page returns with a thank-you and the slot count updated',
    ],
    signatureMotion:
      'a yellow highlighter stroke draws under the hero headline once on load, like a parent marking the flyer.',
    avoid:
      'Apple and pencil clip art, Comic Sans, photos of children who could be identified, and asking for children’s full names.',
  },
  {
    id: 'linden-creek-cleanup',
    name: 'Linden Creek Cleanup Day',
    summary: 'One-page volunteer sign-up sheet with shifts and a bring list',
    category: 'community',
    useCase: 'small-business',
    purpose:
      'a one-page sign-up sheet for a volunteer-run creek cleanup: what, when and where at a glance, shifts that each hold a set number of people and close when full, a list of things to bring that people claim, and the organizer’s contact, so nobody has to keep a spreadsheet or answer the same email twice.',
    audience: [
      'Neighbors who saw the link in a group chat and have a minute',
      'Returning volunteers checking which shift still has room',
      'The organizer, who needs a list of names on the morning',
    ],
    mood: 'Fresh, outdoorsy and plainly organized, like a clipboard on a picnic table by the water: creek green, a sunny tangerine for what is still open, and a lot of white space.',
    imagery:
      'The place itself: the creek bank, gloves and grabbers laid out on a tarp, a pile of filled bags at the end of the morning. One wide photo at the top, cropped low and wide like a horizon.',
    spacing:
      'Compact and scannable on a phone: 48 to 72px between sections, shift rows at least 64px tall so a thumb finds them.',
    palette: [
      { role: 'river mist', hex: '#f5f8f2' },
      { role: 'deep moss', hex: '#15281d' },
      { role: 'creek green', hex: '#1d6b47' },
      { role: 'tangerine', hex: '#ffb347' },
    ],
    tokens: {
      background: '#f5f8f2',
      foreground: '#15281d',
      primary: '#1d6b47',
      accent: '#ffb347',
    },
    corners: [8, 16, 24],
    display: {
      family: 'National Park',
      axis: 'wght@600;800',
      use: 'the event name, section titles and the places-left numbers',
    },
    body: {
      family: 'Teachers',
      axis: 'wght@400;600',
      use: 'dates, shift rows, the form and the fine print',
    },
    typeWhy:
      'National Park was drawn from the lettering on park trail signs, so it reads as outdoors before a word is read and stays bold enough for a big "3 left"; Teachers is plain and very legible at phone sizes, where most people will sign up.',
    headline: 'Pick a shift. Bring a friend.',
    subcopy:
      'Saturday, April 18, at the Linden Creek footbridge. Gloves, grabbers and coffee are on us; we just need hands.',
    cta: 'Pick your shift',
    pages: [
      {
        path: '/',
        title: 'Sign up',
        sections:
          'event facts, shifts with places left and the sign-up form, things to bring, what to expect, organizer contact',
      },
      {
        path: '/thanks',
        title: 'You are signed up',
        sections:
          'which shift and item they chose, add-to-calendar link, where to meet, how to cancel by email',
      },
    ],
    layout: [
      'Wide, low photo of the creek with the event name, date, time and meeting point set on a mist panel beside it',
      'Fact strip: date, time window, meeting point with a map link, and who to contact',
      'Shift list: one row per shift with its time, its job and a big places-left number in tangerine, full rows grayed and marked Full',
      'The sign-up form directly under the list: name, email, shift as radio buttons that mirror the rows above, and an optional phone',
      'Bring list: items people claim with the second form, each showing how many are still needed',
      'What to expect: three short lines on parking, kids and what to wear',
      'Organizer card with a first name, an email link and a line on canceling',
    ],
    collections: [],
    forms: [
      {
        name: 'shifts',
        purpose: 'A volunteer signs up for one shift.',
        fields: 'name, email, shift (radio), phone (optional), note',
        slots: {
          field: 'shift',
          options: {
            'Early crew 8:00-10:00': 12,
            'Mid crew 10:00-12:00': 12,
            'Sorting and weigh-in 11:30-12:30': 4,
            'Coffee and check-in 7:45-10:00': 3,
          },
        },
      },
      {
        name: 'bring',
        purpose: 'Someone claims one thing to bring.',
        fields: 'name, email, item (radio)',
        slots: {
          field: 'item',
          options: {
            'Box of contractor bags': 3,
            'Box of work gloves': 4,
            'Water jug, 5 gallon': 2,
            'Snacks for 20': 2,
          },
        },
      },
    ],
    outbound: [
      'The meeting point opens in the visitor’s map app from an address in content.ts.',
    ],
    components: [
      'Shift row: time on the left, job in the middle, places left as a large number on the right, the whole row a label for its radio button',
      'Places-left badge that turns gray and reads Full at zero',
      'Fact strip of four icon-free label and value pairs',
    ],
    interactions: [
      'On load each list reads its slots endpoint and updates the numbers and disables full options',
      'Choosing a shift row scrolls the form into view with that shift already picked',
      'After a sign-up the thanks page names the shift and offers an .ics download built in the page',
    ],
    signatureMotion:
      'when the places-left numbers arrive from the slots endpoint they tick down from the full capacity to what is left, once, in under half a second.',
    avoid:
      'Clip-art leaves and recycling arrows, a countdown clock, asking for anything beyond name, email and an optional phone, and promising reminder emails the site cannot send.',
  },
  {
    id: 'cedar-hollow-hoa',
    name: 'Cedar Hollow HOA',
    summary: 'Homeowners association site with notices and documents',
    category: 'community',
    useCase: 'small-business',
    purpose:
      'a site for a 140-home homeowners association that answers residents’ questions before they email: the latest notices, every governing document, who is on the board, how to pay dues and how to ask to change a fence.',
    audience: [
      'Residents looking for a rule, a form or a date',
      'Buyers and agents checking documents before a sale',
      'Board members posting notices',
    ],
    mood: 'Calm, orderly and trustworthy, like a well-run town office: cool paper, deep teal, tidy tables, small brick-red flags for what is urgent.',
    imagery:
      'The neighborhood itself, sparingly: the entrance sign at dusk, the pool, a street of trees. A simple illustrated amenity map in the palette.',
    spacing:
      'Dense but airy: 56 to 72px between sections, tables with 12px row padding.',
    palette: [
      { role: 'cool paper', hex: '#f3f5f4' },
      { role: 'slate ink', hex: '#1b2a2f' },
      { role: 'deep teal', hex: '#1f5c5a' },
      { role: 'notice brick', hex: '#b4472f' },
    ],
    tokens: {
      background: '#f3f5f4',
      foreground: '#1b2a2f',
      primary: '#1f5c5a',
      card: '#ffffff',
      accent: '#b4472f',
    },
    corners: [4, 6, 10],
    display: {
      family: 'Spectral',
      axis: 'wght@500;700',
      use: 'page titles and notice headlines',
    },
    body: {
      family: 'Overpass',
      axis: 'wght@400;500;600',
      use: 'body, tables, dates and forms',
    },
    typeWhy:
      'Spectral gives notices the authority of a printed letter; Overpass keeps document tables and dates clear and even.',
    headline: 'Cedar Hollow, at a glance',
    subcopy:
      'Notices, documents, the board and dues, all in one place for the 140 homes of Cedar Hollow.',
    cta: 'Read the latest notices',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'status board, latest notices, quick links, next board meeting, amenities map',
      },
      {
        path: '/notices',
        title: 'Notices',
        sections: 'filter by category, newest first, each with its page',
      },
      {
        path: '/documents',
        title: 'Documents',
        sections:
          'governing documents, minutes, budgets, forms; filter by type and year',
      },
      {
        path: '/board',
        title: 'Board',
        sections: 'members and roles, meeting schedule, how to reach the board',
      },
      {
        path: '/dues',
        title: 'Dues',
        sections:
          'amounts and due dates, how to pay through the management company',
      },
      {
        path: '/requests',
        title: 'Requests',
        sections: 'architectural change request form, maintenance report form',
      },
    ],
    layout: [
      'Header: association name, Notices, Documents, Board, Dues, Requests',
      'Hero kept short: name, one line, and a status board of cards (pool hours today, next trash and recycling day, next board meeting)',
      'Latest notices list: date, category tag, headline, one line',
      'Quick links grid: pay dues, find a document, request a change, report an issue',
      'Amenities map: an illustrated SVG with numbered places and a key',
      'Footer with management company contact, board email and a resident-only note',
    ],
    collections: [
      {
        file: 'notices',
        record:
          'a notice: title, date, category (meeting, maintenance, rule, community), urgent (yes or no), body in Markdown',
        page: '/notices/<slug>',
      },
      {
        file: 'documents',
        record:
          'a document: title, type (governing, minutes, budget, form), year, PDF URL, summary',
      },
      {
        file: 'board',
        record: 'a board member: name, role, term ends',
      },
    ],
    forms: [
      {
        name: 'architectural-request',
        purpose: 'A homeowner asks to change the outside of their home.',
        fields:
          'name, street address, email, phone, type of change (select: fence, paint, roof, landscaping, addition, other), description, planned start date, contractor name',
      },
      {
        name: 'maintenance-report',
        purpose: 'A resident reports a problem in a common area.',
        fields: 'name, email, location, what is wrong, urgent (yes or no)',
      },
    ],
    outbound: [
      'Dues: the management company’s resident portal, linked from /dues and the quick links.',
    ],
    components: [
      'Status board card: label, today’s value and a small updated date',
      'Notice row with a category tag; urgent notices get a brick-red flag',
      'Document table with type and year filters and a search box',
    ],
    interactions: [
      'Document filters and search narrow the table instantly and keep their state in the address',
      'Urgent notices appear as one dismissible line above the header until their date passes',
    ],
    signatureMotion:
      'the status board’s cards flip in one after another on first load, like a departures board, then stay still.',
    avoid:
      'Gated "resident login" that does not exist, legal text on the home page, real-estate stock photography, and a cluttered sidebar.',
  },

  // Portfolios, music and events (D283)
  {
    id: 'ines-marlowe-photography',
    name: 'Inés Marlowe Photography',
    summary: 'Photography portfolio site',
    category: 'portfolio',
    useCase: 'portfolio',
    purpose:
      'a site for a wedding and portrait photographer that lets the work speak first, then answers the three questions every client has (what does it cost, what is it like, is my date free) and takes the inquiry.',
    audience: [
      'Couples comparing photographers for their wedding',
      'Families booking a portrait session',
      'Planners and venues looking for a referral',
    ],
    mood: 'Dark, quiet and immersive, like a gallery after hours: near-black walls, warm bone type, one amber accent like a safelight.',
    imagery:
      'The photographer’s own work, full bleed and uncropped where possible; never a frame or a filter added by the site.',
    spacing:
      'Wide: images edge to edge, text blocks narrow, 120px between sections.',
    palette: [
      { role: 'gallery black', hex: '#0f0e0d' },
      { role: 'bone', hex: '#ece6dc' },
      { role: 'safelight amber', hex: '#d9a35f' },
      { role: 'charcoal', hex: '#1c1a18' },
    ],
    tokens: {
      background: '#0f0e0d',
      foreground: '#ece6dc',
      primary: '#d9a35f',
      card: '#1c1a18',
    },
    corners: [2, 2, 2],
    display: {
      family: 'Gloock',
      axis: '',
      use: 'headlines and gallery titles',
    },
    body: {
      family: 'Gantari',
      axis: 'wght@300;500',
      use: 'captions, packages and forms',
    },
    typeWhy:
      'Gloock’s high-contrast serif sits beside photographs like a museum label; Gantari stays out of the way in light weights.',
    headline: 'Pictures of the day as it felt',
    subcopy:
      'Weddings and portraits in the Hudson Valley and wherever you are going. Booking 2027 now.',
    cta: 'Check your date',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'film strip of selected work, intro, featured galleries, how it works, kind words, inquiry',
      },
      {
        path: '/galleries',
        title: 'Galleries',
        sections: 'weddings and portraits, each gallery with its page',
      },
      {
        path: '/pricing',
        title: 'Pricing',
        sections: 'packages with starting prices and what is included, FAQ',
      },
      {
        path: '/about',
        title: 'About',
        sections: 'portrait, short story, approach',
      },
      {
        path: '/inquire',
        title: 'Inquire',
        sections: 'inquiry form and what happens next',
      },
    ],
    layout: [
      'Minimal top bar: name, Galleries, Pricing, About, and Check your date',
      'Full-bleed hero: a horizontal film strip of twelve photos that drags and snaps, the headline set small over the first frame',
      'Short intro paragraph beside a portrait of the photographer',
      'Featured galleries: three large cards with couple names and place',
      'How it works: four steps from inquiry to gallery delivery',
      'Kind words: one quote at a time, large',
      'Inquiry form band and footer with Instagram and email',
    ],
    collections: [
      {
        file: 'galleries',
        record:
          'a gallery: title, kind (wedding, portrait), place, date, cover photo, photos with alt text, story in Markdown',
        page: '/galleries/<slug>',
      },
      {
        file: 'packages',
        record:
          'a package: name, starting price, hours, what is included, best for',
      },
    ],
    forms: [
      {
        name: 'inquiry',
        purpose: 'A client asks about a date.',
        fields:
          'names, email, phone, kind (wedding, portrait, other), date, venue or place, guest count, budget range (select), how you heard, message',
      },
    ],
    outbound: [
      'Client proofing and delivery: the photographer’s gallery service (Pixieset, Pic-Time or ShootProof), linked as Client login in the footer.',
      'Instagram profile link.',
    ],
    components: [
      'Film strip: horizontal scroll with scroll-snap, drag on desktop, arrow keys, and a frame counter',
      'Gallery page: masonry grid with a keyboard-friendly lightbox',
      'Package card with starting price and an inquire link that preselects it',
    ],
    interactions: [
      'Lightbox opens from any gallery photo, closes on Escape, and moves with arrow keys and swipes',
      'Inquiry form keeps a chosen package from the pricing page',
    ],
    signatureMotion:
      'the film strip drifts slowly sideways on its own until touched, then follows the drag with momentum and snaps to a frame.',
    avoid:
      'Watermarks over the work, right-click blocking, autoplay music, cursive script logos, and white mats around photos.',
  },
  {
    id: 'theo-achterberg-author',
    name: 'Theo Achterberg',
    summary: 'Author site for a novelist',
    category: 'portfolio',
    useCase: 'portfolio',
    purpose:
      'a site for a literary novelist with three books out and a fourth coming that sells the new book first, keeps every book findable, lists readings and grows the newsletter.',
    audience: [
      'Readers who just finished a book and want more',
      'Booksellers and event organizers',
      'Press and the author’s publisher',
    ],
    mood: 'Literary and tactile, like the endpapers of a good hardcover: cream stock, oxblood cloth, ink that looks letterpressed.',
    imagery:
      'Book covers as objects with real depth and shadow, an author portrait in natural light, and textures of paper and cloth.',
    spacing:
      'Book-like: generous margins, a 62ch measure, 112px between sections.',
    palette: [
      { role: 'cream stock', hex: '#f6f0e4' },
      { role: 'letterpress ink', hex: '#22201c' },
      { role: 'oxblood', hex: '#6b1f2a' },
      { role: 'linen', hex: '#e9dfcc' },
    ],
    tokens: {
      background: '#f6f0e4',
      foreground: '#22201c',
      primary: '#6b1f2a',
      card: '#e9dfcc',
    },
    corners: [2, 4, 6],
    display: {
      family: 'Libre Caslon Display',
      axis: '',
      use: 'titles, pull quotes and the author’s name',
    },
    body: {
      family: 'Literata',
      axis: 'wght@400;600',
      use: 'body, excerpts and event details',
    },
    typeWhy:
      'Caslon is the face of English books; Literata was drawn for long reading on screens, so excerpts read like the book.',
    headline: 'The Salt Year',
    subcopy:
      'A novel about a family, a failing lighthouse and the winter that changed both. Out March 3.',
    cta: 'Pre-order',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'new book hero with pre-order links, praise, other books, upcoming events, newsletter',
      },
      {
        path: '/books',
        title: 'Books',
        sections: 'every book, each with its page',
      },
      {
        path: '/events',
        title: 'Events',
        sections: 'upcoming readings and past events',
      },
      {
        path: '/about',
        title: 'About',
        sections: 'bio in two lengths, portrait, press kit download',
      },
      {
        path: '/contact',
        title: 'Contact',
        sections: 'agent, publicist and a reader contact form',
      },
    ],
    layout: [
      'Masthead: the author’s name centered in Caslon, Books, Events, About, Contact',
      'Split hero: the new book’s cover as a 3D object left; title, one-line pitch, release date and retailer buttons right',
      'Praise: three short quotes with their sources',
      'Other books grid: covers with year and one line each',
      'Upcoming events list: date, city, venue',
      'Newsletter sign-up form with how often it comes',
      'Footer with agent contact and social links',
    ],
    collections: [
      {
        file: 'books',
        record:
          'a book: title, year, cover, pitch, synopsis, excerpt in Markdown, praise, retailer links (bookshop, independent store, major retailers, audiobook), reading guide PDF',
        page: '/books/<slug>',
      },
      {
        file: 'events',
        record:
          'an event: date, time, city, venue, with whom, ticket or RSVP link',
      },
    ],
    forms: [
      {
        name: 'newsletter',
        purpose: 'A reader joins the newsletter.',
        fields: 'email, first name',
      },
      {
        name: 'contact',
        purpose: 'Readers, book clubs and organizers write in.',
        fields: 'name, email, kind (reader, book club, event, press), message',
      },
    ],
    outbound: [
      'Retailer links for each book, starting with an independent bookshop link.',
      'Event tickets or RSVPs on the venue’s own page.',
    ],
    components: [
      '3D book: the cover with a spine and page edge in CSS 3D, tilting toward the pointer',
      'Retailer button row with the independent bookshop first',
      'Excerpt reader with a drop cap and a "keep reading" fold',
    ],
    interactions: [
      'Book pages open with the excerpt folded; "Keep reading" opens it in place',
      'Events in the past move to a past-events list on their own by date',
    ],
    signatureMotion:
      'the new book tilts toward the pointer and a soft highlight slides across its cover, as light catches a jacket in a shop window.',
    avoid:
      'A quill or typewriter motif, cursive headings, a full-screen popup for the newsletter, and stock photos of coffee and open books.',
  },
  {
    id: 'glasshouse-avenue',
    name: 'Glasshouse Avenue',
    summary: 'Indie band site',
    category: 'music',
    useCase: 'portfolio',
    purpose:
      'a site for a four-piece indie band touring small rooms that sells tickets first, plays the new record second, and makes booking and press easy.',
    audience: [
      'Fans checking whether the band is coming to their city',
      'Promoters and venues booking a show',
      'Press and playlist curators',
    ],
    mood: 'Loud, handmade and a little crooked, like a two-color risograph gig poster: misregistered pink and blue on cheap paper.',
    imagery:
      'Band photos turned into two-color duotones in the palette, with slight misregistration; scanned paper grain.',
    spacing:
      'Tight and poster-like: 48 to 72px between sections, type set large and close.',
    palette: [
      { role: 'newsprint', hex: '#f2efe6' },
      { role: 'press black', hex: '#141414' },
      { role: 'riso blue', hex: '#2b3bd6' },
      { role: 'fluoro pink', hex: '#ff4f9a' },
    ],
    tokens: {
      background: '#f2efe6',
      foreground: '#141414',
      primary: '#2b3bd6',
      accent: '#ff4f9a',
    },
    corners: [0, 0, 0],
    display: {
      family: 'Bowlby One',
      axis: '',
      use: 'the band name, city names and headlines',
    },
    body: {
      family: 'Chivo Mono',
      axis: 'wght@400;700',
      use: 'dates, track lists and body',
    },
    typeWhy:
      'Bowlby One is fat enough to read as a poster from across a room; Chivo Mono lines up tour dates in tidy columns like a printed setlist.',
    headline: 'Glasshouse Avenue on tour',
    subcopy:
      'New record "Low Tide Radio" out now. Twenty-two cities this spring.',
    cta: 'Get tickets',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'poster hero, next dates, new release, video, merch, mailing list',
      },
      {
        path: '/tour',
        title: 'Tour',
        sections: 'every date, with ticket links and sold-out states',
      },
      {
        path: '/music',
        title: 'Music',
        sections: 'releases, each with its page',
      },
      {
        path: '/press',
        title: 'Press',
        sections: 'bio, press photos to download, quotes, contacts',
      },
    ],
    layout: [
      'Header: the band name in Bowlby One, Tour, Music, Press, Merch, and Get tickets',
      'Full-bleed poster hero: a duotone photo with misregistered pink and blue, the band name huge across it',
      'Next dates table: date, city, venue and a ticket button, sold out struck through',
      'New release: cover, track list, and streaming links',
      'Video: one music video behind a click-to-load poster',
      'Merch strip linking to the store',
      'Mailing list form by city and footer with booking contact',
    ],
    collections: [
      {
        file: 'shows',
        record:
          'a show: date, city, region, country, venue, with whom, ticket URL, status (on sale, few left, sold out, canceled)',
      },
      {
        file: 'releases',
        record:
          'a release: title, year, cover, kind (album, EP, single), tracks, streaming links, notes in Markdown',
        page: '/music/<slug>',
      },
    ],
    forms: [
      {
        name: 'mailing-list',
        purpose: 'A fan asks to hear about shows near them.',
        fields: 'email, city, country',
      },
      {
        name: 'booking',
        purpose: 'A promoter asks about a date.',
        fields:
          'name, email, venue, city, date or range, capacity, offer details',
      },
    ],
    outbound: [
      'Tickets: each show’s ticket page on the venue’s or promoter’s site.',
      'Streaming: Spotify, Apple Music, Bandcamp and YouTube links on each release.',
      'Merch: the band’s store (Bandcamp or Shopify), linked.',
    ],
    components: [
      'Tour table that collapses to stacked cards on phones, with the city first',
      'Click-to-load video: a poster image and play button that swaps in the youtube-nocookie player only when pressed',
      'Duotone image treatment from CSS blend modes on the band’s photos',
    ],
    interactions: [
      'Shows in the past drop off the list by date',
      'A "near me" filter narrows the tour table by country and region',
    ],
    signatureMotion:
      'the pink and blue layers of the hero photo slide a few pixels apart and back as the page scrolls, like a print slipping on the press.',
    avoid:
      'Autoplaying audio, a full-screen intro video, grunge brush fonts, and embedding a streaming player that loads before anyone asks.',
  },
  {
    id: 'commons-day',
    name: 'Commons Day 2027',
    summary: 'Community conference site',
    category: 'events',
    useCase: 'events',
    purpose:
      'a site for a one-day, single-venue conference for neighborhood organizers that sells its three ticket tiers, shows a clear schedule by track, and makes speakers, sponsors and volunteers easy to bring in.',
    audience: [
      'Organizers deciding whether to buy a ticket',
      'Speakers and sponsors checking the event out',
      'Attendees on the day, on a phone, looking for the next session',
    ],
    mood: 'Systematic and energetic, like Swiss conference signage: a strict grid, big numerals, blocks of green and orange that mean something.',
    imagery:
      'Speaker portraits treated consistently (same crop, palette tint), and photos from last year’s event; a venue photo for the travel section.',
    spacing:
      'Grid-led: a 12-column grid, 80px between sections, schedule rows 64px tall.',
    palette: [
      { role: 'white', hex: '#ffffff' },
      { role: 'signage ink', hex: '#111827' },
      { role: 'commons green', hex: '#0a7d4f' },
      { role: 'signal orange', hex: '#ff7a1a' },
    ],
    tokens: {
      background: '#ffffff',
      foreground: '#111827',
      primary: '#0a7d4f',
      card: '#f3f4f1',
      accent: '#ff7a1a',
    },
    corners: [0, 8, 12],
    display: {
      family: 'Geologica',
      axis: 'wght@500;900',
      use: 'headlines, the date and session titles',
    },
    body: {
      family: 'Martian Mono',
      axis: 'wght@400;600',
      use: 'times, rooms, labels and body',
    },
    typeWhy:
      'Geologica is a sturdy geometric sans with strong numerals for dates; Martian Mono makes times and rooms line up like signage.',
    headline: 'One day. Four tracks. Every neighborhood.',
    subcopy:
      'Saturday, May 15, 2027 at the Eastside Union Hall. Talks and workshops for people who organize where they live.',
    cta: 'Get tickets',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero with countdown, tracks, featured speakers, schedule preview, tickets, sponsors, venue',
      },
      {
        path: '/schedule',
        title: 'Schedule',
        sections: 'time grid by track, with now and next on the day',
      },
      {
        path: '/speakers',
        title: 'Speakers',
        sections: 'every speaker, each with their page and sessions',
      },
      {
        path: '/tickets',
        title: 'Tickets',
        sections:
          'three tiers, what is included, the ticket checkout framed or linked, FAQ',
      },
      {
        path: '/sponsor',
        title: 'Sponsor',
        sections: 'tiers, last year’s numbers, sponsor inquiry form',
      },
      {
        path: '/volunteer',
        title: 'Volunteer',
        sections: 'roles and the volunteer form with places left',
      },
      {
        path: '/code-of-conduct',
        title: 'Code of conduct',
        sections: 'the code in plain words and how to report',
      },
    ],
    layout: [
      'Top bar: event name, Schedule, Speakers, Sponsor, Volunteer, and Get tickets',
      'Hero: the date set in huge numerals on a green block, the headline, venue, and a countdown in days',
      'Four tracks as color-coded cards with one line each',
      'Featured speakers grid: eight portraits with names and talk titles',
      'Schedule preview: the morning as a time grid with a link to the full schedule',
      'Tickets pricing: three tiers (community, standard, supporter) with what is included',
      'Sponsors: tiers of names as text, then the venue and travel block with a map link',
      'Footer with code of conduct, contact and last year’s recap',
    ],
    collections: [
      {
        file: 'speakers',
        record: 'a speaker: name, role, organization, portrait, bio, links',
        page: '/speakers/<slug>',
      },
      {
        file: 'sessions',
        record:
          'a session: title, track, room, start, end, speakers (slugs), summary, kind (talk, workshop, break)',
        page: '/schedule/<slug>',
      },
      {
        file: 'sponsors',
        record: 'a sponsor: name, tier, URL',
      },
    ],
    forms: [
      {
        name: 'volunteer',
        purpose: 'Someone volunteers for a role on the day.',
        fields:
          'name, email, phone, role (radio), shirt size, accessibility needs',
        slots: {
          field: 'role',
          options: {
            'Registration desk 7:30-11': 6,
            'Room host morning': 8,
            'Room host afternoon': 8,
            'Teardown 5-7': 10,
          },
        },
      },
      {
        name: 'sponsor-inquiry',
        purpose: 'An organization asks about sponsoring.',
        fields: 'name, organization, email, tier of interest (select), message',
      },
    ],
    outbound: [
      'Tickets: the organizer’s ticketing page (Luma, Ticket Tailor or Eventbrite), framed on /tickets when the tool allows it, otherwise a Get tickets button per tier.',
    ],
    components: [
      'Schedule grid: tracks as columns on desktop, a track switcher and a single column on phones',
      'Session card with time, room, track color and speaker avatars',
      'Countdown in days that becomes "Today" and then "Thanks for coming"',
    ],
    interactions: [
      'On the day, the schedule scrolls to now and marks the current and next session in each track',
      'Track filter chips on /schedule, kept in the address',
    ],
    signatureMotion:
      'the hero’s date numerals slide up into place one digit at a time, like a mechanical departure board settling.',
    avoid:
      'Stock photos of conference audiences from behind, a sponsor logo wall above the fold, a carousel of speakers, and dark mode by default.',
  },

  // Real estate without listing feeds (D284)
  {
    id: 'larkspur-lane-listing',
    name: '14 Larkspur Lane',
    summary: 'Single-property listing site with open house sign-in',
    category: 'real-estate',
    useCase: 'small-business',
    purpose:
      'a site for one house for sale that shows it room by room, gives every fact a buyer needs, books showings and takes open house sign-ins, with the listing agent one tap away.',
    audience: [
      'Buyers who saw the sign or the listing and want the full picture',
      'Buyers’ agents sending it to clients',
      'Visitors at the open house signing in on a tablet',
    ],
    mood: 'Architectural and calm, like a magazine spread on a well-made house: warm white, charcoal, an olive accent, generous photography.',
    imagery:
      'The house’s own photography in natural light, wide and level; a floor plan drawing; a few neighborhood details (the park, the main street).',
    spacing:
      'Editorial: full-bleed photos, text in a narrow column, 104px between sections.',
    palette: [
      { role: 'warm white', hex: '#faf8f5' },
      { role: 'charcoal', hex: '#262421' },
      { role: 'olive', hex: '#4b5a3a' },
      { role: 'sand', hex: '#e8dcc6' },
    ],
    tokens: {
      background: '#faf8f5',
      foreground: '#262421',
      primary: '#4b5a3a',
      accent: '#e8dcc6',
    },
    corners: [2, 6, 12],
    display: {
      family: 'Italiana',
      axis: '',
      use: 'the address, room names and headlines',
    },
    body: {
      family: 'Onest',
      axis: 'wght@400;600',
      use: 'facts, body and forms',
    },
    typeWhy:
      'Italiana’s thin, wide capitals read like an architect’s title block; Onest keeps prices and measurements clear.',
    headline: '14 Larkspur Lane',
    subcopy:
      'A 1928 brick colonial on a quiet street, four bedrooms, a deep garden, ten minutes’ walk to the station.',
    cta: 'Book a showing',
    pages: [
      {
        path: '/',
        title: 'The house',
        sections:
          'hero, key facts, room by room, floor plan, features, neighborhood, open house, agent',
      },
      {
        path: '/photos',
        title: 'Photos',
        sections: 'every photo by room',
      },
      {
        path: '/open-house',
        title: 'Open house sign-in',
        sections: 'a large, tablet-friendly sign-in form',
      },
      {
        path: '/details',
        title: 'Details and disclosures',
        sections:
          'taxes, fees, systems, disclosures download, fair housing statement',
      },
    ],
    layout: [
      'Minimal top bar: the address, Photos, Details, and Book a showing',
      'Full-bleed photo hero with the address, price and status chip',
      'Key facts stats row: beds, baths, square feet, lot, year built, price',
      'Room by room gallery: tabs for each room with two or three photos and a caption',
      'Floor plan: the plan image with a room list beside it',
      'Features list in three columns (inside, outside, systems)',
      'Neighborhood: walk times to places as a list, with a map link',
      'Open house times and a showing request form, then the agent card',
      'Footer with brokerage name, license number and the equal housing statement',
    ],
    collections: [
      {
        file: 'rooms',
        record: 'a room: name, floor, size, photos with alt text, caption',
      },
      {
        file: 'open-houses',
        record: 'an open house: date, start, end, host agent',
      },
    ],
    forms: [
      {
        name: 'showing-request',
        purpose: 'A buyer asks to see the house.',
        fields:
          'name, email, phone, preferred days and times, working with an agent (yes or no), agent name, message',
      },
      {
        name: 'open-house-sign-in',
        purpose: 'A visitor signs in at the open house.',
        fields:
          'name, email, phone, working with an agent (yes or no), agent name, how you heard, may we follow up (yes or no)',
      },
    ],
    outbound: [
      'The listing on the MLS-fed portals, linked by the agent if they wish; the site itself shows only what the agent enters.',
      'Disclosures as a PDF the agent uploads.',
    ],
    components: [
      'Status chip (Coming soon, For sale, Under contract, Sold) the agent changes in content',
      'Room tabs with keyboard support and swipe on phones',
      'Agent card: photo, name, brokerage, phone and email as tap targets',
    ],
    interactions: [
      'The open house page uses large fields and resets itself after each sign-in for the next visitor',
      'Room tabs keep the chosen room in the address',
    ],
    signatureMotion:
      'room photos crossfade slowly as tabs change, with the room name sliding in like a caption on a gallery wall.',
    avoid:
      'IDX search or any other listings on this site, a mortgage calculator promising rates, stock lifestyle photos, and the word "dream".',
  },
  {
    id: 'fieldstone-home-group',
    name: 'Fieldstone Home Group',
    summary: 'Real estate agent team site with listings and neighborhoods',
    category: 'real-estate',
    useCase: 'small-business',
    purpose:
      'a site for a three-agent real estate team that sells the team’s local knowledge: its own listings, guides to the neighborhoods it works, its sold results, and a home value request, with listing search on the team’s existing IDX tool.',
    audience: [
      'Sellers choosing an agent',
      'Buyers new to the area',
      'Past clients sending a referral',
    ],
    mood: 'Confident and local, like a good neighborhood guide: deep navy, warm cream, a coral that feels like a front door.',
    imagery:
      'The neighborhoods themselves (porches, a farmers market, a creek trail) and the team’s own listing photos; team portraits outdoors, not in an office.',
    spacing: 'Balanced: 88px between sections, cards in a 3-column grid.',
    palette: [
      { role: 'warm cream', hex: '#f7f1e8' },
      { role: 'harbor navy', hex: '#13233a' },
      { role: 'front door coral', hex: '#b9472d' },
      { role: 'porch blue', hex: '#d6e2ec' },
    ],
    tokens: {
      background: '#f7f1e8',
      foreground: '#13233a',
      primary: '#b9472d',
      accent: '#d6e2ec',
    },
    corners: [8, 16, 24],
    display: {
      family: 'Krona One',
      axis: '',
      use: 'headlines and neighborhood names',
    },
    body: {
      family: 'Reddit Sans',
      axis: 'wght@400;600',
      use: 'body, listing facts and forms',
    },
    typeWhy:
      'Krona One’s wide, flat caps make neighborhood names feel like street signs; Reddit Sans keeps listing facts tidy.',
    headline: 'We know these streets',
    subcopy:
      'Fieldstone Home Group has helped 300 families buy and sell in the Millbrook valley since 2012.',
    cta: 'What is my home worth?',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, featured listings, neighborhoods, sold results, how we sell, kind words, home value',
      },
      {
        path: '/listings',
        title: 'Our listings',
        sections: 'the team’s own listings by status, each with its page',
      },
      {
        path: '/search',
        title: 'Search homes',
        sections: 'the team’s IDX search framed, or a link to it',
      },
      {
        path: '/neighborhoods',
        title: 'Neighborhoods',
        sections: 'guides, each with its page',
      },
      {
        path: '/sell',
        title: 'Sell',
        sections: 'how we sell, results, home value form',
      },
      {
        path: '/team',
        title: 'Team',
        sections: 'agents with license numbers and contact',
      },
    ],
    layout: [
      'Nav: team name, Listings, Search homes, Neighborhoods, Sell, Team, and a home value button',
      'Split hero: headline and subcopy left, a tall neighborhood photo right with a small "Search homes" card over its corner',
      'Featured listings grid: three of the team’s listings with status, price and facts',
      'Neighborhoods: a bento of six neighborhood tiles with one line each',
      'Sold results stats: homes sold, median days on market, list-to-sale ratio, each with a year',
      'How we sell: four steps',
      'Kind words: two client quotes',
      'Home value form band, then footer with brokerage, licenses and the equal housing statement',
    ],
    collections: [
      {
        file: 'listings',
        record:
          'a listing the team enters: address, status (coming soon, active, pending, sold), price, beds, baths, square feet, photos, description, agent',
        page: '/listings/<slug>',
      },
      {
        file: 'neighborhoods',
        record:
          'a neighborhood: name, summary, photos, schools note, places to know, typical prices as words, guide in Markdown',
        page: '/neighborhoods/<slug>',
      },
      {
        file: 'team',
        record:
          'an agent: name, role, license number, photo, phone, email, bio',
      },
    ],
    forms: [
      {
        name: 'home-value',
        purpose: 'A homeowner asks what their home might sell for.',
        fields:
          'name, email, phone, street address, beds, baths, timeline (select), message',
      },
      {
        name: 'listing-question',
        purpose: 'A buyer asks about one of the team’s listings.',
        fields: 'name, email, phone, listing (hidden, from the page), message',
      },
    ],
    outbound: [
      'Listing search: the team’s existing IDX search page (from their IDX vendor or brokerage), framed on /search when the vendor allows framing, otherwise a Search homes button that opens it. The site never fetches listings itself.',
    ],
    components: [
      'Listing card with status ribbon, price, facts and agent avatar',
      'Neighborhood tile with photo, name and one line',
      'Results stat with the period it covers',
    ],
    interactions: [
      'Listings filter by status on /listings',
      'Each listing page carries the listing-question form with the listing filled in',
    ],
    signatureMotion:
      'the neighborhood tiles reveal their photos with a slow upward wipe as the bento enters, one after another.',
    avoid:
      'Pulling MLS listings or presenting other brokers’ listings, the REALTOR mark unless the owner adds it, "#1 agent" claims, skyline stock photos, and chat widgets.',
  },

  // Life events (D290, D296), with registries (D291, D292) and gift funds (D293)
  {
    id: 'little-fig-baby-shower',
    name: 'Little Fig',
    summary: 'Baby shower site with a diaper fund',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a baby shower that tells guests when and where, takes RSVPs (in person or joining by video), points to the registries and a diaper fund, and shares a few games ahead of the day.',
    audience: [
      'Guests, many on a phone from a text message',
      'Out-of-town family joining by video',
      'The hosts, who need a headcount',
    ],
    mood: 'Soft, sunny and a little silly, like a hand-lettered card on a nursery shelf: blush, mint and a fig-purple ink.',
    imagery:
      'Simple drawn shapes in the palette (a fig, a moon, a mobile), or the parents’ own photo. No ultrasound images unless the parents add one.',
    spacing: 'Roomy and centered: one column on phones, 72px between sections.',
    palette: [
      { role: 'blush cream', hex: '#fff6ef' },
      { role: 'fig ink', hex: '#3b2a30' },
      { role: 'fig', hex: '#9a4560' },
      { role: 'mint', hex: '#cfe9dc' },
    ],
    tokens: {
      background: '#fff6ef',
      foreground: '#3b2a30',
      primary: '#9a4560',
      accent: '#cfe9dc',
    },
    corners: [14, 24, 40],
    display: {
      family: 'Gluten',
      axis: 'wght@500;700',
      use: 'the baby’s nickname, headlines and game titles',
    },
    body: {
      family: 'Nunito Sans',
      axis: 'wght@400;700',
      use: 'details, RSVP and registry list',
    },
    typeWhy:
      'Gluten is round and bouncy like frosting lettering; Nunito Sans keeps the address and times easy to read.',
    headline: 'A shower for Little Fig',
    subcopy:
      'Join us to celebrate Maya and Sam before the baby arrives in June. Brunch, a few games, and a lot of tiny socks.',
    cta: 'RSVP',
    pages: [
      {
        path: '/',
        title: 'Shower',
        sections:
          'hero with date and place, details, RSVP, registries, diaper fund, games, hosts',
      },
      {
        path: '/rsvp',
        title: 'RSVP',
        sections: 'the RSVP form and the deadline',
      },
    ],
    layout: [
      'Small top bar: Little Fig, Details, RSVP, Registry',
      'Centered hero: a drawn fig mobile, the headline, date, time and place',
      'Details cards: when, where (with a map link), parking, video link for remote guests',
      'RSVP form band with the reply-by date',
      'Registry list of store links, then the diaper fund buttons',
      'Games: two short games guests can try ahead (baby photo guess, name the song), as cards',
      'Footer with hosts’ names and a contact email',
    ],
    collections: [],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A guest replies.',
        fields:
          'name, email, attending (in person, by video, can’t make it), number of guests, dietary needs, a note for the parents',
      },
    ],
    outbound: [
      'Video call link for remote guests (Zoom, Google Meet or FaceTime), shown on the page.',
    ],
    registry: true,
    cashFunds: true,
    components: [
      'Detail card with an icon drawn in the palette (calendar, pin, video)',
      'Registry store row: store name, a one-line note, Open registry button',
      'Fund button group for Venmo, PayPal and Zelle',
    ],
    interactions: [
      'Add to calendar button that downloads an .ics file for the shower',
      'After the RSVP deadline the form says replies are closed and gives the hosts’ email',
    ],
    signatureMotion:
      'the drawn mobile above the headline sways gently, as if a window were open.',
    avoid:
      'Pink-or-blue stereotypes, stork and diaper-pin clip art, gender guessing in the copy unless the parents ask for it, and asking guests for their home address.',
  },
  {
    id: 'garden-party-bridal-shower',
    name: 'Garden Party for Priya',
    summary: 'Garden bridal shower site',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a bridal shower garden party that gives the plan for the afternoon, takes RSVPs with tea or sparkling choice, links to the couple’s registry and asks guests for a recipe for the family cookbook.',
    audience: [
      'Guests invited by the maid of honor',
      'The bride’s family organizing food',
      'The hosts keeping the headcount',
    ],
    mood: 'Fresh and botanical, like a pressed-flower garden table: celadon, a sage-olive green and a peony blush, with fine serif lettering.',
    imagery:
      'Botanical line drawings in olive and blush, a table set outdoors, or the couple’s own photo in an oval frame.',
    spacing: 'Airy and symmetrical: centered blocks, 96px between sections.',
    palette: [
      { role: 'celadon paper', hex: '#f3f1ea' },
      { role: 'garden ink', hex: '#2f3a2f' },
      { role: 'sage olive', hex: '#5e6f41' },
      { role: 'peony', hex: '#f2cfc1' },
    ],
    tokens: {
      background: '#f3f1ea',
      foreground: '#2f3a2f',
      primary: '#5e6f41',
      accent: '#f2cfc1',
    },
    corners: [999, 18, 999],
    display: {
      family: 'Bodoni Moda',
      axis: 'wght@400;700',
      use: 'names, headlines and the itinerary times',
    },
    body: {
      family: 'Jost',
      axis: 'wght@400;500',
      use: 'details, forms and the registry list',
    },
    typeWhy:
      'Bodoni’s fine hairlines suit a printed garden-party invitation; Jost’s geometric calm balances it.',
    headline: 'Tea in the garden for Priya',
    subcopy:
      'Saturday, April 18, from 2 to 5 at the Linwood house. Wear something you can sit on the grass in.',
    cta: 'Reply by April 1',
    pages: [
      {
        path: '/',
        title: 'Shower',
        sections: 'hero, the afternoon, RSVP, registry, recipe cookbook, hosts',
      },
      {
        path: '/cookbook',
        title: 'Family cookbook',
        sections: 'what to send and the recipe form',
      },
    ],
    layout: [
      'Top bar with Priya’s initial in a wreath and three links',
      'Centered hero: an oval-framed photo, the headline and date in Bodoni',
      'The afternoon: a short timeline of the plan (arrival, tea, games, gifts) with times',
      'RSVP form with tea or sparkling choice',
      'Registry list of store links',
      'Cookbook invitation card with a link to the recipe form',
      'Footer with hosts and directions link',
    ],
    collections: [],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A guest replies.',
        fields:
          'name, email, attending (yes or no), drink (tea, sparkling, neither), dietary needs, message for Priya',
      },
      {
        name: 'recipe',
        purpose: 'A guest sends a recipe for the family cookbook.',
        fields: 'name, recipe title, ingredients, method, the story behind it',
      },
    ],
    outbound: [],
    registry: true,
    components: [
      'Oval photo frame with a hand-drawn botanical border in SVG',
      'Itinerary timeline with times in Bodoni and steps in Jost',
      'Registry store row with an Open registry button',
    ],
    interactions: [
      'Add to calendar for the afternoon',
      'Recipe form saves a draft in the browser while it is being typed',
    ],
    signatureMotion:
      'the botanical border draws itself around the oval frame once, stroke by stroke.',
    avoid:
      'Lingerie or bachelorette jokes, a cost-split section, glitter textures, and script fonts for body text.',
  },
  {
    id: 'remembering-ruth-alvarez',
    name: 'Remembering Ruth Alvarez',
    summary: 'Family memorial site',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a memorial site that shares Ruth’s life and the service details, lets people say they will attend or watch the livestream, collects memories for the family, and points to the charity in her name.',
    audience: [
      'Family and friends, many hearing the news through this link',
      'People who cannot travel and will watch the livestream',
      'The family, who read every memory',
    ],
    mood: 'Quiet, warm and dignified, like a printed service program: soft stone, deep slate, and a single muted blue. Nothing bright, nothing animated beyond a breath.',
    imagery:
      'Photos of Ruth across her life, chosen by the family, in a gentle sepia-free treatment; plenty of space around each.',
    spacing: 'Slow: a single column at a 60ch measure, 120px between sections.',
    palette: [
      { role: 'soft stone', hex: '#f5f3ef' },
      { role: 'slate', hex: '#2a2a28' },
      { role: 'dusk blue', hex: '#4f5d6b' },
      { role: 'linen', hex: '#e8e2d6' },
    ],
    tokens: {
      background: '#f5f3ef',
      foreground: '#2a2a28',
      primary: '#4f5d6b',
      accent: '#e8e2d6',
    },
    corners: [4, 8, 8],
    display: {
      family: 'EB Garamond',
      axis: 'wght@400;600',
      use: 'her name, headings and the obituary',
    },
    body: {
      family: 'Alegreya Sans',
      axis: 'wght@400;600',
      use: 'service details, forms and memories',
    },
    typeWhy:
      'Garamond reads like a printed program and stays readable at length; Alegreya Sans keeps times and addresses unmistakable.',
    headline: 'Ruth Alvarez, 1941 to 2026',
    subcopy:
      'Teacher, gardener and the best listener any of us knew. We will celebrate her life on Saturday, November 14.',
    cta: 'Service details',
    pages: [
      {
        path: '/',
        title: 'Ruth',
        sections:
          'portrait and dates, obituary, service details, livestream, memories, donations',
      },
      {
        path: '/life',
        title: 'Her life',
        sections: 'a timeline of her life with photos',
      },
      {
        path: '/memories',
        title: 'Memories',
        sections: 'memories the family has shared, and the form to add one',
      },
    ],
    layout: [
      'Simple header: her name, Her life, Memories, Service',
      'Centered hero: a portrait, her name and years, one line from the family',
      'Obituary text in a single column',
      'Service details cards: celebration of life, reception, livestream, with times and places',
      'Attending form for the service and reception',
      'Memories list: a few the family has chosen, and a link to share one',
      'Donations: the charity in her name, then a footer with a family contact',
    ],
    collections: [
      {
        file: 'timeline',
        record: 'a moment: year, title, photo, caption',
      },
      {
        file: 'memories',
        record:
          'a memory the family chose to show: from (first name and relation), text, photo',
      },
    ],
    forms: [
      {
        name: 'attending',
        purpose: 'Someone says they will come or watch.',
        fields:
          'name, email, attending (service, reception, both, watching online), number of people',
      },
      {
        name: 'memory',
        purpose:
          'Someone shares a memory with the family; it is shown only if the family adds it.',
        fields:
          'name, how you knew Ruth, the memory, may we share it here (yes or no)',
      },
    ],
    outbound: [
      'Livestream link (YouTube, Zoom or the funeral home’s stream), shown from an hour before.',
      'Donations: the charity’s own donation page for gifts in her name.',
      'Flowers: the funeral home’s flower page, if the family wants one.',
    ],
    components: [
      'Portrait with dates set in Garamond small caps',
      'Service card with an add-to-calendar link and a directions link',
      'Memory card: the words first, the name and relation after',
    ],
    interactions: [
      'The livestream card shows "Watch now" during the service and the recording link after, if the family adds one',
      'The memory form says plainly that the family reads every memory and chooses which to show',
    ],
    signatureMotion:
      'the portrait fades in slowly over two seconds on first load, and nothing else moves.',
    avoid:
      'Doves, candles or angel clip art, a guestbook that publishes posts without the family seeing them, ads, and cheerful color.',
  },
  {
    id: 'okafor-family-reunion',
    name: 'Okafor Family Reunion',
    summary: 'Three-day family reunion site with dues',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a three-day family reunion that gives every branch of the family the schedule, takes RSVPs with headcount and T-shirt sizes, collects dues through a payment app, and keeps the family tree and photos in one place.',
    audience: [
      'Relatives of every generation, from teenagers to great-aunts',
      'Branch organizers collecting RSVPs for their households',
      'The reunion committee',
    ],
    mood: 'Joyful and generous, like a summer cookout banner: warm cream, a deep cocoa, burnt orange and a family-tree green.',
    imagery:
      'Family photos old and new side by side, a group photo from the last reunion, and a hand-drawn family tree in the palette.',
    spacing: 'Lively: 80px between sections, photos in overlapping stacks.',
    palette: [
      { role: 'cookout cream', hex: '#fff4e3' },
      { role: 'cocoa', hex: '#2b1d12' },
      { role: 'burnt orange', hex: '#a8401a' },
      { role: 'tree green', hex: '#2f7d5b' },
    ],
    tokens: {
      background: '#fff4e3',
      foreground: '#2b1d12',
      primary: '#a8401a',
      accent: '#2f7d5b',
    },
    corners: [8, 20, 32],
    display: {
      family: 'Shrikhand',
      axis: '',
      use: 'the family name and headlines',
    },
    body: {
      family: 'Signika',
      axis: 'wght@400;600',
      use: 'schedule, forms and body',
    },
    typeWhy:
      'Shrikhand’s bold italic swash feels like a banner over the picnic tables; Signika is sturdy and easy for every generation to read.',
    headline: 'The Okafors are coming home',
    subcopy:
      'July 9 to 11, 2027 in Charlotte. Three days, five generations, one very long table.',
    cta: 'RSVP for your household',
    pages: [
      {
        path: '/',
        title: 'Reunion',
        sections:
          'hero, the weekend at a glance, schedule, RSVP, dues, hotel, family tree, photos',
      },
      {
        path: '/schedule',
        title: 'Schedule',
        sections: 'each day hour by hour',
      },
      {
        path: '/family',
        title: 'Family tree',
        sections: 'the branches and who is in each',
      },
      {
        path: '/photos',
        title: 'Photos',
        sections: 'albums by year, each with its page',
      },
    ],
    layout: [
      'Top bar: Okafor Reunion, Schedule, Family, Photos, and RSVP',
      'Hero: the family name in Shrikhand over a stack of overlapping photos from different decades',
      'The weekend at a glance: three day cards (Friday welcome, Saturday picnic and banquet, Sunday service and brunch)',
      'RSVP form for a whole household with T-shirt sizes',
      'Dues stats: what dues cover and the amounts by age, with payment app buttons',
      'Hotel block card with the group code and the booking deadline',
      'Family tree preview and a footer with the committee contact',
    ],
    collections: [
      {
        file: 'events',
        record: 'a schedule item: day, start, end, title, place, what to bring',
      },
      {
        file: 'branches',
        record:
          'a branch of the family: name (after its eldest), members by first name, organizer',
      },
      {
        file: 'albums',
        record: 'a photo album: year, place, photos with captions',
        page: '/photos/<slug>',
      },
    ],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A household replies.',
        fields:
          'household contact name, email, phone, branch (select), adults, children under 12, names attending, T-shirt sizes and counts, events attending (checkboxes), dietary needs',
      },
    ],
    outbound: [
      'Hotel block: the hotel’s group booking link with the code.',
      'Dues: the committee’s payment app links, as gift fund buttons.',
    ],
    cashFunds: true,
    components: [
      'Photo stack: three to five photos overlapping at slight angles',
      'Day card with the day’s events and a dress note',
      'Family tree drawn in SVG from branches.json, readable as a list for screen readers',
    ],
    interactions: [
      'Schedule days as tabs on phones',
      'Hotel card shows the days left on the room block',
    ],
    signatureMotion:
      'the hero photo stack fans out a little as the page loads, like photos spread on a table.',
    avoid:
      'Generic stock family photos, African print clichés unless the family supplies their own, tiny type, and asking for children’s birthdates.',
  },
  {
    id: 'westfield-class-of-2017',
    name: 'Westfield High, Class of 2017',
    summary: 'Ten-year class reunion with tickets and classmate updates',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a ten-year high school reunion that sells tickets through the organizers’ ticket page, finds classmates, shares "where are they now" updates, and remembers classmates who have passed.',
    audience: [
      'Classmates deciding whether to go',
      'Classmates who lost touch and want to be found',
      'The reunion committee',
    ],
    mood: 'Varsity and nostalgic, like a letter jacket in navy and gold: athletic block type, yearbook grids, a little cheek.',
    imagery:
      'Yearbook photos and candids from 2017 next to new ones; the school’s mascot drawn simply, never a real school’s logo.',
    spacing: 'Yearbook-tight grids, 72px between sections.',
    palette: [
      { role: 'varsity navy', hex: '#0e1b33' },
      { role: 'chalk', hex: '#f4f1e8' },
      { role: 'gold', hex: '#f2b630' },
      { role: 'jersey blue', hex: '#1d3157' },
    ],
    tokens: {
      background: '#0e1b33',
      foreground: '#f4f1e8',
      primary: '#f2b630',
      card: '#1d3157',
    },
    corners: [4, 10, 16],
    display: {
      family: 'Graduate',
      axis: '',
      use: 'the class year, headlines and section titles',
    },
    body: {
      family: 'Saira',
      axis: 'wght@400;600',
      use: 'body, updates and forms',
    },
    typeWhy:
      'Graduate is cut like collegiate block lettering on a jacket; Saira’s squared shapes fit yearbook grids and echo the jacket lettering.',
    headline: 'Ten years. One night. Class of 2017.',
    subcopy:
      'Saturday, October 9, 2027 at the Riverside Ballroom. Dinner, a DJ who will play the songs, and everyone you meant to text.',
    cta: 'Get tickets',
    pages: [
      {
        path: '/',
        title: 'Reunion',
        sections:
          'hero, the night, tickets, where are they now, find a classmate, in memory',
      },
      {
        path: '/updates',
        title: 'Where are they now',
        sections: 'classmates’ updates',
      },
      {
        path: '/find',
        title: 'Find a classmate',
        sections: 'the list of classmates we cannot reach, and a tip form',
      },
      {
        path: '/in-memory',
        title: 'In memory',
        sections: 'classmates who have passed',
      },
    ],
    layout: [
      'Nav: the class year in Graduate, Updates, Find a classmate, In memory, and Get tickets',
      'Hero: "2017" huge in gold block letters over a navy field, the headline and the date',
      'The night: three cards (dinner, music, the photo booth) with times',
      'Tickets pricing: early, regular and plus-one, linking to the ticket page',
      'Where are they now grid of yearbook-style cards with then and now photos',
      'Find a classmate list of names with a "know where they are" form',
      'In memory list, then footer with committee email',
    ],
    collections: [
      {
        file: 'updates',
        record:
          'an update a classmate sent and agreed to share: name, then photo, now photo, city, a few lines',
      },
      {
        file: 'missing',
        record:
          'a classmate the committee cannot reach: name as in the yearbook',
      },
      {
        file: 'memory',
        record: 'a classmate who has passed: name, a few words, photo',
      },
    ],
    forms: [
      {
        name: 'update',
        purpose: 'A classmate shares an update for the site.',
        fields:
          'name in 2017, name now, email, city, what you have been up to, may we post it (yes or no)',
      },
      {
        name: 'classmate-tip',
        purpose: 'Someone helps find a classmate.',
        fields:
          'your name, classmate’s name, how to reach them or who might know',
      },
    ],
    outbound: [
      'Tickets: the committee’s ticketing page (Eventbrite, Ticket Tailor or a payment app).',
    ],
    components: [
      'Yearbook card: then and now photos side by side with name and city',
      'Ticket tier card with what is included and a Buy button',
      'Jersey-number style counter of classmates coming, entered by the committee',
    ],
    interactions: [
      'Search box filters the find-a-classmate list as you type',
      'Updates are shown only once the committee adds them to the collection',
    ],
    signatureMotion:
      'the gold "2017" stamps into the hero with a short, heavy scale-down like a letter pressed into felt.',
    avoid:
      'Any real school’s name, crest or mascot, posting classmates’ contact details, a public list of who bought tickets, and sports-photo stock.',
  },
  {
    id: 'jo-turns-forty',
    name: 'Jo Turns 40',
    summary: 'Fortieth birthday party site with song requests',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a fortieth birthday party that sets the tone, takes RSVPs with plus-ones, collects song requests for the playlist, and offers a gift fund to a cause instead of presents.',
    audience: [
      'Friends from every part of Jo’s life',
      'Partners and plus-ones who need the details too',
      'The friend throwing the party',
    ],
    mood: 'A dance floor at midnight: black, a hot red-orange and a mint flash, big confident type, a little disco.',
    imagery:
      'Photos of Jo through the decades in high-contrast duotone, and a mirror-ball shape drawn in CSS.',
    spacing:
      'Dense and loud: 64px between sections, type that fills the width.',
    palette: [
      { role: 'after dark', hex: '#101010' },
      { role: 'flash white', hex: '#f5f5f0' },
      { role: 'hot coral', hex: '#ff5a36' },
      { role: 'mint flash', hex: '#3de0b0' },
    ],
    tokens: {
      background: '#101010',
      foreground: '#f5f5f0',
      primary: '#ff5a36',
      card: '#1d1d1b',
      accent: '#3de0b0',
    },
    corners: [999, 20, 28],
    display: {
      family: 'Rammetto One',
      axis: '',
      use: 'the big "40", headlines and labels',
    },
    body: {
      family: 'Pathway Extreme',
      axis: 'wght@400;600',
      use: 'details, forms and the song list',
    },
    typeWhy:
      'Rammetto One is chunky and cheerful at huge sizes; Pathway Extreme stays readable on a dark background.',
    headline: 'Forty looks good on Jo',
    subcopy:
      'Friday, June 4, from 8 PM at the Lantern Room. Dress to dance. We will be up late.',
    cta: 'Count me in',
    pages: [
      {
        path: '/',
        title: 'Party',
        sections:
          'hero, the details, RSVP, song requests, forty things about Jo, gift fund',
      },
    ],
    layout: [
      'Tiny top bar with a mirror-ball mark and Count me in',
      'Hero: a huge "40" in Rammetto One with duotone photos of Jo through the decades behind it',
      'Details cards: where, when, dress code, getting home safely',
      'RSVP form with plus-one',
      'Song requests form and the list of requests so far, as the host adds them',
      'Forty things about Jo: a numbered list in two columns',
      'Gift fund: give to Jo’s chosen cause instead of a present, and a footer',
    ],
    collections: [
      {
        file: 'songs',
        record:
          'a requested song the host added: title, artist, requested by (first name)',
      },
    ],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A guest replies.',
        fields: 'name, email, coming (yes or no), plus-one name, dietary needs',
      },
      {
        name: 'song-request',
        purpose: 'A guest asks for a song.',
        fields: 'your first name, song title, artist, why',
      },
    ],
    outbound: [
      'Gift fund: Jo’s chosen charity’s donation page, and the host’s payment app for a group gift.',
      'Venue map link and a ride-share note.',
    ],
    cashFunds: true,
    components: [
      'Mirror ball drawn in CSS with a conic gradient and tiles',
      'Duotone photo strip of Jo by decade (the 90s, 2000s, 2010s, 2020s)',
      'Numbered list with oversized coral numerals',
    ],
    interactions: [
      'Add to calendar for the party',
      'The details card shows the night’s countdown in days',
    ],
    signatureMotion:
      'light flecks from the mirror ball drift slowly across the hero, as if a real ball were turning above the page.',
    avoid:
      '"Over the hill" jokes, gravestone or walker clip art, balloons as icons, and a photo of Jo they did not choose.',
  },
  {
    id: 'ellen-and-walt-golden-anniversary',
    name: 'Ellen and Walt, Fifty Years',
    summary: 'Fiftieth anniversary party site',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a fiftieth wedding anniversary party, organized by the children, that tells the couple’s story in pictures, takes RSVPs, and collects letters and memories for a keepsake book.',
    audience: [
      'Family and longtime friends, many in their seventies and eighties',
      'Grandchildren helping relatives reply',
      'The couple’s children organizing',
    ],
    mood: 'Golden and gracious, like a cream-and-gilt invitation in a keepsake box: warm ivory, deep walnut and an old-gold accent.',
    imagery:
      'Their wedding photo from 1977 next to a recent one, and photos from the decades between in a simple timeline.',
    spacing:
      'Large and easy: 20px body text, 112px between sections, nothing small.',
    palette: [
      { role: 'ivory', hex: '#fbf7ee' },
      { role: 'walnut', hex: '#3a2e1c' },
      { role: 'old gold', hex: '#7e5f17' },
      { role: 'champagne', hex: '#ecdcb1' },
    ],
    tokens: {
      background: '#fbf7ee',
      foreground: '#3a2e1c',
      primary: '#7e5f17',
      accent: '#ecdcb1',
    },
    corners: [2, 6, 10],
    display: {
      family: 'Gilda Display',
      axis: '',
      use: 'names, decade headings and headlines',
    },
    body: {
      family: 'Cabin',
      axis: 'wght@400;600',
      use: 'details, forms and captions, set large',
    },
    typeWhy:
      'Gilda Display has the poise of an engraved invitation; Cabin at 20px is plain and easy for older eyes.',
    headline: 'Fifty years of Ellen and Walt',
    subcopy:
      'Their children invite you to a lunch in their honor on Sunday, August 22, at the Oakmont Grange.',
    cta: 'Reply',
    pages: [
      {
        path: '/',
        title: 'Celebration',
        sections:
          'hero with then and now photos, their story, the lunch, RSVP, letters for the book',
      },
      {
        path: '/story',
        title: 'Their story',
        sections: 'a timeline by decade with photos',
      },
      {
        path: '/letters',
        title: 'Letters',
        sections: 'what to write and the letter form',
      },
    ],
    layout: [
      'Header: E & W monogram, Their story, Letters, Reply',
      'Split hero: their 1977 wedding photo and a recent photo side by side, the headline beneath',
      'Their story timeline: one line and a photo per decade',
      'The lunch details: time, place, parking and an accessible entrance note',
      'RSVP form with large fields',
      'Letters for the keepsake book: an invitation card linking to the form',
      'Footer with the children’s contact phone numbers',
    ],
    collections: [
      {
        file: 'story',
        record: 'a decade: years, title, photo, caption',
      },
    ],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A guest replies, often on behalf of a couple.',
        fields:
          'names attending, email or phone, attending (yes or no), lunch choice (chicken, fish, vegetarian), needs (wheelchair access, hearing loop, other)',
      },
      {
        name: 'letter',
        purpose: 'A guest writes a letter or memory for the keepsake book.',
        fields: 'your name, how you know them, your letter',
      },
    ],
    outbound: [],
    components: [
      'Then-and-now photo pair with years beneath each',
      'Decade timeline with gold year markers',
      'Large-field form with a phone option for people who do not use email',
    ],
    interactions: [
      'Text size control in the header (normal, larger)',
      'The letter form says the book is printed after the party and nothing is posted online',
    ],
    signatureMotion:
      'a thin gold line draws down the story timeline as the reader scrolls, joining the decades.',
    avoid:
      'Wedding-bell clip art, a registry (gifts are discouraged unless the family adds a note), small gray text, and cursive body type.',
  },
  {
    id: 'valentina-quince',
    name: 'Valentina’s Quinceañera',
    summary: 'Quinceañera site in English and Spanish',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a bilingual site for a quinceañera that gives the mass and reception details, introduces the court and padrinos, takes RSVPs for the whole family, and shares the registry and gift fund.',
    audience: [
      'Family across two countries, reading in Spanish or English',
      'Padrinos and the court checking their roles',
      'The family, who need numbers for the hall',
    ],
    mood: 'Celebratory and elegant, like a ball gown and a cathedral door: rose blush, a deep berry and marigold gold.',
    imagery:
      'Valentina’s portrait session, the church, papel picado shapes drawn in the palette; no generic tiara clip art.',
    spacing: 'Formal and centered: 96px between sections, symmetrical columns.',
    palette: [
      { role: 'rose blush', hex: '#fff5f8' },
      { role: 'berry ink', hex: '#3a0f24' },
      { role: 'deep berry', hex: '#a3134f' },
      { role: 'marigold', hex: '#f2c14e' },
    ],
    tokens: {
      background: '#fff5f8',
      foreground: '#3a0f24',
      primary: '#a3134f',
      accent: '#f2c14e',
    },
    corners: [999, 24, 48],
    display: {
      family: 'Yeseva One',
      axis: '',
      use: 'her name, headlines and section titles',
    },
    body: {
      family: 'Asap',
      axis: 'wght@400;700',
      use: 'details, the court list and forms, in both languages',
    },
    typeWhy:
      'Yeseva One is a high-contrast display face with a ballroom flourish; Asap has full Spanish accents and reads cleanly in both languages.',
    headline: 'Mis XV años: Valentina',
    subcopy:
      'Acompáñanos el sábado 12 de junio. Misa a las 2:00 PM en San José y recepción a las 6:00 PM en el Salón Las Palmas.',
    cta: 'Confirma tu asistencia',
    pages: [
      {
        path: '/',
        title: 'Quinceañera',
        sections:
          'hero, mass and reception, RSVP, court and padrinos, registry, gift fund, gallery',
      },
      {
        path: '/court',
        title: 'Court and padrinos',
        sections: 'the court with photos, and the padrinos with their roles',
      },
      {
        path: '/gallery',
        title: 'Gallery',
        sections: 'portrait session photos',
      },
    ],
    layout: [
      'Header: V in a papel picado frame, Details, Court, Gallery, the language switch, and RSVP',
      'Centered hero: portrait in an arched frame, her name in Yeseva One, the date',
      'Mass and reception cards with times, addresses and dress code',
      'RSVP form for a family with number of adults and children',
      'Court and padrinos grid of portraits with names and roles',
      'Registry list of store links and the gift fund buttons',
      'Gallery strip and footer with the family’s contact',
    ],
    collections: [
      {
        file: 'court',
        record: 'a member of the court: name, role (chambelán, dama), photo',
      },
      {
        file: 'padrinos',
        record:
          'padrinos: names, role (de velación, de pastel, de muñeca and others)',
      },
    ],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A family replies in either language.',
        fields:
          'family name, contact name, email or phone, attending (mass, reception, both, neither), adults, children, dietary needs, message for Valentina',
      },
    ],
    outbound: ['Directions links to the church and the hall.'],
    registry: true,
    cashFunds: true,
    languages: ['Spanish'],
    components: [
      'Papel picado garland drawn in SVG in berry and marigold',
      'Event card with an add-to-calendar link',
      'Court card with a round portrait and role',
    ],
    interactions: [
      'Language switch keeps the reader on the same section',
      'Countdown to the day in the hero',
    ],
    signatureMotion:
      'the papel picado garland at the top sways lightly, as if a breeze had come through the hall doors.',
    avoid:
      'Tiara and slipper clip art, Disney-princess styling, sombrero or cactus clichés, and English-only forms.',
  },
  {
    id: 'noa-bat-mitzvah',
    name: 'Noa’s Bat Mitzvah',
    summary: 'Bat mitzvah site with a mitzvah project',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a bat mitzvah that gives the Shabbat service and party details, takes RSVPs per event, explains Noa’s Torah portion and mitzvah project, and links the tzedakah fund for that project.',
    audience: [
      'Family and family friends, some new to a synagogue service',
      'Noa’s friends, invited to the party',
      'The family, who need counts for each event',
    ],
    mood: 'Bright and thoughtful, like morning light in a sanctuary: pale sky, deep blue and a warm gold, with type that sets Hebrew and English side by side.',
    imagery:
      'Noa’s own photos, a simple geometric pattern drawn from a star, and the colors of the tallit she chose.',
    spacing:
      'Clear and calm: 88px between sections, two-column bilingual headings.',
    palette: [
      { role: 'morning sky', hex: '#f2f6fb' },
      { role: 'deep ink', hex: '#14243b' },
      { role: 'tallit blue', hex: '#2f5fa7' },
      { role: 'warm gold', hex: '#e6b84a' },
    ],
    tokens: {
      background: '#f2f6fb',
      foreground: '#14243b',
      primary: '#2f5fa7',
      accent: '#e6b84a',
    },
    corners: [6, 14, 22],
    display: {
      family: 'Frank Ruhl Libre',
      axis: 'wght@500;700',
      use: 'headlines and the portion name, in Hebrew and English',
    },
    body: {
      family: 'Assistant',
      axis: 'wght@400;600',
      use: 'details, forms and body, in Hebrew and English',
    },
    typeWhy:
      'Frank Ruhl Libre is a classic Hebrew text face with a matching Latin; Assistant covers both scripts for body text so they sit evenly together.',
    headline: 'Noa is becoming a bat mitzvah',
    subcopy:
      'Please join us for Shabbat morning services on Saturday, May 8 at Temple Beth Shalom, and the celebration that evening.',
    cta: 'RSVP',
    pages: [
      {
        path: '/',
        title: 'Bat mitzvah',
        sections:
          'hero, service, party, RSVP, Noa’s portion, mitzvah project, hotel',
      },
      {
        path: '/service',
        title: 'The service',
        sections: 'what happens at the service, for guests new to it',
      },
      {
        path: '/project',
        title: 'Mitzvah project',
        sections: 'what Noa is doing and how to help',
      },
    ],
    layout: [
      'Header: Noa in Hebrew and English, Service, Party, Project, RSVP',
      'Hero: a geometric star pattern in tallit blue and gold, the headline, date and place',
      'Event cards: Shabbat service, kiddush lunch, evening party, each with time and place',
      'RSVP form per event',
      'Noa’s portion: its name in Hebrew and English and a few lines in her words',
      'Mitzvah project card with the tzedakah fund link',
      'Hotel block and footer with family contact',
    ],
    collections: [],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A household replies for each event.',
        fields:
          'names, email, service (yes or no), kiddush lunch (yes or no), evening party (yes or no), number attending each, dietary needs (kosher, vegetarian, allergies)',
      },
    ],
    outbound: [
      'Tzedakah: the charity’s donation page for Noa’s mitzvah project.',
      'Hotel block booking link.',
      'The synagogue’s livestream, if the family adds it.',
    ],
    cashFunds: true,
    components: [
      'Bilingual heading: Hebrew right-to-left beside English, set with dir attributes',
      'Event card with a dress note for the service',
      'Geometric pattern drawn in SVG, decorative and hidden from screen readers',
    ],
    interactions: [
      'Add to calendar for each event',
      'A plain-words guide to the service opens from the service card',
    ],
    signatureMotion:
      'the star pattern in the hero turns very slowly, a full turn every minute.',
    avoid:
      'Cartoon Torah scrolls, a "party theme" taking over the service details, photos on the service page during Shabbat if the family asks, and Hebrew set in a font without Hebrew.',
  },
  {
    id: 'marcus-graduation-party',
    name: 'Marcus Graduates',
    summary: 'Graduation party site',
    category: 'celebrations',
    useCase: 'events',
    purpose:
      'a site for a high school graduation open house that gives the ceremony and party details, takes RSVPs with times guests plan to drop in, shows where Marcus is headed next, and offers a grad fund for college.',
    audience: [
      'Family, neighbors and teachers dropping by the open house',
      'Friends from school',
      'The parents planning food for the afternoon',
    ],
    mood: 'Proud and bold, like a team pennant on the garage: off-white, near-black, a forest green and a highlighter yellow.',
    imagery:
      'Marcus’s senior photos, one from kindergarten, and a pennant shape in the palette.',
    spacing:
      'Bold and simple: 72px between sections, a big-number style for the year.',
    palette: [
      { role: 'diploma white', hex: '#f6f6f2' },
      { role: 'gown black', hex: '#121212' },
      { role: 'forest green', hex: '#146c43' },
      { role: 'highlighter', hex: '#f1d302' },
    ],
    tokens: {
      background: '#f6f6f2',
      foreground: '#121212',
      primary: '#146c43',
      accent: '#f1d302',
    },
    corners: [0, 4, 8],
    display: {
      family: 'Alfa Slab One',
      axis: '',
      use: 'the year, his name and headlines',
    },
    body: {
      family: 'Mukta',
      axis: 'wght@400;600',
      use: 'details, forms and body',
    },
    typeWhy:
      'Alfa Slab One is sturdy and collegiate like a varsity letter; Mukta is plain and even beside it, so the details read easily.',
    headline: 'Marcus, Class of 2027',
    subcopy:
      'Come by the open house on Saturday, June 12, any time from 1 to 5. Food, yard games and congratulations.',
    cta: 'Let us know you are coming',
    pages: [
      {
        path: '/',
        title: 'Open house',
        sections:
          'hero, ceremony, open house, RSVP, what is next, then and now, grad fund',
      },
    ],
    layout: [
      'Top bar: MARCUS 27 in Alfa Slab One and RSVP',
      'Hero: a pennant shape with "2027", the headline and the open house time',
      'Ceremony and open house cards with times, places and parking',
      'RSVP form with a drop-in time window',
      'What is next: the college, the major, and one line in his words',
      'Then and now: kindergarten and senior photos side by side',
      'Grad fund buttons and a footer with family contact',
    ],
    collections: [],
    forms: [
      {
        name: 'rsvp',
        purpose: 'A guest says when they will stop by.',
        fields:
          'name, email, number of people, window (when you will drop by: 1-2, 2-3, 3-4, 4-5), note for Marcus',
        slots: {
          field: 'window',
          options: { '1-2': 40, '2-3': 40, '3-4': 40, '4-5': 40 },
        },
      },
    ],
    outbound: ['Ceremony livestream from the school, if there is one.'],
    cashFunds: true,
    components: [
      'Pennant drawn in CSS clip-path with the year',
      'Then-and-now photo pair with a highlighter underline on the captions',
      'Time window radio group that shows how full each hour is',
    ],
    interactions: [
      'Time windows read the slots endpoint so the parents can spread arrivals across the afternoon',
      'Add to calendar for the open house',
    ],
    signatureMotion:
      'the pennant flutters once on load, from the pole outward, and settles.',
    avoid:
      'Mortarboard clip art, confetti everywhere, a real school’s name or colors unless the family adds them, and "the tassel was worth the hassle".',
  },

  // Service businesses the catalog lacked (D305); health sites collect no health data (D303)
  {
    id: 'tempo-cycle-studio',
    name: 'Tempo Cycle Studio',
    summary: 'Indoor cycling and strength studio with a class timetable',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for an indoor cycling and strength studio that puts this week’s timetable first, sells the intro offer, introduces the instructors and sends members to the studio’s booking app to reserve a bike.',
    audience: [
      'Newcomers looking for a first class',
      'Members checking today’s timetable',
      'Corporate wellness leads',
    ],
    mood: 'High-energy and nocturnal, like a dark room lit by one neon strip: black, a volt yellow-green and white type that hits hard.',
    imagery:
      'Motion-blurred class photos in the studio’s own lighting, close-ups of pedals and hands; no models in a white void.',
    spacing: 'Tight and rhythmic: 64px between sections, timetable rows 56px.',
    palette: [
      { role: 'studio black', hex: '#111111' },
      { role: 'white', hex: '#f2f2f2' },
      { role: 'volt', hex: '#d7ff3a' },
      { role: 'graphite', hex: '#1f1f1f' },
    ],
    tokens: {
      background: '#111111',
      foreground: '#f2f2f2',
      primary: '#d7ff3a',
      card: '#1f1f1f',
    },
    corners: [999, 12, 20],
    display: {
      family: 'Big Shoulders Display',
      axis: 'wght@700;900',
      use: 'headlines, class names and big times',
    },
    body: {
      family: 'Exo 2',
      axis: 'wght@400;600',
      use: 'timetable details, prices and body',
    },
    typeWhy:
      'Big Shoulders Display is tall and condensed like gym signage, so class names fit in a timetable cell; Exo 2’s squared, technical shapes read like a bike console on black.',
    headline: 'Ride hard. Lift smart. Repeat.',
    subcopy:
      'Forty-five minute rides and strength classes in Fairview, from 6 AM. Your first three classes are $30.',
    cta: 'Claim the intro offer',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, today’s timetable, class types, intro offer, instructors, pricing, location',
      },
      {
        path: '/timetable',
        title: 'Timetable',
        sections: 'the week by day, with filters by class type and instructor',
      },
      {
        path: '/classes',
        title: 'Classes',
        sections: 'each class type with its page',
      },
      {
        path: '/instructors',
        title: 'Instructors',
        sections: 'each instructor with their page and classes',
      },
      {
        path: '/pricing',
        title: 'Pricing',
        sections: 'intro offer, class packs and memberships, FAQ',
      },
    ],
    layout: [
      'Nav: wordmark, Timetable, Classes, Instructors, Pricing, and Book a bike',
      'Full-bleed video hero: a looping, muted class clip with the headline in Big Shoulders Display',
      'Today’s timetable list: time, class, instructor, length and a Book button',
      'Class types grid: Ride, Ride + Lift, Strength, Recovery',
      'Intro offer band in volt with the price and what it includes',
      'Instructors grid with portraits and their signature class',
      'Pricing table: packs and memberships',
      'Footer with address, hours, parking and the booking app links',
    ],
    collections: [
      {
        file: 'classes',
        record:
          'a class type: name, length, intensity (1 to 5), what to expect, what to bring',
        page: '/classes/<slug>',
      },
      {
        file: 'instructors',
        record: 'an instructor: name, photo, bio, music style, classes',
        page: '/instructors/<slug>',
      },
      {
        file: 'timetable',
        record:
          'a weekly slot: day, start, class (slug), instructor (slug), room, booking link',
      },
    ],
    forms: [
      {
        name: 'corporate',
        purpose: 'A company asks about group classes.',
        fields: 'name, company, email, group size, preferred times, message',
      },
    ],
    outbound: [
      'Booking: the studio’s booking app (Mindbody, Momence, Glofox or Mariana Tek) for each class and the intro offer. The site shows the timetable from content and never takes a reservation itself.',
    ],
    components: [
      'Timetable row: big start time, class name, instructor avatar, length, and a Book link',
      'Intensity meter of five bars',
      'Day switcher as a horizontal chip row, today first',
    ],
    interactions: [
      'Timetable filters by class type and instructor, kept in the address',
      'Today’s list hides classes that have already started',
    ],
    signatureMotion:
      'a thin volt line races left to right under the hero headline on load, like a cadence bar on a bike screen.',
    avoid:
      'Before-and-after body photos, diet talk, a slideshow hero, booking forms that look like they reserve a bike, and stock photos in white studios.',
  },
  {
    id: 'brightwater-dental',
    name: 'Brightwater Family Dental',
    summary: 'Family dental practice site with no health data collected',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a three-dentist family practice that answers what new patients ask (insurance, hours, what a first visit is like), introduces the team, and sends booking to the practice’s scheduling tool or a simple call-back request, without collecting any health information.',
    audience: [
      'New patients choosing a dentist, often parents',
      'Current patients looking for hours or directions',
      'Anxious patients who want reassurance',
    ],
    mood: 'Clean, calm and kind, like a bright waiting room with a view of water: pale aqua, deep teal ink, a soft apricot that warms it up.',
    imagery:
      'The real office and team, natural light, smiling but not posed; simple line illustrations for services. No close-ups of teeth or tools.',
    spacing:
      'Open and reassuring: 96px between sections, cards with generous padding.',
    palette: [
      { role: 'pale aqua', hex: '#f4f9fb' },
      { role: 'deep teal ink', hex: '#0f2b36' },
      { role: 'brightwater teal', hex: '#0f6e8c' },
      { role: 'apricot', hex: '#ffd6a5' },
    ],
    tokens: {
      background: '#f4f9fb',
      foreground: '#0f2b36',
      primary: '#0f6e8c',
      card: '#ffffff',
      accent: '#ffd6a5',
    },
    corners: [12, 20, 32],
    display: {
      family: 'Lexend Deca',
      axis: 'wght@500;700',
      use: 'headlines and service names',
    },
    body: {
      family: 'Noto Sans',
      axis: 'wght@400;600',
      use: 'body, hours, insurance list and forms',
    },
    typeWhy:
      'Lexend was designed to reduce reading strain, which suits a page people read while nervous; Noto Sans keeps lists and hours plain and compact.',
    headline: 'Gentle dentistry for the whole family',
    subcopy:
      'New patients welcome, kids from age one. Open early on weekdays and two Saturdays a month on Harbor Road.',
    cta: 'Book a visit',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, why patients stay, services, first visit, insurance, team, hours and location',
      },
      {
        path: '/services',
        title: 'Services',
        sections: 'each service with its page, in plain words',
      },
      {
        path: '/new-patients',
        title: 'New patients',
        sections: 'what to expect, what to bring, insurance and payment',
      },
      {
        path: '/team',
        title: 'Our team',
        sections: 'dentists and hygienists',
      },
      {
        path: '/contact',
        title: 'Contact',
        sections: 'hours, map link, phone and the call-back request',
      },
    ],
    layout: [
      'Header: practice name, Services, New patients, Team, Contact, a tap-to-call number and Book a visit',
      'Split hero: headline and subcopy left, a photo of the front desk team right, an apricot "New patients welcome" chip',
      'Why patients stay: three short reasons as cards',
      'Services grid: eight services with simple line icons',
      'Your first visit: four steps in a row',
      'Insurance list: plans accepted as text, with a "not listed? call us" line',
      'Team grid and a hours-and-location block with a map link',
      'Footer with address, phone, hours and the accessibility statement',
    ],
    collections: [
      {
        file: 'services',
        record:
          'a service: name, summary, what happens, how long, who it is for',
        page: '/services/<slug>',
      },
      {
        file: 'team',
        record:
          'a team member: name, role, photo, a few lines, languages spoken',
      },
    ],
    forms: [
      {
        name: 'call-back',
        purpose: 'Someone asks the office to call them to book.',
        fields:
          'name, phone, preferred time to call (morning, afternoon), new or current patient, short note (with a hint: please do not include medical details)',
      },
    ],
    outbound: [
      'Booking: the practice’s scheduling tool (NexHealth, Zocdoc, LocalMed or its practice software’s online booking), linked from every Book a visit button.',
      'New patient paperwork: the practice’s secure forms link, never a form on this site.',
    ],
    phiFree: true,
    components: [
      'Service card with a two-tone line icon',
      'First-visit step row with numbered apricot dots',
      'Hours table with today highlighted',
    ],
    interactions: [
      'Header phone number is a tap-to-call link on phones',
      'Hours table marks "Open now" or "Opens at" from today’s hours',
    ],
    signatureMotion:
      'a soft ripple spreads once from the "New patients welcome" chip when the hero loads, like a drop landing in still water.',
    avoid:
      'Close-ups of teeth, drills or needles, before-and-after smiles, any symptom checker or intake form, and stock photos of perfect smiles.',
  },
  {
    id: 'northpoint-heating-air',
    name: 'Northpoint Heating & Air',
    summary: 'HVAC contractor site',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a family-owned heating and cooling contractor that gets an emergency caller on the phone in one tap, shows the service area, and turns everyone else into a quote request with the details a technician needs.',
    audience: [
      'Homeowners with no heat or no cooling, right now',
      'Homeowners planning a replacement',
      'Property managers with several units',
    ],
    mood: 'Dependable and direct, like a service van with clean lettering: white, a deep navy, a heat red and a cool blue.',
    imagery:
      'The company’s own technicians and vans, real equipment installs, the service area map; no cartoon thermometers.',
    spacing: 'Efficient: 64 to 80px between sections, big tap targets.',
    palette: [
      { role: 'white', hex: '#ffffff' },
      { role: 'van navy', hex: '#0d1b2a' },
      { role: 'heat red', hex: '#c8300f' },
      { role: 'cool blue', hex: '#dbe9fb' },
    ],
    tokens: {
      background: '#ffffff',
      foreground: '#0d1b2a',
      primary: '#c8300f',
      card: '#f2f5f9',
      accent: '#dbe9fb',
    },
    corners: [6, 10, 14],
    display: {
      family: 'Saira Condensed',
      axis: 'wght@600;800',
      use: 'headlines, the phone number and service names',
    },
    body: {
      family: 'Encode Sans',
      axis: 'wght@400;600',
      use: 'body, the quote form and service area',
    },
    typeWhy:
      'Saira Condensed fits a phone number large on a narrow screen, like van lettering; Encode Sans is plain and sturdy.',
    headline: 'No heat? We pick up 24/7.',
    subcopy:
      'Repairs, tune-ups and new systems across Clark and Madison counties. Licensed, insured, and on time or the visit is free.',
    cta: 'Call now',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'emergency banner, hero, services, service area, quote request, reviews, licenses, financing',
      },
      {
        path: '/services',
        title: 'Services',
        sections: 'each service with its page',
      },
      {
        path: '/service-area',
        title: 'Service area',
        sections: 'towns and ZIP codes served, with a ZIP check',
      },
      {
        path: '/quote',
        title: 'Request a quote',
        sections: 'the quote form, step by step',
      },
      {
        path: '/about',
        title: 'About',
        sections: 'family story, licenses and insurance, team',
      },
    ],
    layout: [
      'Emergency banner across the top: 24/7 emergency service with the phone number',
      'Header: logo, Services, Service area, About, the phone number in red, and Request a quote',
      'Split hero: headline and Call now left, a technician photo right with "Same-day service" chip',
      'Services grid: furnace repair, AC repair, heat pumps, tune-ups, new systems, indoor air',
      'Service area: a list of towns with a ZIP code check',
      'Quote request form preview with the first step',
      'Reviews: three short reviews with first names and towns',
      'Licenses and insurance strip with license numbers, then footer with hours and phone',
    ],
    collections: [
      {
        file: 'services',
        record:
          'a service: name, summary, signs you need it, what we do, typical time',
        page: '/services/<slug>',
      },
      {
        file: 'towns',
        record: 'a town served: name, ZIP codes',
      },
      {
        file: 'reviews',
        record: 'a review: first name, town, text, date, where it was posted',
      },
    ],
    forms: [
      {
        name: 'quote',
        purpose: 'A homeowner asks for a quote or a visit.',
        fields:
          'name, phone, email, ZIP code, service (select), system type (furnace, AC, heat pump, boiler, not sure), age of system, what is happening, preferred visit time',
      },
    ],
    outbound: [
      'Financing: the lender’s application page, linked from the financing note.',
      'Reviews: links to the company’s review profiles.',
    ],
    components: [
      'Sticky call bar on phones with Call now and Request a quote',
      'ZIP check: input that says whether the ZIP is in the service area from towns.json',
      'Multi-step quote form (contact, system, timing) that posts once at the end',
    ],
    interactions: [
      'ZIP check answers as you type the fifth digit',
      'The quote form remembers its steps if the visitor goes back',
    ],
    signatureMotion:
      'the hero’s accent shifts from cool blue to heat red as the visitor scrolls, like a thermostat turning up.',
    avoid:
      'Cartoon thermometers or snowflakes, "best in town" claims, a chat widget, coupons with expired dates, and hiding the phone number.',
  },
  {
    id: 'fresh-start-cleaning',
    name: 'Fresh Start Cleaning Co.',
    summary: 'House cleaning service with an instant estimate',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a residential cleaning service that gives an instant price estimate from the size of the home and how often, explains what each clean includes, and turns the estimate into a booking request.',
    audience: [
      'Busy households pricing a regular clean',
      'People moving in or out who need a deep clean',
      'Short-term rental hosts',
    ],
    mood: 'Fresh, friendly and bright, like a just-opened window: mint white, a deep evergreen and a sunny yellow.',
    imagery:
      'Clean, lived-in rooms in daylight and the team at work with their own supplies; simple sparkle shapes drawn in the palette.',
    spacing: 'Friendly: 80px between sections, rounded cards.',
    palette: [
      { role: 'mint white', hex: '#f2fbf8' },
      { role: 'evergreen', hex: '#123a33' },
      { role: 'fresh green', hex: '#0b7a5e' },
      { role: 'sunny', hex: '#ffcf5c' },
    ],
    tokens: {
      background: '#f2fbf8',
      foreground: '#123a33',
      primary: '#0b7a5e',
      card: '#ffffff',
      accent: '#ffcf5c',
    },
    corners: [999, 22, 32],
    display: {
      family: 'Lilita One',
      axis: '',
      use: 'headlines and the estimate',
    },
    body: {
      family: 'Poppins',
      axis: 'wght@400;600',
      use: 'checklists, prices and forms',
    },
    typeWhy:
      'Lilita One is round and cheerful without being childish; Poppins keeps checklists and prices crisp.',
    headline: 'Come home to clean',
    subcopy:
      'Weekly, every two weeks or once. Get a price in ten seconds, and the same two cleaners every time.',
    cta: 'Get my price',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero with the estimator, what is included, how it works, service area, reviews, FAQ',
      },
      {
        path: '/services',
        title: 'Cleans',
        sections:
          'standard, deep, move-in and move-out, rentals, each with its checklist',
      },
      {
        path: '/book',
        title: 'Book',
        sections: 'the estimate carried into a booking request',
      },
    ],
    layout: [
      'Header: logo, Cleans, How it works, FAQ, and Get my price',
      'Split hero: headline left, the estimator card right (bedrooms, bathrooms, how often) with the price',
      'What is included: room-by-room checklist in three columns',
      'How it works: three steps (price, book, relax)',
      'Clean types grid with prices from',
      'Service area list and reviews',
      'FAQ accordion and footer with hours, phone and insurance note',
    ],
    collections: [
      {
        file: 'cleans',
        record:
          'a clean type: name, from price, checklist by room, time it takes, add-ons',
        page: '/services/<slug>',
      },
      {
        file: 'prices',
        record:
          'a price rule: bedrooms, bathrooms, base price, discount by frequency',
      },
    ],
    forms: [
      {
        name: 'booking-request',
        purpose: 'A customer asks to book the clean they priced.',
        fields:
          'name, email, phone, address, bedrooms, bathrooms, frequency, clean type, add-ons (checkboxes), estimated price (hidden, from the estimator), preferred start date, pets, entry instructions',
      },
    ],
    outbound: [],
    components: [
      'Estimator: steppers for bedrooms and bathrooms, a frequency segmented control, and the price from prices.json',
      'Checklist card per room with check marks',
      'FAQ accordion with one open at a time',
    ],
    interactions: [
      'The estimate updates as each control changes and is carried into the booking request',
      'The page says the price is an estimate the team confirms before the first clean',
    ],
    signatureMotion:
      'a small sparkle glints across the estimate each time the price changes.',
    avoid:
      'Gloved hands holding spray bottles as stock, "spotless guaranteed" promises, hidden pricing, and taking payment on the site.',
  },
  {
    id: 'ironclad-auto-repair',
    name: 'Ironclad Auto Repair',
    summary: 'Independent auto repair shop with service requests',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for an independent auto repair shop that builds trust fast (certifications, warranty, honest pricing), lists services with typical prices, and takes service appointment requests with the car’s details.',
    audience: [
      'Drivers with a warning light on',
      'Owners due for maintenance',
      'Fleet managers for small businesses',
    ],
    mood: 'Industrial and honest, like a clean shop floor: dark steel, a safety amber and a brake red, with stencil-like condensed type.',
    imagery:
      'The shop itself: bays, lifts, the team in uniforms, close-ups of real work. No glossy supercars.',
    spacing:
      'Sturdy: 72px between sections, thick dividers like painted floor lines.',
    palette: [
      { role: 'steel', hex: '#1b1d1f' },
      { role: 'shop white', hex: '#eceae4' },
      { role: 'safety amber', hex: '#f2a900' },
      { role: 'gunmetal', hex: '#2a2d30' },
    ],
    tokens: {
      background: '#1b1d1f',
      foreground: '#eceae4',
      primary: '#f2a900',
      card: '#2a2d30',
    },
    corners: [2, 4, 6],
    display: {
      family: 'Teko',
      axis: 'wght@500;700',
      use: 'headlines, prices and service names',
    },
    body: {
      family: 'Archivo Narrow',
      axis: 'wght@400;600',
      use: 'body, the price list and forms',
    },
    typeWhy:
      'Teko is condensed and squared like shop stencils; Archivo Narrow fits a price list in two columns on a phone.',
    headline: 'Straight answers. Solid repairs.',
    subcopy:
      'ASE-certified technicians, a 24-month warranty on parts and labor, and a call before any work you did not approve.',
    cta: 'Request service',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, why us, services with prices, request service, warranty, reviews, hours',
      },
      {
        path: '/services',
        title: 'Services',
        sections: 'each service with its page and typical price',
      },
      {
        path: '/request',
        title: 'Request service',
        sections: 'the service request form',
      },
      {
        path: '/fleet',
        title: 'Fleet',
        sections: 'fleet accounts and the fleet inquiry form',
      },
    ],
    layout: [
      'Header: shop name in Teko, Services, Fleet, Hours, a tap-to-call number and Request service',
      'Full-bleed photo hero of the shop floor with the headline and three trust chips (certified, warranty, approval first)',
      'Why us: four plain promises in a row',
      'Services price list in two columns: service, typical price, time',
      'Request service form band',
      'Warranty details and reviews',
      'Hours and location block with a map link, and footer',
    ],
    collections: [
      {
        file: 'services',
        record:
          'a service: name, typical price range, time, what is included, signs you need it',
        page: '/services/<slug>',
      },
    ],
    forms: [
      {
        name: 'service-request',
        purpose: 'A driver asks for an appointment.',
        fields:
          'name, phone, email, year, make, model, mileage, what is going on, warning lights (checkboxes), preferred drop-off day, need a ride (yes or no)',
      },
      {
        name: 'fleet',
        purpose: 'A business asks about a fleet account.',
        fields:
          'name, company, email, phone, number of vehicles, vehicle types, message',
      },
    ],
    outbound: ['Reviews: links to the shop’s review profiles.'],
    components: [
      'Price list row with a typical range and a "why it varies" tooltip',
      'Trust chip with a simple stencil icon',
      'Painted-line section dividers in amber',
    ],
    interactions: [
      'Price list filter by category (brakes, engine, tires, electrical, maintenance)',
      'Hours block shows open now or opens at',
    ],
    signatureMotion:
      'the amber floor-line dividers slide in from the left as each section enters, like tape laid on a shop floor.',
    avoid:
      'Supercars and pin-up imagery, chrome gradients, "lowest prices" claims, and hiding prices behind "call for a quote".',
  },
  {
    id: 'la-gordita-food-truck',
    name: 'La Gordita Food Truck',
    summary: 'Food truck site with this week’s stops and catering',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a taco truck that answers "where are you today?" first, shows the menu with prices, links to online ordering when the truck takes it, and books catering.',
    audience: [
      'Hungry people checking today’s stop',
      'Office managers and couples booking catering',
      'Brewery and event organizers',
    ],
    mood: 'Loud, sunny and hand-painted, like a truck wrap at noon: sun yellow, a chile red, a teal and a deep mole brown.',
    imagery:
      'The truck, the food on paper boats, the line at a brewery; hand-painted sign shapes in the palette.',
    spacing:
      'Compact and punchy: 64px between sections, menu in tight columns.',
    palette: [
      { role: 'sun', hex: '#fff3d6' },
      { role: 'mole', hex: '#2a1408' },
      { role: 'chile', hex: '#c22f17' },
      { role: 'teal', hex: '#1e8c7e' },
    ],
    tokens: {
      background: '#fff3d6',
      foreground: '#2a1408',
      primary: '#c22f17',
      accent: '#1e8c7e',
    },
    corners: [10, 16, 24],
    display: {
      family: 'Bungee',
      axis: '',
      use: 'the truck name, today’s stop and menu headings',
    },
    body: {
      family: 'Varta',
      axis: 'wght@400;700',
      use: 'menu items, prices and forms',
    },
    typeWhy:
      'Bungee was made for signs and reads like painted lettering on a truck; Varta keeps menu prices clear.',
    headline: 'Today at Old Mill Brewery',
    subcopy:
      'Tacos al pastor, birria and the green salsa people ask about. 11 AM to 3 PM, or until we sell out.',
    cta: 'Order ahead',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'today’s stop, this week, menu, order ahead, catering, follow',
      },
      {
        path: '/menu',
        title: 'Menu',
        sections: 'menu by section with prices and dietary marks',
      },
      {
        path: '/schedule',
        title: 'Where we are',
        sections: 'this week’s stops and the regular spots',
      },
      {
        path: '/catering',
        title: 'Catering',
        sections: 'packages and the catering request form',
      },
    ],
    layout: [
      'Header: truck name in Bungee, Menu, Where we are, Catering, and Order ahead',
      'Hero: today’s stop as a big painted sign card with place, hours and a map link, beside a photo of the truck',
      'This week list: day, place, hours',
      'Menu preview grid of six favorites with prices',
      'Order ahead band linking to the truck’s ordering page',
      'Catering pricing: three packages with per-person prices',
      'Footer with social links and how to book the truck for an event',
    ],
    collections: [
      {
        file: 'menu',
        record:
          'a menu item: name, section, price, description, dietary marks (vegetarian, vegan, gluten-free, spicy), sold out (yes or no)',
      },
      {
        file: 'stops',
        record: 'a stop: date, place, address, start, end, map link',
      },
    ],
    forms: [
      {
        name: 'catering',
        purpose: 'Someone asks the truck to cater.',
        fields:
          'name, email, phone, event date, start time, address, guests, package (select), truck or drop-off, notes',
      },
    ],
    outbound: [
      'Order ahead: the truck’s online ordering page (Square Online, Toast or similar), linked. Ordering on the site itself waits on vibld payments.',
      'Social links where the truck posts sell-outs.',
    ],
    components: [
      'Painted sign card for today’s stop, read from stops.json by date',
      'Menu item row with price, dietary marks and a sold-out state',
      'Catering package card with price per person',
    ],
    interactions: [
      'Today’s stop switches by date; with no stop today it says where the truck is next',
      'Menu filter by dietary mark',
    ],
    signatureMotion:
      'the today card swings in on load like a sign hung on a hook, settles with one small bounce, and stops.',
    avoid:
      'Sombrero, cactus or piñata clichés, fake hand-drawn fonts for body text, an ordering form that pretends to take payment, and stale stops.',
  },
  {
    id: 'lumen-med-spa',
    name: 'Lumen Aesthetics',
    summary: 'Med spa site with treatments and consultations, no health data',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a physician-supervised med spa that explains each treatment and its price in plain words, introduces the licensed providers, and sends booking to the spa’s booking tool or a consultation call-back, without collecting health information.',
    audience: [
      'Clients researching a first treatment',
      'Returning clients booking the next one',
      'People comparing providers’ credentials',
    ],
    mood: 'Soft, warm and quietly expert, like a stone-and-linen treatment room: warm greige, a deep cocoa ink and a clay accent.',
    imagery:
      'The spa’s rooms and textures (linen, stone, plants), and providers’ portraits; no retouched faces or before-and-after photos.',
    spacing: 'Spacious: 112px between sections, long narrow text columns.',
    palette: [
      { role: 'greige', hex: '#f7f4f1' },
      { role: 'cocoa', hex: '#2b2523' },
      { role: 'clay', hex: '#7a5c4e' },
      { role: 'linen', hex: '#e9dfd5' },
    ],
    tokens: {
      background: '#f7f4f1',
      foreground: '#2b2523',
      primary: '#7a5c4e',
      accent: '#e9dfd5',
    },
    corners: [999, 4, 4],
    display: {
      family: 'Tenor Sans',
      axis: '',
      use: 'headlines and treatment names',
    },
    body: {
      family: 'Proza Libre',
      axis: 'wght@400;600',
      use: 'body, prices and forms',
    },
    typeWhy:
      'Tenor Sans has a calm, humanist elegance with no fashion-magazine shout; Proza Libre keeps prices and fine print legible.',
    headline: 'Thoughtful aesthetic care',
    subcopy:
      'Injectables, skin treatments and laser care from licensed nurse practitioners, supervised by a board-certified physician.',
    cta: 'Book a consultation',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, treatments, how a visit works, providers, pricing, consultation',
      },
      {
        path: '/treatments',
        title: 'Treatments',
        sections: 'each treatment with its page, price and what to expect',
      },
      {
        path: '/providers',
        title: 'Providers',
        sections: 'each provider with credentials and license',
      },
      {
        path: '/pricing',
        title: 'Pricing',
        sections: 'every treatment price, memberships, payment options',
      },
    ],
    layout: [
      'Header: Lumen wordmark, Treatments, Providers, Pricing, and Book a consultation',
      'Full-bleed photo hero of a treatment room in soft light with the headline in Tenor Sans',
      'Treatments grid: six treatment cards with a from price',
      'How a visit works: consultation, plan, treatment, follow-up, as a timeline',
      'Providers grid with credentials',
      'Pricing table by category',
      'Consultation call-back form and footer with supervising physician, licenses and address',
    ],
    collections: [
      {
        file: 'treatments',
        record:
          'a treatment: name, category, from price, length, what it does in plain words, what to expect, downtime',
        page: '/treatments/<slug>',
      },
      {
        file: 'providers',
        record: 'a provider: name, credentials, license number, photo, bio',
      },
    ],
    forms: [
      {
        name: 'consultation-call-back',
        purpose: 'Someone asks the spa to call them about a consultation.',
        fields:
          'name, phone, preferred time to call, treatment of interest (select), short note (with a hint: please do not include medical details)',
      },
    ],
    outbound: [
      'Booking: the spa’s booking tool (Vagaro, Boulevard, Zenoti or similar), linked from every Book button.',
      'Medical history and consent forms: the spa’s secure intake link, never a form on this site.',
    ],
    phiFree: true,
    components: [
      'Treatment card with category, from price and length',
      'Provider card with credentials and license number',
      'Pricing table with a note on what affects price',
    ],
    interactions: [
      'Treatment filter by category on /treatments',
      'Each treatment page has its own Book button deep-linked to that treatment in the booking tool when the owner gives the link',
    ],
    signatureMotion:
      'the hero photo’s light warms very slowly over ten seconds, like a lamp on a dimmer, then holds.',
    avoid:
      'Before-and-after photos, retouched faces, claims of results, any form asking about conditions or medications, and "anti-aging" language.',
  },
  {
    id: 'sparrow-corner-cafe',
    name: 'Sparrow Corner Café',
    summary: 'Cafe and bakery site',
    category: 'services',
    useCase: 'small-business',
    purpose:
      'a site for a neighborhood café and bakery that shows today’s bakes and the menu, sends regulars to order ahead for pickup through the café’s ordering page, and takes cake and catering orders.',
    audience: [
      'Regulars ordering ahead on the way in',
      'Neighbors checking hours and the menu',
      'People ordering a birthday cake',
    ],
    mood: 'Cozy and characterful, like a corner café with a painted window: oat cream, a roasted brown, and a sage green.',
    imagery:
      'Pastries on the counter in morning light, the painted window, the barista at work; a small sparrow drawn in the palette.',
    spacing: 'Cozy: 72px between sections, menu in two columns.',
    palette: [
      { role: 'oat cream', hex: '#fbf3e8' },
      { role: 'roast', hex: '#2e1f14' },
      { role: 'toffee', hex: '#7a3e1d' },
      { role: 'sage', hex: '#cfe3d0' },
    ],
    tokens: {
      background: '#fbf3e8',
      foreground: '#2e1f14',
      primary: '#7a3e1d',
      accent: '#cfe3d0',
    },
    corners: [8, 16, 999],
    display: {
      family: 'Caprasimo',
      axis: '',
      use: 'the café name, headlines and menu sections',
    },
    body: {
      family: 'Inclusive Sans',
      axis: '',
      use: 'menu items, hours and forms',
    },
    typeWhy:
      'Caprasimo is a warm, soft-serif display that feels like a painted window; Inclusive Sans was drawn for legibility, so menus and hours read easily.',
    headline: 'Good coffee, warm bakes, your corner',
    subcopy:
      'Open 7 to 3 every day on Wren Street. Croissants out of the oven at 7, 9 and 11.',
    cta: 'Order ahead',
    pages: [
      {
        path: '/',
        title: 'Home',
        sections:
          'hero, today’s bakes, menu, order ahead, cakes, hours and location',
      },
      {
        path: '/menu',
        title: 'Menu',
        sections: 'drinks, bakes and food by section with prices',
      },
      {
        path: '/cakes',
        title: 'Cakes',
        sections: 'cake menu, lead times and the cake order request',
      },
    ],
    layout: [
      'Header: café name in Caprasimo with the sparrow, Menu, Cakes, Hours, and Order ahead',
      'Split hero: headline and today’s hours left, a photo of the counter in an arched window right',
      'Today’s bakes list with the next batch time',
      'Menu preview in two columns: drinks and bakes with prices',
      'Order ahead band linking to the café’s ordering page',
      'Cakes grid with lead time and a request link',
      'Hours and location with a map link, and footer',
    ],
    collections: [
      {
        file: 'menu',
        record:
          'a menu item: name, section (coffee, tea, bakes, food), price, description, dietary marks',
      },
      {
        file: 'cakes',
        record: 'a cake: name, sizes and prices, lead time in days, photo',
      },
    ],
    forms: [
      {
        name: 'cake-order',
        purpose: 'A customer asks for a cake.',
        fields:
          'name, email, phone, cake (select), size, pickup date, message on the cake, allergies to avoid',
      },
    ],
    outbound: [
      'Order ahead: the café’s pickup ordering page (Square Online, Toast or similar), linked from every Order ahead button. Ordering on the site itself waits on vibld payments.',
    ],
    components: [
      'Arched window photo frame',
      'Menu row with dotted leader to the price',
      'Next batch chip that reads the bake times and says which is next',
    ],
    interactions: [
      'The hours line says open now or opens at',
      'Cake order pickup date refuses dates inside the cake’s lead time',
    ],
    signatureMotion:
      'the little sparrow beside the name hops once when the page loads, then sits still.',
    avoid:
      'Coffee-bean clip art, latte-art stock photos, chalkboard textures, and an ordering form that takes payment on the site.',
  },
];
