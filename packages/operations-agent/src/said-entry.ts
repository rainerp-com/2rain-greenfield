/**
 * SAY-ENTRY-1: what the host holds an entry to that a person says in words. Only
 * the posting binding of the type is read: which lines it has, which field holds
 * the account, the side and the amount. No type, field or account is known here.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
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
/** Words that a request has whatever it means. */
const EVERYDAY = new Set(
  'the one from for and that this with not all any back take turn undo reverse book entry journal account please last first day today yesterday was were has have our your its his her their about into of on to it is'.split(
    ' ',
  ),
);
/**
 * Which of several records these words can mean: those that have every word of
 * the text that some of them have and others do not. Words that agree with none
 * of them together say nothing, and then it may be each.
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
    .filter((word) => !EVERYDAY.has(word) && stands(word, said))
    .reduce(
      (found, word) => found.filter((at) => told[at]!.has(word)),
      all.map((_, at) => at),
    );
  return left.length ? left.map((at) => all[at]!) : all;
}
