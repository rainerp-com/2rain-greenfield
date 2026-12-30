/**
 * SAY-ENTRY-1: what the host holds an entry to that a person says in words. Only
 * the posting binding of the type is read: which lines it has, which field holds
 * the account, the side and the amount. No type, field or account is known here.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type { StepAlike } from '../../postgres-provider/src/step-engines.js';
import type { BooksAccount } from '../../postgres-provider/src/books-told.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import { isRecord } from './catalog.js';
import type { DividedStep } from './divide.js';

/** A paper whose lines a person writes side by side: account, debit, credit. */
export interface SidedPaper {
  readonly header: string;
  readonly relation: string;
  readonly currency: string;
  readonly date: string;
  readonly account: string;
  readonly side: string;
  readonly amount: string;
  /** The order of its lines, where it has one. */
  readonly number: string | undefined;
  readonly debit: string;
  readonly credit: string;
}

/** The binding of a Post by hand, or null for every other operation. */
export function sidedPaper(
  operation: RegisteredOperationDefinition,
): SidedPaper | null {
  const posting = (
    operation as {
      readonly documentPosting?: {
        readonly engine?: string;
        readonly header: { readonly entity: string };
        readonly lines: { readonly relation: string };
        readonly roles: Readonly<Record<string, string>>;
        readonly options: Readonly<Record<string, string>>;
      };
    }
  ).documentPosting;
  return posting?.engine === JOURNAL_ENGINE
    ? {
        header: posting.header.entity,
        relation: posting.lines.relation,
        currency: posting.roles.currency!,
        date: posting.roles.date!,
        account: posting.roles.account!,
        side: posting.roles.side!,
        amount: posting.roles.amount!,
        number: posting.roles.number,
        debit: posting.options.debit!,
        credit: posting.options.credit!,
      }
    : null;
}

interface Written {
  readonly step: number;
  readonly entity: string;
  readonly values?: Readonly<Record<string, ImmutableJsonValue>>;
  readonly relations?: Readonly<Record<string, ImmutableJsonValue>>;
}
const PLACES = 9;
const exact = (value: ImmutableJsonValue | undefined): bigint | null => {
  const [, whole = '', part = ''] =
    (typeof value === 'string' && /^(\d+)(?:\.(\d+))?$/u.exec(value)) || [];
  return whole && part.length <= PLACES
    ? BigInt(whole + part.padEnd(PLACES, '0'))
    : null;
};
const money = (units: bigint) => {
  const digits = units.toString().padStart(PLACES + 1, '0');
  return moneyText(`${digits.slice(0, -PLACES)}.${digits.slice(-PLACES)}`);
};

/**
 * Why a new paper with its lines does not hold together: its sides differ, or an
 * amount has more decimals than its currency. Null where it does, where it has
 * lines on one side only (it is being written), and for every other plan.
 */
export function sidesRefused(
  steps: readonly Written[],
  papers: readonly SidedPaper[],
): string | null {
  for (const paper of papers)
    for (const head of steps) {
      if (head.entity !== paper.header || !head.values) continue;
      const currency = String(head.values[paper.currency] ?? '');
      const places = Object.hasOwn(CURRENCY_MINOR_UNITS_V0, currency)
        ? CURRENCY_MINOR_UNITS_V0[
            currency as keyof typeof CURRENCY_MINOR_UNITS_V0
          ]
        : PLACES;
      let debit = 0n;
      let credit = 0n;
      for (const { step, relations, values } of steps) {
        const up = relations?.[paper.relation];
        if (!isRecord(up) || up.fromStep !== head.step) continue;
        const said = values?.[paper.amount];
        const amount = exact(said);
        if (amount === null) continue;
        if (amount % 10n ** BigInt(PLACES - places) !== 0n)
          return `step ${String(step)}: ${String(said)} has more decimals than ${currency} has. Ask the person for the amount to the cent.`;
        if (values?.[paper.side] === paper.debit) debit += amount;
        else if (values?.[paper.side] === paper.credit) credit += amount;
      }
      if (debit && credit && debit !== credit)
        return `step ${String(head.step)}: debit and credit are not the same: ${currency} ${money(debit)} against ${currency} ${money(credit)}, a difference of ${money(debit > credit ? debit - credit : credit - debit)}. Ask the person which amount is right, or where the difference goes.`;
    }
  return null;
}

const plain = (text: string) =>
  text.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
/** How far two words are apart, up to a third of the longer one. */
function near(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (const [i, one] of [...a].entries()) {
    const next = [i + 1];
    for (const [j, other] of [...b].entries())
      next.push(
        Math.min(
          next[j]! + 1,
          row[j + 1]! + 1,
          row[j]! + (one === other ? 0 : 1),
        ),
      );
    row = next;
  }
  return row.at(-1)! / Math.max(a.length, b.length, 1);
}
/** An account that is not there, with those the person may have meant. */
export function accountRefused(
  said: string,
  accounts: readonly BooksAccount[],
): string | null {
  if (accounts.some(({ code }) => code === said)) return null;
  const words = plain(said);
  const close = accounts
    .map((account) => ({
      account,
      far: Math.min(
        near(words, plain(account.code)),
        plain(account.label).includes(words)
          ? 0
          : near(words, plain(account.label)),
      ),
    }))
    .filter(({ far }) => far < 0.5)
    .sort((a, b) => a.far - b.far || (a.account.code < b.account.code ? -1 : 1))
    .slice(0, 5)
    .map(({ account: { code, label } }) => JSON.stringify(`${code} ${label}`));
  return `there is no account ${JSON.stringify(said)} in this company. ${
    close.length
      ? `Nearest are ${close.join(', ')}. Use the number of the right one if the person's words say which; else ask them.`
      : 'Ask the person which account it is, or to add it on the company page first.'
  }`;
}

/** Whether a word stands in a text by itself. */
const stands = (word: string, text: string) =>
  word.startsWith('=')
    ? text === word.slice(1)
    : new RegExp(
        `(?<![\\p{L}\\p{N}.,])${word.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)}(?![\\p{L}\\p{N}]|[.,]\\d)`,
        'u',
      ).test(text);
/** The amounts a text says, as exact decimals without idle zeros. */
export function amountsSaid(text: string): ReadonlySet<string> {
  return new Set(
    [
      ...text.matchAll(/\d{1,3}(?:[, \u00a0]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/gu),
    ].map(([said]) => bare(said.replace(/[, \u00a0]/gu, ''))),
  );
}
const bare = (amount: string) => {
  const [whole = '', part = ''] = amount.split('.');
  const kept = part.replace(/0+$/u, '');
  return `${whole.replace(/^0+(?=\d)/u, '')}${kept ? `.${kept}` : ''}`;
};

/** Exact decimals together, as bare text; null where one is none. */
export function totalOf(amounts: readonly unknown[]): string | null {
  let sum = 0n;
  for (const amount of amounts) {
    const one = exact(amount as ImmutableJsonValue);
    if (one === null) return null;
    sum += one;
  }
  const digits = sum.toString().padStart(PLACES + 1, '0');
  return bare(`${digits.slice(0, -PLACES)}.${digits.slice(-PLACES)}`);
}

/** Words for parts that are equal, and for how many parts they are said. */
const EQUAL: readonly (readonly [RegExp, number | null])[] = [
  [/\b(?:equal|equally|evenly|fifty-fifty)\b/u, null],
  [/\b(?:half|halves)\b/u, 2],
  [/\b(?:thirds|(?:a|one) third)\b/u, 3],
  [/\b(?:quarters|(?:a|one) quarter)\b/u, 4],
];
/** Whether the person said how the whole is shared: each share but one, which is
 * then what is left, or that the parts are equal. */
function sharesSaid(
  { shares = [], count }: DividedStep,
  words: string,
  given: (amount: string) => boolean,
): boolean {
  if (count < 2) return true;
  const each = new Set(shares);
  if (
    each.size < 2 &&
    (EQUAL.some(([word, of]) => (of ?? count) === count && word.test(words)) ||
      (100 % count === 0 && given(String(100 / count))))
  )
    return true;
  return (
    shares.length > 0 && shares.filter((one) => !given(bare(one))).length < 2
  );
}

const NUMBERS =
  'one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** Whether the person said over how many months: as a number, in years, or from
 * one month to another. */
function monthsSaid(
  count: number,
  words: string,
  given: (amount: string) => boolean,
): boolean {
  const number = (of: number, unit: string) =>
    (given(String(of)) && (!unit || new RegExp(unit, 'u').test(words))) ||
    (NUMBERS[of - 1] !== undefined &&
      new RegExp(String.raw`\b${NUMBERS[of - 1]!}\b.*${unit}`, 'u').test(
        words,
      ));
  const named = [
    ...words.matchAll(new RegExp(String.raw`\b${MONTH}`, 'gu')),
  ].map(([name]) =>
    MONTHS.findIndex((one) => one.startsWith(name.slice(0, 3))),
  );
  return (
    count < 2 ||
    number(count, '') ||
    (count % 12 === 0 && number(count / 12, String.raw`\byears?\b`)) ||
    (count === 12 &&
      /\b(?:a|the|whole|full|per) year\b|\bannual/u.test(words)) ||
    (count === 6 && /\bhalf(?: a|-| )+year\b/u.test(words)) ||
    (count === 3 && /\bquarter\b/u.test(words)) ||
    named.some((first, at) =>
      named.slice(at + 1).some((last) => (count - 1 - last + first) % 12 === 0),
    )
  );
}

/** What of a line nobody said and no record or division gave. */
export interface OwnChoice {
  readonly amount?: true;
  /** The whole that the program divided came from nowhere. */
  readonly whole?: true;
  /** Nobody said how it is shared. */
  readonly shares?: true;
  /** Nobody said over how many months. */
  readonly months?: true;
  readonly account?: true;
}
/**
 * The lines of papers by hand whose amount or account the assistant came to by
 * itself. A division proves only what it worked out: its whole and its shares come
 * from somewhere, or its lines are marked. An amount that is all that is missing to
 * make the sides equal is worked out by the check of the sides, not by the
 * assistant, as long as nothing else on the paper is marked.
 */
export function ownChoices(
  steps: readonly Written[],
  papers: readonly SidedPaper[],
  known: {
    /** What the person said in this chat. */
    readonly words: string;
    /** Values of the records this plan rests on, as text. */
    readonly values: ReadonlySet<string>;
    /** What a division gave each step. */
    readonly divided: ReadonlyMap<number, DividedStep>;
    readonly accounts: readonly Pick<BooksAccount, 'code' | 'label'>[];
    /** What somebody else wrote, as "step field": it is never marked. */
    readonly theirs?: ReadonlySet<string>;
  },
): ReadonlyMap<number, OwnChoice> {
  const said = amountsSaid(known.words);
  const words = plain(known.words);
  const recorded = new Set([...known.values].map(plain));
  const amounts = new Set(
    [...known.values].filter((one) => /^\d+(?:\.\d+)?$/u.test(one)).map(bare),
  );
  const given = (amount: string) =>
    said.has(bare(amount)) || amounts.has(bare(amount));
  const found = new Map<number, OwnChoice>();
  for (const paper of papers) {
    /** By paper: the lines whose amount came from nowhere. */
    const open = new Map<unknown, number[]>();
    /** The papers with a line that is marked for what was divided. */
    const doubted = new Set<unknown>();
    for (const { step, values, relations } of steps) {
      const theirs = (field: string) =>
        known.theirs?.has(`${String(step)} ${field}`);
      const account = values?.[paper.account];
      if (typeof account === 'string' && !theirs(paper.account)) {
        const label = known.accounts.find(
          ({ code }) => code === account,
        )?.label;
        if (
          !stands(plain(account), words) &&
          !(label && stands(plain(label), words)) &&
          !recorded.has(plain(account))
        )
          found.set(step, { account: true });
      }
      const amount = values?.[paper.amount];
      if (typeof amount !== 'string' || theirs(paper.amount)) continue;
      const up = relations?.[paper.relation];
      const of = isRecord(up) ? up.fromStep : up;
      const divided = known.divided.get(step);
      if (divided && !divided.stated && bare(divided.amount) === bare(amount)) {
        const own: OwnChoice = {
          ...(!given(divided.whole) && { whole: true }),
          ...(divided.shares &&
            !sharesSaid(divided, words, given) && { shares: true }),
          ...(divided.months &&
            !monthsSaid(divided.count, words, given) && { months: true }),
        };
        if (own.whole ?? own.shares ?? own.months) {
          found.set(step, { ...found.get(step), ...own });
          doubted.add(of);
        }
        continue;
      }
      if (given(amount)) continue;
      open.set(of, [...(open.get(of) ?? []), step]);
    }
    for (const [of, lines] of open) {
      const whole = steps.some(
        ({ step, entity, values }) =>
          step === of && entity === paper.header && values,
      );
      // One alone, on a paper whose sides were found equal, is forced.
      if (
        whole &&
        lines.length === 1 &&
        !doubted.has(of) &&
        bothSides(steps, paper, of)
      )
        continue;
      for (const step of lines)
        found.set(step, { ...found.get(step), amount: true });
    }
  }
  return found;
}
const bothSides = (
  steps: readonly Written[],
  paper: SidedPaper,
  of: unknown,
) => {
  const sides = new Set(
    steps.flatMap(({ relations, values }) => {
      const up = relations?.[paper.relation];
      return isRecord(up) && up.fromStep === of ? [values?.[paper.side]] : [];
    }),
  );
  return sides.has(paper.debit) && sides.has(paper.credit);
};
export const choiceWords = ({
  amount,
  whole,
  shares,
  months,
  account,
}: OwnChoice): string =>
  [
    ...(amount
      ? ['The amount was worked out by the assistant, not by the program']
      : []),
    ...(whole
      ? ['the whole that was divided came from the assistant: nobody named it']
      : []),
    ...(shares ? ['the shares were chosen by the assistant'] : []),
    ...(months ? ['the number of months was chosen by the assistant'] : []),
    ...(account
      ? ['the account was picked by the assistant: nobody named it']
      : []),
  ]
    .join('; ')
    .replace(/^./u, (first) => first.toUpperCase());

/**
 * The rows that a paper books with a note beside each line. Where the ledger shows
 * other rows than the paper has lines, the notes are said in a sentence.
 */
export function withNotes(
  columns: readonly string[],
  rows: readonly (readonly string[])[],
  lines: readonly { readonly name: string; readonly note: string }[],
): {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly says: string | null;
} {
  const noted = lines.filter(({ note }) => note);
  if (!noted.length) return { columns, rows, says: null };
  return lines.length === rows.length
    ? {
        columns: [...columns, 'Note'],
        rows: rows.map((row, at) => [...row, lines[at]!.note]),
        says: null,
      }
    : {
        columns,
        rows,
        says: `Of its lines: ${noted.map(({ name, note }) => `${name}: ${note}`).join('. ')}`,
      };
}

/** A line type whose lines book their months by themselves once a day and a
 * number of months stand on them, by the binding of its Issue. */
export interface MonthsOnLine {
  readonly header: string;
  readonly line: string;
  readonly relation: string;
  readonly start: string;
  readonly amount: string;
  readonly state: string;
  readonly draft: string;
}
export function monthsOnLine(
  operation: RegisteredOperationDefinition,
): MonthsOnLine | null {
  const bound = 'openItem' in operation ? operation.openItem : undefined;
  const issue = bound && 'issue' in bound ? bound.issue : bound;
  if (!isOpenItemIssue(issue)) return null;
  const { entityId, lines, posting, stateFieldId, states } = issue.item;
  const recognition = posting?.counterRole.recognition;
  return lines && recognition && 'startFieldId' in recognition
    ? {
        header: entityId,
        line: lines.entityId,
        relation: lines.relationId,
        start: recognition.startFieldId,
        amount: lines.amountFieldId,
        state: stateFieldId,
        draft: states.draft,
      }
    : null;
}

const WEEKDAYS =
  'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
export const dayWithWeekday = (day: string): string =>
  `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? ''}, ${day}`;

const MONTHS =
  'january february march april may june july august september october november december'.split(
    ' ',
  );
const MONTH = `(?:${MONTHS.map((one) => `${one}|${one.slice(0, 3)}`).join('|')}|sept)\\b\\.?`;
/** A day as people write it. What stands in one is no amount and no number. */
const DAY_WORDS = new RegExp(
  [
    String.raw`\b\d{4}-\d{1,2}-\d{1,2}\b`,
    String.raw`\b\d{1,2}([/.-])\d{1,2}\1\d{2,4}\b`,
    String.raw`\b\d{1,2}/\d{1,2}\b`,
    String.raw`\b\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}(?:,? \d{4}\b)?`,
    String.raw`\b${MONTH} \d{1,2}(?:st|nd|rd|th)?\b(?:,? \d{4}\b)?`,
    String.raw`\b${MONTH} \d{4}\b`,
    String.raw`\b(?:on|from|of|dated) the \d{1,2}\b(?![.,]\d)`,
  ].join('|'),
  'gu',
);
/** Whether a text names this day: by its date, its weekday, or as today or
 * yesterday. */
export function saysDay(
  text: string,
  day: string,
  today: string | undefined,
): boolean {
  const said = plain(text);
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const name = MONTHS[month - 1]!;
  const named = `(?:${name}|${name.slice(0, 3)}${month === 9 ? '|sept' : ''})\\b\\.?`;
  const nth = `0?${String(date)}(?:st|nd|rd|th)?`;
  const before =
    today &&
    new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
  return (
    [
      `${String(year)}-0?${String(month)}-0?${String(date)}`,
      `${nth}(?: of)? ${named}(?!,? (?!${String(year)})\\d{4})`,
      `${named} ${nth}(?!,? (?!${String(year)})\\d{4})`,
      `(?:0?${String(month)}/0?${String(date)}|0?${String(date)}/0?${String(month)})(?!/(?!(?:20)?${String(year % 100).padStart(2, '0')}\\b)\\d)`,
      `the ${String(date)}(?:st|nd|rd|th)`,
      `(?:on|from|dated) the ${String(date)}(?![.,]\\d)`,
      WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!.toLowerCase(),
    ].some((one) =>
      new RegExp(`(?<![\\p{L}\\p{N}/-])${one}(?![\\p{L}\\p{N}])`, 'u').test(
        said,
      ),
    ) ||
    (day === today && /\btoday\b/u.test(said)) ||
    (day === before && /\byesterday\b/u.test(said))
  );
}

/**
 * Which of several records these words can mean, by what tells one from another
 * by itself: those that have all of it that the text says. What agrees with none
 * of them together says nothing, and then it may be each. A bare number that is
 * part of a day says the day, and no amount.
 */
export function mayMean(
  text: string,
  all: readonly StepAlike[],
): readonly StepAlike[] {
  if (all.length < 2) return all;
  const said = plain(text);
  const undated = said.replaceAll(DAY_WORDS, '\u2026');
  const told = all.map(({ tells }) => new Set(tells.map(plain)));
  const words = new Set(told.flatMap((tells) => [...tells]));
  const left = [...words]
    .filter((word) => stands(word, /^\d+$/u.test(word) ? undated : said))
    .reduce(
      (found, word) => found.filter((at) => told[at]!.has(word)),
      all.map((_, at) => at),
    );
  return left.length ? left.map((at) => all[at]!) : all;
}
