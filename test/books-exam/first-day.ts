/**
 * FIRST-GUESS-1: the exam on the first day: the same month, without the five
 * months before it. What was owed and what stood on each account is there, as
 * one entry and the open papers; what was booked where, nobody can look up. Of
 * each thing the program is asked which account it would propose, and the
 * share of right ones is counted.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { GuessModel } from '../../packages/postgres-provider/src/first-guess.js';
import type { ReleaseRoutingOperationGateway } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import { COMPANY } from '../agent/agent-world.js';
import { companyChanges, entity, NS } from './company.js';
import { shareOf, type Proposal } from './first-day-marks.js';
import { cents, type Month } from './month.js';
import type { Seat } from './seat.js';

export * from './first-day-marks.js';

const LINE = 'custom_money_line';
const ACCOUNTS = 'custom_book_account';
const fieldOf = (type: string, name: string) => `${NS}:field.${type}_${name}`;
const TEXT = fieldOf(LINE, 'text');
const ACCOUNT = `${NS}:relation.${LINE}_account`;
/** Two more types the company makes: its accounts as a list, and a line of
 * money whose account starts from what was chosen before for the same text. */
export const firstDayChanges = (): readonly Json[] => [
  ...companyChanges(),
  ...[
    { label: 'Book account', fields: [] },
    { label: 'Money line', fields: [{ label: 'Text', type: 'text' }] },
  ].map(({ label, fields }) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
  })),
  {
    kind: 'addLink',
    entity: entity(LINE),
    label: 'Account',
    target: entity(ACCOUNTS),
  },
  {
    kind: 'declareStartingValue',
    entity: entity(LINE),
    fieldId: ACCOUNT,
    from: 'chosenBefore',
    same: [TEXT],
    guess: 'yes',
  },
];
/** The list of accounts, as the company types it; by record, the number. */
export async function accountList(
  seat: Seat,
): Promise<ReadonlyMap<string, string>> {
  const made = new Map<string, string>();
  for (const [code, , label] of seat.books.accounts) {
    const recordId = randomUUID();
    await seat.done(`${ACCOUNTS}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: { [fieldOf(ACCOUNTS, 'name')]: `${code} ${label}` },
      relations: {},
    });
    made.set(recordId, code);
  }
  return made;
}

/** As long as a person may need who plays the model. */
const PATIENCE_MS = 3_600_000;

/**
 * The program asks its model; here the model is whoever sits. `propose` gives
 * the very question the program would send, `guessed` takes the answer through
 * the program's own check.
 */
export function proposing(
  seat: Seat,
  month: Month,
  accounts: ReadonlyMap<string, string>,
) {
  const gateway = seat.w.app.runtime
    .operationGateway as ReleaseRoutingOperationGateway;
  const lines = new Map(
    (['bank', 'card'] as const).flatMap((of) =>
      month[of].lines.map(
        (line) => [`line ${line.id}`, { ...line, of }] as const,
      ),
    ),
  );
  const proposals: Proposal[] = [];
  let waiting: {
    answer: (text: string) => void;
    over: Promise<readonly Proposal[]>;
  } | null = null;

  const propose = async (input: Record<string, unknown>) => {
    if (waiting) throw new Error('answer the last question first: guessed');
    const { about, words } = input as {
      about: readonly string[];
      words?: Readonly<Record<string, string>>;
    };
    if (!Array.isArray(about) || !about.length || about.length > 100)
      throw new Error('"about" names one to 100 lines or papers');
    const cases = about.map((name) => {
      const line = lines.get(name);
      const text = line?.text ?? words?.[name];
      if (!text)
        throw new Error(
          `${name}: a line of a statement, or a paper with its words in "words"`,
        );
      return {
        same: { [TEXT]: text },
        words: line
          ? {
              Text: text,
              'Money of the company':
                cents(line.amount) < 0 ? 'went out' : 'came in',
              Statement: line.of === 'bank' ? 'bank account' : 'company card',
            }
          : { Text: text },
      };
    });
    let ask: (question: object) => void = () => {};
    const asked = new Promise<object>((go) => (ask = go));
    let answer: (text: string) => void = () => {};
    const answered = new Promise<string>((go) => (answer = go));
    const model: GuessModel = () => ({
      next: async ({ system, conversation }) => {
        ask({ instructions: system, question: conversation[0]!.text });
        return { text: await answered };
      },
    });
    gateway.guessWith(model, PATIENCE_MS);
    const over = seat.w.app.runtime.entry
      .run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) =>
        gateway.guessChoices(view, {
          entityId: entity(LINE),
          fieldId: ACCOUNT,
          company: COMPANY,
          cases,
        }),
      )
      .then((found) => {
        const made = found.map((one, at): Proposal => ({
          about: about[at]!,
          account: one ? accounts.get(String(one.value))! : null,
          why: one?.guess ?? null,
        }));
        proposals.push(...made);
        return made;
      })
      .finally(() => gateway.guessWith(null));
    waiting = { answer, over };
    // Where nothing may be guessed, no question comes.
    const first = await Promise.race([asked, over]);
    if (Array.isArray(first)) waiting = null;
    return first;
  };
  const guessed = async ({ text }: Record<string, unknown>) => {
    if (!waiting) throw new Error('there is no question: propose first');
    assert.ok(typeof text === 'string', '"text" holds the answer');
    const { answer, over } = waiting;
    answer(text);
    waiting = null;
    return over;
  };
  return {
    propose,
    guessed,
    share: () => shareOf(seat.books, month, proposals),
  };
}
