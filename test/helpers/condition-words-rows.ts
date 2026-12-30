/** BANK-RULES-1: rows that both halves of the condition language are asked, the
 * one in the program and the one in SQL. The words are invented. */
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import { DUE, NOTE, value } from './view-condition-fixture.js';

const v6 = { schemaVersion: 'v6' } as const;
export const hasWords = (words: string): Condition => ({
  ...v6,
  kind: 'hasWords',
  operand: value(NOTE),
  words,
});
export const dayOfMonth = (first: number, last: number): Condition => ({
  ...v6,
  kind: 'dayOfMonth',
  operand: value(DUE),
  first,
  last,
});
const not = (term: Condition): Condition => ({ ...v6, kind: 'not', term });

/** A text and a day; either may be empty. */
export const WORD_ROWS: readonly (readonly [string | null, string | null])[] = [
  ['RENT', '2026-06-01'],
  ['Rent, June', '2026-06-07'],
  ['June-rent/unit 4', '2026-06-08'],
  ['CURRENT ACCOUNT', '2026-02-28'],
  ['PARENT RENTAL', '2028-02-29'],
  ['rent', '2026-01-31'],
  ['  r e n t ', '2026-04-30'],
  ['', '2026-12-07'],
  ['...', '2026-12-31'],
  [null, null],
  ['Café du Port No. 12', '2026-06-01'],
  ['Cafe\u0301 DU PORT', null],
  ['ΟΔΟΣ ΛΙΜΑΝΙ', '2026-06-01'],
  ['Straße 5', '2026-06-01'],
  ['İzmir rent', '2026-06-01'],
  ['ＲＥＮＴ\u00a0ﬁre', '2026-06-01'],
  ['港 倉庫、rent', '2026-06-01'],
  ['50% [x] \\d ½', '2026-06-01'],
];
export const WORD_CONDITIONS: readonly Condition[] = [
  hasWords('rent'),
  hasWords('RENT JUNE'),
  hasWords('cafe du port'),
  hasWords('CAFÉ'),
  hasWords('οδος'),
  hasWords('straße'),
  hasWords('izmir'),
  hasWords('fire'),
  hasWords('倉庫'),
  hasWords('\\d'),
  hasWords('50%'),
  hasWords('no 12'),
  not(hasWords('rent')),
  dayOfMonth(1, 7),
  dayOfMonth(28, 31),
  dayOfMonth(31, 31),
  not(dayOfMonth(1, 7)),
];
