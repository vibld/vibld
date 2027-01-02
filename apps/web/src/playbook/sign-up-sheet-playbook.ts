/**
 * The volunteer sign-up sheet playbook (D326): a free guide for the
 * organizers vibld is aimed at (D318), read with a free vibld account.
 *
 * Plain data, so the page, its signed-out preview and its tests read the
 * same text. Written for someone running a cleanup, a potluck or a school
 * event for the first time, not for someone who already uses vibld: it is
 * useful with any sign-up tool, and says where vibld does a step for them
 * only where it does.
 */
export interface PlaybookSection {
  id: string;
  title: string;
  /** One line under the title, also shown signed out. */
  summary: string;
  paragraphs: string[];
  /** A list after the paragraphs, where the section has one. */
  list?: string[];
}

export const PLAYBOOK_PATH = '/playbook/sign-up-sheets';

export const PLAYBOOK = {
  title: 'The volunteer sign-up sheet playbook',
  lead: 'How to plan the shifts, write a sheet people actually fill in, share it, and get everyone to show up. Seven short sections and a checklist, for a cleanup, a potluck, a fundraiser or a school event.',
  sections: [
    {
      id: 'plan',
      title: 'Plan the jobs before the sheet',
      summary: 'Work out how many people you need, doing what, and when.',
      paragraphs: [
        'Start from the event, not the form. Walk through the day from setup to cleanup and write down every job that needs a person: carrying tables, checking people in, running the grill, taking down signs.',
        'Then put a number on each one. Ask how many people the job needs at once and for how long. A job that runs all day becomes two or three shifts, so nobody gives up a whole Saturday.',
        'Add one extra person for every eight or ten you need. Someone always cancels, and an extra pair of hands is easier to absorb than a gap.',
      ],
      list: [
        'Setup, the event itself, and cleanup are usually three different groups of people.',
        'Two hours is a shift most people will say yes to. Four hours is a favor.',
        'Keep the number of jobs small. Six clear jobs fill faster than fifteen vague ones.',
      ],
    },
    {
      id: 'shifts',
      title: 'Write shifts people can say yes to',
      summary: 'Clear names, start and end times, and a cap on each one.',
      paragraphs: [
        'Each shift needs a name a stranger understands, a start time, an end time, and the number of places. "Check-in table, 8:30 to 10:30, 3 people" beats "Morning help."',
        'Cap every shift. A sheet where anyone can join anything ends with twenty people at 10 AM and nobody at 2 PM. When a shift is full, it should stop taking names.',
        'For a potluck or a bring list, the same rule applies to things: two salads, three desserts, one person for ice. Show how many are still needed so people choose what is missing.',
      ],
    },
    {
      id: 'details',
      title: 'Put the details where people look',
      summary: 'Date, place, what to bring and who to ask, at the top.',
      paragraphs: [
        'People decide in a few seconds whether they can help, and they decide from four facts: when it is, where it is, what they will be doing, and who to ask. Put those at the top, before the shifts.',
        'Give the place as people will find it: the park and the entrance, the school and the door, where to park. A map link saves a dozen messages.',
        'Name a real contact with an email or a phone number. A sheet with no person behind it gets fewer sign-ups, and the questions go nowhere.',
      ],
      list: [
        'The date, with the day of the week',
        'Start and end times for the whole event',
        'The address and where exactly to go',
        'What to bring or wear (gloves, water, closed-toe shoes)',
        'A contact name and how to reach them',
      ],
    },
    {
      id: 'ask',
      title: 'Ask only what you will use',
      summary: 'Name and a way to reach them. Everything else is optional.',
      paragraphs: [
        'Every extra question costs you sign-ups. A name and an email (or a phone number) are enough to confirm a shift and send a reminder.',
        'Ask for anything else only if you will act on it: a T-shirt size if you are ordering shirts, an age if the job has a minimum, a note field for allergies at a food event.',
        'Say what you will do with what people give you, in one line: "We use your email only about volunteering with us: your shift, two reminders and a thank-you."',
      ],
    },
    {
      id: 'share',
      title: 'Share it three ways',
      summary: 'A message, a group post, and a flyer with a link.',
      paragraphs: [
        'One announcement rarely fills a sheet. Plan to share it at least three times, in three places.',
        "Send a short personal message to the people most likely to say yes: last year's volunteers, the board, your friends. Personal asks fill the hardest shifts.",
        'Post it where the group already talks: the parent group chat, the neighborhood list, the church bulletin, the team app. Then put the link on a flyer, ideally as a QR code, wherever people wait: the school office, the coffee shop, the community board.',
      ],
      list: [
        'Two to three weeks out: first announcement',
        'One week out: "Here is what is still open" with the empty shifts named',
        'Three days out: a last call for the one or two gaps left',
      ],
    },
    {
      id: 'remind',
      title: 'Remind people, twice',
      summary: 'One a week before, and one the day before.',
      paragraphs: [
        'Most no-shows are people who forgot, not people who changed their minds. A reminder a week before and another the day before catch most of them.',
        'Keep the reminder short and specific: their shift, the time, the place, what to bring, and who to text if something comes up. Make it easy to cancel, so you hear about a gap in time to fill it.',
        'Thank people in the reminder. Someone who feels expected is more likely to come.',
      ],
    },
    {
      id: 'day-of',
      title: 'Run the day and close the loop',
      summary: 'A check-in list, a thank-you, and notes for next time.',
      paragraphs: [
        'Print or download the list of who signed up for what. A check-in table with names on it tells you in the first ten minutes which gaps to fill.',
        'Within a day or two, thank everyone who came, with a number if you have one: bags of trash collected, meals served, money raised. People who hear what they achieved sign up again.',
        "While it is fresh, write down which shifts were too long, too short, or overstaffed. Next year's sheet starts from those notes, and from this year's list of volunteers.",
      ],
    },
  ] satisfies PlaybookSection[],
  checklist: [
    'Every job written down, with how many people and for how long',
    'Shifts of about two hours, each with a cap',
    'Date, times, place and contact at the top of the sheet',
    'Only the questions you will use',
    'Shared three times, in three places',
    'Reminders a week before and the day before',
    'A check-in list for the day',
    'A thank-you with what was achieved',
  ],
} as const;
