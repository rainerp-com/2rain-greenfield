/**
 * BOOKS-IN-1: the balances of the day before the books start, brought in as one
 * journal of the kind Opening, behind the catalogue (`openBooks`), and taken back
 * by its exact opposite. Whoever makes the journal with its lines runs it in the
 * transaction that makes it. The ledger works out what is posted and what is only
 * compared (`ledger_opening_review`), and does it again under its locks; nothing
 * here adds up, and no page, file or type is named.
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  monthWords,
  repeatDayWords,
} from '../../canonical-model/src/monthly-books.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  journalPresses,
  LINE_DOUBTS,
  refusedAs,
  said,
} from './journal-post-step.js';
import { insidePress, withRecordRead } from './record-writer-transaction.js';
import {
  add as added,
  equal,
  toDecimalString,
  ZERO,
  type ExactDecimal,
} from '../../runtime/src/import-profile/plan.js';
import {
  negated,
  parseStoredNumber,
} from '../../runtime/src/import-profile/exact-decimal.js';
import type {
  StepEngine,
  StepHeldAgainst,
  StepPart,
  StepRefused,
  StepThing,
  StepWord,
} from './step-engines.js';

/** What moving in rests on (`ledger_moving_in`). */
export interface MovingIn {
  readonly booksStart: string | null;
  /** The currency the books are kept in, where the company said one: lists of
   * balances and of old months come in in that one alone. */
  readonly home?: string | null;
  /** The first day of the year that day lies in. */
  readonly yearFrom: string;
  /** Months of old books that stand. */
  readonly months: readonly {
    readonly currency: string;
    readonly month: string;
    readonly entryNumber: number;
    readonly recordId: string;
  }[];
  /** Where every account stood that day, in the currency that was asked for. */
  readonly stood: readonly { readonly code: string; readonly amount: string }[];
  /** The day before the books start. */
  readonly day: string;
  readonly closedThrough: string | null;
  readonly over: boolean;
  readonly open: boolean;
  readonly stockChosen: boolean;
  readonly standing: readonly {
    readonly currency: string;
    readonly entryNumber: number;
  }[];
  readonly left: readonly {
    readonly currency: string;
    readonly amount: string;
  }[];
  readonly accounts: readonly {
    readonly code: string;
    readonly label: string;
    readonly kind: string;
    readonly active: boolean;
    readonly holder: 'papers' | 'stock' | 'elsewhere' | null;
  }[];
}
interface Compared {
  readonly account: string;
  readonly label: string;
  readonly holder: 'papers' | 'stock';
  readonly given: boolean;
  readonly listed: string;
  readonly here: string;
  readonly differs: string;
}
export interface Opening {
  readonly revision: number;
  /** The day of the journal itself. */
  readonly date?: string;
  readonly currency: string;
  readonly places: number | null;
  readonly day: string | null;
  readonly closedThrough: string | null;
  readonly refusal: string | null;
  /** Of `notHome`: the currency of the books. */
  readonly home?: string;
  readonly standing?: number | null;
  /** Months of old books that stand and are later than this one. */
  readonly later?: readonly string[];
  readonly count?: number;
  readonly debit?: string;
  readonly credit?: string;
  readonly lines?: readonly {
    readonly line: number;
    readonly account: string;
    readonly amount: string;
    readonly doubt: keyof typeof LINE_DOUBTS | 'elsewhere';
  }[];
  readonly compared?: readonly Compared[];
  readonly rest?: { readonly amount: string; readonly account: string } | null;
  readonly digest?: string;
}
interface Back {
  readonly revision: number;
  readonly entryNumber: number;
  readonly currency: string;
  readonly day: string;
  readonly closedThrough: string | null;
  readonly backEntryNumber: number | null;
  /** A month of old books: its way back is two entries as well. */
  readonly old: boolean;
  /** Months of old books that stand on these balances, or on this month. */
  readonly months: readonly string[];
  readonly matched: readonly {
    readonly account: string;
    /** Null where no reconciliation holds the line of the bank yet. */
    readonly through: string | null;
    readonly finished: boolean;
    /** And then its day. */
    readonly line: string | null;
  }[];
  readonly refusal: 'already' | 'closed' | 'matched' | 'months' | null;
  readonly amount: string;
  readonly count: number;
  readonly digest: string;
}

const grouped = (amount: string) =>
  amount.replace(/^(-?)(\d+)/u, (_, sign: string, whole: string) =>
    [sign, whole.replace(/\B(?=(?:\d{3})+$)/gu, ',')].join(''),
  );
const unsigned = (amount: string) => amount.replace('-', '');
/** An amount of the ledger's as a person reads it: 10000.0000 is 10,000.00. */
export const money = (amount: string, places: number) =>
  grouped(plain(amount, places));
/** The same without separators, for whoever adds it up. */
export const plain = (amount: string, places: number) => {
  const [whole = '0', part = ''] = amount.split('.');
  const cents = part.replace(/0+$/u, '').padEnd(places, '0');
  return whole + (cents ? `.${cents}` : '');
};
const side = (amount: string) => (amount.startsWith('-') ? ' credit' : '');
/** Which way an account stands: 1,500.00, or 450.00 credit. */
export const stands = (amount: string) =>
  grouped(unsigned(amount)) + side(amount);

/** One account of papers or stock that holds something else than the list says. */
function differs(one: Compared, currency: string): string {
  const gap = `${grouped(unsigned(one.differs))} ${currency}`;
  const more = !one.differs.startsWith('-');
  const what =
    one.holder === 'stock'
      ? 'goods counted when the books start'
      : 'open papers';
  if (!one.given)
    return `${one.account} ${one.label} holds ${stands(one.here)} ${currency} here, from ${what}, and is not in the list. Add it to the list, or take what came in back.`;
  // On an account that is owed, more of it is more credit.
  const missing = one.listed.startsWith('-') ? !more : more;
  return `${one.account} ${one.label} is ${stands(one.listed)} ${currency} in the list and ${stands(one.here)} here: ${gap} of ${what} ${missing ? 'is missing' : 'is too much'}.`;
}

export function problemOf(found: Opening): StepRefused | null {
  const { currency, day, places, refusal } = found;
  const known = places ?? 2;
  switch (refusal) {
    case null:
      return null;
    case 'notStarted':
      return refusedAs('closed', NOT_STARTED);
    case 'currency':
      return refusedAs(
        'refused',
        `The books do not know the currency “${currency}”. Use its three capital letters, for example CAD.`,
      );
    case 'notHome':
      return refusedAs('refused', notHome(currency, found.home!));
    case 'closed':
      return refusedAs(
        'closed',
        `The books are closed through ${found.closedThrough ?? day!}, and balances are booked on ${day!}, the day before they start.`,
      );
    case 'notOver':
      return refusedAs('closed', notOver(day!));
    case 'stands':
      return refusedAs(
        'refused',
        `The balances in ${currency} are in already: journal entry ${String(found.standing)}. Take that list back first.`,
      );
    case 'lineCount':
      return refusedAs(
        'refused',
        `One list of balances has at most 1,500 rows, and this one has ${String(found.count)}. Put rows of one kind together, for example all bank accounts that are closed.`,
      );
    case 'lines':
      return {
        kind: 'refused',
        reason: 'refused',
        sentence: 'Some accounts of the list cannot be used.',
        lines: (found.lines ?? []).map(({ line, account, amount, doubt }) => ({
          line,
          says:
            doubt === 'elsewhere'
              ? elsewhere(account)
              : doubt === 'inactive'
                ? `account ${account} is switched off. Switch it on, or say which other account takes it.`
                : LINE_DOUBTS[doubt](account, amount),
          ...(doubt === 'unknown' && { missing: account }),
        })),
      };
    case 'noBalances':
      return refusedAs('refused', noBalances(currency, day!));
    case 'otherYear':
      return refusedAs(
        'refused',
        'Only months of the year in which these books start come in.',
      );
    case 'monthStands':
      return refusedAs(
        'refused',
        `This month is in already in ${currency}. Take it back first.`,
      );
    case 'laterStands':
      return refusedAs('refused', laterStand(found.later ?? []));
    case 'unbalanced':
      return refusedAs(
        'refused',
        `Debit is ${money(found.debit!, known)} ${currency} and credit is ${money(found.credit!, known)} ${currency}. A list of balances has the same on both sides: a row is missing, or an amount is wrong.`,
      );
    case 'differs': {
      const wrong = (found.compared ?? []).filter(
        ({ listed, here }) => listed !== here,
      );
      return refusedAs(
        'refused',
        [
          ...wrong.slice(0, 12).map((one) => differs(one, currency)),
          ...(wrong.length > 12
            ? [`And ${String(wrong.length - 12)} accounts more.`]
            : []),
          'Nothing is booked until both say the same.',
        ].join(' '),
      );
    }
    case 'noEquity':
      return refusedAs(
        'refused',
        'What open papers and stock hold stands against an account of the kind Opening balances, and this company has none in use. Add one first.',
      );
    case 'manyEquity':
      return refusedAs(
        'refused',
        'This company has several accounts of the kind Opening balances. Choose the one for this in the account settings, or switch the others off.',
      );
    case 'nothing':
      return refusedAs(
        'refused',
        'All of this list is held by open papers or stock already, so there is nothing to book.',
      );
    default:
      return { kind: 'refused', reason: 'unavailable' };
  }
}
/** CURRENCY-1: neither has a rate of its own, so for now they come in at none. */
export const notHome = (currency: string, home: string) =>
  `This list is in ${currency}. For now, balances and old months can be brought in only in ${home}, the currency of your books.`;
export const noBalances = (currency: string, day: string) =>
  `The balances of ${repeatDayWords(day)} in ${currency} are not in yet. Bring them in first: old books are held against them.`;
const monthList = (months: readonly string[]) => months.map(monthWords);
const inWords = (months: readonly string[]) => {
  const said = monthList(months);
  return said.length > 1
    ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)!}`
    : (said[0] ?? '');
};
/** A month cannot come in under later ones that stand. */
export const laterStand = (months: readonly string[]) =>
  `${inWords(months)} ${months.length === 1 ? 'is in already and was' : 'are in already and were'} read without the months before. Take ${months.length === 1 ? 'it' : 'them'} back first, then bring the whole list.`;
/** Nor go back from under them. */
export const laterRest = (months: readonly string[]) =>
  `${inWords(months)} ${months.length === 1 ? 'stands' : 'stand'} on the months before. Take ${months.length === 1 ? 'it' : 'them'} back first: old books go back last month first.`;
export const NOT_STARTED =
  'The books of this company have not started yet. Set the day they start on the company page first.';
/** What a list that is booked on the day before the books start rests on. */
export const dayBefore = (day: string | null) =>
  day === null
    ? null
    : {
        rows: [{ label: 'Booked on', value: repeatDayWords(day) }],
        moved: 'The books start on another day than was agreed.',
      };
const notOver = (day: string) =>
  `The balances are those of ${day}, the day before the books start, and that day is not over yet.`;
const elsewhere = (account: string) =>
  `account ${account} is written by payments, credits or stock only, so no list can bring its balance in. Say which account here takes it.`;

interface Acting {
  readonly pool: Pool;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
}
/** What the balances of that day and the old books before it do alike: what the
 * ledger is asked, its press, and the way back. */
export function openingPresses(options: Acting) {
  const { pool, mediation } = options;
  const { actsOf, invoke } = journalPresses(options);
  type View = Parameters<SemanticOperationGateway['invoke']>[0];
  const ask = async <T>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ) =>
    (
      await withRecordRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query<{ told: T | null }>(sql, [...values]),
      )
    ).rows[0]!.told;
  const movingIn = (
    view: RequestRuntimeView,
    thing: StepThing,
    post: string,
    heldIn: string | null = null,
  ) =>
    ask<MovingIn>(
      view,
      'SELECT platform.ledger_moving_in($1,$2,$3,$4) AS told',
      [view.release.releaseId, post, thing.company, heldIn],
    );
  const review = <T>(
    view: RequestRuntimeView,
    thing: StepThing,
    post: string,
    back: boolean,
  ) =>
    ask<T>(
      view,
      'SELECT platform.ledger_opening_review($1,$2,$3,$4,$5) AS told',
      [view.release.releaseId, post, thing.company, thing.recordId, back],
    );
  /** The ledger's own press of what was read, by its digest. */
  const press = async (
    view: RequestRuntimeView,
    thing: StepThing,
    post: string,
    input: ImmutableJsonValue,
    requestKey: string,
  ) => {
    try {
      const done = await invoke(
        view,
        thing,
        post,
        input,
        requestKey,
        mediation.issueJournalGrant(view as View, post, input),
      );
      return done.outcome === 'succeeded'
        ? {
            kind: 'done' as const,
            says: [],
            ...(done.readBack && { revision: done.readBack.revision }),
          }
        : ({ kind: 'refused', reason: 'unavailable' } as const);
    } catch (error) {
      // Another list, or a paper beside this one, was first.
      const { message = '' } = error as Error;
      if (message === 'ledger.openingRefused: stood')
        return refusedAs(
          'changed',
          'With this month the books would not say what the list says of its last day: a month before it did not come in, or is another here. It stays out. See to the months before it and bring the list again.',
        );
      if (message === 'ledger.openingRefused: held')
        return refusedAs(
          'changed',
          'The balances of the day before the books start changed since this list was held against them. It stays out. Bring the list again, so that it is held against those that are in now.',
        );
      if (
        message === 'ledger.previewChanged' ||
        message.startsWith('ledger.openingRefused')
      )
        return refusedAs(
          'changed',
          'What the books hold changed since you read this. Nothing was booked: check the list again.',
        );
      return said(error);
    }
  };

  async function back(
    view: RequestRuntimeView,
    thing: StepThing,
    post: string,
  ): ReturnType<StepEngine['read']> {
    if (!thing.recordId) return { kind: 'refused', reason: 'unavailable' };
    let found: Back | null;
    try {
      found = await review<Back>(view, thing, post, true);
    } catch (error) {
      return said(error);
    }
    if (!found?.entryNumber) return { kind: 'refused', reason: 'notPosted' };
    const { entryNumber, currency, day, refusal } = found;
    const entry = `Journal entry ${String(entryNumber)}`;
    if (refusal === 'already')
      return refusedAs(
        'already',
        `${entry} was taken back by journal entry ${String(found.backEntryNumber)}. That happens once.`,
      );
    if (refusal === 'closed')
      return refusedAs(
        'refused',
        `The books are closed through ${found.closedThrough ?? day}, so the balances of ${day} stay. Ask who may to open that month again.`,
      );
    if (refusal === 'months')
      return {
        ...refusedAs(
          'refused',
          found.old
            ? laterRest(found.months)
            : `Old books stand on these balances: ${monthList(found.months).join(', ')}. Take the old books by month back first.`,
        ),
        named: 'months',
      };
    if (refusal === 'matched')
      return refusedAs(
        'refused',
        `A bank statement was matched with these balances: ${found.matched
          .map(({ account, through, finished, line }) =>
            through
              ? `account ${account}, through ${through}${finished ? ', which is finished' : ''}`
              : `account ${account}, a line of ${line ?? 'the bank'} on no reconciliation yet`,
          )
          .join('; ')}. Undo that match first.`,
      );
    const input = {
      recordId: thing.recordId,
      expectedRevision: found.revision,
      arguments: { openingBackDigest: found.digest },
    };
    return {
      kind: 'review',
      parts: [
        {
          kind: 'follows',
          sentences: [
            found.old
              ? `The exact opposite of ${entry.toLowerCase()} is posted on ${day} too, and that of its other half on the day before the books start.`
              : `The exact opposite of ${entry.toLowerCase()} is posted on ${day} too.`,
          ],
        },
      ],
      moves: { currency, amount: found.amount },
      agreed: input,
      locks: null,
      run: ({ requestKey }) => press(view, thing, post, input, requestKey),
    };
  }

  /** Of a list as a whole: the day it rests on, and what keeps it. */
  const whole = {
    async notBeside(
      view: RequestRuntimeView,
      thing: StepThing,
      currencies: readonly string[],
    ) {
      const acts = actsOf(view, thing);
      const home = acts && (await movingIn(view, thing, acts.post))?.home;
      const other = currencies.find((one) => one && home && one !== home);
      return other ? notHome(other, home!) : null;
    },
    async restsOn(view: RequestRuntimeView, thing: StepThing) {
      const acts = actsOf(view, thing);
      const now = acts && (await movingIn(view, thing, acts.post));
      return dayBefore(now?.booksStart ? now.day : null);
    },
    async stays(
      view: RequestRuntimeView,
      thing: StepThing,
      own: readonly string[],
      going: ReadonlySet<string>,
    ) {
      const acts = actsOf(view, thing);
      if (!acts) return 'Nobody can say whether it can go.';
      const months = (await movingIn(view, thing, acts.post))?.months ?? [];
      const said = new Set<string>();
      for (const recordId of own) {
        const now = await back(view, { ...thing, recordId }, acts.post);
        if (now.kind !== 'refused' || now.reason === 'already') continue;
        // What rests on it and goes before it is no reason.
        const left =
          now.named === 'months'
            ? months.filter(
                ({ recordId: one }) => !going.has(one) && !own.includes(one),
              )
            : null;
        if (left && !left.length) continue;
        said.add(now.sentence ?? 'It cannot be taken back now.');
      }
      return said.size ? [...said].join(' ') : null;
    },
  };

  return { actsOf, invoke, ask, movingIn, review, press, back, whole };
}

export function openingBalancesEngine(options: Acting): StepEngine {
  const { pool, operationGateway } = options;
  const { actsOf, invoke, movingIn, review, press, back, whole } =
    openingPresses(options);
  type View = Parameters<typeof operationGateway.invoke>[0];

  return Object.freeze({
    ...whole,
    kind: 'openBooks',
    async may(view, thing) {
      const acts = actsOf(view, thing);
      return (
        acts !== null &&
        (await operationGateway.previewTaskEligibility(
          view as View,
          [acts.ready, acts.post],
          thing.company,
        )) === 'eligible'
      );
    },
    async read(view, thing, answers, { filled }) {
      const acts = actsOf(view, thing);
      if (!acts) return { kind: 'refused', reason: 'unavailable' };
      if (answers.way === 'back') return back(view, thing, acts.post);
      if (!filled || !thing.recordId) {
        const now = await movingIn(view, thing, acts.post);
        if (!now) return { kind: 'refused', reason: 'notAllowed' };
        if (!now.booksStart) return { kind: 'nothing', says: NOT_STARTED };
        if (!now.open)
          return {
            kind: 'nothing',
            says: now.over
              ? `The balances are booked on ${now.day}, the day before the books start, and the books are closed through ${now.closedThrough ?? now.day}. Ask who may to open that month again.`
              : notOver(now.day),
          };
        return {
          kind: 'ask',
          parts: [
            {
              kind: 'follows',
              sentences: [
                `The whole list is one entry of ${repeatDayWords(now.day)}, the day before the books start. Debit and credit agree, or nothing comes in.`,
                'What customers owe, what you owe suppliers, and stock that you keep in the books are not booked a second time: bring the open papers in first and count the goods, then this list is held against them.',
                'Sales tax comes in as the list has it. It was reported from the old books, so it is on no return of these ones.',
                'Equipment comes in with its account. It cannot be put on the list of equipment yet, because what is worn already would be written off again.',
                'Taking it back posts the exact opposite on the same day. Both stay in the books.',
              ],
            },
            { kind: 'facts', rows: standingOf(now) },
          ],
          starts: {
            day: now.day,
            memo: `Balances of ${repeatDayWords(now.day)}`,
          },
          problem: null,
        };
      }
      // Reading it takes the move to “ready”, which stands only with the rest of
      // the transaction that makes the record.
      if (!insidePress(pool, trustedContextForRequestRuntimeView(view)))
        return { kind: 'refused', reason: 'unavailable' };
      const { recordId } = thing;
      try {
        const ready = await invoke(
          view,
          thing,
          acts.ready,
          { recordId, expectedRevision: Number(answers.revision) },
          openedRecordKey(recordId, `${answers.mode ?? ''} opening ready`),
          false,
        );
        const revision = ready.readBack?.revision;
        if (ready.outcome !== 'succeeded' || !revision)
          return { kind: 'refused', reason: 'unavailable' };
        const found = await review<Opening>(view, thing, acts.post, false);
        if (!found) return { kind: 'refused', reason: 'unavailable' };
        const problem = problemOf(found);
        if (problem) return problem;
        const { currency } = found;
        const places = found.places!;
        const input = {
          recordId,
          expectedRevision: revision,
          arguments: { openingDigest: found.digest! },
        };
        return {
          kind: 'review',
          parts: partsOf(found),
          moves: { currency, amount: plain(found.debit!, places) },
          // Without the version and the name of this very record: they are given
          // anew each time it is made. The ledger's digest has both.
          agreed: {
            day: found.day,
            currency,
            debit: found.debit,
            credit: found.credit,
            count: found.count,
            compared: found.compared,
            rest: found.rest ?? null,
          },
          locks: null,
          run: ({ requestKey }) =>
            press(view, thing, acts.post, input, requestKey),
        };
      } catch (error) {
        return said(error);
      }
    },
    async words(view, thing, words) {
      const acts = actsOf(view, thing);
      const now = acts && (await movingIn(view, thing, acts.post));
      return now ? wordsOf(now, words) : [];
    },
    async against(view, thing, list) {
      const acts = actsOf(view, thing);
      const now =
        acts && (await movingIn(view, thing, acts.post, list.currency));
      return now?.booksStart ? heldAgainst(now, list) : null;
    },
  } satisfies StepEngine);
}

/** Something of the papers or the stock changed after the balances were held
 * against them. */
export const openingLeft = (currency: string, amount: string) =>
  `Opening balances is ${stands(amount)} ${currency} and no longer 0.00: something was brought in or taken back since. Look at the open papers of that day, or take the balances back and bring them in again.`;
/** What stands so far: the balances that are in, and whether anything of the
 * papers or stock they were held against changed since. */
export const standingOf = (now: MovingIn) =>
  [
    ...now.standing.map(
      ({ currency, entryNumber }) =>
        `The balances in ${currency} are in: journal entry ${String(entryNumber)}.`,
    ),
    ...now.standing.flatMap(({ currency }) => {
      const left = now.left.find((one) => one.currency === currency);
      return left ? [openingLeft(currency, left.amount)] : [];
    }),
  ].map((value) => ({ label: '', value }));

function partsOf(found: Opening): StepPart[] {
  const { currency, compared = [], rest } = found;
  const places = found.places!;
  return [
    {
      kind: 'totals',
      rows: [
        { label: 'Debit', amount: plain(found.debit!, places), currency },
        { label: 'Credit', amount: plain(found.credit!, places), currency },
      ],
    },
    ...(compared.length
      ? [
          {
            kind: 'table' as const,
            title: 'Held against what is in already, and not booked again',
            columns: [
              { label: 'Account' },
              { label: `In the list ${currency}`, figures: true as const },
              { label: `Here ${currency}`, figures: true as const },
              { label: 'From' },
            ],
            rows: compared.map((one) => [
              `${one.account} ${one.label}`,
              stands(one.listed),
              stands(one.here),
              one.holder === 'stock' ? 'Goods counted' : 'Open papers',
            ]),
          },
        ]
      : []),
    {
      kind: 'follows',
      sentences: [
        `It is one entry of ${repeatDayWords(found.day!)} with ${String(found.count)} rows of the list.`,
        ...(rest
          ? [
              `${stands(rest.amount)} ${currency} goes to ${rest.account}, where the open papers and the goods stand already.`,
            ]
          : []),
      ],
    },
  ];
}

/** A list of balances before the papers that come before it are in: each account
 * of papers and stock has to hold what the list says once they are. The ledger
 * compares the same again when it is booked (`ledger_opening_plan`). */
export function heldAgainst(
  now: MovingIn,
  { currency, rows, coming }: Parameters<NonNullable<StepEngine['against']>>[2],
): StepHeldAgainst {
  const sum = (all: readonly string[]) =>
    all.reduce(
      (to, one) => added(to, parseStoredNumber(one) ?? ZERO),
      ZERO as ExactDecimal,
    );
  const active = now.accounts.filter(({ active: on }) => on);
  const only = (kind: string) => {
    const all = active.filter((one) => one.kind === kind);
    return all.length === 1 ? all[0]! : null;
  };
  const stood = new Map(now.stood.map(({ code, amount }) => [code, amount]));
  const problems: string[] = [];
  const unnamed: StepHeldAgainst['unnamed'][number][] = [];
  for (const one of active) {
    if (one.holder !== 'papers' && one.holder !== 'stock') continue;
    const comes = coming.filter(
      (each) => each.accountKind === one.kind && each.currency === currency,
    );
    // Which of several accounts takes them only the ledger says.
    if (comes.length && only(one.kind) !== one) continue;
    const here = sum([
      stood.get(one.code) ?? '0',
      ...comes.map(({ amount }) => amount),
    ]);
    const own = rows.filter(({ of }) => of === one.code);
    const listed = sum(own.map(({ amount }) => amount));
    if (equal(here, listed)) continue;
    const places = (value: ExactDecimal) => plain(toDecimalString(value), 2);
    const says = differs(
      {
        account: one.code,
        label: one.label,
        holder: one.holder,
        given: own.length > 0,
        listed: places(listed),
        here: places(here),
        differs: places(added(listed, negated(here))),
      },
      currency,
    );
    if (own.length) problems.push(says);
    else unnamed.push({ of: one.code, amount: places(here), says });
  }
  return { problems, unnamed, rest: only('opening_balance')?.code ?? null };
}

/** The accounts of a list that this company cannot take under their own number:
 * not here, or written by payments alone. And stock, before the company said how
 * it keeps it: afterwards it could no longer say so. */
export function wordsOf(
  now: MovingIn,
  words: readonly string[],
): readonly StepWord[] {
  const by = new Map(now.accounts.map((one) => [one.code, one]));
  const all = now.accounts.filter(({ active }) => active);
  const stocked = all.some(({ kind }) => kind === 'inventory_asset');
  const named = ({ code, label }: MovingIn['accounts'][number]) => ({
    id: code,
    label: `${code} ${label}`,
  });
  const plain = all.filter(({ holder }) => holder === null).map(named);
  const able = all.filter(({ holder }) => holder !== 'elsewhere').map(named);
  return words.flatMap((word): StepWord[] => {
    const one = by.get(word);
    if (!one)
      return [
        {
          word,
          says: `No account here has the number ${word}. Say which one takes it, or bring the accounts in first.`,
          choices: able,
        },
      ];
    if (one.holder === 'elsewhere')
      return [
        {
          word,
          says: `${word} ${one.label}: only payments, credits or stock write this account, so no list can bring its balance in. Say which account here takes it; if there is none, add one first, for example of the kind Other current debts.`,
          choices: plain,
        },
      ];
    // The two accounts that a company chooses to keep stock on: its goods, and
    // what they wait on until their bill comes.
    const waits = one.kind === 'accrued_liability' && stocked;
    if ((one.kind === 'inventory_asset' || waits) && !now.stockChosen)
      return [
        {
          word,
          says: `${word} ${one.label} ${waits ? 'can be the account that goods wait on until their bill comes' : 'is stock'}. Will you keep stock in the books? Then choose its accounts and count first; afterwards it is no longer possible${waits ? ' with this account' : ''}.`,
          choices: [
            {
              id: word,
              label: `No, take ${word} ${one.label} as an ordinary account`,
            },
            ...plain.filter(({ id }) => id !== word),
          ],
        },
      ];
    return [];
  });
}
