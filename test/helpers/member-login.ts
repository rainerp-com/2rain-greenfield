import assert from 'node:assert/strict';

const MEMBER = 'north_star_program';
const LOGIN = 'north_star_runtime';

/**
 * DOOR-1: the login that answers a company's programs is a member of the
 * application's, so whatever the one may run or read the other may too (what a
 * person does is refused to it by name). A test that lists who holds a right
 * lists the application's login; this holds the member to exactly the same
 * rights, none more and none fewer, and gives back the rest.
 */
export function withoutTheMember(
  entries: readonly string[],
  separator = ' ',
): string[] {
  const of = (login: string) =>
    entries
      .filter((entry) => entry.startsWith(login + separator))
      .map((entry) => entry.slice(login.length))
      .sort();
  assert.deepEqual(
    of(MEMBER),
    of(LOGIN),
    'the answering login holds other rights than the login it is a member of',
  );
  return entries.filter((entry) => !entry.startsWith(MEMBER + separator));
}
