import {
  DEFAULT_AGEING_DAYS,
  parseAgeingDays,
  type AgeingRow,
  type LedgerAgreement,
  type OpenAccountsAnswer,
  type OpenItemStatement,
} from '../../../packages/canonical-model/src/open-item-history.js';
import { escapeHtml as h } from './html.js';

/**
 * AGEING-STATEMENTS-1: who owes what, and since when, and one account's
 * statement. The sentences live here: they state amounts and days, which
 * ADR-0048's fixed catalog cannot carry.
 */
export const OPEN_ACCOUNTS_PARAMETER = 'openAccounts';
export type OpenAccountsDirection = 'receivable' | 'payable';
type Accounts = Extract<OpenAccountsAnswer, { kind: 'accounts' }>;

export interface OpenAccountsPageGateway {
  read(
    view: never,
    request: {
      readonly direction: OpenAccountsDirection;
      readonly company: string;
      readonly day?: string | undefined;
      readonly ends?: readonly number[] | undefined;
      readonly partyId?: string | undefined;
      readonly since?: string | undefined;
    },
  ): Promise<OpenAccountsAnswer>;
}

export const OPEN_ACCOUNTS_WORDS = {
  receivable: {
    title: 'Who owes us',
    party: 'Customer',
    charges: 'Invoices',
    credits: 'Unused payments and credits',
    net: 'Owes us',
    account: 'receivable account',
  },
  payable: {
    title: 'What we owe',
    party: 'Supplier',
    charges: 'Bills',
    credits: 'Unused payments and credits',
    net: 'We owe',
    account: 'payable account',
  },
} as const;

export interface OpenAccountsAsk {
  readonly direction: OpenAccountsDirection;
  readonly company: string | null;
  readonly day: string | null;
  readonly ends: string | null;
  readonly party: string | null;
  readonly since: string | null;
  readonly print: boolean;
}

/** The page's own address; each value may be given once. */
export function readOpenAccountsAsk(url: URL): OpenAccountsAsk | null {
  const names = [
    OPEN_ACCOUNTS_PARAMETER,
    'company',
    'day',
    'ends',
    'party',
    'since',
    'print',
  ];
  if (names.some((name) => url.searchParams.getAll(name).length > 1))
    return null;
  const one = (name: string) => url.searchParams.get(name)?.trim() || null;
  const direction = one(OPEN_ACCOUNTS_PARAMETER);
  if (direction !== 'receivable' && direction !== 'payable') return null;
  return {
    direction,
    company: one('company'),
    day: one('day'),
    ends: one('ends'),
    party: one('party'),
    since: one('since'),
    print: one('print') === 'yes',
  };
}

export function openAccountsHref(
  ask: Partial<OpenAccountsAsk> & { direction: OpenAccountsDirection },
): string {
  const query = new URLSearchParams({
    [OPEN_ACCOUNTS_PARAMETER]: ask.direction,
  });
  for (const name of ['company', 'day', 'ends', 'party', 'since'] as const)
    if (ask[name]) query.set(name, ask[name]);
  if (ask.print) query.set('print', 'yes');
  return '/?' + query.toString();
}

/** 1234567.50 as 1,234,567.50; the digits are never rounded. */
export function groupedAmount(value: string): string {
  const [, sign, whole, rest] = /^(-?)(\d+)(\.\d+)?$/u.exec(value)!;
  return sign! + whole!.replace(/\B(?=(\d{3})+$)/gu, ',') + (rest ?? '');
}
const zero = (value: string) => !/[1-9]/u.test(value);
const currencyName = (currency: string | null) => currency ?? 'No currency';

const REFUSALS: Record<
  Exclude<OpenAccountsAnswer['kind'], 'accounts'>,
  string
> = {
  undeclared:
    'No record type counts here yet. Give an invoice, bill, payment or credit its amounts-owed role in Customize.',
  unavailable:
    'This page is not available to you for this company. It needs your access to every list it adds up: the documents, the payments and credits, and the customers or suppliers.',
  narrow:
    'There are too many documents to add up at once. Open one customer or supplier instead.',
  futureDay: 'Choose today or an earlier day.',
  wrongDays: 'Choose a first day that is not after the last day.',
  unproven:
    'The stored documents do not add up with their own history, so no total is shown. Ask for help before relying on these balances.',
};

export function openAccountsForm(
  ask: OpenAccountsAsk,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  answer: OpenAccountsAnswer | null,
): string {
  const day = answer?.kind === 'accounts' ? answer.day : (ask.day ?? '');
  const since =
    answer?.kind === 'accounts' && answer.statement
      ? answer.statement.since
      : (ask.since ?? '');
  const known = companies.some((c) => c.recordId === ask.company);
  return `<form method="get" action="/" class="open-accounts-form">
    <input type="hidden" name="${OPEN_ACCOUNTS_PARAMETER}" value="${ask.direction}">
    ${ask.party ? `<input type="hidden" name="party" value="${h(ask.party)}">` : ''}
    ${
      companies.length
        ? `<label>Company <select name="company" required>${known ? '' : '<option value="">Choose a company</option>'}${companies
            .map(
              (c) =>
                `<option value="${h(c.recordId)}"${c.recordId === ask.company ? ' selected' : ''}>${h(c.label)}</option>`,
            )
            .join('')}</select></label>`
        : `<input type="hidden" name="company" value="${h(ask.company ?? '')}">`
    }
    ${ask.party ? `<label>From <input type="date" name="since" value="${h(since)}"></label>` : ''}
    <label>${ask.party ? 'Through' : 'At the end of'} <input type="date" name="day" value="${h(day)}"></label>
    <label>Late by, in days <input name="ends" inputmode="numeric" value="${h(ask.ends ?? DEFAULT_AGEING_DAYS.join(', '))}" aria-describedby="open-accounts-ends"></label>
    <button type="submit">Show</button>
    <small id="open-accounts-ends" class="form-hint">Where each group ends, for example 30, 60, 90.</small>
  </form>`;
}

/** Every party of the page, or the one line of a statement's own account. */
function ageingTable(
  answer: Accounts,
  ask: OpenAccountsAsk,
  whole: boolean,
): string {
  const words = OPEN_ACCOUNTS_WORDS[answer.direction];
  const heads = [
    ...answer.bands.map((band) => band.label),
    'No due date',
    words.charges,
    words.credits,
    whole ? words.net : 'Balance',
  ];
  const cells = (row: Omit<AgeingRow, 'partyId' | 'partyTitle'>) =>
    [...row.bands, row.charges, row.credits, row.net]
      .map(
        (value) => `<td class="print-amount">${h(groupedAmount(value))}</td>`,
      )
      .join('');
  const party = (row: AgeingRow) =>
    `<a href="${h(openAccountsHref({ ...ask, day: answer.day, party: row.partyId, print: false }))}">${h(row.partyTitle)}</a>`;
  return answer.ageing
    .map(({ currency, rows, total }) => {
      const code = h(currencyName(currency));
      const head = heads
        .map((name) => `<th scope="col" class="print-amount">${h(name)}</th>`)
        .join('');
      const table = whole
        ? `<thead><tr><th scope="col">${words.party}</th>${head}</tr></thead><tbody>${rows
            .map(
              (row) =>
                `<tr><th scope="row">${party(row)}</th>${cells(row)}</tr>`,
            )
            .join(
              '',
            )}</tbody><tfoot><tr><th scope="row">Total ${code}</th>${cells(total)}</tr></tfoot>`
        : `<thead><tr>${head}</tr></thead><tbody><tr>${cells(total)}</tr></tbody>`;
      return `<section class="print-section" data-currency="${h(currency ?? '')}"><h2>${whole ? code : `Still open on ${h(answer.day)} · ${code}`}</h2><div class="print-table"><table>${table}</table></div></section>`;
    })
    .join('');
}

/** The page says the ledger agrees, by how much it does not, or why neither. */
function ledgerSection(answer: Accounts): string {
  const { ledger, direction } = answer;
  const words = OPEN_ACCOUNTS_WORDS[direction];
  if (!ledger) return '';
  const agreed = (row: LedgerAgreement) => {
    const code = h(currencyName(row.currency));
    if (row.difference === null)
      return `<li data-ledger="differs"><strong>${code}: ${h(groupedAmount(row.listed))} cannot be compared.</strong> These documents have no currency, so the ledger does not hold them.</li>`;
    return zero(row.difference)
      ? `<li data-ledger="agrees">${code}: this total equals the ledger’s ${words.account}, ${h(groupedAmount(row.ledger!))}.</li>`
      : `<li data-ledger="differs" role="alert"><strong>${code}: this total does not equal the ledger.</strong> Here ${h(groupedAmount(row.listed))}, the ledger’s ${words.account} ${h(groupedAmount(row.ledger!))}, a difference of ${h(groupedAmount(row.difference))}.</li>`;
  };
  let body: string;
  if (ledger.kind === 'compared')
    body = ledger.rows.length
      ? `<ul>${ledger.rows.map(agreed).join('')}</ul>`
      : `<p data-ledger="agrees">Nothing is open here, and the ledger’s ${words.account} is zero.</p>`;
  else
    body =
      ledger.kind === 'notReadable'
        ? '<p data-ledger="notReadable">Not compared with the ledger: you do not have access to the posted books of this company.</p>'
        : '<p data-ledger="notStarted">Not compared with the ledger: this company has not started its books.</p>';
  const unposted =
    ledger.kind === 'compared' && answer.unposted.length
      ? `<p>These documents never post to the ledger, so they cause a difference: ${h(answer.unposted.join(', '))}.</p>`
      : '';
  return `<section class="print-section" aria-label="Compared with the ledger"><h2>Compared with the ledger</h2>${body}${unposted}</section>`;
}

function statementTable(
  account: OpenItemStatement,
  since: string,
  day: string,
  link: (entityId: string, recordId: string) => string | null,
): string {
  const money = (value: string | null) =>
    `<td class="print-amount">${value === null ? '' : h(groupedAmount(value))}</td>`;
  return `<section class="print-section" data-statement-currency="${h(account.currency ?? '')}"><h2>${h(currencyName(account.currency))}</h2><div class="print-table"><table><thead><tr><th scope="col">Date</th><th scope="col">Document</th><th scope="col">Due</th><th scope="col" class="print-amount">Charges</th><th scope="col" class="print-amount">Payments and credits</th><th scope="col" class="print-amount">Balance</th></tr></thead><tbody>
    <tr><td>${h(since)}</td><th scope="row">Opening balance</th><td></td><td></td><td></td>${money(account.opening)}</tr>${account.lines
      .map((line) => {
        const href = link(line.entityId, line.recordId);
        const name = h(line.label + ' ' + line.number);
        return `<tr><td>${h(line.day)}</td><th scope="row">${href ? `<a href="${h(href)}">${name}</a>` : name}${line.kind === 'withdrawn' ? ' withdrawn' : ''}</th><td>${h(line.dueDate ?? '')}</td>${money(line.charge)}${money(line.credit)}${money(line.balance)}</tr>`;
      })
      .join(
        '',
      )}</tbody><tfoot><tr><td>${h(day)}</td><th scope="row">Closing balance</th><td></td>${money(account.charges)}${money(account.credits)}${money(account.closing)}</tr></tfoot></table></div></section>`;
}

/** The body of the page, or of the printable statement. */
export function openAccountsBody(
  ask: OpenAccountsAsk,
  answer: OpenAccountsAnswer | null,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  link: (entityId: string, recordId: string) => string | null,
): { readonly title: string; readonly html: string } {
  const words = OPEN_ACCOUNTS_WORDS[ask.direction];
  const company =
    companies.find((c) => c.recordId === ask.company)?.label ?? '';
  const statement = answer?.kind === 'accounts' ? answer.statement : null;
  const title = statement
    ? `Statement: ${statement.partyTitle}`
    : ask.party
      ? 'Statement'
      : words.title;
  if (answer?.kind !== 'accounts')
    return {
      title,
      html: `<header><h1>${h(title)}</h1></header>${openAccountsForm(ask, companies, answer)}${answer ? `<p role="alert" data-open-accounts="${answer.kind}">${h(REFUSALS[answer.kind])}</p>` : '<p>Choose a company.</p>'}`,
    };
  const facts = `<p>${h(company)}${company ? ' · ' : ''}${statement ? `${h(statement.since)} to ${h(answer.day)}` : `at the end of ${h(answer.day)}`} · ${h(answer.zone)}</p>`;
  if (ask.party) {
    const accounts = statement?.accounts ?? [];
    const body = accounts.length
      ? accounts
          .map((a) => statementTable(a, statement!.since, answer.day, link))
          .join('') + ageingTable(answer, ask, false)
      : `<p>No documents up to ${h(answer.day)}.</p>`;
    if (ask.print)
      return {
        title,
        html: `<article class="print-document" data-statement><header class="print-header"><p class="eyebrow">${h(company)}</p><h1>${h(title)}</h1><p>${h(statement?.since ?? '')} to ${h(answer.day)}</p></header>${body}<footer class="print-footer"><p class="print-guidance">Use your browser's Print command to print this statement or save it as PDF.</p></footer></article>`,
      };
    return {
      title,
      html: `<header><h1>${h(title)}</h1>${facts}</header><p><a href="${h(openAccountsHref({ ...ask, party: null, since: null }))}">${h(words.title)}</a>${accounts.length ? ` · <a href="${h(openAccountsHref({ ...ask, day: answer.day, since: statement!.since, print: true }))}">Print statement</a>` : ''}</p>${openAccountsForm(ask, companies, answer)}${body}`,
    };
  }
  return {
    title,
    html: `<header><h1>${h(title)}</h1>${facts}</header>${openAccountsForm(ask, companies, answer)}${ledgerSection(answer)}${answer.ageing.length ? ageingTable(answer, ask, true) : `<p>Nothing was open at the end of ${h(answer.day)}.</p>`}`,
  };
}

/** The bands asked for; undefined for the ordinary ones, null when unusable. */
export function askedBands(
  ask: OpenAccountsAsk,
): readonly number[] | undefined | null {
  return ask.ends === null ? undefined : parseAgeingDays(ask.ends);
}
