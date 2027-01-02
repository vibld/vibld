/**
 * The few facts a sign-up sheet cannot be published without (D325).
 *
 * A first build from "a sign-up sheet for our cleanup" invents a date, a
 * meeting place and an email address, and the organizer then has to find
 * and replace each one before the page can go out. Asking for the four of
 * them once, before the build, costs a few seconds and saves that edit.
 *
 * Read off the request where it already says them, so nothing is asked
 * twice. The guesses are only a starting point: every field is shown,
 * editable, before anything is sent.
 */
export interface OrganizerFacts {
  when: string;
  where: string;
  slots: string;
  contact: string;
}

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
const NUMBER =
  '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a few|several)';

const DASH = '\\s*(?:-|\\u2013|to|through|until)\\s*';
const MERIDIEM = '\\s*(?:[ap]\\.m\\.|[ap]m\\b)';
/** "3pm", "9am-1pm", "9 to 11:30 AM", "10 AM to noon". */
const TIMES = `(?:\\d{1,2}(?::\\d{2})?(?:${MERIDIEM})?${DASH})?(?:\\d{1,2}(?::\\d{2})?${MERIDIEM}|noon\\b|midnight\\b)`;
/** The hours after a date, where the request gives them there. */
const AT_TIMES = `(?:,?\\s+(?:at\\s+|from\\s+)?${TIMES})?`;
const DAY = '\\d{1,2}(?:st|nd|rd|th)?';

const WHEN_PATTERNS = [
  // "from March to May"
  new RegExp(`\\bfrom ${MONTH}\\.? to ${MONTH}\\b`, 'i'),
  // "Saturday, April 18", "April 18, 2027", "Jan 14-16", "Jan 30 to Feb 2",
  // "May 3 9am-1pm". The second day is not the start of a time.
  new RegExp(
    `\\b(?:${WEEKDAY},?\\s+)?${MONTH}\\.?\\s+${DAY}\\b(?:${DASH}(?:${MONTH}\\.?\\s+)?${DAY}\\b(?!:|${MERIDIEM}))?(?:,?\\s+\\d{4}\\b)?${AT_TIMES}`,
    'i',
  ),
  // "18 April"
  new RegExp(`\\b${DAY}\\s+${MONTH}\\b(?:\\s+\\d{4}\\b)?${AT_TIMES}`, 'i'),
  // "4/18" or "4/18/2027"
  new RegExp(`\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b${AT_TIMES}`, 'i'),
  // "saturday 3pm"
  new RegExp(`\\b${WEEKDAY},?\\s+(?:at\\s+|from\\s+)?${TIMES}`, 'i'),
  // "every Saturday", "on Saturday", "this Saturday"
  new RegExp(`\\b(?:every|on|this|next)\\s+${WEEKDAY}s?\\b`, 'i'),
];

const SLOTS_PATTERN = new RegExp(
  `\\b${NUMBER}\\b[^.,;:]{0,30}?\\b(?:shifts?|slots?|stations?|spots?|places?|tables?|weeks?)\\b(?:\\s+of\\s+\\d+\\s+\\w+(?:\\s+each)?)?`,
  'i',
);

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;

/** A capitalized place after "at", "in" or "meet at", that is not a date. */
const WHERE_PATTERN =
  /\b(?:meet(?:ing)? at|at|in)\s+((?:the\s+)?[A-Z][\w'’.&-]*(?:\s+(?:[A-Z][\w'’.&-]*|of|and|on))*)/;
/**
 * The same typed without capitals, "at first baptist church": only where it
 * ends in a word for a place and says which one, so "at our school" is left
 * for the organizer to fill in.
 */
const LOWERCASE_WHERE_PATTERN =
  /\b(?:at|in)\s+((?:the\s+)?(?:(?!(?:the|our|my|your|their|a|an|this|that|of|and|or|for|on|from|with|to|in|at|front|back)\b)[a-z][\w'’.&-]*\s+){1,4}(?:park|church|school|elementary|academy|college|gym|library|cent(?:er|re)|hall|fields?|beach|cafeteria|pavilion|clubhouse|temple|mosque|synagogue|stadium|gardens?|farm|museum|auditorium|playground|pool|lake|creek|ymca))\b/i;
const NOT_A_PLACE = new RegExp(`^(?:the\\s+)?(?:${MONTH}|${WEEKDAY})\\b`, 'i');

function firstMatch(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const found = pattern.exec(text);
    if (found) return found[0].trim();
  }
  return '';
}

function guessWhere(text: string): string {
  const pattern = new RegExp(WHERE_PATTERN.source, 'g');
  for (const found of text.matchAll(pattern)) {
    const place = found[1]!.replace(/\s+(?:of|and|on)$/, '').trim();
    if (!NOT_A_PLACE.test(place)) return place;
  }
  const typed = LOWERCASE_WHERE_PATTERN.exec(text)?.[1]?.trim() ?? '';
  return NOT_A_PLACE.test(typed) ? '' : typed;
}

/** What the request already says, field by field; empty where it says nothing. */
export function guessFacts(request: string): OrganizerFacts {
  return {
    when: firstMatch(request, WHEN_PATTERNS),
    where: guessWhere(request),
    slots: SLOTS_PATTERN.exec(request)?.[0].trim() ?? '',
    contact: firstMatch(request, [EMAIL, PHONE]),
  };
}

const FACTS_HEADING = 'Use these facts exactly as given:';

/**
 * The request with the facts after it, in words the model reads as given
 * rather than as something to invent. A blank field is left out, so the
 * model fills only that one, and says so in its list of invented content.
 */
export function withFacts(request: string, facts: OrganizerFacts): string {
  const lines = [
    ['When', facts.when],
    ['Where', facts.where],
    ['Shifts or slots', facts.slots],
    ['Contact', facts.contact],
  ]
    .map(([label, value]) => [label, value!.trim()] as const)
    .filter(([, value]) => value.length > 0)
    .map(([label, value]) => `- ${label}: ${value}`);
  if (lines.length === 0) return request;
  return `${request.trimEnd()}\n\n${FACTS_HEADING}\n${lines.join('\n')}`.trimStart();
}

/** The request without the facts `withFacts` put after it. */
export function withoutFacts(request: string): string {
  const at = request.lastIndexOf(`${FACTS_HEADING}\n- `);
  return at < 0 ? request : request.slice(0, at).trimEnd();
}
