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

/** What of a line nobody said and no record or division gave. */
export interface OwnChoice {
  readonly amount?: true;
  readonly account?: true;
}
/**
 * The lines of papers by hand whose amount or account the assistant came to by
 * itself. An amount that is all that is missing to make the sides equal is worked
 * out by the check of the sides, not by the assistant.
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
    readonly divided: ReadonlyMap<number, string>;
    readonly accounts: readonly Pick<BooksAccount, 'code' | 'label'>[];
  },
): ReadonlyMap<number, OwnChoice> {
  const said = amountsSaid(known.words);
  const words = plain(known.words);
  const given = new Set([...known.values].map(plain));
  const amounts = new Set(
    [...known.values].filter((one) => /^\d+(?:\.\d+)?$/u.test(one)).map(bare),
  );
  const found = new Map<number, OwnChoice>();
  for (const paper of papers) {
    /** By paper: the lines whose amount came from nowhere. */
    const open = new Map<unknown, number[]>();
    for (const { step, values, relations } of steps) {
      const account = values?.[paper.account];
      if (typeof account === 'string') {
        const label = known.accounts.find(
          ({ code }) => code === account,
        )?.label;
        if (
          !stands(plain(account), words) &&
          !(label && stands(plain(label), words)) &&
          !given.has(plain(account))
        )
          found.set(step, { account: true });
      }
      const amount = values?.[paper.amount];
      if (typeof amount !== 'string') continue;
      const divided = known.divided.get(step);
      if (
        said.has(bare(amount)) ||
        amounts.has(bare(amount)) ||
        (divided !== undefined && bare(divided) === bare(amount))
      )
        continue;
      const up = relations?.[paper.relation];
      const of = isRecord(up) ? up.fromStep : up;
      open.set(of, [...(open.get(of) ?? []), step]);
    }
    for (const [of, lines] of open) {
      const whole = steps.some(
        ({ step, entity, values }) =>
          step === of && entity === paper.header && values,
      );
      // One alone, on a paper whose sides were found equal, is forced.
      if (whole && lines.length === 1 && bothSides(steps, paper, of)) continue;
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
export const choiceWords = ({ amount, account }: OwnChoice): string =>
  [
    ...(amount
      ? ['The amount was worked out by the assistant, not by the program']
      : []),
    ...(account
      ? ['the account was picked by the assistant: nobody named it']
      : []),
  ]
    .join('; ')
    .replace(/^./u, (first) => first.toUpperCase());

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

/**
 * Which of several records these words can mean, by what tells one from another
 * by itself: those that have all of it that the text says. What agrees with none
 * of them together says nothing, and then it may be each.
 */
export function mayMean(
  text: string,
  all: readonly StepAlike[],
): readonly StepAlike[] {
  if (all.length < 2) return all;
  const said = plain(text);
  const told = all.map(({ tells }) => new Set(tells.map(plain)));
  const words = new Set(told.flatMap((tells) => [...tells]));
  const left = [...words]
    .filter((word) => stands(word, said))
    .reduce(
      (found, word) => found.filter((at) => told[at]!.has(word)),
      all.map((_, at) => at),
    );
  return left.length ? left.map((at) => all[at]!) : all;
}
