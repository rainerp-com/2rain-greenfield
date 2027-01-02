/**
 * PICK-2: a paper that is taken back: made void as Void works today
 * (`openItem.void/v1`, and `open_item_post` behind it), or credited by the button
 * that drafts the credit for what came back (`docgen-credit.ts`). Nothing runs
 * from here yet: tests alone reach it, and it ends at the same presses as ever,
 * whose guards stay whole: the yes of a person, the paper or the record as it was
 * read, the turn of its customer, the rights, one opposite entry and one draft
 * for one press.
 *
 * `voidPaper` works out every row from what a person can read: nothing is open of
 * it any more, its number stays, its entry is written once more with each side
 * turned on the day it is taken back, its tax is withdrawn, and what it held is
 * free again: the work that a button billed with it, or the room that a credit
 * took on the lines of its paper. What is in the way is refused by the code of
 * the engine, before anything is made.
 *
 * `draftCredit` works out the drafts of that button, one for each bill: how many
 * of each line came back and are on no credit yet, and the share of its price.
 * Issuing such a draft is `paper.issue` (`paper-issue-behavior.ts`).
 *
 * What both ask of a design stands in `config-blocks-papers.ts` and
 * `config-blocks-back.ts` and is not said again. Not described: shares of one
 * agreed price, which are taken back last first; a credit whose work was billed
 * again since; money that a payment service sent back; goods of one line on
 * several bills; a credit for time; tax on what came back.
 */
import {
  completeAct,
  heldBehaviors,
  type ActContract,
  type BehaviorValues,
  type ChosenBehaviors,
} from './act-behavior.js';
import { BOOKS_BEGUN, BOOKS_SETTING } from './config-blocks-papers.js';
import { statedCredit } from './config-blocks-back.js';
import {
  DOCGEN_CREDIT_CAP,
  DOCGEN_LINE_CAP,
  docgenLineNumberFieldId,
} from './document-generation.js';
import { VoidArguments, type VoidAgain } from './open-item-void.js';
import { active, rows, type Json } from './record-fact.js';
import type { ReadRecord } from './record-make-behavior.js';
import {
  ask,
  compared,
  exact,
  haveBegun,
  less,
  no,
  NOTHING,
  paperTermsOf,
  plus,
  sum,
  written,
  type Entry,
  type Exact,
  type NotBooked,
  type PaperTerms,
  type ReadBooks,
  type ReadTakenBack,
  type TaxedPaper,
} from './paper-issue-behavior.js';

const filled = { from: [], mayFail: false } as const;
const NOT_OPEN = 'openItem.notOpen';
/** The engine says it in a sentence, which has no code of its own. */
const IN_WORDS = 'SEMANTIC_OPERATION_INPUT_INVALID';

/** Void itself: what is asked, what may not stand on the paper, and what becomes
 * of it. What is read about it is filled in, so no page asks for it. */
export const PAPER_VOID: ActContract = {
  act: 'paper.void',
  label: 'Make a paper void',
  values: {
    reason: 'why it is made void',
    used: 'what is used on it, or what it is used on',
    open: 'that it is open, or was settled with nothing on it',
    credits: 'how many credits take back lines of it',
    billed: 'the work that a button billed with it',
    // No page asks for it, so the check calls it a hidden must: it is one.
    calendar: 'the business calendar of the company',
    booked: 'how it stands in the books: by its entry, or why it has none',
    tax: 'the tax inside one that is in no books',
    balance: 'what is open of it',
    stage: 'its stage',
    opposite: 'the entry that takes its own back',
    withdrawn: 'that its tax is withdrawn',
    free: 'what is free again',
  },
  always: [
    {
      id: 'core',
      label: 'Taking it back',
      needs: [
        { value: 'used', refusal: NOT_OPEN, atMost: '0' },
        { value: 'open', refusal: NOT_OPEN },
      ],
      fills: [
        { value: 'used', with: 'whatIsUsed', ...filled },
        { value: 'open', with: 'whetherItIsOpen', from: [], mayFail: true },
        { value: 'balance', with: 'nothing', ...filled },
        { value: 'stage', with: 'void', ...filled },
      ],
    },
  ],
  choices: [
    {
      id: 'asks',
      label: 'Whether it is asked why',
      width: 'press',
      answers: [
        {
          id: 'yes',
          label: 'yes, as its page does',
          needs: [{ value: 'reason', refusal: 'openItem.voidInput' }],
          shows: [{ value: 'reason', must: true }],
        },
        { id: 'no', label: 'no: a step of another press keeps no words' },
      ],
    },
    {
      id: 'again',
      label: 'Whether the work on it is billed again',
      width: 'press',
      answers: [
        {
          id: 'bill',
          label: 'yes',
          fills: [{ value: 'free', with: 'whatItHeld', ...filled }],
        },
        {
          id: 'notBilled',
          label: 'no: it stays billed until somebody takes that back',
          needs: [{ value: 'billed', refusal: 'openItem.voidNothingDue' }],
          fills: [
            { value: 'billed', with: 'theWork', from: [], mayFail: true },
          ],
        },
      ],
    },
    {
      id: 'of',
      label: 'What it is',
      width: 'recordType',
      answers: [
        { id: 'customer', label: 'a bill to a customer, with lines' },
        { id: 'another', label: 'any other paper' },
      ],
    },
    {
      id: 'credited',
      label: 'Whether a credit can take back its lines',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'yes',
          label: 'yes: that credit is made void first',
          needs: [{ value: 'credits', refusal: IN_WORDS, atMost: '0' }],
          fills: [{ value: 'credits', with: 'howManyCredits', ...filled }],
        },
      ],
    },
    {
      id: 'tax',
      label: 'Whether it bears tax',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'yes',
          label: 'yes: its tax is withdrawn, and stays readable',
          fills: [{ value: 'withdrawn', with: 'yes', ...filled }],
        },
      ],
    },
    {
      id: 'dated',
      label: 'Whether it is for the books',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no: it is taken back on no day' },
        {
          id: 'yes',
          label: 'yes: it is taken back today, or on its own later day',
          needs: [{ value: 'calendar', refusal: 'calendar.undeclared' }],
          fills: [
            {
              ...{ value: 'calendar', with: 'theCalendar' },
              ...{ from: [], mayFail: true },
            },
          ],
        },
      ],
    },
    {
      id: BOOKS_SETTING,
      label: 'Have the books of the company begun?',
      width: 'company',
      setting: BOOKS_SETTING,
      answers: [
        {
          id: 'notBegun',
          label: 'not yet, or their first day is still to come',
        },
        {
          id: BOOKS_BEGUN,
          label: 'yes: what was booked is booked the other way round',
          needs: [
            {
              ...{ value: 'booked', refusal: 'openItemPost.voidBeforeBooks' },
              when: { dated: ['yes'] },
            },
            {
              ...{ value: 'tax', atMost: '0' },
              refusal: 'openItemPost.voidTaxBeforeBooks',
              when: { dated: ['yes'], tax: ['yes'] },
            },
          ],
          fills: [
            {
              ...{ value: 'booked', with: 'whetherItWasBooked' },
              ...{ from: [], mayFail: true, when: { dated: ['yes'] } },
            },
            {
              ...{ value: 'tax', with: 'whatIsInNoBooks', ...filled },
              when: { dated: ['yes'], tax: ['yes'] },
            },
            {
              ...{ value: 'opposite', with: 'itsEntryTurned' },
              ...{ from: [], mayFail: true, when: { dated: ['yes'] } },
            },
          ],
          runs: ['books'],
        },
      ],
    },
  ],
  programs: ['books'],
  impossible: [
    {
      when: { asks: ['no'], again: ['notBilled'] },
      because: 'whoever says it says why (`VoidArguments`)',
    },
    {
      when: { of: ['another'], again: ['notBilled'] },
      because: 'nobody was billed (`isCustomerInvoice`)',
    },
  ],
};

/** What stands there of a paper that is to be made void. */
export interface ReadForVoid {
  /** Of the paper, by field. */
  readonly values: BehaviorValues;
  readonly recordId: string;
  readonly stage: string;
  /** Every amount that is used on it, or of it, and was not taken off. */
  readonly used: readonly string[];
  /** The credits that take back lines of it and stand; absent: no type of
   * credit can. */
  readonly credits?: readonly string[] | undefined;
  /** Its entry; absent: nothing was booked, and why. */
  readonly entry?: Entry | undefined;
  readonly notBooked: NotBooked | null;
  /** Its taxes, where it was issued with any code. */
  readonly taxed?: TaxedPaper | undefined;
  /** Each line of it that a button billed, and the work it was billed for. */
  readonly billed: readonly {
    readonly line: string;
    readonly of: string;
  }[];
  /** Of a credit: the paper whose lines it takes back, as they stand when it is
   * gone. */
  readonly takenBack?: ReadTakenBack | undefined;
  readonly books: Pick<ReadBooks, 'today' | 'begun' | 'closedThrough'>;
  /** What the bank, and the register of assets, hold of its entry. */
  readonly kept: {
    /** It was put into the bank with others. */
    readonly deposited?: boolean;
    /** It is matched to a line of a statement that is being checked. */
    readonly matched?: boolean;
    /** It stands on a statement that is finished, through this day. */
    readonly finishedThrough?: string | undefined;
    /** A thing that it brought stands in the register. */
    readonly asset?: boolean;
  };
}
/** What whoever presses it says; absent: a step of another press. */
export interface SaidOfVoid {
  readonly reason: string;
  readonly again?: VoidAgain;
}
/** What is free again when it is gone. */
export interface FreeAgain {
  /** Of a bill: the work that a button can bill anew. */
  readonly work: readonly string[];
  /** Of a credit: what is left to take back of each line of its paper, and of
   * the whole of it. */
  readonly room?: {
    readonly lines: readonly { readonly line: string; readonly left: string }[];
    readonly whole: string;
  };
}
export interface VoidedPaper {
  readonly entityId: string;
  readonly recordId: string;
  readonly values: BehaviorValues;
  readonly stage: string;
  readonly entry: Entry | null;
  readonly notBooked: NotBooked | null;
  readonly withdrawn: boolean;
  /** The words that stay beside it. */
  readonly said: { readonly reason: string; readonly again: VoidAgain } | null;
  readonly free: FreeAgain;
}

/** The same entry with each side turned: the same accounts, used or not any
 * more, the same amounts, and in another currency the same worth. */
export const turnedRound = (entry: Entry, day: string): Entry => ({
  ...entry,
  ...{ reason: 'openItem.void', day },
  from: entry.rate === null ? null : 'entry',
  lines: entry.lines.map((line) => ({
    ...line,
    side: line.side === 'D' ? ('C' as const) : ('D' as const),
  })),
});

/** What credits may still take of each line of a paper, and of all of it. */
export function roomOf(
  of: PaperTerms,
  { paper, lines, credits, used }: ReadTakenBack,
): NonNullable<FreeAgain['room']> {
  const taken = credits.flatMap((one) => one.lines);
  return {
    lines: lines.map(({ recordId, values }) => ({
      line: recordId,
      left: written(
        less(
          exact(values[of.lines!.amount]),
          sum(
            taken
              .filter(({ line }) => line === recordId)
              .map(({ amount }) => exact(amount)),
          ),
        ),
        of.scale,
      ),
    })),
    whole: written(
      less(
        exact(paper.values[of.boxes.total]),
        sum([
          ...taken.map(({ amount }) => exact(amount)),
          ...credits.map(({ taxed }) => exact(taxed?.total ?? '0')),
          ...used.map(exact),
        ]),
      ),
      of.scale,
    ),
  };
}

/** Everything that Void writes, worked out from what was read, or refused by the
 * code of the engine. Nothing is made. */
export async function voidPaper(
  terms: PaperTerms,
  read: ReadForVoid,
  says?: SaidOfVoid,
): Promise<VoidedPaper> {
  if (terms.gap !== null || terms.voidOperationId === undefined)
    throw new TypeError(
      `${terms.label}: ${terms.gap ?? 'its Void'} is not described`,
    );
  const { boxes, stages, scale } = terms;
  const { books, kept } = read;
  const customer =
    terms.direction === 'receivable' &&
    terms.side === 'debit' &&
    terms.lines !== undefined;
  const again = says?.again ?? 'bill';
  const own = terms.books !== undefined;
  const begun = haveBegun(books);
  const chosen: ChosenBehaviors = {
    asks: says ? 'yes' : 'no',
    again: customer ? again : 'bill',
    of: customer ? 'customer' : 'another',
    credited: read.credits ? 'yes' : 'no',
    tax: read.taxed ? 'yes' : 'no',
    dated: own ? 'yes' : 'no',
    [BOOKS_SETTING]: begun ? BOOKS_BEGUN : 'notBegun',
  };
  const held = heldBehaviors(PAPER_VOID, chosen);

  // Its words, before the paper is looked at.
  const words = says && VoidArguments.safeParse(says);
  const reason =
    words?.success && 'reason' in words.data ? words.data.reason : undefined;
  if (says) ask(PAPER_VOID, held, 'reason', reason);
  const work = read.billed.length ? 'some' : undefined;
  if (again === 'notBilled') {
    if (!customer)
      no('openItem.voidNothingDue', 'billed', 'No customer was billed.');
    if (read.stage === stages.void) no(NOT_OPEN, 'open', 'It is void already.');
    ask(PAPER_VOID, held, 'billed', work);
  }

  // What is used on it, its stage, and the credits of it, one after another.
  const used = written(sum(read.used.map(exact)), scale);
  const nothing =
    read.stage === stages.settled &&
    compared(exact(read.values[boxes.total]), NOTHING) === 0;
  const open = read.stage === stages.open || nothing ? read.stage : undefined;
  ask(PAPER_VOID, held, 'used', used);
  ask(PAPER_VOID, held, 'open', open);
  const credits = String(read.credits?.length ?? 0);
  if (read.credits) ask(PAPER_VOID, held, 'credits', credits);

  // The books: the day it is, and never before its own day. What was issued
  // before they began is in none of them; with tax inside it stays.
  const booked = read.entry
    ? 'entry'
    : read.notBooked === 'undeclared'
      ? undefined
      : (read.notBooked ?? undefined);
  const inNone =
    booked === 'booksNotStarted'
      ? written(
          sum((read.taxed?.taxes ?? []).map(({ amount }) => exact(amount))),
        )
      : '0';
  let entry: Entry | undefined;
  if (own) {
    ask(PAPER_VOID, held, 'calendar', books.today);
    const its = read.entry?.day;
    const day = its !== undefined && its > books.today! ? its : books.today!;
    if (books.closedThrough !== undefined && day <= books.closedThrough)
      no('ledger.closedBooks', 'day', `Closed through ${books.closedThrough}.`);
    if (begun) {
      ask(PAPER_VOID, held, 'booked', booked);
      if (read.taxed) ask(PAPER_VOID, held, 'tax', inNone);
    }
    if (read.entry) {
      if (kept.deposited)
        no('bank.receiptDeposited', 'kept', 'It is in a deposit.');
      if (kept.matched)
        no('bank.entryMatched', 'kept', 'It is matched to a statement.');
      if (kept.finishedThrough !== undefined && day <= kept.finishedThrough)
        no('bank.entryFinished', 'kept', 'Its statement is finished.');
      if (kept.asset)
        no('fixedAsset.sourceCapitalized', 'kept', 'It stands as an asset.');
      entry = turnedRound(read.entry, day);
    }
  }
  const free: FreeAgain = {
    work: again === 'bill' ? read.billed.map(({ of }) => of) : [],
    ...(terms.takesBack && read.takenBack
      ? { room: roomOf(terms.takesBack.of, read.takenBack) }
      : {}),
  };
  const made = await completeAct(PAPER_VOID, chosen, says ? { reason } : {}, {
    whatIsUsed: () => used,
    whetherItIsOpen: () => open,
    nothing: () => written(NOTHING, scale),
    void: () => stages.void,
    whatItHeld: () => free,
    theWork: () => work,
    howManyCredits: () => credits,
    yes: () => 'yes',
    theCalendar: () => books.today,
    whetherItWasBooked: () => booked,
    whatIsInNoBooks: () => inNone,
    itsEntryTurned: () => entry,
  });
  return {
    ...{ entityId: terms.entityId, recordId: read.recordId },
    values: { [boxes.balance]: made.balance },
    stage: String(made.stage),
    entry: entry ?? null,
    notBooked: !own
      ? 'undeclared'
      : entry
        ? null
        : begun
          ? read.notBooked
          : 'booksNotStarted',
    withdrawn: read.taxed !== undefined,
    said: reason === undefined ? null : { reason, again },
    free,
  };
}

// ------------------------------------------------- the credit for what came back

/** The button that drafts it. But for the calendar, every sentence that it refuses
 * with has the one code, so the value says which it is. */
export const PAPER_CREDIT: ActContract = {
  act: 'paper.credit',
  label: 'Draft a credit for what came back',
  values: {
    // No page asks for it, so the check calls it a hidden must: it is one.
    calendar: 'the business calendar of the company',
    stage: 'the stage of the record, where the button is there',
    back: 'goods of it that came back, and were confirmed',
    may: 'the right to read the bill and its amounts',
    billed: 'an issued bill of all of them',
    room: 'that no draft of a credit is open on that bill',
    left: 'something of them that no credit takes back yet',
    name: 'the name of the credit',
    currency: 'its currency',
    party: 'whom it is for',
    bill: 'the bill that it takes back',
    day: 'its day',
    amount: 'the amount of each line: its share of what was billed',
    quantity: 'how many came back of each line',
    line: 'the line of the bill',
    number: 'the number of the line',
    words: 'what came back, in words',
  },
  always: [
    {
      id: 'core',
      label: 'Drafting it',
      needs: [
        { value: 'calendar', refusal: 'calendar.undeclared' },
        ...['back', 'may', 'billed', 'room', 'left'].map((value) => ({
          ...{ value, refusal: IN_WORDS },
        })),
      ],
      fills: [
        ...['calendar', 'back', 'may', 'billed', 'room', 'left'].map(
          (value) => ({
            ...{ value, with: 'whatWasRead', from: [], mayFail: true },
          }),
        ),
        ...[
          ...['name', 'currency', 'party', 'bill'],
          ...['amount', 'quantity', 'line', 'number'],
        ].map((value) => ({ value, with: 'theDrafts', ...filled })),
      ],
    },
  ],
  choices: [
    {
      id: 'when',
      label: 'In which stages it is there',
      width: 'recordType',
      answers: [
        { id: 'any', label: 'in any' },
        {
          id: 'some',
          label: 'in those that were named',
          needs: [{ value: 'stage', refusal: IN_WORDS }],
          fills: [
            { value: 'stage', with: 'whatWasRead', from: [], mayFail: true },
          ],
        },
      ],
    },
    {
      id: 'dated',
      label: 'Whether the credit is for the books, and has a day',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no: its day stays empty' },
        {
          id: 'yes',
          label: 'yes: today, or the day of its bill where that is later',
          fills: [{ value: 'day', with: 'theDrafts', ...filled }],
        },
      ],
    },
    {
      id: 'tells',
      label: 'Whether its lines say what came back',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'yes',
          label: 'yes: how many of what, and their numbers',
          fills: [{ value: 'words', with: 'theDrafts', ...filled }],
        },
      ],
    },
  ],
};

export interface CreditButtonTerms {
  readonly operationId: string;
  readonly label: string;
  /** The stages in which it is there; absent: all of them. */
  readonly stages?: readonly string[] | undefined;
  readonly credit: PaperTerms;
  readonly boxes: {
    readonly name: string;
    readonly quantity: string;
    readonly words?: string | undefined;
    readonly number: string;
  };
  readonly chosen: ChosenBehaviors;
  readonly gap: string | null;
}
/** What a design says of such a button. */
export function creditButtonTermsOf(
  design: unknown,
  operationId: string,
): CreditButtonTerms {
  const button = rows(design, 'documentGenerations')
    .filter(active)
    .find((one) => one.operationId === operationId);
  const goal = (button?.target ?? {}) as Json;
  if (!button || goal.kind !== 'credit')
    throw new TypeError(`${operationId} drafts no credit`);
  const credit = paperTermsOf(design, String(goal.documentEntityId));
  const stages = button.gateStateIds as readonly string[] | undefined;
  const words = goal.describeFieldId as string | undefined;
  return {
    ...{ operationId, label: String(button.label), stages, credit },
    boxes: {
      name: `${credit.entityId.replace(':entity.', ':field.')}_name`,
      quantity: String(goal.quantityFieldId),
      words,
      number: docgenLineNumberFieldId(credit.lines!.entityId),
    },
    chosen: {
      when: stages?.length ? 'some' : 'any',
      dated: credit.books && credit.boxes.day !== undefined ? 'yes' : 'no',
      tells: words === undefined ? 'no' : 'yes',
    },
    gap: statedCredit(design, button) ? null : 'a part that is not stated',
  };
}

/** What a person reads before it is pressed. */
export interface ReadForCredit {
  readonly name: string;
  readonly stage?: string | undefined;
  readonly today?: string | undefined;
  readonly mayRead: boolean;
  /** Each line of the record of which something came back, by its number. */
  readonly back: readonly {
    readonly line: string;
    readonly returned: string;
    /** What the customer has of it now. */
    readonly out: string;
    /** Each part that came back, the first one first. */
    readonly parts: readonly {
      readonly ware: string;
      readonly unit: string;
      readonly number?: string | undefined;
      readonly quantity: string;
    }[];
  }[];
  /** The bills of these lines that are not put away. */
  readonly bills: readonly {
    readonly paper: ReadRecord;
    readonly stage: string;
    readonly lines: readonly {
      readonly id: string;
      /** The line of the record that it bills. */
      readonly of: string;
      /** How many were billed, from the bill's own quantity or the still
       * unchanged source. Null if that quantity cannot be known. */
      readonly quantity: string | null;
      readonly amount: string;
    }[];
    /** Its credits that are a draft, or that stand. */
    readonly credits: readonly {
      readonly draft: boolean;
      readonly lines: readonly {
        readonly line: string;
        readonly amount: string;
        /** Absent: it takes back money, and no goods. */
        readonly quantity?: string | undefined;
      }[];
    }[];
    /** What credits that name no line of it are used on it for. */
    readonly used: readonly string[];
  }[];
}
/** One draft of a credit, by its boxes and links. */
export interface DraftedCredit {
  readonly values: BehaviorValues;
  readonly lines: readonly BehaviorValues[];
}

const most = (one: Exact, other: Exact) =>
  compared(one, other) < 0 ? other : one;
const least = (one: Exact, other: Exact) =>
  compared(one, other) < 0 ? one : other;
const above = (one: Exact) => most(one, NOTHING);
/** Without the noughts at its end, as a box keeps it. */
const bare = (one: Exact) => {
  const text = written(one);
  return text.includes('.') ? text.replace(/\.?0+$/u, '') : text;
};
/** What the first `part` of `whole` was billed at, a half upwards: so the last
 * part takes exactly the rest. */
export function shareUpTo(
  amount: Exact,
  whole: Exact,
  part: Exact,
  scale: number,
): Exact {
  const digits = Math.max(whole.scale, part.scale);
  const same = (one: Exact) => one.n * 10n ** BigInt(digits - one.scale);
  const coins = amount.n * 10n ** BigInt(scale - amount.scale);
  const [d, n] = [same(whole), coins * same(part)];
  return { n: (2n * n + d) / (2n * d), scale };
}
const brief = (name: string) =>
  [...name].length > 60 ? `${[...name].slice(0, 59).join('')}…` : name;
/** “2 ea of A ware came back (number S1, S2)”: those after the first `before`. */
function inWords(
  parts: ReadForCredit['back'][number]['parts'],
  before: Exact,
  quantity: Exact,
): string {
  let [skip, need] = [before, quantity];
  const numbers: string[] = [];
  for (const part of parts) {
    const all = exact(part.quantity);
    const passed = least(skip, all);
    skip = less(skip, passed);
    const here = less(all, passed);
    if (here.n <= 0n || need.n <= 0n) continue;
    need = less(need, least(here, need));
    if (part.number && !numbers.includes(part.number))
      numbers.push(part.number);
  }
  const more = numbers.length - 12;
  const named = numbers.length
    ? ` (number ${numbers.slice(0, 12).join(', ')}${more > 0 ? ` and ${String(more)} more` : ''})`
    : '';
  const [first] = parts;
  return `${[bare(quantity), first?.unit, 'of', brief(first?.ware ?? 'this line')].filter(Boolean).join(' ')} came back${named}`;
}

/** The drafts that the button makes, the newest bill first, or its no. */
export async function draftCredit(
  terms: CreditButtonTerms,
  read: ReadForCredit,
): Promise<readonly DraftedCredit[]> {
  if (terms.gap !== null)
    throw new TypeError(`${terms.label}: ${terms.gap} is not described`);
  const { credit, boxes, chosen } = terms;
  const { of: billTerms, paper: billLink, line: lineLink } = credit.takesBack!;
  const { scale } = billTerms;
  const held = heldBehaviors(PAPER_CREDIT, chosen);
  const { today } = read;
  const there = (is: boolean) => (is ? 'yes' : undefined);
  const stage = there(terms.stages?.includes(read.stage ?? '') ?? true);
  ask(PAPER_CREDIT, held, 'calendar', today);
  if (chosen.when === 'some') ask(PAPER_CREDIT, held, 'stage', stage);
  const back = there(read.back.length > 0);
  ask(PAPER_CREDIT, held, 'back', back);
  ask(PAPER_CREDIT, held, 'may', there(read.mayRead));

  const { stages } = billTerms;
  const stands = read.bills.filter(({ stage: one }) =>
    [stages.open, stages.partiallySettled, stages.settled].includes(one),
  );
  const wanted = new Map<
    string,
    { readonly bill: string; readonly amount: Exact; readonly row: Json }[]
  >();
  let [unbilled, blocked] = [false, false];
  for (const { line, returned, out, parts } of read.back) {
    const on = stands.flatMap((bill) =>
      bill.lines.filter((one) => one.of === line).map((its) => ({ bill, its })),
    );
    if (on.length > 1)
      throw new TypeError('goods of one line on several bills: not described');
    const [one] = on;
    if (!one) {
      unbilled = true;
      continue;
    }
    const { bill, its } = one;
    // A changed source without a quantity snapshot does not say how many
    // were billed. Leave it to a person; do not guess or stop the other lines.
    if (its.quantity === null || exact(its.quantity).n <= 0n) continue;
    // A draft that takes goods of it back already is told, whatever is left.
    const drafted = bill.credits.filter(({ draft }) => draft);
    if (drafted.some((each) => each.lines.some((of) => of.line === its.id)))
      blocked = true;
    const taken = bill.credits.flatMap((each) =>
      each.lines.filter((of) => of.line === its.id),
    );
    const before = sum(taken.map(({ quantity }) => exact(quantity ?? '0')));
    const [whole, price] = [exact(its.quantity), exact(its.amount)];
    const due = above(less(exact(returned), before));
    const room = above(less(whole, before));
    // What is with the customer again stands on the same bill.
    const now = least(least(due, room), above(less(room, exact(out))));
    if (compared(due, room) > 0) unbilled = true;
    if (now.n <= 0n) continue;
    if (drafted.length) {
      blocked = true;
      continue;
    }
    // Its share of the price; what credits took above theirs is taken off.
    const upTo = (part: Exact) => shareUpTo(price, whole, part, scale);
    const gone = sum(taken.map(({ amount }) => exact(amount)));
    const worth = upTo(least(before, whole));
    const full = less(upTo(plus(least(before, whole), now)), worth);
    const open = above(less(gone, worth));
    const amount = least(above(less(full, open)), above(less(price, gone)));
    if (amount.n <= 0n) continue;
    const id = bill.paper.recordId;
    wanted.set(id, [
      ...(wanted.get(id) ?? []),
      {
        ...{ bill: id, amount },
        row: {
          [lineLink]: its.id,
          [boxes.quantity]: bare(now),
          ...(boxes.words === undefined
            ? {}
            : { [boxes.words]: inWords(parts, before, now) }),
        },
      },
    ]);
  }

  const drafts: DraftedCredit[] = [];
  const at = (bill: ReadRecord, box: string | undefined) =>
    String(bill.values[box!] ?? '');
  const numbered = (a: string, b: string) =>
    b.length - a.length || (a < b ? 1 : a > b ? -1 : 0);
  for (const { paper, credits, used } of [...stands].sort(
    ({ paper: a }, { paper: b }) =>
      (at(a, billTerms.boxes.day) < at(b, billTerms.boxes.day)
        ? 1
        : at(a, billTerms.boxes.day) > at(b, billTerms.boxes.day)
          ? -1
          : 0) ||
      numbered(at(a, billTerms.boxes.number), at(b, billTerms.boxes.number)),
  )) {
    // Of the whole bill no more than every credit of it has left.
    let room = less(
      exact(at(paper, billTerms.boxes.total)),
      sum([
        ...credits
          .filter(({ draft }) => !draft)
          .flatMap((one) => one.lines.map(({ amount }) => exact(amount))),
        ...used.map(exact),
      ]),
    );
    const lines = (wanted.get(paper.recordId) ?? []).flatMap(
      ({ amount, row }) => {
        const takes = least(amount, room);
        if (takes.n <= 0n) return [];
        room = less(room, takes);
        return [{ ...row, [credit.lines!.amount]: bare(takes) }];
      },
    );
    if (!lines.length) continue;
    const day = at(paper, billTerms.boxes.day);
    drafts.push({
      values: {
        [boxes.name]: `Goods back on ${brief(read.name)}`.slice(0, 80),
        [credit.boxes.currency]: at(paper, billTerms.boxes.currency),
        [credit.boxes.party]: at(paper, billTerms.boxes.party),
        [billLink]: paper.recordId,
        ...(chosen.dated === 'yes'
          ? { [credit.boxes.day!]: day > today! ? day : today }
          : {}),
      },
      lines: lines.map((line, n) => ({
        ...{ ...line, [boxes.number]: String(n + 1) },
      })),
    });
  }
  // Without a draft it says why, each in a sentence of its own.
  const any = drafts.length > 0;
  const was: Readonly<Record<string, string | undefined>> = {
    ...{ calendar: today, stage, back, may: 'yes' },
    billed: there(any || !unbilled),
    room: there(any || !blocked),
    left: there(any),
  };
  for (const value of ['billed', 'room', 'left'])
    ask(PAPER_CREDIT, held, value, was[value]);
  if (
    drafts.length > DOCGEN_CREDIT_CAP ||
    drafts.some(({ lines }) => lines.length > DOCGEN_LINE_CAP)
  )
    no(IN_WORDS, 'left', 'That is more than one press drafts.');
  return drafts;
}
