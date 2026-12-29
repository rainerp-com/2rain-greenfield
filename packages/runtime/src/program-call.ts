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
  tooLarge: [413, 'This call is too large.'],
  answerTooLarge: [422, 'The answer is too large. Ask for fewer records.'],
  malformed: [400, 'This call cannot be read.'],
  tooMany: [429, 'Too many calls.'],
  failed: [500, 'This did not work. Try again later.'],
  notNow: [503, 'No answer now. Try again later.'],
} as const satisfies Readonly<Record<string, readonly [number, string]>>;
export type ProgramRefusal = keyof typeof PROGRAM_REFUSALS;
