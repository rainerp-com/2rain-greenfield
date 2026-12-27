import type {
  CompaniesTogether,
  CompaniesTogetherAnswer,
  CompaniesTogetherGateway,
  TogetherAmounts,
  TogetherOwed,
  TogetherStep,
} from '../../../packages/postgres-provider/src/companies-together.js';
import { groupedAmount } from './open-accounts.js';

export type {
  CompaniesTogether,
  CompaniesTogetherAnswer,
  CompaniesTogetherGateway,
  TogetherAmounts,
};

/**
 * INTERCO-REPORT-1: the address and the words of the page "All companies
 * together". The markup is in the component registry (`companiesTogetherBody`).
 */
export const TOGETHER_PARAMETER = 'companiesTogether';
export const TOGETHER_TITLE = 'All companies together';

/** A company this person may choose. */
export interface TogetherCompany {
  readonly recordId: string;
  readonly label: string;
}
export interface TogetherAsk {
  readonly companies: readonly string[];
  readonly from: string;
  readonly through: string;
}

/** Null for an address that this page never writes. */
export function readTogetherAsk(url: URL): TogetherAsk | null {
  const one = (name: string) => {
    const all = url.searchParams.getAll(name);
    return all.length > 1 ? null : (all[0] ?? '');
  };
  const [from, through] = [one('from'), one('through')];
  if (from === null || through === null) return null;
  return {
    companies: [
      ...new Set(url.searchParams.getAll('company').filter((id) => id !== '')),
    ],
    from,
    through,
  };
}

export function togetherHref(ask: Partial<TogetherAsk> = {}): string {
  const query = new URLSearchParams({ [TOGETHER_PARAMETER]: '' });
  for (const company of ask.companies ?? []) query.append('company', company);
  for (const name of ['from', 'through'] as const)
    if (ask[name]) query.set(name, ask[name]);
  return '/?' + query.toString();
}

const listed = (names: readonly string[]) => names.join(', ');

/** Why no figure is shown, and what to do. `nameOf`: companies one may read. */
export function togetherRefusal(
  answer: Exclude<CompaniesTogetherAnswer, CompaniesTogether>,
  nameOf: (company: string) => string,
): string {
  switch (answer.kind) {
    case 'unavailable':
      return 'This page is not available to you for these companies. It is for people who may read the ledger reports of every company they choose.';
    case 'fewer':
      return 'Choose two companies or more.';
    case 'tooMany':
      return `Choose ${String(answer.most)} companies at most.`;
    case 'badDate':
      return 'Choose the first and the last day, each as a full date, for example 2026-12-31.';
    case 'wrongDays':
      return 'Choose a first day that is not after the last day.';
    case 'booksNotStarted':
      return `No figure is shown: the books of ${listed(answer.companies.map(nameOf))} have not started. Set the day they start, or choose without them.`;
    case 'currencies':
      return `No figure is shown: these companies keep books in different currencies, and nothing is converted here. ${answer.companies
        .filter(({ currencies }) => currencies.length)
        .map(
          ({ company, currencies }) =>
            `${nameOf(company)}: ${listed(currencies)}.`,
        )
        .join(' ')} Choose companies of one currency.`;
    case 'narrow':
      return `There is too much in this period to add up at once${answer.companies.length ? ` (${listed(answer.companies.map(nameOf))})` : ''}, so no figure is shown. Choose a shorter period or fewer companies.`;
    case 'failed':
      return 'The figures could not be worked out just now, so none is shown. Try again; if it keeps happening, ask for help.';
  }
}

/** What one says the other owes it, in the words of both. */
export function owedSentence(
  row: TogetherOwed,
  currency: string,
  nameOf: (company: string) => string,
): string {
  const [owed, owing] = [nameOf(row.owed), nameOf(row.owing)];
  const says = `${owed} says ${owing} owes it ${groupedAmount(row.saysOwed)}; ${owing} says ${groupedAmount(row.saysOwing)}`;
  if (row.difference === null) return `${says}: both agree.`;
  const without = [
    ...(row.accounts[0] ? [] : [`${owed} has set no account for it.`]),
    ...(row.accounts[1] ? [] : [`${owing} has set no account for it.`]),
  ];
  return [
    `${says}: ${groupedAmount(row.difference)} ${currency} does not match.`,
    ...without,
  ].join(' ');
}

/** The line of the balance sheet for one difference, with its direction. */
export const unmatchedName = (
  row: TogetherOwed,
  nameOf: (company: string) => string,
) => `Does not match: what ${nameOf(row.owing)} owes ${nameOf(row.owed)}`;

export function stepSentence(
  step: TogetherStep,
  nameOf: (company: string) => string,
): string {
  const of = ({ company, code, label }: TogetherStep['income']) =>
    `${code} ${label} of ${nameOf(company)}`;
  const amount = step.income.amount.replace(/^-/u, '');
  return `${step.day}: ${groupedAmount(amount)}, income ${of(step.income)} and cost ${of(step.cost)}${step.undone ? '. The step was undone on this day, so this is put back' : ''}.`;
}

export const TOGETHER_NOTES = {
  papers:
    'Only steps made with "Post intercompany step" are known here. An invoice in one company and a bill in the other, entered as two ordinary papers, are not: they count in both, and stand twice in "Together".',
  steps: 'Taken out: income of one company that is a cost of the other',
  noSteps:
    'No step between these companies in this period is an income of one and a cost of the other, so nothing is taken out of income and costs.',
  chosen: 'Only companies whose books you may read can be chosen.',
  owed: 'What the companies owe each other on the accounts they set for each other',
  noOwed:
    'Nothing stands on the accounts these companies set for each other. Unpaid invoices and bills between them are not seen here: they still stand in what customers owe and in what is owed to suppliers.',
} as const;
/** Through which day each company's books are closed. */
export const closedSentence = (
  closed: CompaniesTogether['closedThrough'],
  companies: CompaniesTogether['companies'],
  nameOf: (company: string) => string,
) =>
  `Books closed through: ${companies
    .map((company, n) => `${nameOf(company)} ${closed[n] ?? 'not closed'}`)
    .join('; ')}.`;
export const unsetSentence = (one: string, other: string) =>
  `${one} and ${other} have set no accounts for what they owe each other, so nothing between them is taken out of the balance sheet.`;
