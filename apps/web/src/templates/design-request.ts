import { withoutFacts } from '../generation/organizer-facts.ts';

/**
 * A request that starts from a template's design (D328).
 *
 * "Start yours" on vibld.com used to put the template's whole brief, several
 * thousand characters written for a model, in the message box as if the
 * person had typed it, and its invented event was then read back to them as
 * their own. The brief is now carried beside the message and joined to it
 * when it is sent: the person's words first, then the design, with a line
 * between them saying which of the two is real.
 */
export interface StartingDesign {
  name: string;
  brief: string;
}

const JOIN_BEFORE = 'Build it from the design "';
const JOIN_AFTER =
  '" below. The names, dates, places, numbers and contacts in the design are samples. Replace them with the ones given in this request, and where none are given, write plain placeholders the owner can edit.';

/** The room the joining line takes, with the longest name an id can give. */
export const DESIGN_JOIN_CHARS = JOIN_BEFORE.length + JOIN_AFTER.length + 100;

/** "linden-creek-cleanup" as "Linden Creek Cleanup". */
export function designName(templateId: string): string {
  return templateId
    .split('-')
    .filter(Boolean)
    .map((word) => `${word[0]!.toUpperCase()}${word.slice(1)}`)
    .join(' ');
}

export function withDesign(
  words: string,
  design: StartingDesign | null,
): string {
  if (!design) return words;
  return [
    words.trim(),
    `${JOIN_BEFORE}${design.name}${JOIN_AFTER}`,
    design.brief.trim(),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * What the person wrote, and the design they started from, for showing a
 * sent request back without the brief. Null for any other request.
 */
export function splitDesign(
  request: string,
): { words: string; name: string } | null {
  const end = request.indexOf(JOIN_AFTER);
  if (end < 0) return null;
  const start = request.lastIndexOf(JOIN_BEFORE, end);
  if (start < 0) return null;
  return {
    words: request.slice(0, start).trim(),
    name: request.slice(start + JOIN_BEFORE.length, end),
  };
}

/**
 * What a request is about, for the stock photo search: the person's own
 * words, or the design where they wrote none. The lines vibld adds between
 * and after them are about neither: with those searched too, a design sent
 * on its own looked for photos of "below names dates".
 */
export function requestSubject(request: string): string {
  const words = withoutFacts(splitDesign(request)?.words ?? request);
  if (words) return words;
  const join = request.indexOf(JOIN_AFTER);
  return join < 0 ? '' : request.slice(join + JOIN_AFTER.length).trim();
}
