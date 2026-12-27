import {
  paperDifferences,
  paperMoney,
  type OwnPaper,
} from '../../../packages/canonical-model/src/own-company-bills.js';
import type {
  OwnBillCell,
  OwnBillDraft,
  OwnBillStop,
  OwnCompanyBills,
  OwnPapersRead,
} from '../../../packages/postgres-provider/src/own-company-bills.js';
import { escapeHtml } from './html.js';

/**
 * INTERCO-BILL-1: the words and the forms of a bill between our own companies.
 * The pages are in surface-runtime.ts, the reads and the press in
 * `postgres-provider/src/own-company-bills.ts`. A page asks for these only with
 * an answer in hand that names the other company: without one it says nothing.
 */
export const OWN_COMPANIES = 'ownCompanies';
export const OWN_NAMES_STEP = 'ownNamesStep';
export const OWN_BILL_STEP = 'ownBillStep';
export const OWN_BILL_KEY = 'ownBillKey';
export const OWN_BILL_DIGEST = 'ownBillDigest';
export type OwnCompanyBillsGateway = OwnCompanyBills;

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;

const STATES: Readonly<Record<OwnPaper['state'], string>> = {
  draft: 'Draft',
  issued: 'Issued',
  void: 'Void',
  removed: 'Removed',
};

/** "Make the bill in South": a form with one button; the next page is the review. */
export const ownBillButton = (buyer: string): string =>
  `<form method="post">${hidden(OWN_BILL_STEP, 'review')}<p>This customer is your own company ${escapeHtml(buyer)}. You can make its bill from this invoice. You read it first; it is a draft, and nothing is issued or paid.</p><p><button class="secondary-action">Make the bill in ${escapeHtml(buyer)}</button></p></form>`;
export const ownBillPanelOf = (body: string): string =>
  `<section class="panel" aria-label="Between your own companies" data-own-bill><h2>Between your own companies</h2>${body}</section>`;

/** Both papers beside each other, and what does not match. */
export function ownPapersPanel(
  { papers }: OwnPapersRead,
  names: { readonly seller: string; readonly buyer: string },
  links: { readonly invoice: string | null; readonly bill: string | null },
): string {
  const row = (label: string, paper: OwnPaper, href: string | null) => {
    const name = `${label}${paper.number ? ` ${paper.number}` : ''}`;
    const money = (amount: string | null, none: string) =>
      amount === null ? none : paperMoney(paper.currency, amount);
    return `<tr><td data-label="Paper">${href && paper.state !== 'removed' ? `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>` : escapeHtml(name)}</td><td data-label="State">${STATES[paper.state]}</td><td data-label="Amount">${escapeHtml(paperMoney(paper.currency, paper.total))}</td><td data-label="Credited">${escapeHtml(money(paper.credited, 'Not shown to you'))}</td><td data-label="Still owed">${escapeHtml(money(paper.owed, '—'))}</td></tr>`;
  };
  const apart = paperDifferences(papers, names.seller, names.buyer);
  return `<table><thead><tr>${['Paper', 'State', 'Amount', 'Credited', 'Still owed'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${row(`Invoice of ${names.seller}`, papers.invoice, links.invoice)}${row(`Bill in ${names.buyer}`, papers.bill, links.bill)}</tbody></table>${
    apart.length
      ? `<div role="alert"><p><strong>These two do not match.</strong></p><ul>${apart.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul></div>`
      : `<p>${papers.invoice.state === 'void' ? 'Neither is owed any more.' : 'The two match.'}</p>`
  }`;
}

/** Why an invoice makes no bill, and the way out. */
export const ownBillStopWords = (
  why: OwnBillStop,
  buyer: string,
  most: number,
): string =>
  ({
    billStands: `This invoice has its bill in ${buyer} already. It is made once.`,
    notIssued:
      'Only an issued invoice becomes a bill. Issue it first; one that was voided makes none.',
    taxed: `This invoice was worked out for tax, or one of the two companies is registered for sales tax. How tax between your own companies is treated is for your accountant to say, so no bill is made. Enter the bill in ${buyer} by hand.`,
    otherCurrency: `This invoice is in another currency than the books of the two companies. Nothing is converted, so no bill is made. Enter the bill in ${buyer} by hand.`,
    noLines: `This invoice has no lines to copy. Enter the bill in ${buyer} by hand.`,
    tooManyLines: `This invoice has more than ${String(most)} lines, more than one press copies. Enter the bill in ${buyer} by hand.`,
    supplierMissing: `Nobody has said yet which supplier in ${buyer} stands for this company. Say it in ${buyer}, on “Our own companies” beside the list of its invoices.`,
  })[why];

export interface OwnBillWords {
  readonly invoice: string;
  readonly seller: string;
  readonly buyer: string;
  readonly billLabel: string;
  readonly supplier: string;
  /** What a link names, for this person. */
  readonly named: (cell: OwnBillCell) => string;
  readonly back: string;
}

/** What the bill will be: the engine's own, before the one yes. */
export function ownBillReview(
  draft: OwnBillDraft,
  words: OwnBillWords,
  key: string,
): string {
  const { buyer } = words;
  const { credited, owed } = draft.invoice;
  const total = paperMoney(draft.currency, draft.total);
  const some = (amount: string | null) =>
    amount !== null && !/^0(?:\.0+)?$/u.test(amount);
  const facts = [
    ['Company', buyer],
    ['Supplier', words.supplier],
    ['Reference', draft.reference],
    ['Date', draft.date ?? 'None'],
    ['Due', draft.due ?? 'None'],
    ...draft.more.map((cell) => [cell.label, words.named(cell)]),
    ['Total', total],
  ] as const;
  // A cell no line has anything in is not shown.
  const heads = (draft.lines[0]?.cells ?? []).flatMap((cell, at) =>
    draft.lines.some((line) => line.cells[at]!.value !== null)
      ? [{ label: cell.label, at }]
      : [],
  );
  const already = [
    ...(some(credited)
      ? [
          `${paperMoney(draft.currency, credited!)} of this invoice is credited already.`,
        ]
      : []),
    ...(owed !== null
      ? [`${paperMoney(draft.currency, owed)} of it is still owed.`]
      : []),
  ];
  const less =
    some(credited) ||
    (owed !== null && paperMoney(draft.currency, owed) !== total);
  return `<header class="page-header"><h1>Make the bill in ${escapeHtml(buyer)}</h1><p>From ${escapeHtml(words.invoice)} of ${escapeHtml(words.seller)}</p></header><section class="panel" data-confirmation-step="preview" aria-label="The bill"><h2>A draft “${escapeHtml(words.billLabel)}”</h2>${
    less
      ? `<p role="alert">${escapeHtml(already.join(' '))} The bill is made for the whole ${escapeHtml(total)}: enter in ${escapeHtml(buyer)} too what was credited or paid.</p>`
      : ''
  }<dl>${facts.map(([name, value]) => `<dt>${escapeHtml(name!)}</dt><dd>${escapeHtml(value!)}</dd>`).join('')}</dl><table><thead><tr><th scope="col">Line</th>${heads.map((h) => `<th scope="col">${escapeHtml(h.label)}</th>`).join('')}<th scope="col">Amount</th></tr></thead><tbody>${draft.lines
    .map(
      (line, at) =>
        `<tr><td data-label="Line">${String(at + 1)}</td>${heads.map((h) => `<td data-label="${escapeHtml(h.label)}">${escapeHtml(words.named(line.cells[h.at]!))}</td>`).join('')}<td data-label="Amount">${escapeHtml(paperMoney(draft.currency, line.amount))}</td></tr>`,
    )
    .join(
      '',
    )}</tbody></table><p>It is a draft in ${escapeHtml(buyer)}: somebody there reads it, chooses its accounts and issues it, as every bill. Nothing is posted or paid now, and no stock moves in either company.</p><p>Goods that went to ${escapeHtml(buyer)} as a move of stock between your companies are owed there already. If this invoice is for them, they would be owed twice: do not make the bill.</p><form method="post">${hidden(OWN_BILL_STEP, 'make')}${hidden(OWN_BILL_KEY, key)}${hidden(OWN_BILL_DIGEST, draft.digest)}<button class="primary-action">Yes, make this draft in ${escapeHtml(buyer)}</button></form><p><a href="${escapeHtml(words.back)}">Back to the invoice</a></p></section>`;
}

export const ownBillMade = (
  draft: OwnBillDraft,
  words: Pick<OwnBillWords, 'buyer' | 'back'>,
  bill: string | null,
): string =>
  `<header class="page-header"><h1>The draft stands in ${escapeHtml(words.buyer)}</h1></header><section class="panel" role="status"><p>A draft bill of ${escapeHtml(paperMoney(draft.currency, draft.total))}, with the reference ${escapeHtml(draft.reference)}. It is not issued: somebody in ${escapeHtml(words.buyer)} does that.</p><p>${bill ? `<a href="${escapeHtml(bill)}">Open the draft</a> · ` : ''}<a href="${escapeHtml(words.back)}">Back to the invoice</a></p></section>`;

/** Said in place of a review or a press that made nothing. */
export const ownBillRefused = (
  buyer: string,
  said: string,
  back: string,
  bill: string | null = null,
): string =>
  `<header class="page-header"><h1>Make the bill in ${escapeHtml(buyer)}</h1></header><section class="panel" role="alert" aria-label="What happened"><p>No bill was made now. ${escapeHtml(said)}</p><p>${bill ? `<a href="${escapeHtml(bill)}">Open that bill</a> · ` : ''}<a href="${escapeHtml(back)}">Back to the invoice</a></p></section>`;

/** The pairs of this company that do not match, each with its words. */
export function ownPairsPanel(
  pairs: readonly {
    readonly said: readonly string[];
    readonly invoice: { readonly name: string; readonly href: string | null };
    readonly bill: { readonly name: string; readonly href: string | null };
  }[],
  looked: number,
  more: boolean,
): string {
  const link = ({ name, href }: { name: string; href: string | null }) =>
    href
      ? `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`
      : escapeHtml(name);
  return `<section class="panel" aria-label="Papers that do not match"><h2>Papers that do not match</h2>${
    pairs.length
      ? `<ul>${pairs.map((pair) => `<li>${link(pair.invoice)}, ${link(pair.bill)}: ${pair.said.map(escapeHtml).join(' ')}</li>`).join('')}</ul>`
      : `<p>${looked ? 'Every invoice and its bill match.' : 'No bill was made between your companies yet.'}</p>`
  }${more ? `<p>Only the last ${String(looked)} were looked at.</p>` : ''}</section>`;
}

// ---- Which record is which company ---------------------------------------------

/** One name to give: our company, as what, and which kind of record. */
export interface OwnNameRow {
  readonly company: string;
  readonly companyName: string;
  readonly side: 'customer' | 'supplier';
  readonly entity: string;
  /** The label of that kind of record, where there are several. */
  readonly kind: string | null;
  /** What stands named now. */
  readonly record: string | null;
  readonly name: string;
}
export const ownNameField = (at: number) => `ownName_${String(at)}`;
export const ownRecordField = (at: number) => `ownRecord_${String(at)}`;

const rowTitle = (row: OwnNameRow, here: string) =>
  `${row.companyName} as a ${row.side} of ${here}${row.kind ? ` (${row.kind})` : ''}`;

export function ownNamesForm(
  here: string,
  rows: readonly OwnNameRow[],
  typed: readonly string[] | null,
  problems: readonly string[],
  said: string,
  back: string,
  pairs = '',
): string {
  return `<header class="page-header"><h1>Our own companies</h1><p>${escapeHtml(here)}</p></header>${said ? `<section class="panel" role="status"><p>${escapeHtml(said)}</p></section>` : ''}${
    problems.length
      ? `<section class="panel" role="alert" aria-label="What to change"><p>Nothing was changed. Change this first:</p><ul>${problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></section>`
      : ''
  }<section class="panel"><p>Say which customer and which supplier of ${escapeHtml(here)} is which of your own companies. Then an invoice to that customer can become its bill there. Type the name as it stands in your list; nothing is guessed. Leave a field empty where there is none.</p>${
    rows.length
      ? `<form method="post">${hidden(OWN_NAMES_STEP, 'read')}<div class="form-grid">${rows.map((row, at) => `<label class="field">${escapeHtml(rowTitle(row, here))} <input name="${ownNameField(at)}" value="${escapeHtml(typed?.[at] ?? row.name)}" autocomplete="off" maxlength="240"></label>`).join('')}</div><p>For bills in both directions, say it in the other company too.</p><button class="primary-action">Read it</button></form>`
      : '<p>There is no other company you may do this for.</p>'
  }<p><a href="${escapeHtml(back)}">Back to the list</a></p></section>${pairs}`;
}

export interface OwnNameChange {
  readonly at: number;
  readonly row: OwnNameRow;
  readonly record: string | null;
  readonly name: string;
}
export const ownNamesReview = (
  here: string,
  changes: readonly OwnNameChange[],
  again: string,
): string =>
  `<header class="page-header"><h1>Our own companies</h1><p>${escapeHtml(here)}</p></header><section class="panel" data-confirmation-step="preview"><ul>${changes
    .map(
      ({ row, record, name }) =>
        `<li>${escapeHtml(
          record === null
            ? `No ${row.side} of ${here} stands for ${row.companyName} any more (it was “${row.name}”).`
            : `In ${here} the ${row.side} “${name}” is your own company ${row.companyName}${row.record === null ? '' : ` (it was “${row.name}”)`}.`,
        )}</li>`,
    )
    .join(
      '',
    )}</ul><p>Nothing is posted, and no earlier paper changes.</p><form method="post">${hidden(OWN_NAMES_STEP, 'name')}${changes.map(({ at, record }) => hidden(ownRecordField(at), record ?? 'none')).join('')}<button class="primary-action">Yes, this is right</button></form><p><a href="${escapeHtml(again)}">Change</a></p></section>`;
