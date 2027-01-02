/**
 * PICK-2: a paper that is issued (a bill, an invoice, a payment, a credit that
 * takes back lines), taken apart, as Issue works today (`openItem.issue/v1` and
 * `/v2`, and `open_item_post` behind them). Nothing runs from here yet: tests
 * alone reach it, and it ends at the same press as ever, whose guards stay
 * whole: the yes of a person, the paper and its lines as they were read, its
 * draft stage, an approval it waits for, the turn of its customer and of its
 * series, the rights, and one entry for one press.
 *
 * Two contracts say it (`act-behavior.ts`): the PAPER with the choices of its
 * type, its company and its currency, and a LINE of it. `issuePaper` works out
 * every row from what a person can read: the number, the figures, the stage, the
 * day it is due, each tax, and the entry with its lines, its accounts and its
 * amounts, all exact. What is missing is refused by the code of the engine,
 * before anything is made. `paper-undo-behavior.ts` takes it back.
 *
 * What an Issue asks of a design stands in `config-blocks-papers.ts` and is not
 * said again. No record type, field or trade is known here. Parts that are not
 * described are told by `paperTermsOf` as `gap`, and `issuePaper` takes no such
 * paper.
 */
import {
  BehaviorRefusal,
  caseHolds,
  completeAct,
  heldBehaviors,
  nameOfValue,
  type ActContract,
  type ActValue,
  type BehaviorValues,
  type ChosenBehaviors,
} from './act-behavior.js';
import {
  BOOKS_BEGUN,
  BOOKS_SETTING,
  CURRENCY_NONE,
} from './config-blocks-papers.js';
import { dueDateOf, readDueAnswer, type DueTerms } from './due-terms.js';
import { active, rows, target, type Json } from './record-fact.js';
import type { ReadRecord } from './record-make-behavior.js';

// --------------------------------------------------------------- exact numbers

/** A written number, kept whole: `n` with its last `scale` digits behind the
 * point. No amount is ever a number of JavaScript. */
export interface Exact {
  readonly n: bigint;
  readonly scale: number;
}
const WRITTEN = /^(-?)(\d+)(?:\.(\d+))?$/u;
export const NOTHING: Exact = { n: 0n, scale: 0 };
export function exact(written: unknown): Exact {
  const found = WRITTEN.exec(String(written).trim());
  if (!found) throw new TypeError(`${String(written)} is no written number`);
  const [, sign, front, back = ''] = found;
  return {
    n: BigInt(front! + back) * (sign ? -1n : 1n),
    scale: back.length,
  };
}
const ten = (power: number) => 10n ** BigInt(power);
const at = ({ n, scale }: Exact, to: number) => n * ten(to - scale);
export const plus = (one: Exact, other: Exact): Exact => {
  const scale = Math.max(one.scale, other.scale);
  return { n: at(one, scale) + at(other, scale), scale };
};
export const less = (one: Exact, other: Exact): Exact =>
  plus(one, { ...other, n: -other.n });
export const times = (one: Exact, other: Exact): Exact => ({
  n: one.n * other.n,
  scale: one.scale + other.scale,
});
/** A hundredth of it, as a percentage takes it. */
export const percent = (one: Exact): Exact => ({
  ...one,
  scale: one.scale + 2,
});
export const sum = (all: readonly Exact[]): Exact => all.reduce(plus, NOTHING);
export const compared = (one: Exact, other: Exact): number => {
  const left = less(one, other).n;
  return left < 0n ? -1 : left > 0n ? 1 : 0;
};
/** To so many digits; a half goes away from nothing, as the tax rounds. */
export function rounded(one: Exact, scale: number): Exact {
  if (one.scale <= scale) return { n: at(one, scale), scale };
  const d = ten(one.scale - scale);
  const size = one.n < 0n ? -one.n : one.n;
  const n = (2n * size + d) / (2n * d);
  return { n: one.n < 0n ? -n : n, scale };
}
/** With all its digits; `scale` fills them up. */
export function written(one: Exact, scale: number = one.scale): string {
  const { n } = one.scale < scale ? { n: at(one, scale) } : one;
  const digits = Math.max(scale, one.scale);
  const text = String(n < 0n ? -n : n).padStart(digits + 1, '0');
  const sign = n < 0n ? '-' : '';
  return digits
    ? `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`
    : `${sign}${text}`;
}
/** The smallest coins of an amount; it never has a part of one. */
export const coins = (one: Exact, minor: number): bigint => {
  const whole = rounded(one, minor);
  if (compared(whole, one) !== 0)
    throw new TypeError(`${written(one)} has a part of a coin`);
  return whole.n;
};
/** A share of whole coins, a half to the even one, as the books turn money. */
export const toTheEven = (n: bigint, d: bigint): bigint => {
  const [whole, rest] = [n / d, n % d];
  return 2n * rest > d || (2n * rest === d && whole % 2n === 1n)
    ? whole + 1n
    : whole;
};
/** Coins of one currency in those of another one, once, at a rate. */
export const turned = (
  amount: bigint,
  rate: Exact,
  minor: number,
  into: number,
): bigint =>
  toTheEven(amount * rate.n * ten(into), ten(minor) * ten(rate.scale));
/** What a paper lets go of its worth when so much of what is open goes. */
export const letGo = (carried: bigint, used: bigint, open: bigint): bigint =>
  used === open ? carried : toTheEven(carried * used, open);

// ------------------------------------------------------------- the two contracts

const KIND = 'northstar.ledger:role.';
export const kindOf = (name: string) => `${KIND}${name}`;
const [CASH, TAX_TO_PAY, TAX_BACK] = [
  'cash',
  'tax_payable',
  'tax_recoverable',
].map(kindOf) as [string, string, string];
const MUST = {
  day: 'openItemPost.documentDateMissing',
  unmapped: 'ledger.unmappedRole',
  several: 'ledger.ambiguousRole',
} as const;
const ANOTHER = 'yes';
const setUp = (
  label: string,
  page: string,
  permissionId: string,
): ActValue => ({
  ...{ is: 'setUp', label },
  ...{ page, permissionId },
});
const inTheBooks = {
  against: ['oneKind', 'eachLine', 'asTakenBack'],
};
const posted = { ...inTheBooks, books: [BOOKS_BEGUN] };
const byItsRate = { ...posted, against: ['oneKind', 'eachLine'] };
/** A paper of nothing books nothing, and asks for none of it. */
const ofSomething = [{ value: 'total', above: '0' }];
const filled = { from: [], mayFail: false } as const;

/** Issue itself: what the type of the paper, the company and its money choose,
 * what has to be there, and what is filled in on it. */
export const PAPER_ISSUE: ActContract = {
  act: 'paper.issue',
  label: 'Issue a paper',
  values: {
    lines: 'the lines of the paper',
    amount: 'the amount',
    day: 'the date of the paper',
    typedDue: 'the day it is due, as typed',
    due: 'the day it is due',
    cashAccount: 'the account that the money is on',
    // No page asks for it, so the check calls it a hidden must: it is one.
    calendar: 'the business calendar of the company',
    account: setUp(
      'an account for each kind that is booked',
      'Add or change an account (put account)',
      'northstar.ledger:capability.ledger_account_put',
    ),
    currencySetUp: setUp(
      'the currency of the paper, set up beside that of the books',
      'Set up other currencies',
      'northstar.ledger:capability.currency_setup',
    ),
    rate: setUp(
      'a rate for the day of the paper',
      'Type a rate of the day',
      'northstar.ledger:capability.currency_rate',
    ),
    takenBack: 'the paper whose lines it takes back',
    tax: 'all tax of the paper',
    number: 'its number',
    subtotal: 'its amount before tax',
    total: 'its whole amount',
    applied: 'what is used on it',
    balance: 'what is open of it',
    stage: 'its stage',
  },
  always: [
    {
      id: 'core',
      label: 'Issuing',
      fills: [
        { value: 'number', with: 'theNextOfItsSeries', ...filled },
        { value: 'subtotal', with: 'whatItSays', ...filled },
        { value: 'total', with: 'withItsTax', ...filled },
        { value: 'applied', with: 'nothing', ...filled },
        { value: 'balance', with: 'withItsTax', ...filled },
        { value: 'stage', with: 'openOrSettled', ...filled },
      ],
    },
  ],
  choices: [
    {
      id: 'owed',
      label: 'Who owes whom',
      width: 'recordType',
      answers: [
        { id: 'toUs', label: 'a customer, or what one paid' },
        { id: 'byUs', label: 'the company, or what it paid' },
      ],
    },
    {
      id: 'does',
      label: 'What it does to what is owed',
      width: 'recordType',
      answers: [
        { id: 'adds', label: 'it adds to it: a bill, an invoice' },
        { id: 'takesOff', label: 'it takes off: money, a credit' },
      ],
    },
    {
      id: 'figure',
      label: 'Where its amount stands',
      width: 'recordType',
      answers: [
        {
          id: 'own',
          label: 'in a box of its own',
          needs: [
            { value: 'amount', refusal: 'openItem.amountMissing' },
            {
              value: 'amount',
              refusal: 'openItem.amountNegative',
              atLeast: '0',
            },
          ],
          shows: [{ value: 'amount', must: true }],
        },
        {
          id: 'lines',
          label: 'on its lines, added up',
          needs: [{ value: 'lines', refusal: 'openItem.noLines' }],
          shows: [{ value: 'lines', must: true }],
          runs: ['addsUp'],
        },
      ],
    },
    {
      id: 'tax',
      label: 'What tax is on it',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'none' },
        {
          id: 'byCode',
          label: 'that of the code on each line, at the rate of its day',
          needs: [{ value: 'day', refusal: 'tax.taxPointMissing' }],
          shows: [{ value: 'day', must: true }],
          fills: [
            { value: 'tax', with: 'theTaxes', from: ['lines'], mayFail: false },
          ],
          runs: ['taxes'],
        },
        {
          id: 'asTakenBack',
          label: 'the share of what it takes back',
          fills: [
            {
              ...{ value: 'tax', with: 'theTaxes' },
              ...{ from: ['lines', 'takenBack'], mayFail: false },
            },
          ],
          runs: ['taxesBack'],
        },
      ],
    },
    {
      id: 'against',
      label: 'What it is booked against',
      width: 'recordType',
      answers: [
        { id: 'nothing', label: 'nothing: it is not for the books' },
        { id: 'oneKind', label: 'one kind of account', runs: ['books'] },
        {
          id: 'eachLine',
          label: 'what each line says: its kind, its account, or both',
          runs: ['books'],
        },
        {
          id: 'asTakenBack',
          label: 'the accounts of the lines it takes back',
          needs: [
            {
              value: 'takenBack',
              refusal: 'openItemPost.creditInvoiceUnavailable',
            },
          ],
          shows: [{ value: 'takenBack', must: true }],
          runs: ['booksBack'],
        },
      ],
    },
    {
      id: 'due',
      label: 'Whether the days to pay are agreed',
      width: 'recordType',
      answers: [
        { id: 'notSaid', label: 'no: nothing is worked out' },
        {
          id: 'agreed',
          label: 'yes: by whom it is for, or else by the company',
          needs: [
            {
              ...{ value: 'day', refusal: 'openItem.dueDateUnknown' },
              neededWhen: [{ value: 'typedDue', filled: false }],
            },
          ],
          shows: [
            {
              ...{ value: 'typedDue', must: false },
              empty: 'it is worked out from the days that were agreed',
              usedBy: 'agreed',
            },
            {
              ...{ value: 'day', must: false },
              mustWhen: [{ value: 'typedDue', filled: false }],
              ...{ empty: 'the day it is due was typed', usedBy: 'agreed' },
            },
          ],
          fills: [
            {
              ...{ value: 'due', with: 'theDayItIsDue' },
              ...{ from: ['typedDue', 'day'], mayFail: false },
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
        { id: 'notBegun', label: 'not yet: nothing is booked' },
        {
          id: BOOKS_BEGUN,
          label: 'yes: it is booked at once',
          needs: [
            {
              ...{ value: 'account', refusal: MUST.unmapped },
              ...{ when: inTheBooks, neededWhen: ofSomething },
            },
          ],
        },
      ],
    },
    {
      id: 'currency',
      label: 'In which money it is',
      width: 'press',
      answers: [
        { id: CURRENCY_NONE, label: 'that of the books' },
        {
          id: ANOTHER,
          label: 'another one: it is turned at the rate of its day',
          needs: [
            {
              ...{ value: 'currencySetUp', when: byItsRate },
              ...{
                refusal: 'ledger.currencyNotSetUp',
                neededWhen: ofSomething,
              },
            },
            // A credit takes the rate of the paper that it takes back.
            {
              ...{ value: 'rate', when: byItsRate },
              ...{ refusal: 'ledger.rateMissing', neededWhen: ofSomething },
            },
            // `currency_planned`: no tax in another money, yet.
            {
              ...{ value: 'tax', refusal: 'ledger.currencyTax', atMost: '0' },
              when: { ...posted, tax: ['byCode', 'asTakenBack'] },
            },
          ],
          runs: ['rates'],
        },
      ],
    },
    {
      id: 'dated',
      label: 'Whether its day is compared with the books',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no: it is not for the books' },
        {
          id: 'yes',
          label: 'yes, before they begin too',
          needs: [
            { value: 'day', refusal: MUST.day },
            { value: 'calendar', refusal: 'calendar.undeclared' },
          ],
          shows: [{ value: 'day', must: true }],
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
      id: 'money',
      label: 'Whether money is on an account of its own',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'yes',
          label: 'yes: of several, whoever presses it says which',
          shows: [
            {
              ...{ value: 'cashAccount', must: false, usedBy: 'yes' },
              empty: 'the one there is, or the one the account map names',
            },
          ],
        },
      ],
    },
  ],
  programs: [
    ...['addsUp', 'taxes', 'taxesBack', 'books', 'booksBack', 'rates'],
  ],
  impossible: [
    {
      when: { figure: ['own'], tax: ['byCode', 'asTakenBack'] },
      because: 'tax stands on lines (`bindDocumentTaxes`)',
    },
    {
      when: { figure: ['own'], against: ['eachLine', 'asTakenBack'] },
      because: 'there are no lines',
    },
    {
      when: { does: ['adds'], against: ['asTakenBack'] },
      because: 'only a credit takes lines back (`bindOpenItems`)',
    },
    {
      when: {
        tax: ['asTakenBack'],
        against: ['nothing', 'oneKind', 'eachLine'],
      },
      because: 'it takes nothing back',
    },
    {
      when: { tax: ['byCode'], against: ['asTakenBack'] },
      because: 'it bears the tax of what it takes back',
    },
    {
      when: { does: ['takesOff'], due: ['agreed'] },
      because: 'money and a credit are due on no day (`dueTermsProblem`)',
    },
    {
      when: { against: ['nothing'], dated: ['yes'] },
      because: 'nothing is booked',
    },
    { when: { ...inTheBooks, dated: ['no'] }, because: 'it is booked' },
    {
      when: { against: ['nothing', 'eachLine', 'asTakenBack'], money: ['yes'] },
      because: 'money is one kind of account',
    },
  ],
};

/** One line of a paper. Lines are asked in the order of their IDs, first for
 * every amount, then for every code. */
export const PAPER_LINE: ActContract = {
  act: 'paper.issue/line',
  label: 'A line of a paper',
  values: {
    amount: 'its amount',
    code: 'its tax code',
    kind: 'the kind of account it is booked as',
    account: 'the number of its account',
    line: 'the line that it takes back',
  },
  always: [
    {
      id: 'line',
      label: 'Adding it up',
      needs: [
        { value: 'amount', refusal: 'openItem.lineAmountMissing' },
        { value: 'amount', refusal: 'openItem.lineNegative', atLeast: '0' },
      ],
      shows: [{ value: 'amount', must: true }],
    },
  ],
  choices: [
    {
      id: 'tax',
      label: 'What tax is on it',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'none' },
        {
          id: 'byCode',
          label: 'that of its code',
          needs: [{ value: 'code', refusal: 'openItem.lineTaxCodeMissing' }],
          shows: [{ value: 'code', must: true }],
        },
        { id: 'asTakenBack', label: 'the share of the line it takes back' },
      ],
    },
    {
      id: 'against',
      label: 'What it is booked against',
      width: 'recordType',
      answers: [
        { id: 'nothing', label: 'nothing' },
        { id: 'oneKind', label: 'the kind of its paper' },
        {
          id: 'eachLine',
          label: 'what it says itself',
          needs: [
            {
              value: 'kind',
              refusal: 'openItemPost.lineRoleInvalid',
              neededWhen: [{ value: 'account', filled: false }],
            },
          ],
          shows: [
            {
              ...{ value: 'kind', must: false, usedBy: 'eachLine' },
              mustWhen: [{ value: 'account', filled: false }],
              empty: 'the kind of its account',
            },
            {
              ...{ value: 'account', must: false, usedBy: 'eachLine' },
              empty: 'the one account of its kind, or that of the account map',
            },
          ],
        },
        {
          id: 'asTakenBack',
          label: 'the account of the line it takes back',
          needs: [
            {
              value: 'amount',
              refusal: 'openItemPost.creditAmountMissing',
              atLeast: '0.000000000000000001',
            },
            {
              value: 'line',
              refusal: 'openItemPost.creditLineOfAnotherInvoice',
            },
          ],
          shows: [{ value: 'line', must: true }],
        },
      ],
    },
  ],
};

type Held = ReturnType<typeof heldBehaviors>;
/** Refuses by a must that is declared and holds, and by no other. Of several for
 * one value, `refusal` names the one that is asked at this place. */
export function ask(
  contract: ActContract,
  held: Held,
  value: string,
  given: unknown,
  refusal?: string,
): void {
  const asked = held.needs.filter(
    ({ value: of, said }) =>
      of === value && (refusal === undefined || said.refusal === refusal),
  );
  if (!asked.length)
    throw new TypeError(
      `${contract.act}: ${value} is asked and nothing declares it`,
    );
  for (const { by, said } of asked) {
    const bounds = {
      ...(said.atLeast === undefined ? {} : { atLeast: said.atLeast }),
      ...(said.atMost === undefined ? {} : { atMost: said.atMost }),
    };
    const bounded = Object.keys(bounds).length > 0;
    if (
      bounded
        ? !isNothing(given) &&
          !caseHolds([{ value, ...bounds }], { [value]: given })
        : isNothing(given)
    )
      throw new BehaviorRefusal(
        said.refusal!,
        value,
        `${nameOfValue(contract, value)} is ${bounded ? 'not within what is taken' : 'not there'}: “${by}”.`,
      );
  }
}
export const isNothing = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '');
/** What the engine refuses because of something else that stands there: a
 * moment, told by its code and by the value that it is about. */
export function no(code: string, value: string, says: string): never {
  throw new BehaviorRefusal(code, value, says);
}

// ---------------------------------------------------- what a design says of one

export interface PaperTerms {
  readonly entityId: string;
  readonly label: string;
  readonly direction: 'receivable' | 'payable';
  readonly side: 'debit' | 'credit';
  readonly issueOperationId: string;
  readonly voidOperationId: string | undefined;
  /** The boxes of the paper itself, by field or link. */
  readonly boxes: {
    readonly party: string;
    readonly currency: string;
    readonly number: string;
    readonly day?: string | undefined;
    readonly due?: string | undefined;
    readonly amount?: string | undefined;
    readonly subtotal: string;
    readonly tax?: string | undefined;
    readonly total: string;
    readonly applied: string;
    readonly balance: string;
  };
  readonly lines?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly amount: string;
    readonly code?: string | undefined;
    readonly kind?: string | undefined;
    readonly account?: string | undefined;
  };
  readonly stages: {
    readonly draft: string;
    readonly open: string;
    readonly partiallySettled: string;
    readonly settled: string;
    readonly void: string;
  };
  readonly series: {
    readonly prefix: string;
    readonly digits: number;
    readonly start: bigint;
  };
  /** The digits behind the point of all its amounts. */
  readonly scale: number;
  /** The kinds of account it is booked against; absent: it books nothing. */
  readonly books?: {
    readonly first: string;
    readonly all: readonly string[];
    readonly ruleId: string;
    readonly ruleVersion: number;
  };
  readonly due?: DueTerms;
  /** The links by which it takes back another paper and lines of it. */
  readonly takesBack?: {
    readonly paper: string;
    readonly line: string;
    readonly of: PaperTerms;
  };
  /** The answers of its type; those of the company and the press come later. */
  readonly chosen: ChosenBehaviors;
  /** A part that is not described here; null: all of it is. */
  readonly gap: string | null;
}

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

function gapOf(item: Json, rule: Json | undefined, tax: Json | undefined) {
  const counter = (rule?.counterRole ?? {}) as Json;
  return (
    ['returned', 'heldAs'].find((key) => item[key] !== undefined) ??
    ((item.dueTerms as Json | undefined)?.orders !== undefined
      ? 'dueTerms.orders'
      : undefined) ??
    // How many came back is asked again at the Issue of such a credit.
    ((item.credits as Json | undefined)?.quantityFieldId !== undefined
      ? 'credits.quantityFieldId'
      : undefined) ??
    Reflect.ownKeys(counter)
      .map(String)
      .find(
        (key) =>
          ![
            ...['defaultRoleId', 'allowedRoleIds'],
            ...['lineRoleFieldId', 'lineAccountFieldId'],
          ].includes(key),
      ) ??
    (rule?.receiptComparison === undefined ? undefined : 'receiptComparison') ??
    [
      ...['rules', 'taxPointFieldId', 'printedTaxFieldId'],
      'lineExemptionReasonFieldId',
    ].find((key) => tax?.[key] !== undefined) ??
    null
  );
}

/** What a design says of the paper of this type. */
export function paperTermsOf(design: unknown, entityId: string): PaperTerms {
  const item = live(design, 'openItems').find(
    (one) => one.entityId === entityId,
  );
  if (!item) throw new TypeError(`${entityId} is no paper`);
  const field = (id: unknown) =>
    live(design, 'fields').find(({ fieldId }) => fieldId === id);
  const link = (id: unknown) =>
    live(design, 'relations').find(({ relationId }) => relationId === id);
  const rule = live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === entityId,
  );
  const tax = live(design, 'documentTaxes').find(
    (one) => one.entityId === entityId,
  );
  const counter = (rule?.counterRole ?? {}) as Json;
  const series = (field(item.numberFieldId)?.numbering ?? {}) as Json;
  const lines = item.lines as Json | undefined;
  const credits = item.credits as Json | undefined;
  const states = item.states as Json;
  const all = (counter.allowedRoleIds as readonly string[] | undefined) ?? [];
  const eachLine =
    text(counter.lineRoleFieldId) ?? text(counter.lineAccountFieldId);
  const against = !rule
    ? 'nothing'
    : credits
      ? 'asTakenBack'
      : eachLine === undefined
        ? 'oneKind'
        : 'eachLine';
  return {
    entityId,
    label: String(
      live(design, 'entities').find((one) => one.entityId === entityId)
        ?.label ?? entityId,
    ),
    direction: item.direction as PaperTerms['direction'],
    side: item.side as PaperTerms['side'],
    issueOperationId: String((item.issue as Json).operationId),
    voidOperationId: text((item.void as Json | undefined)?.operationId),
    boxes: {
      party: String(item.counterpartyRelationId),
      currency: String(item.currencyFieldId),
      number: String(item.numberFieldId),
      day: text(item.documentDateFieldId),
      due: text(item.dueDateFieldId),
      amount: text(item.amountFieldId),
      subtotal: String(item.subtotalFieldId),
      tax: text(tax?.taxTotalFieldId),
      total: String(item.totalFieldId),
      applied: String(item.appliedFieldId),
      balance: String(item.balanceFieldId),
    },
    ...(lines
      ? {
          lines: {
            relationId: String(lines.relationId),
            entityId: target(link(lines.relationId)?.sourceEntity),
            amount: String(lines.amountFieldId),
            code: text(tax?.lineTaxCodeFieldId),
            kind: text(counter.lineRoleFieldId),
            account: text(counter.lineAccountFieldId),
          },
        }
      : {}),
    stages: {
      draft: String(states.draft),
      open: String(states.open),
      partiallySettled: String(states.partiallySettled),
      settled: String(states.settled),
      void: String(states.void),
    },
    series: {
      prefix: String(series.prefix),
      digits: Number(series.minimumDigits),
      start: BigInt(String(series.start)),
    },
    scale: Number(
      (field(item.totalFieldId)?.fieldType as Json | undefined)?.scale,
    ),
    ...(rule
      ? {
          books: {
            first: String(counter.defaultRoleId),
            all,
            ruleId: String(rule.id),
            ruleVersion: Number(rule.version),
          },
        }
      : {}),
    ...(item.dueTerms ? { due: item.dueTerms as unknown as DueTerms } : {}),
    ...(credits
      ? {
          takesBack: {
            paper: String(credits.invoiceRelationId),
            line: String(credits.lineRelationId),
            of: paperTermsOf(
              design,
              target(link(credits.invoiceRelationId)?.targetEntity),
            ),
          },
        }
      : {}),
    chosen: {
      owed: item.direction === 'payable' ? 'byUs' : 'toUs',
      does: item.side === 'debit' ? 'adds' : 'takesOff',
      figure: lines ? 'lines' : 'own',
      tax: !tax ? 'none' : credits ? 'asTakenBack' : 'byCode',
      against,
      due: item.dueTerms ? 'agreed' : 'notSaid',
      dated: rule ? 'yes' : 'no',
      money: against === 'oneKind' && all.includes(CASH) ? 'yes' : 'no',
    },
    gap: gapOf(item, rule, tax),
  };
}

// --------------------------------------------- what a person reads before it

export interface ReadAccount {
  readonly id: string;
  /** Its number in the chart. */
  readonly code: string;
  readonly kind: string;
  readonly active: boolean;
  /** The one money it takes, where that is said. */
  readonly takes?: string | undefined;
  /** Kept for what another company of the owner owes. */
  readonly kept?: boolean;
}
export interface ReadRate {
  readonly day: string;
  readonly rate: string;
  /** Of this company; else of all. */
  readonly own: boolean;
  readonly revision: number;
}
/** The books of a company, as its pages show them. */
export interface ReadBooks {
  /** What day it is there; absent: it has no business calendar. */
  readonly today?: string | undefined;
  readonly begun?: string | undefined;
  readonly closedThrough?: string | undefined;
  /** The money they are kept in. */
  readonly home?: string | undefined;
  /** How many digits behind the point a currency has. */
  readonly digits: (currency: string) => number | undefined;
  readonly accounts: readonly ReadAccount[];
  /** The account map: which account a kind goes to, of several. */
  readonly map: readonly {
    readonly kind: string;
    readonly of?: string | undefined;
    readonly currency?: string | undefined;
    readonly accountId: string;
  }[];
  /** Other currencies that are set up, and how old a rate may be. */
  readonly others?: {
    readonly currencies: readonly string[];
    readonly days: number;
  };
  readonly rates: (currency: string) => readonly ReadRate[];
}
export interface ReadTaxCode {
  readonly code: string;
  readonly active: boolean;
  readonly versions: readonly {
    readonly version: number;
    readonly from: string;
    readonly parts: readonly {
      readonly tax: string;
      readonly place: string;
      readonly rate: string;
      readonly claimed: string;
      /** The company owes it itself. */
      readonly ours?: boolean;
    }[];
  }[];
}
/** A line of an entry as the journal shows it; amounts in whole coins. */
export interface EntryLine {
  readonly n: number;
  readonly accountId: string;
  readonly role: string;
  readonly of: string | null;
  readonly side: 'D' | 'C';
  readonly amount: string;
  /** What it is worth in the money of the books; null: it is that money. */
  readonly home: string | null;
}
export interface Entry {
  readonly reason: string;
  readonly day: string;
  readonly currency: string;
  readonly rate: string | null;
  readonly rateDay: string | null;
  /** Where its worth comes from. */
  readonly from: string | null;
  readonly lines: readonly EntryLine[];
}
/** The paper that a credit takes back, and what became of it since. */
export interface ReadTakenBack {
  readonly paper: ReadRecord;
  readonly lines: readonly ReadRecord[];
  readonly stage: string;
  /** Its entry; absent: it was issued before the books began. */
  readonly entry?: Entry | undefined;
  /** The account of each line, where its lines said them. */
  readonly accounts: ReadonlyMap<string, string>;
  readonly taxed?: TaxedPaper | undefined;
  /** What every other credit that stands takes of its lines. */
  readonly credits: readonly {
    readonly lines: readonly {
      readonly line: string;
      readonly amount: string;
    }[];
    readonly taxed?: TaxedPaper | undefined;
  }[];
  /** What credits that name no line of it are used on it for. */
  readonly used: readonly string[];
  /** What is open of it, and its worth, in whole coins: another money only. */
  readonly open?:
    { readonly amount: string; readonly home: string } | undefined;
}
export interface ReadForIssue {
  readonly paper: ReadRecord;
  readonly lines: readonly ReadRecord[];
  /** The numbers that papers of this series have in this company. */
  readonly numbers: readonly string[];
  readonly books: ReadBooks;
  readonly codes: readonly ReadTaxCode[];
  /** Places where the company has a tax number, and from when to when. */
  readonly taxNumbers: readonly {
    readonly place: string;
    readonly from: string;
    readonly to?: string | undefined;
  }[];
  /** What whoever it is for has agreed: the two boxes of their record. */
  readonly agreed: {
    readonly days?: unknown;
    readonly endOfNextMonth?: unknown;
  };
  readonly takenBack?: ReadTakenBack | undefined;
  /** What whoever presses it says: the account that the money is on. */
  readonly cashAccount?: string | undefined;
}

// --------------------------------------------------------------------- taxes

/** One tax on one line: what it comes to, and what of it nobody claims. */
export interface TaxedLinePart {
  readonly line: string;
  readonly tax: string;
  readonly rate: string;
  readonly claimed: string;
  readonly unrounded: string;
  /** Of a purchase: what goes to the cost of the line. */
  readonly cost: string | null;
}
export interface TaxedPaper {
  readonly point: string;
  readonly lines: readonly {
    readonly line: string;
    readonly code: string;
    readonly version: number;
    readonly base: string;
    /** Of a credit: the line that it takes back. */
    readonly of: string | null;
  }[];
  readonly parts: readonly TaxedLinePart[];
  readonly taxes: readonly {
    readonly tax: string;
    readonly place: string;
    readonly base: string;
    readonly unrounded: string;
    readonly amount: string;
    readonly claimed: string;
    readonly numbered: boolean;
    readonly ours: boolean;
  }[];
  /** What the paper is more for it. */
  readonly total: string;
}
const byText = (one: string, other: string) =>
  one < other ? -1 : one > other ? 1 : 0;
const grouped = <T>(all: readonly T[], of: (one: T) => string) => {
  const found = new Map<string, T[]>();
  for (const one of all)
    found.set(of(one), [...(found.get(of(one)) ?? []), one]);
  return [...found].sort(([a], [b]) => byText(a, b));
};
const totalOf = (taxes: TaxedPaper['taxes'], scale: number) =>
  written(
    sum(taxes.filter(({ ours }) => !ours).map(({ amount }) => exact(amount))),
    scale,
  );

/** What nobody claims back goes to the lines: to each the whole coins of its own
 * share, and what is over by one coin to those with the largest rest. */
function sharedOut(
  target: Exact,
  lines: readonly { readonly line: string; readonly weight: Exact }[],
  scale: number,
): ReadonlyMap<string, string> {
  const parts = lines.map(({ line, weight }) => {
    const whole =
      at(weight, Math.max(weight.scale, scale)) /
      ten(Math.max(weight.scale, scale) - scale);
    return { line, whole, rest: less(weight, { n: whole, scale }) };
  });
  const over =
    rounded(target, scale).n -
    parts.reduce((all, { whole }) => all + whole, 0n);
  const order = [...parts].sort(
    (a, b) => compared(b.rest, a.rest) || byText(a.line, b.line),
  );
  return new Map(
    order.map(({ line, whole, rest }, place) => [
      line,
      written(
        {
          n: whole + (rest.n > 0n && BigInt(place + 1) <= over ? 1n : 0n),
          scale,
        },
        scale,
      ),
    ]),
  );
}

/** The taxes of a paper by the code of each line, in force on its day. */
function taxesOf(
  terms: PaperTerms,
  { codes, taxNumbers }: Pick<ReadForIssue, 'codes' | 'taxNumbers'>,
  day: string,
  lines: readonly {
    readonly id: string;
    readonly amount: Exact;
    readonly code: string;
  }[],
): TaxedPaper {
  const { scale } = terms;
  const buys = terms.direction === 'payable';
  const known = new Map(codes.map((one) => [one.code, one]));
  const named = lines.map((line) => known.get(line.code));
  if (named.some((one) => !one))
    no('tax.codeUnavailable', 'code', 'There is no such tax code.');
  if (named.some((one) => !one!.active))
    no('tax.codeInactive', 'code', 'The tax code is switched off.');
  const inForce = named.map(
    (one) =>
      [...one!.versions]
        .filter(({ from }) => from <= day)
        .sort((a, b) => b.version - a.version)[0],
  );
  if (inForce.some((one) => !one))
    no('tax.noVersionInForce', 'day', 'The tax code holds from a later day.');
  const parts = lines.flatMap((line, n) =>
    inForce[n]!.parts.map((part) => ({
      ...{ line: line.id, part },
      unrounded: percent(times(line.amount, exact(part.rate))),
      base: line.amount,
    })),
  );
  if (!buys && parts.some(({ part }) => part.ours))
    no(
      'tax.selfOnSale',
      'code',
      'A tax the company owes itself is on no sale.',
    );
  const taxes: TaxedPaper['taxes'][number][] = [];
  const costs = new Map<string, ReadonlyMap<string, string>>();
  for (const [tax, of] of grouped(parts, ({ part }) => part.tax)) {
    const { place, ours = false } = of[0]!.part;
    if (of.some(({ part }) => (part.ours ?? false) !== ours))
      no('tax.selfAndCharged', 'code', 'A tax is charged and owed by us.');
    const numbered = taxNumbers.some(
      (one) =>
        one.place === place &&
        one.from <= day &&
        (one.to === undefined || one.to > day),
    );
    const whole = sum(of.map(({ unrounded }) => unrounded));
    const amount = rounded(whole, scale);
    const claimed =
      buys && numbered
        ? rounded(
            sum(
              of.map(({ unrounded, part }) =>
                percent(times(unrounded, exact(part.claimed))),
              ),
            ),
            scale,
          )
        : rounded(NOTHING, scale);
    if (!buys && whole.n > 0n && !numbered)
      no(
        'tax.companyNotRegistered',
        'taxNumber',
        `It has no number for ${tax}.`,
      );
    if (buys)
      costs.set(
        tax,
        sharedOut(
          less(amount, claimed),
          of.map(({ line, unrounded, part }) => ({
            line,
            weight: numbered
              ? percent(
                  times(unrounded, less(exact('100'), exact(part.claimed))),
                )
              : unrounded,
          })),
          scale,
        ),
      );
    taxes.push({
      ...{ tax, place, numbered, ours },
      base: written(sum(of.map(({ base }) => base)), scale),
      unrounded: written(whole),
      amount: written(amount),
      claimed: written(claimed),
    });
  }
  return {
    point: day,
    lines: lines.map(({ id, amount, code }, n) => ({
      ...{ line: id, code, of: null },
      ...{ version: inForce[n]!.version, base: written(amount, scale) },
    })),
    parts: parts.map(({ line, part, unrounded }) => ({
      ...{ line, tax: part.tax, rate: part.rate, claimed: part.claimed },
      unrounded: written(unrounded),
      cost: costs.get(part.tax)?.get(line) ?? null,
    })),
    taxes,
    total: totalOf(taxes, scale),
  };
}

/** The taxes of a credit: of each tax of the paper it takes back, the share of
 * these lines, rounded on all that was given back so far, and never more than is
 * left of it. */
function taxesBackOf(
  terms: PaperTerms,
  back: ReadTakenBack,
  lines: readonly {
    readonly id: string;
    readonly amount: Exact;
    readonly of: string;
  }[],
  day: string,
): TaxedPaper {
  const { scale } = terms;
  const buys = terms.direction === 'payable';
  const bill = back.taxed;
  if (!bill)
    return {
      point: day,
      lines: [],
      parts: [],
      taxes: [],
      total: written(NOTHING, scale),
    };
  const zero = rounded(NOTHING, scale);
  const most = (one: Exact, other: Exact) =>
    compared(one, other) < 0 ? other : one;
  const least = (one: Exact, other: Exact) =>
    compared(one, other) < 0 ? one : other;
  const unclaimed = (unrounded: Exact, claimed: string) =>
    percent(times(unrounded, less(exact('100'), exact(claimed))));
  const parts = lines.flatMap((line) =>
    bill.parts
      .filter((part) => part.line === line.of)
      .map((part) => ({
        ...{ line: line.id, part, base: line.amount },
        unrounded: percent(times(line.amount, exact(part.rate))),
      })),
  );
  const taxes: TaxedPaper['taxes'][number][] = [];
  const costs = new Map<string, ReadonlyMap<string, string>>();
  for (const [tax, of] of grouped(parts, ({ part }) => part.tax)) {
    const its = bill.taxes.find((one) => one.tax === tax)!;
    const earlier = back.credits.flatMap(({ taxed }) => taxed ?? []);
    const before = earlier.flatMap(({ taxes: all }) =>
      all.filter((one) => one.tax === tax),
    );
    const total = (key: 'unrounded' | 'amount' | 'claimed') =>
      sum(before.map((one) => exact(one[key])));
    const here = sum(of.map(({ unrounded }) => unrounded));
    const soFar = plus(total('unrounded'), here);
    const left = less(exact(its.amount), total('amount'));
    const amount = rounded(
      buys &&
        (compared(soFar, exact(its.unrounded)) >= 0 ||
          compared(rounded(soFar, scale), exact(its.amount)) > 0)
        ? left
        : most(less(rounded(soFar, scale), total('amount')), zero),
      scale,
    );
    if (buys && compared(soFar, exact(its.unrounded)) > 0)
      no('supplierCredit.taxOverBill', 'tax', `More ${tax} than the bill had.`);
    const notClaimed = less(total('amount'), total('claimed'));
    const exactly = plus(
      sum(of.map(({ unrounded, part }) => unclaimed(unrounded, part.claimed))),
      sum(
        earlier
          .flatMap(({ parts: all }) => all.filter((one) => one.tax === tax))
          .map((one) => unclaimed(exact(one.unrounded), one.claimed)),
      ),
    );
    const claimed = buys
      ? less(
          amount,
          [
            less(amount, less(exact(its.claimed), total('claimed'))),
            least(
              least(
                amount,
                less(less(exact(its.amount), exact(its.claimed)), notClaimed),
              ),
              less(rounded(exactly, scale), notClaimed),
            ),
          ].reduce(most, zero),
        )
      : zero;
    if (buys) {
      const weighs = of.some(
        ({ unrounded, part }) => unclaimed(unrounded, part.claimed).n > 0n,
      );
      const target = less(amount, claimed);
      const weights = of.map(({ line, unrounded, part }) => ({
        line,
        weight: weighs ? unclaimed(unrounded, part.claimed) : unrounded,
      }));
      const all = sum(weights.map(({ weight }) => weight));
      costs.set(
        tax,
        all.n === 0n
          ? new Map(of.map(({ line }) => [line, written(zero)]))
          : byWeight(rounded(target, scale).n, weights, scale),
      );
    }
    taxes.push({
      ...{ tax, place: its.place, numbered: its.numbered, ours: its.ours },
      base: written(sum(of.map(({ base }) => base)), scale),
      unrounded: written(here),
      amount: written(amount, scale),
      claimed: written(claimed, scale),
    });
  }
  return {
    point: bill.point,
    lines: lines.map(({ id, amount, of }) => {
      const its = bill.lines.find(({ line }) => line === of)!;
      return {
        ...{ line: id, code: its.code, version: its.version, of },
        base: written(amount, scale),
      };
    }),
    parts: parts.map(({ line, part, unrounded }) => ({
      ...{ line, tax: part.tax, rate: part.rate, claimed: part.claimed },
      unrounded: written(unrounded),
      cost: costs.get(part.tax)?.get(line) ?? null,
    })),
    taxes,
    total: totalOf(taxes, scale),
  };
}
/** So many coins by weight: the whole ones first, then one each to the largest
 * rests (`tax_allocate_printed`). */
function byWeight(
  target: bigint,
  lines: readonly { readonly line: string; readonly weight: Exact }[],
  scale: number,
): ReadonlyMap<string, string> {
  const digits = Math.max(...lines.map(({ weight }) => weight.scale));
  const all = lines.map(({ line, weight }) => ({
    line,
    n: at(weight, digits),
  }));
  const whole = all.reduce((total, { n }) => total + n, 0n);
  const parts = all.map(({ line, n }) => ({
    ...{ line, coins: (target * n) / whole, rest: (target * n) % whole },
  }));
  const over = target - parts.reduce((total, one) => total + one.coins, 0n);
  return new Map(
    [...parts]
      .sort((a, b) =>
        a.rest === b.rest ? byText(a.line, b.line) : a.rest > b.rest ? -1 : 1,
      )
      .map((one, place) => [
        one.line,
        written({
          n: one.coins + (one.rest > 0n && BigInt(place + 1) <= over ? 1n : 0n),
          scale,
        }),
      ]),
  );
}

// -------------------------------------------------------------------- the books

/** Kinds that keep the money of the day a thing came (`currency_line_allowed`):
 * in no entry in another currency. */
const KEPT = [
  ...['inventory_asset', 'fixed_asset', 'accumulated_depreciation'],
  ...['prepaid_expense', 'deferred_revenue', 'customer_deposits'],
  ...['supplier_prepayments', 'purchase_price_variance', 'stock_differences'],
].map(kindOf);
/** Whether an account may stand in an entry of a currency (`currency_fits`). */
const fits = (
  account: ReadAccount,
  home: string | undefined,
  currency: string,
) =>
  home === undefined ||
  (account.takes ?? (account.kind === CASH ? home : currency)) === currency;
/** The account that the map names for a kind: for this currency, or for any. */
const mapped = (
  books: ReadBooks,
  kind: string,
  of: string | null,
  currency: string,
) =>
  books.map
    .filter(
      (one) =>
        one.kind === kind &&
        (one.of ?? null) === of &&
        (one.currency === undefined || one.currency === currency),
    )
    .sort(
      (a, b) =>
        Number(a.currency === undefined) - Number(b.currency === undefined),
    )[0]?.accountId;

interface Booked {
  readonly role: string;
  readonly of: string | null;
  /** The account that a line says, or that was found for it. */
  readonly said: string | undefined;
  readonly amount: Exact;
  /** What each line of the paper brings to it. */
  readonly each?: readonly { readonly id: string; readonly amount: Exact }[];
}
interface LineOfBooks {
  readonly id: string;
  readonly role: string;
  readonly account: string | undefined;
  readonly amount: Exact;
}

/** The kind and the account of each line, as it says them (0395). */
function accountsOfLines(
  terms: PaperTerms,
  books: ReadBooks,
  currency: string,
  lines: readonly (ReadRecord & { readonly amount: Exact })[],
): readonly LineOfBooks[] {
  const { first, all } = terms.books!;
  const { kind, account } = terms.lines!;
  const said = (line: ReadRecord) =>
    account === undefined || isNothing(line.values[account])
      ? undefined
      : String(line.values[account]).trim();
  const anySays = lines.some((line) => said(line) !== undefined);
  return lines.map((line) => {
    const code = said(line);
    let role =
      kind === undefined
        ? first
        : isNothing(line.values[kind])
          ? undefined
          : String(line.values[kind]);
    const named = { id: line.recordId, amount: line.amount };
    const its = books.accounts.find((one) => one.code === code);
    const refuse = (what: string, says: string) =>
      no(what, 'account', `${code!} ${says}.`);
    if (code !== undefined && (role === undefined || all.includes(role))) {
      if (!its)
        return refuse('openItemPost.lineAccountUnknown', 'is no account');
      if (!its.active)
        return refuse('openItemPost.lineAccountRetired', 'is switched off');
      if (role === undefined && !all.includes(its.kind))
        return refuse(
          'openItemPost.lineAccountRole',
          'is of a kind this paper does not use',
        );
      role ??= its.kind;
      if (its.kind !== role)
        return refuse('openItemPost.lineAccountKind', 'is of another kind');
      if (its.kept)
        return refuse(
          'openItemPost.lineAccountReserved',
          'is kept for another company',
        );
      return { ...named, role, account: its.id };
    }
    // `lineRoleInvalid` is said by the plan, after the day of the paper.
    if (role === undefined || !all.includes(role))
      return { ...named, role: role ?? '', account: undefined };
    if (!anySays) return { ...named, role, account: undefined };
    const some = books.accounts.filter(
      (one) => one.kind === role && one.active,
    );
    return {
      ...{ ...named, role },
      account:
        mapped(books, role, null, currency) ??
        (some.length === 1 ? some[0]!.id : undefined),
    };
  });
}

/** One line of the entry for each kind of account, each account that its lines
 * say, and each tax; then what is owed, whole (`open_item_post_account_plan`). */
function entryLines(
  terms: PaperTerms,
  { books, cashAccount }: Pick<ReadForIssue, 'books' | 'cashAccount'>,
  currency: string,
  lines: readonly LineOfBooks[],
  taxed: TaxedPaper | undefined,
  total: Exact,
): readonly Omit<EntryLine, 'home'>[] {
  const buys = terms.direction === 'payable';
  const owedOn = kindOf(buys ? 'payable' : 'receivable');
  const costOf = (line: string) =>
    buys
      ? sum(
          (taxed?.parts ?? [])
            .filter((part) => part.line === line && part.cost !== null)
            .map((part) => exact(part.cost!)),
        )
      : NOTHING;
  const code = (id: string | undefined) =>
    books.accounts.find((one) => one.id === id)?.code;
  const booked: Booked[] = [
    ...grouped(lines, ({ role, account }) => `${role} ${account ?? ''}`).map(
      ([, all]): Booked => {
        const each = all.map(({ id, amount }) => ({
          ...{ id, amount: plus(amount, costOf(id)) },
        }));
        return {
          ...{ role: all[0]!.role, of: null, said: all[0]!.account },
          ...{ amount: sum(each.map(({ amount }) => amount)), each },
        };
      },
    ),
    ...(taxed?.taxes ?? []).flatMap(({ tax, amount, claimed, ours }) => [
      {
        ...{ role: buys ? TAX_BACK : TAX_TO_PAY, of: tax, said: undefined },
        amount: exact(buys ? claimed : amount),
      },
      ...(buys && ours
        ? [
            {
              role: TAX_TO_PAY,
              of: tax,
              said: undefined,
              amount: exact(amount),
            },
          ]
        : []),
    ]),
    { role: owedOn, of: null, said: undefined, amount: total },
  ];
  // Nothing at the end, as the database puts what is empty.
  const last = (one: string | null | undefined) => one ?? '\uffff';
  const order = booked
    .filter(({ amount }) => amount.n > 0n)
    .sort(
      (a, b) =>
        byText(a.role, b.role) ||
        byText(last(a.of), last(b.of)) ||
        byText(last(code(a.said)), last(code(b.said))),
    );
  const owed =
    (terms.side === 'debit') === (terms.direction === 'receivable') ? 'D' : 'C';
  const minor = books.digits(currency)!;
  const all = order.flatMap(({ role, of, said, amount, each }) => {
    const isCash = role === CASH && of === null;
    let accountId =
      said ??
      (isCash ? cashAccount : undefined) ??
      mapped(books, role, of, currency);
    if (accountId === undefined && of === null) {
      const some = books.accounts.filter(
        (one) => one.kind === role && one.active,
      );
      const taking = some.filter((one) => fits(one, books.home, currency));
      if (
        taking.length > 1 ||
        // None takes this money: somebody says which of the others it is on.
        (!taking.length &&
          isCash &&
          some.some((one) => (one.takes ?? books.home) === books.home))
      )
        no(
          MUST.several,
          isCash ? 'cashAccount' : 'account',
          `Several for ${role}.`,
        );
      accountId = taking[0]?.id;
    }
    if (accountId === undefined)
      no(MUST.unmapped, 'account', `No account for ${role} ${of ?? ''}.`);
    const account = books.accounts.find((one) => one.id === accountId);
    if (account?.kind !== role || !account.active)
      no(
        'ledger.accountInactive',
        'account',
        `${account?.code ?? ''} is not in use.`,
      );
    if (isCash && !fits(account, books.home, currency))
      throw new TypeError(
        'money on an account in the money of the books is not described',
      );
    // One of another company of the owner is taken only where the map names it.
    if (account.kept && mapped(books, role, of, currency) !== accountId)
      no(MUST.unmapped, 'account', `No account for ${role}.`);
    const leg = {
      ...{ accountId, role, of },
      side:
        (role === owedOn || (buys && role === TAX_TO_PAY)) === (owed === 'D')
          ? ('D' as const)
          : ('C' as const),
    };
    // What is bought to be kept is a thing of its own in the books: a line for
    // each, named by the line of the bill (0374).
    return buys && terms.side === 'debit' && role === kindOf('fixed_asset')
      ? each!
          .filter((one) => one.amount.n > 0n)
          .map((one) => ({ ...leg, of: one.id, amount: one.amount }))
      : [{ ...leg, amount }];
  });
  return all.map(({ amount, ...leg }, n) => ({
    ...{ n: n + 1, ...leg, amount: String(coins(amount, minor)) },
  }));
}

/** What each line is worth in the money of the books: every side shares the whole
 * by a running total, so both come to it exactly (`currency_home_shares`). */
export function inHomeMoney(
  lines: readonly Omit<EntryLine, 'home'>[],
  whole: bigint,
): readonly EntryLine[] {
  const ofSide = (side: 'D' | 'C') =>
    lines
      .filter((one) => one.side === side)
      .reduce((total, { amount }) => total + BigInt(amount), 0n);
  const upTo = { D: 0n, C: 0n };
  return lines.map((line) => {
    const all = ofSide(line.side);
    const before = toTheEven(whole * upTo[line.side], all);
    upTo[line.side] += BigInt(line.amount);
    return {
      ...line,
      home: String(toTheEven(whole * upTo[line.side], all) - before),
    };
  });
}

/** The rate of a day: the newest one that is there and not too old, one of the
 * company before one of all (`dated_factor_on`). */
function rateOn(books: ReadBooks, currency: string, day: string): ReadRate {
  const found = books
    .rates(currency)
    .filter((one) => one.day <= day)
    .sort(
      (a, b) =>
        byText(b.day, a.day) ||
        Number(b.own) - Number(a.own) ||
        b.revision - a.revision,
    )[0];
  if (!found)
    return no(
      'ledger.rateMissing',
      'rate',
      `No rate of ${currency} for ${day}.`,
    );
  const age = (Date.parse(day) - Date.parse(found.day)) / 86_400_000;
  if (age > books.others!.days)
    no('ledger.rateStale', 'rate', `The last rate is of ${found.day}.`);
  return found;
}

// ------------------------------------------------------------------ the act

/** A first day that is still to come stops nobody: until then a paper is issued
 * and made void as in a company without books (`books_begun`). */
export const haveBegun = ({
  begun,
  today,
}: Pick<ReadBooks, 'begun' | 'today'>): boolean =>
  begun !== undefined && (today === undefined || begun <= today);
/** Why nothing is booked. */
export type NotBooked = 'undeclared' | 'booksNotStarted' | 'zeroTotal';
export interface IssuedPaper {
  readonly entityId: string;
  readonly recordId: string;
  /** What is written on the paper, by field. */
  readonly values: BehaviorValues;
  readonly stage: string;
  readonly number: string;
  readonly taxed: TaxedPaper | null;
  readonly entry: Entry | null;
  readonly notBooked: NotBooked | null;
  /** The account of each line, where the lines say accounts. */
  readonly accounts: readonly {
    readonly line: string;
    readonly accountId: string;
  }[];
}

/** The next number of a series, after those that stand on its papers. */
export function nextNumber(
  { prefix, digits, start }: PaperTerms['series'],
  given: readonly string[],
): string {
  const last = given
    .map((one) => BigInt(one.slice(prefix.length + 1)))
    .reduce((most, one) => (one > most ? one : most), start - 1n);
  return `${prefix}-${String(last + 1n).padStart(digits, '0')}`;
}

/** The musts of a credit, one after another (`open_item_post_base_plan`), and the
 * lines it takes back, each as it was booked. */
function takenBackLines(
  terms: PaperTerms,
  { paper, books, takenBack: back }: ReadForIssue,
  lines: readonly (ReadRecord & { readonly amount: Exact })[],
  held: Held,
  lineHeld: Held,
  from: readonly LineOfBooks[],
): (taxed: TaxedPaper | undefined) => void {
  const { boxes, takesBack } = terms;
  const { of } = takesBack!;
  return (taxed) => {
    const stands = [
      of.stages.open,
      of.stages.partiallySettled,
      of.stages.settled,
    ];
    ask(
      PAPER_ISSUE,
      held,
      'takenBack',
      back && stands.includes(back.stage) ? back.paper.recordId : undefined,
    );
    const its = back!.paper.values;
    if (its[of.boxes.party] !== paper.values[boxes.party])
      no(
        'openItemPost.creditPartyDiffers',
        'party',
        'It is for somebody else.',
      );
    if (its[of.boxes.currency] !== paper.values[boxes.currency])
      no(
        'openItemPost.creditCurrencyDiffers',
        'currency',
        'It is in another money.',
      );
    const day = paper.values[boxes.day!];
    if (isNothing(day) || String(day) < String(its[of.boxes.day!]))
      no(
        'openItemPost.creditBeforeInvoice',
        'day',
        'It is dated before what it takes back.',
      );
    const billed = new Map(
      back!.lines.map((one) => [
        one.recordId,
        exact(one.values[of.lines!.amount]),
      ]),
    );
    const lineOf = (line: ReadRecord) => String(line.values[takesBack!.line]);
    for (const line of lines)
      ask(
        ...([PAPER_LINE, lineHeld, 'line'] as const),
        billed.has(lineOf(line)) ? lineOf(line) : undefined,
      );
    for (const line of lines)
      ask(
        ...([PAPER_LINE, lineHeld, 'amount', written(line.amount)] as const),
        'openItemPost.creditAmountMissing',
      );
    for (const [id, all] of grouped(lines, lineOf)) {
      const before = back!.credits.flatMap((one) =>
        one.lines.filter(({ line }) => line === id),
      );
      const taken = sum([
        ...all.map(({ amount }) => amount),
        ...before.map(({ amount }) => exact(amount)),
      ]);
      if (compared(taken, billed.get(id)!) > 0)
        no(
          'openItemPost.creditOverLine',
          'amount',
          'A line has less than that left.',
        );
    }
    const others = sum([
      ...back!.credits.flatMap((one) => [
        ...one.lines.map(({ amount }) => exact(amount)),
        exact(one.taxed?.total ?? '0'),
      ]),
      ...back!.used.map(exact),
    ]);
    const own = plus(
      sum(lines.map(({ amount }) => amount)),
      exact(taxed?.total ?? '0'),
    );
    if (compared(plus(own, others), exact(its[of.boxes.total])) > 0)
      no(
        'openItemPost.creditOverInvoice',
        'amount',
        'Credits take all that it billed.',
      );
    for (const { role, accountId } of back!.entry?.lines ?? [])
      if (
        !books.accounts.find(({ id }) => id === accountId)?.active &&
        (isOwed(role) ||
          [TAX_TO_PAY, TAX_BACK].includes(role) ||
          from.some(
            (one) =>
              one.role === role && (one.account ?? accountId) === accountId,
          ))
      )
        no(
          'openItemPost.creditAccountRetired',
          'account',
          'It was booked on one not in use.',
        );
  };
}

/** Everything that Issue writes, worked out from what was read, or refused by
 * the code of the engine. Nothing is made. */
export async function issuePaper(
  terms: PaperTerms,
  read: ReadForIssue,
): Promise<IssuedPaper> {
  if (terms.gap !== null || terms.takesBack?.of.gap)
    throw new TypeError(
      `${terms.label}: ${terms.gap ?? 'what it takes back'} is not described`,
    );
  const { paper, books } = read;
  // The tax of a paper that is void is withdrawn: there is none to take back.
  const back =
    read.takenBack && read.takenBack.stage === terms.takesBack?.of.stages.void
      ? { ...read.takenBack, taxed: undefined }
      : read.takenBack;
  const { boxes, scale } = terms;
  const begun = haveBegun(books);
  const box = (id: string | undefined) =>
    id === undefined || isNothing(paper.values[id])
      ? undefined
      : String(paper.values[id]);
  const currency = box(boxes.currency)!;
  const chosen: ChosenBehaviors = {
    ...terms.chosen,
    [BOOKS_SETTING]: begun ? BOOKS_BEGUN : 'notBegun',
    currency:
      books.home === undefined || books.home === currency
        ? CURRENCY_NONE
        : ANOTHER,
  };
  const held = heldBehaviors(PAPER_ISSUE, chosen);
  const ofLine = { tax: chosen.tax!, against: chosen.against! };
  const lineHeld = heldBehaviors(PAPER_LINE, ofLine);
  const own = terms.books !== undefined;
  const day = box(boxes.day);

  // What it says: its own amount, or its lines, all amounts and then all codes.
  const sorted = [...read.lines].sort((a, b) => byText(a.recordId, b.recordId));
  const lines = !terms.lines
    ? []
    : sorted.map((line) => ({
        ...line,
        given: line.values[terms.lines!.amount],
      }));
  if (terms.lines) {
    ask(PAPER_ISSUE, held, 'lines', lines.length ? 'some' : undefined);
    for (const { given } of lines) {
      ask(PAPER_LINE, lineHeld, 'amount', given, 'openItem.lineAmountMissing');
      ask(PAPER_LINE, lineHeld, 'amount', given, 'openItem.lineNegative');
    }
    if (chosen.tax === 'byCode')
      for (const { values } of lines)
        ask(PAPER_LINE, lineHeld, 'code', values[terms.lines.code!]);
  } else ask(PAPER_ISSUE, held, 'amount', box(boxes.amount));
  const amounts = lines.map(({ given, ...line }) => ({
    ...line,
    amount: exact(given),
  }));
  const subtotal = terms.lines
    ? sum(amounts.map(({ amount }) => amount))
    : exact(box(boxes.amount));

  // When it is due: as typed, or by whoever it is for, or by the company.
  const typed = box(boxes.due);
  let due: string | undefined;
  if (terms.due) {
    if (typed === undefined)
      ask(PAPER_ISSUE, held, 'day', day, 'openItem.dueDateUnknown');
    const said = readDueAnswer(
      read.agreed.days as string | undefined,
      read.agreed.endOfNextMonth === true,
    );
    if (
      typed === undefined &&
      (said.status === 'both' || said.status === 'range')
    )
      no(
        'openItem.dueDateUnknown',
        'agreed',
        'The days to pay cannot be told.',
      );
    due =
      typed ??
      dueDateOf(day!, said.status === 'said' ? said.answer : terms.due.company);
  }

  // A bill that is void and had tax that nobody claims back: its lines do not come
  // to its entry any more, and that is what is said of it.
  if (
    back?.entry &&
    terms.direction === 'payable' &&
    back.stage === terms.takesBack?.of.stages.void &&
    (read.takenBack?.taxed?.parts ?? []).some(
      ({ cost }) => cost !== null && exact(cost).n > 0n,
    )
  )
    no(
      'openItemPost.creditInvoiceAccounts',
      'takenBack',
      'Its lines do not come to its entry.',
    );

  // The accounts that the lines say are looked up before any tax.
  const lineOfBooks: readonly LineOfBooks[] = !own
    ? []
    : !terms.lines
      ? [
          {
            ...{ id: paper.recordId, role: terms.books!.first },
            ...{ account: undefined, amount: subtotal },
          },
        ]
      : back?.entry && terms.takesBack
        ? asItWasBooked(terms, back, amounts)
        : accountsOfLines(terms, books, currency, amounts);

  const refuseCredit =
    terms.takesBack &&
    takenBackLines(terms, read, amounts, held, lineHeld, lineOfBooks);
  let taxed: TaxedPaper | undefined;
  if (chosen.tax === 'byCode') {
    ask(PAPER_ISSUE, held, 'day', day, 'tax.taxPointMissing');
    if (books.digits(currency) === undefined)
      no('ledger.unknownCurrency', 'currency', `${currency} is not known.`);
    if (books.digits(currency) !== scale)
      no(
        'openItemPost.scaleExceedsCurrency',
        'currency',
        'It has other coins.',
      );
    taxed = taxesOf(
      terms,
      read,
      day!,
      amounts.map(({ recordId, values, amount }) => ({
        ...{ id: recordId, amount },
        code: String(values[terms.lines!.code!]).trim(),
      })),
    );
  } else if (chosen.tax === 'asTakenBack' && back && day !== undefined) {
    const known = new Set(back.lines.map(({ recordId }) => recordId));
    const of = (line: ReadRecord) => String(line.values[terms.takesBack!.line]);
    if (
      back.taxed &&
      (amounts.some((line) => !known.has(of(line))) ||
        back.paper.values[terms.takesBack!.of.boxes.currency] !== currency)
    )
      no(
        'tax.creditedDocumentUnavailable',
        'line',
        'It takes back another paper, or is in another money.',
      );
    taxed = taxesBackOf(
      terms,
      back,
      amounts.map((line) => ({
        ...{ id: line.recordId, amount: line.amount, of: of(line) },
      })),
      day,
    );
  }
  refuseCredit?.(taxed);
  const total = plus(subtotal, exact(taxed?.total ?? '0'));

  // The books (`open_item_post_account_plan`, in its order).
  let entry: Entry | undefined;
  if (own) {
    const digits = books.digits(currency);
    if (digits === undefined)
      return no(
        'ledger.unknownCurrency',
        'currency',
        `${currency} is not known.`,
      );
    if (scale > digits)
      no(
        'openItemPost.scaleExceedsCurrency',
        'currency',
        'It has other coins.',
      );
    ask(PAPER_ISSUE, held, 'day', day, MUST.day);
    ask(PAPER_ISSUE, held, 'calendar', books.today);
    if (day! > books.today!)
      no('openItemPost.forwardDate', 'day', 'That day is still to come.');
    if (books.closedThrough !== undefined && day! <= books.closedThrough)
      no('ledger.closedBooks', 'day', `Closed through ${books.closedThrough}.`);
    if (begun && day! < books.begun!)
      no('ledger.beforeBooksStart', 'day', `They begin on ${books.begun}.`);
    for (const line of lineOfBooks)
      if (!back?.entry && !terms.books!.all.includes(line.role))
        no(
          'openItemPost.lineRoleInvalid',
          'kind',
          'A line says no kind it may use.',
        );
    if (begun && total.n > 0n) {
      let bare = entryLines(terms, read, currency, lineOfBooks, taxed, total);
      if (terms.takesBack) bare = onItsAccounts(back!, lineOfBooks, bare);
      entry = worth(terms, read, chosen, held, {
        ...{ day: day!, currency, lines: bare, taxed, digits },
      });
    }
  }
  const amount = (one: Exact) => written(one, scale);
  const made = await completeAct(
    PAPER_ISSUE,
    chosen,
    {
      ...(terms.lines ? { lines: 'some' } : { amount: box(boxes.amount) }),
      ...(chosen.dated === 'yes' || chosen.tax === 'byCode' || terms.due
        ? { day }
        : {}),
      ...(terms.due ? { typedDue: typed } : {}),
      ...(terms.takesBack ? { takenBack: back!.paper.recordId } : {}),
      ...(chosen.money === 'yes' ? { cashAccount: read.cashAccount } : {}),
    },
    {
      theNextOfItsSeries: () => nextNumber(terms.series, read.numbers),
      whatItSays: () => amount(subtotal),
      theTaxes: () => amount(exact(taxed!.total)),
      withItsTax: () => amount(total),
      nothing: () => amount(NOTHING),
      openOrSettled: () =>
        total.n === 0n ? terms.stages.settled : terms.stages.open,
      theDayItIsDue: () => due,
      theCalendar: () => books.today,
      whatIsSetUp: () => 'it is there',
    },
    // What stands on pages of its own was asked above, where it was used.
    [STANDS],
  );
  return {
    entityId: terms.entityId,
    recordId: paper.recordId,
    values: Object.fromEntries(
      (
        [
          'number',
          'subtotal',
          'tax',
          'total',
          'applied',
          'balance',
          'due',
        ] as const
      )
        .filter(
          (key) =>
            made[key] !== undefined && !(key === 'due' && typed !== undefined),
        )
        .map((key) => [boxes[key]!, made[key]]),
    ),
    stage: String(made.stage),
    number: String(made.number),
    taxed: taxed ?? null,
    entry: entry ?? null,
    notBooked: !own
      ? 'undeclared'
      : !begun
        ? 'booksNotStarted'
        : entry
          ? null
          : 'zeroTotal',
    accounts:
      entry && terms.lines?.account !== undefined
        ? lineOfBooks.flatMap(({ id, account }) =>
            account === undefined ? [] : [{ line: id, accountId: account }],
          )
        : [],
  };
}
/** Set-ups that were met: no page of this act gives them. */
const STANDS = {
  id: 'stands',
  label: 'what is set up',
  fills: ['account', 'currencySetUp', 'rate'].map((value) => ({
    ...{ value, with: 'whatIsSetUp', from: [], mayFail: false },
  })),
};

/** Each line of a credit on the kind, and the account, of the line it takes
 * back; a thing of the register of assets is never lowered this way. */
function asItWasBooked(
  terms: PaperTerms,
  back: ReadTakenBack,
  lines: readonly (ReadRecord & { readonly amount: Exact })[],
): readonly LineOfBooks[] {
  const { of, line: link } = terms.takesBack!;
  const all = new Map(back.lines.map((one) => [one.recordId, one]));
  const kindOfAccount = new Map(
    (back.entry?.lines ?? []).map((one) => [one.accountId, one.role]),
  );
  return lines.map((line) => {
    const id = String(line.values[link]);
    const its = all.get(id);
    const account = back.accounts.get(id);
    const said =
      of.lines!.kind === undefined
        ? of.books!.first
        : its?.values[of.lines!.kind];
    const role = !its
      ? terms.books!.first
      : isNothing(said)
        ? kindOfAccount.get(account!)!
        : String(said);
    if (role === kindOf('fixed_asset'))
      no('openItemPost.creditAssetLine', 'line', 'It was booked as an asset.');
    return { id: line.recordId, role, account, amount: line.amount };
  });
}
/** Each line of a credit on the account that the entry of its paper has for it
 * (`creditInvoiceAccounts`), whatever is chosen for that kind today. */
function onItsAccounts(
  back: ReadTakenBack,
  from: readonly LineOfBooks[],
  lines: readonly Omit<EntryLine, 'home'>[],
): readonly Omit<EntryLine, 'home'>[] {
  if (!back.entry)
    return no(
      ...(['openItemPost.creditInvoiceNotPosted', 'takenBack'] as const),
      'It was issued before the books began.',
    );
  const { lines: its } = back.entry;
  return lines.map((line) => {
    const says = from.some(
      ({ role, account }) => role === line.role && account !== undefined,
    );
    const found = new Set(
      its
        .filter(
          (one) =>
            one.role === line.role &&
            one.of === line.of &&
            one.side !== line.side &&
            (!says || one.accountId === line.accountId),
        )
        .map(({ accountId }) => accountId),
    );
    if (found.size !== 1)
      no(
        'openItemPost.creditInvoiceAccounts',
        'account',
        'Its entry has no one account.',
      );
    return { ...line, accountId: [...found][0]! };
  });
}
const isOwed = (role: string) =>
  role === kindOf('payable') || role === kindOf('receivable');

/** The entry, and in another currency what it is worth in that of the books: at
 * the rate of its day, or for a credit what its paper lets go of. */
function worth(
  terms: PaperTerms,
  { books, takenBack: back }: ReadForIssue,
  chosen: ChosenBehaviors,
  held: Held,
  {
    day,
    currency,
    lines,
    taxed,
    digits,
  }: {
    readonly day: string;
    readonly currency: string;
    readonly lines: readonly Omit<EntryLine, 'home'>[];
    readonly taxed: TaxedPaper | undefined;
    readonly digits: number;
  },
): Entry {
  const accountOf = (id: string) =>
    books.accounts.find((one) => one.id === id)!;
  const takes = () => {
    for (const { accountId } of lines)
      if (!fits(accountOf(accountId), books.home, currency))
        no(
          'ledger.accountCurrency',
          'account',
          'An account takes another money.',
        );
  };
  const plain = { reason: 'openItem.issue', day, currency };
  if (chosen.currency !== ANOTHER) {
    takes();
    return {
      ...{ ...plain, rate: null, rateDay: null, from: null },
      lines: lines.map((line) => ({ ...line, home: null })),
    };
  }
  // A tax of nothing is one that the company owes itself: it counts too.
  const anyTax = (taxed?.taxes ?? []).some(
    ({ amount }) => exact(amount).n > 0n,
  );
  if (chosen.tax !== 'none') ask(PAPER_ISSUE, held, 'tax', anyTax ? '1' : '0');
  const into = books.digits(books.home!)!;
  const whole = lines
    .filter(({ side }) => side === 'D')
    .reduce((total, { amount }) => total + BigInt(amount), 0n);
  const its = terms.takesBack ? back!.entry! : undefined;
  let rate: { readonly rate: string; readonly day: string };
  let home: bigint;
  if (its) {
    rate = { rate: its.rate!, day: its.rateDay! };
    const owed = BigInt(lines.find(({ role }) => isOwed(role))!.amount);
    const open = BigInt(back!.open!.amount);
    const part = owed < open ? owed : open;
    home =
      (part > 0n ? letGo(BigInt(back!.open!.home), part, open) : 0n) +
      turned(whole - part, exact(its.rate), digits, into);
  } else {
    ask(
      ...([PAPER_ISSUE, held, 'currencySetUp'] as const),
      books.others?.currencies.includes(currency) ? currency : undefined,
    );
    rate = rateOn(books, currency, day);
    home = turned(whole, exact(rate.rate), digits, into);
  }
  for (const { role } of lines)
    if (KEPT.includes(role))
      no(
        'ledger.currencyKept',
        'currency',
        `${role} keeps the money of the books.`,
      );
  takes();
  if (home === 0n)
    no('ledger.homeAmountZero', 'amount', 'It is worth nothing in the books.');
  return {
    ...plain,
    ...{ rate: rate.rate, rateDay: rate.day, from: its ? 'credited' : 'rate' },
    lines: inHomeMoney(lines, home),
  };
}
