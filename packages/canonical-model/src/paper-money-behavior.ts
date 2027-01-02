/**
 * PICK-2: money used on an open paper, taken apart as the engine
 * (`open-item-capability-executor.ts`, and `platform.open_item_settle` behind it)
 * does it today. Nothing runs from here yet: tests alone reach it, and it ends at
 * the same press as ever.
 *
 * The contracts say what the act chooses and what has to be there
 * (`act-behavior.ts`). The planning says, from what a person can read of the two
 * papers, which rows will stand there after the press: the uses, what is open of
 * each paper and in which stage, and the one entry that books a gain or a loss
 * where the papers are in another currency than the books. In the money of the
 * books the act books nothing. Or it refuses, by the code of today, in the order
 * of today, before anything is made.
 *
 * What stays with the engine, and is not said here: once only, the yes of a
 * person, rights to the act itself, a paper that changed since it was read, the
 * locks and their order, and a clock that still runs on a use
 * (`require_clocks_stopped`).
 *
 * What a design has to have for it stands in `config-blocks-papers.ts` and is
 * not said again. No record type, field or trade is known here. Amounts are
 * written numbers, worked out as whole smallest units; nothing is ever a float.
 */
import {
  BehaviorRefusal,
  completeAct,
  type ActContract,
  type ChosenBehaviors,
} from './act-behavior.js';
import { minorText, readMinor } from './money-text.js';
import { countsAsCredit, type OpenItemOperationBinding } from './open-item.js';
import { isWriteOff } from './write-off.js';

/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What is asked for and was not given, or cannot be read. */
const INVALID = 'openItem.invalidOperation';
/** What the gateway says of a press that names no record. */
const NO_RECORD = 'MALFORMED_SEMANTIC_OPERATION_REQUEST';
/** So many papers can be paid, or uses taken off, in one press. */
export const USES_AT_MOST = 100;

/** Whose debt it is, and what lowers it: both follow from the types. */
const OWED: ActContract['choices'][number] = {
  id: 'owed',
  label: 'Who owes it',
  width: 'recordType',
  answers: [
    { id: 'toUs', label: 'a customer owes it to us' },
    { id: 'byUs', label: 'we owe it to a supplier' },
  ],
};
/** In which money the papers are, seen from the books. */
const booksOf = (
  abroad: ActContract['choices'][number]['answers'][number],
): ActContract['choices'][number] => ({
  id: 'books',
  label: 'Where the two papers stand in the books',
  width: 'press',
  answers: [
    { id: 'out', label: 'in none: issued before the books began' },
    { id: 'home', label: 'in them, in the money of the books' },
    abroad,
  ],
});

/** Money that is there already, used on papers that are there already. */
export const USE_MONEY: ActContract = {
  act: 'paper.use',
  label: 'Use money on an open paper',
  values: {
    money: 'the payment or the credit',
    paper: 'the paper it is used on',
    amount: 'how much of it',
    // The page of roles gives it; a button does not ask for it.
    journals: 'the right to post a journal, of whoever presses',
    // Only where a difference is booked: the accounts that it goes to.
    accounts: 'every account it books a gain or a loss on, in use',
  },
  always: [
    {
      id: 'core',
      label: 'Using money on a paper',
      needs: [
        { value: 'money', refusal: NO_RECORD },
        { value: 'paper', refusal: INVALID },
        { value: 'amount', refusal: INVALID },
      ],
      shows: [
        { value: 'money', must: true },
        { value: 'paper', must: true },
        { value: 'amount', must: true },
      ],
      runs: ['use'],
    },
  ],
  choices: [
    OWED,
    {
      id: 'from',
      label: 'What is used',
      width: 'recordType',
      answers: [
        { id: 'payment', label: 'money that was paid' },
        {
          id: 'credit',
          label: 'a credit, which takes something off what was billed',
          runs: ['withinWhatWasBilled'],
        },
        {
          id: 'writeOff',
          label: 'a credit for what is never paid, which is a cost',
          needs: [{ value: 'journals', refusal: SAID }],
          fills: [
            { value: 'journals', with: 'theRights', from: [], mayFail: true },
          ],
          runs: ['withinWhatWasBilled', 'withoutTax'],
        },
      ],
    },
    {
      id: 'papers',
      label: 'How many papers in one press',
      width: 'press',
      answers: [
        { id: 'one', label: 'one' },
        { id: 'several', label: 'several, each once' },
      ],
    },
    booksOf({
      id: 'abroad',
      label: 'in them, in another currency',
      needs: [{ value: 'accounts', refusal: 'ledger.accountInactive' }],
      fills: [
        { value: 'accounts', with: 'theAccounts', from: [], mayFail: true },
      ],
      runs: ['gainOrLoss'],
    }),
  ],
  programs: ['use', 'withinWhatWasBilled', 'withoutTax', 'gainOrLoss'],
  impossible: [
    {
      when: { owed: ['byUs'], from: ['writeOff'] },
      because: 'only what a customer owes is written off (`isWriteOff`)',
    },
  ],
};

/** Uses that stand, taken off again. What the money was does not matter: a
 * write-off is taken off without the right that its use took. Nor does it matter
 * whether the accounts are still in use: it goes back to those it came from. */
export const TAKE_MONEY_OFF: ActContract = {
  act: 'paper.takeOff',
  label: 'Take used money off a paper again',
  values: {
    money: 'the payment or the credit',
    use: 'the use of it that is taken off',
  },
  always: [
    {
      id: 'core',
      label: 'Taking money off a paper',
      needs: [
        { value: 'money', refusal: NO_RECORD },
        { value: 'use', refusal: INVALID },
      ],
      shows: [
        { value: 'money', must: true },
        { value: 'use', must: true },
      ],
      runs: ['takeOff'],
    },
  ],
  choices: [
    OWED,
    {
      id: 'uses',
      label: 'How many uses in one press',
      width: 'press',
      answers: [
        { id: 'one', label: 'one' },
        { id: 'several', label: 'several of one money, each once' },
      ],
    },
    booksOf({
      id: 'abroad',
      label: 'in them, in another currency',
      runs: ['turnedBack'],
    }),
  ],
  programs: ['takeOff', 'turnedBack'],
};

/** A paper that is issued with the money it is paid from in the same press: paid
 * back to a customer, held for a record, or paid to a supplier ahead
 * (`openItem.issueApply/v2`). What Issue asks of the paper itself, an account
 * and an open day, is the other act's. That money is issued together with its
 * use (`v1`) no change of Customize can say, so it is not described. Foreign-
 * currency supplier prepayment is a known non-parity witness: the description
 * plans the entries, but today's engine rejects and rolls back the press. */
export const ISSUE_WITH_MONEY: ActContract = {
  act: 'paper.issueWithMoney',
  label: 'Issue a paper with the money it is paid from',
  values: {
    money: 'the payment or the credit it is paid from',
    paper: 'the draft that is issued',
    amount: 'all that the paper comes to',
  },
  always: [
    {
      id: 'core',
      label: 'Issuing a paper with money used on it',
      needs: [
        { value: 'paper', refusal: NO_RECORD },
        { value: 'money', refusal: 'openItem.unavailable' },
        { value: 'amount', refusal: 'openItem.amountMissing' },
      ],
      shows: [
        { value: 'paper', must: true },
        { value: 'money', must: true },
        // It stands on the paper, and nobody is asked for it here.
        { value: 'amount', must: true },
      ],
      runs: ['issue', 'use'],
    },
  ],
  choices: [
    OWED,
    booksOf({
      id: 'abroad',
      label: 'in them, in another currency',
      runs: ['gainOrLoss'],
    }),
  ],
  programs: ['issue', 'use', 'gainOrLoss'],
  impossible: [
    {
      when: { books: ['out'] },
      because: 'such a paper is always booked (`openItem.postingRequired`)',
    },
  ],
};

// ------------------------------------------------------- what a design says

type UseBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.apply/v1' }
>;
/** The answers that the two types of a use give, whoever presses. */
export interface MoneyUse {
  readonly owed: 'toUs' | 'byUs';
  readonly from: 'payment' | 'credit' | 'writeOff';
  /** All that is credited of a paper is kept within what it billed: where some
   * credit takes back lines of such a paper, and this one is a credit. */
  readonly withinBilled: boolean;
  /** Decimals of its amounts. */
  readonly scale: number;
}
export const moneyUseOf = (
  binding: Pick<UseBinding, 'source'> & Partial<Pick<UseBinding, 'creditors'>>,
): MoneyUse => ({
  owed: binding.source.direction === 'receivable' ? 'toUs' : 'byUs',
  from: isWriteOff(binding.source)
    ? 'writeOff'
    : countsAsCredit(binding.source)
      ? 'credit'
      : 'payment',
  withinBilled: binding.creditors !== undefined,
  scale: binding.source.scale,
});

// ------------------------------------------------------------ what is read

export type PaperStage =
  'draft' | 'open' | 'partiallySettled' | 'settled' | 'void';
/** A paper as its page shows it, or a payment: both are papers. */
export interface ReadPaper {
  readonly recordId: string;
  readonly company: string;
  readonly party: string;
  readonly currency: string;
  readonly stage: PaperStage;
  readonly revision: number;
  readonly total: string;
  readonly applied: string;
  readonly balance: string;
  /** Its entry, where it has one: the line on what is owed. */
  readonly booked?: {
    readonly entryId: string;
    readonly day: string;
    readonly account: string;
    /** What it came to in the money of the books, where that is another one. */
    readonly home?: string;
    /** Of a credit: the entry of the paper whose rate it took. */
    readonly rateOf?: string;
  };
  /** What the uses of it that stand let go of, in the money of the books. */
  readonly letGo?: readonly string[];
  /** The credits that count against what it billed: one that names it counts
   * whole as long as it is issued, any other for what of it is used here. */
  readonly credited?: readonly {
    readonly credit: string;
    readonly whole: boolean;
    readonly amount: string;
  }[];
  /** Whether there is sales tax on it, or nobody can say. */
  readonly taxed?: boolean;
  /** Of money: what was held of it, or paid ahead with it, was released, and
   * that paper is not void yet. */
  readonly stillHeld?: boolean;
}
interface AccountOfKind {
  readonly account: string;
  /** The role of its kind: an entry has its lines in the order of these. */
  readonly role: string;
}
/** A paper that is no more than a draft, for the press that issues it. */
export interface ReadDraft extends Omit<
  ReadPaper,
  'total' | 'applied' | 'balance' | 'booked'
> {
  readonly amount?: string;
  readonly day: string;
  /** The accounts it is booked on: what is owed, and what stands against it. */
  readonly control: AccountOfKind;
  readonly counter: AccountOfKind;
  /** What one of its currency is worth on that day, where it is another one. */
  readonly rate?: string;
}
export interface ReadBooks {
  /** The money the books are kept in; none: kept apart by currency. */
  readonly home?: string;
  /** Smallest units of a currency: 2 for a cent. */
  readonly decimalsOf: (currency: string) => number;
  readonly start?: string;
  readonly closedThrough?: string;
  /** The day it is, by the calendar of the company. */
  readonly today: string;
  /** Where a gain and a loss are booked, once other currencies are set up. */
  readonly results?: Readonly<Record<'gain' | 'loss', string>>;
  /** Whether this account is in use. */
  readonly inUse: (account: string) => boolean;
}
export interface ReadForUse {
  readonly company: string;
  readonly books: ReadBooks;
  /** A paper by its ID, also one of another company; none: there is none. */
  readonly paper: (
    end: 'money' | 'paper',
    recordId: string,
  ) => Promise<ReadPaper | undefined>;
  /** Of a write-off: whether who presses may post a journal, and whether the
   * credit itself is of a kind that carries sales tax. */
  readonly mayPostJournals: boolean;
  readonly creditCarriesTax: boolean;
}
/** A use that stands, as its page shows it, and what it booked. */
export interface ReadUse {
  readonly useId: string;
  readonly company: string;
  readonly money: string;
  readonly paper: string;
  readonly amount: string;
  /** In another currency: what both let go of, and where the rest went. */
  readonly letGo?: NonNullable<PlannedUse['letGo']> & {
    /** The account of what is owed, and that of the gain or the loss. */
    readonly control: string;
    readonly account?: string;
    /** The day of the entry that booked it, where one did. */
    readonly day?: string;
  };
}
export interface ReadForTakingOff extends Pick<
  ReadForUse,
  'company' | 'books' | 'paper'
> {
  /** A use that stands, also one of another money or company. */
  readonly use: (useId: string) => Promise<ReadUse | undefined>;
}
export interface AskedUse {
  readonly paper?: string;
  readonly amount?: string;
}

// -------------------------------------------------------- what will stand there

export interface PlannedUse {
  readonly money: string;
  readonly paper: string;
  readonly amount: string;
  /** In another currency: what each of the two lets go of at home. */
  readonly letGo?: {
    readonly money: string;
    readonly paper: string;
    readonly result: 'gain' | 'loss' | null;
  };
}
export type PaperAfter = Pick<
  ReadPaper,
  'recordId' | 'applied' | 'balance' | 'stage' | 'revision'
>;
export interface PlannedLine {
  readonly account: string;
  readonly kind: 'control' | 'gain' | 'loss';
  readonly side: 'D' | 'C';
  /** In the currency of the papers: nothing of it moves. */
  readonly amount: string;
  readonly home: string;
}
export interface PlannedEntry {
  readonly day: string;
  readonly currency: string;
  readonly reason: 'settlement.exchange' | 'settlement.exchangeBack';
  readonly lines: readonly PlannedLine[];
}
export interface PlannedPress {
  readonly uses: readonly PlannedUse[];
  /** The money first, then each paper as it was named. */
  readonly papers: readonly PaperAfter[];
  /** Of a paper that is issued in the same press: its own entry, which is first. */
  readonly issued?: Omit<PlannedEntry, 'reason' | 'lines'> & {
    readonly reason: 'openItem.issue';
    readonly lines: readonly (Omit<PlannedLine, 'kind'> & {
      readonly kind: 'control' | 'counter';
    })[];
  };
  readonly entry?: PlannedEntry;
}

const no = (code: string, value: string, says: string): never => {
  throw new BehaviorRefusal(code, value, says);
};
/** A stored amount; what cannot be read was never stored. */
const stored = (text: string, decimals: number): bigint => {
  const value = readMinor(text, decimals);
  if (value === null) throw new TypeError(`${text} is no stored amount`);
  return value;
};
const sum = (all: readonly bigint[]) => all.reduce((n, one) => n + one, 0n);

/** n / d, to the nearest whole one, and a half to the even one. */
export function halfToEven(n: bigint, d: bigint): bigint {
  const [whole, rest] = [n / d, n % d];
  return 2n * rest > d || (2n * rest === d && whole % 2n === 1n)
    ? whole + 1n
    : whole;
}
/** What a paper lets go of at home when so much of it is used: its share of what
 * it still carries. So the last use takes all that is left, and no cent stays. */
export const letGoOf = (carried: bigint, used: bigint, open: bigint): bigint =>
  halfToEven(carried * used, open);

/** Of two days the later one; they are written year first. */
const later = (...days: readonly (string | undefined)[]): string =>
  days.filter((one) => one !== undefined).reduce((a, b) => (a < b ? b : a));
const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);

const isLive = ({ stage }: ReadPaper) =>
  stage === 'open' || stage === 'partiallySettled';
const stageOf = (applied: bigint, balance: bigint): PaperStage =>
  applied === 0n ? 'open' : balance === 0n ? 'settled' : 'partiallySettled';
/** A paper once so much more, or less, of it is used. */
const after = (paper: ReadPaper, moved: bigint, scale: number): PaperAfter => {
  const applied = stored(paper.applied, scale) + moved;
  const balance = stored(paper.balance, scale) - moved;
  return {
    recordId: paper.recordId,
    applied: minorText(applied, scale),
    balance: minorText(balance, scale),
    stage: stageOf(applied, balance),
    revision: paper.revision + 1,
  };
};

/** Money that can be used at all: it is open, and not still held for something. */
function takesFrom(money: ReadPaper): void {
  if (!isLive(money)) no('openItem.sourceNotOpen', 'money', 'It is not open.');
  if (money.stillHeld)
    no(SAID, 'money', 'What was held of it is not void yet.');
}

/** One use as its difference is booked: what came for it less what the paper
 * carried, both at home. */
interface Difference {
  readonly control: string;
  readonly more: bigint;
  readonly result: { readonly kind: 'gain' | 'loss'; readonly account: string };
}
/** The lines of the one entry of a press: each account once, and none that
 * comes to nothing. `back` turns them round. */
function linesOf(
  all: readonly Difference[],
  owed: MoneyUse['owed'],
  back: boolean,
  /** Decimals of the money of the papers, and of the books. */
  { paper, home }: { readonly paper: number; readonly home: number },
): readonly PlannedLine[] {
  const net = new Map<string, { kind: PlannedLine['kind']; debit: bigint }>();
  const add = (account: string, kind: PlannedLine['kind'], debit: bigint) =>
    net.set(account, { kind, debit: (net.get(account)?.debit ?? 0n) + debit });
  // Owed to us, more came than was carried: what is owed is short of it. Owed
  // by us it is the other way round.
  for (const { control, more } of all)
    add(control, 'control', owed === 'toUs' ? more : -more);
  for (const { more, result } of all)
    add(result.account, result.kind, owed === 'toUs' ? -more : more);
  const order = ['control', 'gain', 'loss'];
  return [...net]
    .filter(([, { debit }]) => debit !== 0n)
    .sort(
      ([a, one], [b, other]) =>
        order.indexOf(one.kind) - order.indexOf(other.kind) || (a < b ? -1 : 1),
    )
    .map(([account, { kind, debit }]) => ({
      ...{ account, kind },
      side: debit > 0n !== back ? 'D' : 'C',
      amount: minorText(0n, paper),
      home: minorText(debit < 0n ? -debit : debit, home),
    }));
}

/** Where the money stands, as the act sees it. */
const booksSideOf = (
  { booked, currency }: ReadPaper,
  { home }: ReadBooks,
): 'out' | 'home' | 'abroad' =>
  booked === undefined
    ? 'out'
    : home === undefined || home === currency
      ? 'home'
      : 'abroad';

const WRITTEN = /^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/u;

/**
 * Money used on one paper or several: everything that the press makes, worked
 * out from what was read. In the order of today, so the first thing that is
 * wrong is the one that is told.
 */
export async function useMoney(
  use: MoneyUse,
  asked: { readonly money?: string; readonly uses: readonly AskedUse[] },
  read: ReadForUse,
): Promise<PlannedPress> {
  const { owed, from, scale } = use;
  const { books, company } = read;
  const boxes = (one: AskedUse = {}) => ({ money: asked.money, ...one });
  const ask = (
    side: 'home' | 'abroad',
    one: AskedUse | undefined,
    fillers: Readonly<Record<string, () => boolean>> = {},
  ) => {
    const chosen: ChosenBehaviors = {
      ...{ owed, from, books: side },
      papers: asked.uses.length > 1 ? 'several' : 'one',
    };
    const all = { theRights: () => read.mayPostJournals, ...fillers };
    return completeAct(
      USE_MONEY,
      chosen,
      boxes(one),
      Object.fromEntries(
        Object.entries(all).map(([name, holds]) => [
          name,
          () => (holds() ? 'there' : undefined),
        ]),
      ),
    );
  };
  // What is asked for, before anything is read: no right is looked at yet.
  for (const one of asked.uses.length ? asked.uses : [{}])
    await completeAct({ ...USE_MONEY, choices: [] }, {}, boxes(one), {});
  const wanted = asked.uses as readonly Required<AskedUse>[];
  if (
    wanted.length > USES_AT_MOST ||
    wanted.some(({ amount }) => !WRITTEN.test(amount))
  )
    no(INVALID, 'amount', 'An amount cannot be read, or there are too many.');
  if (new Set(wanted.map(({ paper }) => paper)).size !== wanted.length)
    no('openItem.duplicateLine', 'paper', 'A paper is named twice.');

  const money = await read.paper('money', asked.money!);
  if (money?.company !== company)
    return no('openItem.recordMissing', 'money', 'There is no such money.');
  const on: ReadPaper[] = [];
  for (const { paper } of wanted)
    on.push(
      (await read.paper('paper', paper)) ??
        no('openItem.recordMissing', 'paper', 'There is no such paper.'),
    );
  if (on.some((one) => one.company !== company))
    no('openItem.companyMismatch', 'paper', 'It is of another company.');

  if (from === 'writeOff') {
    await ask('home', wanted[0]);
    if (read.creditCarriesTax)
      no(SAID, 'money', 'What writes off never carries sales tax.');
    if (on.some(({ taxed }) => taxed))
      no(SAID, 'paper', 'There is sales tax on it, or nobody can say.');
  }

  // The money first, then each paper, then the money again.
  takesFrom(money);
  const moved = wanted.map(({ amount }, n) => {
    const paper = on[n]!;
    if (!isLive(paper))
      no('openItem.targetNotOpen', 'paper', 'It is not open.');
    if (paper.party !== money.party)
      no('openItem.counterpartyMismatch', 'paper', 'It is of somebody else.');
    if (paper.currency !== money.currency)
      no('openItem.currencyMismatch', 'paper', 'It is in another currency.');
    const used = readMinor(amount, scale);
    if (used === null || used <= 0n)
      return no(
        'openItem.amountInvalid',
        'amount',
        'It is nothing, or has too many decimals.',
      );
    if (used > stored(paper.balance, scale))
      no('openItem.exceedsBalance', 'amount', 'So much is not open of it.');
    return used;
  });
  const given = sum(moved);
  if (given > stored(money.balance, scale))
    no('openItem.exceedsBalance', 'amount', 'So much is not left of it.');
  if (use.withinBilled)
    for (const [n, { total, credited = [] }] of on.entries()) {
      // A credit that names this paper counts whole already, used or not.
      const already = credited.some(
        ({ credit, whole }) => whole && credit === money.recordId,
      );
      const all = sum(credited.map((one) => stored(one.amount, scale)));
      if (all + (already ? 0n : moved[n]!) > stored(total, scale))
        no(SAID, 'amount', 'Credits may not take back more than was billed.');
    }

  const side = booksSideOf(money, books);
  const planned = {
    uses: wanted.map(({ paper }, n) => ({
      ...{ money: money.recordId, paper },
      amount: minorText(moved[n]!, scale),
    })),
    papers: [
      after(money, given, scale),
      ...on.map((one, n) => after(one, moved[n]!, scale)),
    ],
  };
  if (on.some(({ booked }) => (booked === undefined) !== (side === 'out')))
    no(
      'openItemPost.carryInRequired',
      'paper',
      'Both are in the books, or neither.',
    );
  if (side !== 'abroad') return planned;
  const { shares, lines } = sharesOf(use, money, on, moved, books);
  await ask('abroad', wanted[0], {
    theAccounts: () => lines.every(({ account }) => books.inUse(account)),
  });
  return {
    ...planned,
    uses: planned.uses.map((one, n) => ({ ...one, letGo: shares[n]! })),
    ...(lines.length
      ? {
          entry: {
            day: dayOf([money, ...on], books),
            currency: money.currency,
            reason: 'settlement.exchange' as const,
            lines,
          },
        }
      : {}),
  };
}

/** Of the period of the money, or else the first day that is open. */
const dayOf = (papers: readonly ReadPaper[], books: ReadBooks) =>
  later(
    ...papers.map(({ booked }) => booked!.day),
    books.start,
    books.closedThrough && dayAfter(books.closedThrough),
  );

/** What each use lets go of at home on both papers, one after another, and the
 * lines that book what is between them. */
function sharesOf(
  { owed, scale }: MoneyUse,
  money: ReadPaper,
  on: readonly ReadPaper[],
  moved: readonly bigint[],
  books: ReadBooks,
) {
  const [paper, home] = [money.currency, books.home!].map(books.decimalsOf) as [
    number,
    number,
  ];
  const left = ({ booked, letGo = [] }: ReadPaper) =>
    stored(booked!.home!, home) - sum(letGo.map((one) => stored(one, home)));
  let carried = left(money);
  let open = stored(money.balance, scale);
  const all: Difference[] = [];
  const shares = on.map((one, n): NonNullable<PlannedUse['letGo']> => {
    const used = moved[n]!;
    const gone = letGoOf(left(one), used, stored(one.balance, scale));
    // A credit lets go of what its own paper does; its last use takes the rest.
    const came =
      money.booked!.rateOf === one.booked!.entryId &&
      used < open &&
      gone <= carried
        ? gone
        : letGoOf(carried, used, open);
    open -= used;
    carried -= came;
    const more = came - gone;
    const kind =
      more === 0n ? null : more > 0n === (owed === 'toUs') ? 'gain' : 'loss';
    if (kind)
      all.push({
        control: one.booked!.account,
        more,
        result: { kind, account: books.results![kind] },
      });
    return {
      money: minorText(came, home),
      paper: minorText(gone, home),
      result: kind,
    };
  });
  return { shares, lines: linesOf(all, owed, false, { paper, home }) };
}

/**
 * Uses of one money taken off again: each paper is open for that much more, the
 * money too, and what was gained or lost is turned back to the cent, as it was
 * written down then. It is booked on the day it is, never before the entry that
 * it turns back, and never in a month that is closed.
 */
export async function takeMoneyOff(
  { owed, scale }: Pick<MoneyUse, 'owed' | 'scale'>,
  asked: { readonly money?: string; readonly uses: readonly string[] },
  read: ReadForTakingOff,
): Promise<PlannedPress> {
  const { books, company } = read;
  const boxes = { money: asked.money, use: asked.uses[0] };
  await completeAct({ ...TAKE_MONEY_OFF, choices: [] }, {}, boxes, {});
  if (asked.uses.length > USES_AT_MOST)
    no(INVALID, 'use', 'There are too many.');
  if (new Set(asked.uses).size !== asked.uses.length)
    no('openItem.duplicateLine', 'use', 'A use is named twice.');
  const money = await read.paper('money', asked.money!);
  if (money?.company !== company)
    return no('openItem.recordMissing', 'money', 'There is no such money.');
  const off: ReadUse[] = [];
  for (const useId of asked.uses) {
    const one = await read.use(useId);
    off.push(
      one?.company === company
        ? one
        : no('openItem.recordMissing', 'use', 'There is no such use.'),
    );
  }
  if (off.some((one) => one.money !== money.recordId))
    no('openItem.applicationMismatch', 'use', 'It is of other money.');

  const amounts = off.map(({ amount }) => stored(amount, scale));
  const papers: PaperAfter[] = [after(money, -sum(amounts), scale)];
  for (const recordId of new Set(off.map(({ paper }) => paper)))
    papers.push(
      after(
        (await read.paper('paper', recordId))!,
        -sum(amounts.filter((_one, n) => off[n]!.paper === recordId)),
        scale,
      ),
    );
  const planned = {
    uses: off.map(({ money: of, paper, letGo }, n) => ({
      ...{ money: of, paper, amount: minorText(amounts[n]!, scale) },
      ...(letGo
        ? {
            letGo: {
              ...{ money: letGo.money, paper: letGo.paper },
              result: letGo.result,
            },
          }
        : {}),
    })),
    papers,
  };
  if (booksSideOf(money, books) !== 'abroad') return planned;
  const home = books.decimalsOf(books.home!);
  const lines = linesOf(
    off.flatMap(({ letGo }) =>
      letGo?.result
        ? [
            {
              control: letGo.control,
              more: stored(letGo.money, home) - stored(letGo.paper, home),
              result: { kind: letGo.result, account: letGo.account! },
            },
          ]
        : [],
    ),
    owed,
    true,
    { paper: books.decimalsOf(money.currency), home },
  );
  if (!lines.length) return planned;
  const day = later(books.today, ...off.map(({ letGo }) => letGo!.day));
  if (books.closedThrough !== undefined && day <= books.closedThrough)
    no('ledger.closedBooks', 'use', 'That day is closed.');
  return {
    ...planned,
    entry: {
      ...{ day, currency: money.currency, lines },
      reason: 'settlement.exchangeBack',
    },
  };
}

/** What an amount comes to at home, at a rate, to the nearest cent. */
function atRate(
  amount: bigint,
  rate: string,
  { paper, home }: { readonly paper: number; readonly home: number },
): bigint {
  const places = rate.split('.')[1]?.length ?? 0;
  return halfToEven(
    amount * stored(rate, places) * 10n ** BigInt(home),
    10n ** BigInt(paper + places),
  );
}

/**
 * A draft issued, and all that it comes to taken from one money, in one press:
 * it is settled at once. First the paper's own entry, on its day; in another
 * currency the money and the paper may be worth different amounts at home, and
 * that is a gain or a loss as with any use. This closed description assumes
 * the ordinary Issue preflight supplied the document day, valid currency,
 * accounts and rate: it does not reproduce account selection, rate lookup,
 * tax, stock, approval, or gateway preflight. Posting day and the actual
 * books start still constrain the proposed entry. For a supplier prepayment
 * in foreign currency it deliberately describes the proposed rows only:
 * today's gateway rolls back with ledger.oneEntryPerTransaction, so that
 * case is not an equality claim.
 */
export async function issueWithMoney(
  use: MoneyUse,
  asked: { readonly money?: string; readonly paper?: string },
  read: Pick<ReadForUse, 'company' | 'books' | 'paper'> & {
    readonly draft: (recordId: string) => Promise<ReadDraft | undefined>;
  },
): Promise<PlannedPress> {
  const { scale } = use;
  const { books, company } = read;
  // The amount stands on the draft, which is read only after both are named.
  const ask = (amount: string | undefined) =>
    completeAct(
      { ...ISSUE_WITH_MONEY, choices: [] },
      {},
      { ...asked, amount },
      {},
    );
  await ask('on the draft');
  const draft = await read.draft(asked.paper!);
  if (draft?.company !== company)
    return no('openItem.unavailable', 'paper', 'There is no such draft.');
  const money = await read.paper('money', asked.money!);
  if (money?.company !== company)
    return no('openItem.recordMissing', 'money', 'There is no such money.');
  if (draft.stage !== 'draft')
    no('openItem.unavailable', 'paper', 'It is no draft any more.');
  await ask(draft.amount);
  const total = stored(draft.amount!, scale);
  if (total < 0n)
    no('openItem.amountNegative', 'amount', 'It is below nothing.');
  // The ordinary issue review plans the paper's own entry before it checks
  // whether the joined payment can be used. Future and closed days still
  // refuse before books begin; only a begun start bounds the entry below.
  if (draft.day > books.today)
    no('openItemPost.forwardDate', 'day', 'That day is still to come.');
  if (books.closedThrough !== undefined && draft.day <= books.closedThrough)
    no('ledger.closedBooks', 'day', `Closed through ${books.closedThrough}.`);
  const begun = books.start !== undefined && books.start <= books.today;
  if (begun && draft.day < books.start!)
    no('ledger.beforeBooksStart', 'day', `They begin on ${books.start}.`);
  if (total === 0n) no('openItem.amountInvalid', 'amount', 'It is nothing.');
  if (!begun)
    no('openItem.postingRequired', 'paper', 'The books have not begun.');
  takesFrom(money);
  if (draft.party !== money.party)
    no('openItem.counterpartyMismatch', 'paper', 'It is of somebody else.');
  if (draft.currency !== money.currency)
    no('openItem.currencyMismatch', 'paper', 'It is in another currency.');
  if (total > stored(money.balance, scale))
    no('openItem.exceedsBalance', 'amount', 'So much is not left of it.');
  const side = booksSideOf(money, books);
  if (side === 'out')
    no('openItemPost.carryInRequired', 'money', 'It is in no books.');

  const places = {
    paper: books.decimalsOf(draft.currency),
    home: books.decimalsOf(books.home ?? draft.currency),
  };
  // In the money of the books it is worth just what it comes to.
  const worth = minorText(
    side === 'abroad'
      ? atRate(total, draft.rate!, places)
      : stored(minorText(total, scale), places.home),
    places.home,
  );
  const issued: ReadPaper = {
    ...draft,
    total: minorText(total, scale),
    applied: minorText(0n, scale),
    balance: minorText(total, scale),
    // Issued, and then used: it is written twice.
    revision: draft.revision + 1,
    booked: {
      ...{ entryId: 'its own', day: draft.day, home: worth },
      account: draft.control.account,
    },
  };
  const line = (kind: 'control' | 'counter') => ({
    ...{ account: draft[kind].account, kind, home: worth },
    // What is owed to us goes up by a debit, what we owe by a credit.
    side:
      (kind === 'control') === (use.owed === 'toUs')
        ? ('D' as const)
        : ('C' as const),
    amount: minorText(total, places.paper),
  });
  const planned = {
    uses: [
      {
        ...{ money: money.recordId, paper: draft.recordId },
        amount: minorText(total, scale),
      },
    ],
    papers: [after(money, total, scale), after(issued, total, scale)],
    issued: {
      ...{ day: draft.day, currency: draft.currency },
      reason: 'openItem.issue' as const,
      lines: (draft.control.role < draft.counter.role
        ? (['control', 'counter'] as const)
        : (['counter', 'control'] as const)
      ).map(line),
    },
  };
  if (side !== 'abroad') return planned;
  const { shares, lines } = sharesOf(use, money, [issued], [total], books);
  return {
    ...planned,
    uses: [{ ...planned.uses[0]!, letGo: shares[0]! }],
    ...(lines.length
      ? {
          entry: {
            ...{ day: dayOf([money, issued], books), lines },
            ...{ currency: money.currency, reason: 'settlement.exchange' },
          } satisfies PlannedEntry,
        }
      : {}),
  };
}
