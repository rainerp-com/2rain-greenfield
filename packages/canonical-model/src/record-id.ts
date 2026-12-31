/**
 * ONE-COPY-3: what a record ID looks like, in one place. The four differ in
 * what they accept, so choose by that and not by the name of a place:
 * - an ID the system wrote itself stands in small letters;
 * - an ID a person or another system hands over may stand in capitals;
 * - the versioned ones accept only versions 1 to 8 of the usual variant, so
 *   neither the ID of zeros nor most made-up ones.
 * None accepts anything before or after the ID, a blank or a new line either.
 * One inside a longer text is another rule (`RECORD_ID` of company-code.ts).
 */
export const WHOLE_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
export const WHOLE_ID_ANY_CASE =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
export const VERSIONED_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const VERSIONED_ID_ANY_CASE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
