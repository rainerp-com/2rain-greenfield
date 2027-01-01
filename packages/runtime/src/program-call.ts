import { createHash } from 'node:crypto';

/**
 * DOOR-1: what the front and the process that answers have to say alike. The
 * front holds nothing else of ours, so this file imports nothing of ours.
 */

/** The most a program may send, and be answered, in one call. */
export const PROGRAM_CALL_BYTES = 256 * 1024;
export const PROGRAM_ANSWER_BYTES = 2 * 1024 * 1024;
/** The header in which the front hands on the pass, over the local socket. */
export const PASS_HEADER = 'x-door-pass';

/** What a pass is good for: this method, this path and these very bytes. */
export function programRequestDigest(
  method: string,
  path: string,
  body: Uint8Array,
): Buffer {
  return createHash('sha256')
    .update(`${method}\n${path}\n`)
    .update(body)
    .digest();
}

/** Every refusal a program can read, with its status. Three causes that must
 * not be told apart share one entry. */
export const PROGRAM_REFUSALS = {
  /** No such address, a wrong key, or switched off. */
  notAccepted: [401, 'Not accepted.'],
  fromABrowser: [403, 'This address does not answer a web page.'],
  /** Not ticked, another company's, or not there. */
  notHere: [404, 'Nothing here that this app may use.'],
  /** Asked for, and no person of the company has the right to it. */
  nobodyMay: [
    409,
    'Nobody in this company may do this, so there is no one to ask.',
  ],
  /** Nobody but a person does it, on this record as it is now. */
  needsAPerson: [409, 'This needs a person’s yes. Ask for it instead.'],
  /** The answer was lost on the way: it may be done, and it may not. */
  unknown: [
    503,
    'We do not know whether this was done. Send the same again with the same key.',
  ],
  /** The revision it named is not the one that is there. */
  changed: [409, 'Somebody changed this record. Read it again.'],
  sameKey: [
    409,
    'This key was used for something else. Send a new key with a new change.',
  ],
  wrongValue: [
    422,
    'One of these values cannot be saved. Nothing was changed.',
  ],
  /** PARTS-1: of a part that the company put away; the answer names both. */
  partAway: [
    422,
    'This company does not have the part that one of these belongs to. Nothing was changed.',
  ],
  tooLarge: [413, 'This call is too large.'],
  answerTooLarge: [422, 'The answer is too large. Ask for fewer records.'],
  malformed: [400, 'This call cannot be read.'],
  tooMany: [429, 'Too many calls.'],
  tooManyToday: [
    429,
    'This app did as many changes today as the owner allows by itself. Send it again tomorrow, or ask for it.',
  ],
  tooManyAsks: [
    429,
    'Too much that apps ask for waits already, or this app asked too often today. Wait for the answers.',
  ],
  failed: [500, 'This did not work. Try again later.'],
  notNow: [503, 'No answer now. Try again later.'],
} as const satisfies Readonly<Record<string, readonly [number, string]>>;
export type ProgramRefusal = keyof typeof PROGRAM_REFUSALS;

/** What a call ends in, after the address of its app. Of one that writes, an answer
 * that was lost on the way leaves it unknown whether that was done. */
export const PROGRAM_WRITES: ReadonlySet<string> = new Set([
  'do',
  'ask',
  'withdraw',
  'wishes',
]);
export const programPart = (path: string | undefined): string =>
  path?.split('/').at(-1) ?? '';
