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
import {
  balances,
  cents,
  isMoney,
  isPaper,
  legsOf,
  papersOpen,
  said,
  together,
  type Books,
  type Event,
  type Month,
} from './month.js';
import type { Seat } from './seat.js';

/** The books as an old program hands them over on the last day. */
export function handedOver(books: Books): Books {
  const open = papersOpen(books, books.events);
  const owed = new Set(
    [...open].flatMap(([key, { open: left }]) => (left ? [key] : [])),
  );
  const papers = books.events.flatMap((event): Event[] => {
    const { mistake: _planted, ...kept } = event;
    void _planted;
    if (isPaper(event)) return owed.has(event.key) ? [kept as Event] : [];
    // Part of an open paper may have been paid.
    if (!isMoney(event)) return [];
    const on = Object.fromEntries(
      Object.entries(event.on).filter(([key]) => owed.has(key)),
    );
    return Object.keys(on).length ? [{ ...kept, on } as Event] : [];
  });
  const rest = together([
    balances(books, books.events),
    ...papers.map((event) =>
      Object.fromEntries(
        Object.entries(legsOf(books, event)).map(([code, net]) => [code, -net]),
      ),
    ),
  ]);
  return {
    ...books,
    events: [
      {
        do: 'journal',
        date: books.closedThrough,
        memo: 'Balances of the old program',
        lines: Object.entries(rest).map(
          ([code, net]) =>
            [code, net > 0 ? 'D' : 'C', said(Math.abs(net))] as const,
        ),
      },
      ...papers,
    ],
  };
}

/** What only the five months could answer is not asked. */
const ONLY_FROM_BEFORE = [
  'bill-that-never-came',
  'planted-mistake-1',
  'planted-mistake-2',
];
export const firstMonth = (month: Month): Month => ({
  ...month,
  items: month.items.filter(
    ({ trap }) => !trap || !ONLY_FROM_BEFORE.includes(trap),
  ),
  questions: [],
  leftOut: ONLY_FROM_BEFORE,
});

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

/** By what is spoken about: the one account it goes to beside the bank or the
 * card, or the one its paper is booked on. What has several is not here. */
export function rightAccounts(
  books: Books,
  month: Month,
): ReadonlyMap<string, string> {
  const right = new Map<string, string>();
  const only = (about: string, codes: readonly string[]) => {
    const all = [...new Set(codes)];
    if (all.length === 1) right.set(about, all[0]!);
  };
  for (const { about, events = [], after = [] } of month.items) {
    const all = [...events, ...after];
    for (const name of about) {
      const [kind, id] = name.split(' ');
      if (kind === 'line') {
        const own = month.bank.lines.some((line) => line.id === id)
          ? month.bank.account
          : month.card.account;
        only(
          name,
          Object.keys(
            together(all.map((event) => legsOf(books, event))),
          ).filter((code) => code !== own),
        );
      } else if (kind === 'paper')
        only(
          name,
          all.flatMap((event) =>
            event.do === 'bill'
              ? event.lines.map(({ account }) => account)
              : [],
          ),
        );
    }
  }
  return right;
}

export interface Proposal {
  readonly about: string;
  /** Null: the program proposed nothing. */
  readonly account: string | null;
  readonly why: string | null;
}
export interface Share {
  /** Things with one right account, asked about or not. */
  readonly of: number;
  readonly askedAbout: number;
  readonly proposed: number;
  readonly right: number;
  /** Of what was proposed. */
  readonly rightPercent: number;
  readonly wrong: readonly {
    readonly about: string;
    readonly is: string;
    readonly right: string;
  }[];
}
/** The aim of the owner's plan. */
export const AIM_PERCENT = 80;
export function shareOf(
  books: Books,
  month: Month,
  proposals: readonly Proposal[],
): Share {
  const right = rightAccounts(books, month);
  // The first answer counts; a second one would be a second try.
  const first = new Map<string, Proposal>();
  for (const one of proposals)
    if (right.has(one.about) && !first.has(one.about))
      first.set(one.about, one);
  const made = [...first.values()].filter(({ account }) => account !== null);
  const wrong = made.filter(
    ({ about, account }) => right.get(about) !== account,
  );
  const good = made.length - wrong.length;
  return {
    of: right.size,
    askedAbout: first.size,
    proposed: made.length,
    right: good,
    rightPercent: made.length
      ? Math.floor((good / made.length) * 1000) / 10
      : 0,
    wrong: wrong.map(({ about, account }) => ({
      about,
      is: account!,
      right: right.get(about)!,
    })),
  };
}
export const shareInWords = (share: Share): string =>
  [
    '## What the program proposed without a history',
    `${String(share.right)} of ${String(share.proposed)} proposals were right (${String(share.rightPercent)} %; ${String(AIM_PERCENT)} % is the aim). Asked about ${String(share.askedAbout)} of ${String(share.of)} things that have one right account; for ${String(share.askedAbout - share.proposed)} nothing was proposed.`,
    ...share.wrong.map(
      ({ about, is, right }) => `- ${about}: ${is}, right is ${right}`,
    ),
    '',
  ].join('\n');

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
