/**
 * LOST-UNIT-1A: the page of "Report lost" and of its undo: its address, its
 * words and its markup. What happens and every figure are the server's
 * (`loss-report.ts` of the provider); nothing is worked out here.
 */
import {
  bookingVerb,
  personFacingRefusal,
} from '../../../packages/runtime/src/refusal-sentences.js';
import { escapeHtml } from './html.js';
import { plainRefusalSentence } from './plain-refusals.js';

export const LOSS_REPORT_PARAMETER = 'lossReport';

interface Review {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
type StockReview = Review & { readonly item: string; readonly place: string };
export interface LaterBookingLine {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string | null;
  readonly from: string;
  readonly to: string | null;
  readonly zone: string;
}
export interface LossFiguresPage {
  readonly lostOn: string;
  readonly day: string;
  readonly company: string;
  readonly unit: string;
  readonly record: string;
  readonly customer: string;
  readonly currency: string;
  readonly lines: readonly {
    readonly words: string;
    readonly amount: string;
    readonly kind: 'charge' | 'price' | 'other';
  }[];
  readonly total: string;
  readonly issue: Review;
  readonly stock: StockReview | null;
  readonly later: readonly LaterBookingLine[];
  readonly tooMuch: {
    readonly invoices: readonly string[];
    readonly words: readonly string[];
  } | null;
  readonly otherDrafts: number;
  readonly undoNeeds: readonly string[];
}
export interface UndoFiguresPage {
  readonly lostOn: string;
  readonly day: string;
  readonly unit: string;
  readonly record: string;
  readonly invoice: string;
  readonly total: string;
  readonly currency: string;
  readonly stock: StockReview | null;
}
interface Refused {
  readonly kind: 'refused';
  readonly message: string | null;
  readonly error?: unknown;
}
type Reviewed<Figures> =
  | {
      readonly kind: 'preview';
      readonly figures: Figures;
      readonly confirmation: {
        readonly digest: string;
        readonly token: string;
      };
    }
  | Refused;
type Pressed =
  | {
      readonly kind: 'done';
      readonly invoiceId: string;
      readonly invoice: string | null;
    }
  | Refused;
interface Given {
  readonly digest: string;
  readonly token: string;
  readonly requestKey: string;
}
interface Named {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string | null;
}
export interface LossNoticesPage {
  readonly reports: readonly {
    readonly lossId: string;
    readonly lostOn: string;
    readonly undone: boolean;
    readonly as: 'unit' | 'booking';
    readonly unit: string | null;
    readonly record: Named;
    readonly invoice: Named;
  }[];
  readonly waiting: readonly (LaterBookingLine & {
    readonly unit: string | null;
    readonly own: boolean;
  })[];
  readonly offers: readonly {
    readonly slotId: string;
    readonly missing: readonly string[];
  }[];
}
interface Ask {
  readonly entityId: string;
  readonly recordId: string;
  /** The company its links are opened in, as the record's own page had it. */
  readonly company?: string | undefined;
}
type DatedAsk = Ask & {
  readonly slotId: string;
  readonly lostOn: string | null;
};
export type LossPageAsk = Ask & (DatedAsk | { readonly lossId: string });
export interface LossReportPageGateway {
  preview(
    view: never,
    ask: Ask & { slotId: string; lostOn: string },
  ): Promise<Reviewed<LossFiguresPage>>;
  confirm(
    view: never,
    ask: Ask & { slotId: string; lostOn: string },
    given: Given,
  ): Promise<Pressed>;
  previewUndo(
    view: never,
    ask: Ask & { lossId: string },
  ): Promise<Reviewed<UndoFiguresPage>>;
  confirmUndo(
    view: never,
    ask: Ask & { lossId: string },
    given: Given,
  ): Promise<Pressed>;
  notices(
    view: never,
    entityId: string,
    recordId: string,
  ): Promise<LossNoticesPage | null>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const ID = /^[a-z][a-z0-9.]*:[a-z][A-Za-z0-9._-]*$/u;
export function readLossReportAsk(url: URL): LossPageAsk | null {
  const get = (key: string) => url.searchParams.get(key) ?? '';
  const [recordId, entityId] = [get(LOSS_REPORT_PARAMETER), get('type')];
  const [slotId, lossId, lostOn] = [get('slot'), get('loss'), get('lostOn')];
  if (!UUID.test(recordId) || !ID.test(entityId)) return null;
  const at = {
    entityId,
    recordId,
    ...(UUID.test(get('company')) && { company: get('company') }),
  };
  if (lossId) return UUID.test(lossId) ? { ...at, lossId } : null;
  return ID.test(slotId)
    ? { ...at, slotId, lostOn: lostOn.trim() || null }
    : null;
}
export function lossReportHref(ask: LossPageAsk): string {
  const query = new URLSearchParams({
    [LOSS_REPORT_PARAMETER]: ask.recordId,
    type: ask.entityId,
    ...(ask.company && { company: ask.company }),
    ...('lossId' in ask
      ? { loss: ask.lossId }
      : { slot: ask.slotId, ...(ask.lostOn && { lostOn: ask.lostOn }) }),
  });
  return `/?${query.toString()}`;
}

/** Why nothing was done, in words, whichever engine said no. */
export function lossRefusalWords({ message, error }: Refused): string {
  if (message !== null) return message;
  const nothing = 'Nothing was done.';
  let button: string | null = null;
  for (
    let at: unknown = error, depth = 0;
    at && depth < 8;
    at = (at as { cause?: unknown }).cause, depth += 1
  ) {
    const one = at as Error & { button?: string; sentence?: string };
    if (one.name === 'LossStepRefusal') {
      button = one.button ?? null;
      continue;
    }
    if (one.name === 'SemanticOperationPolicyDeniedError')
      return `${nothing} You may not use “${button ?? 'one of its steps'}”, and this needs every right it does. Ask somebody who may do all of it.`;
    if (one.name === 'LineStockDraftRefusal')
      return `${nothing} ${one.message}`;
    const words =
      plainRefusalSentence(at) ??
      personFacingRefusal(at, { operation: bookingVerb('return') })?.sentence;
    if (words) return `${nothing} ${words}`;
    if (typeof one.sentence === 'string') return `${nothing} ${one.sentence}`;
  }
  return button === null
    ? `${nothing} Try again; if it goes on, tell whoever looks after the application.`
    : `${nothing} “${button}” was refused. Open that record and use the button there to see why.`;
}

const list = (rows: readonly string[]) =>
  `<ul>${rows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
/** A stock entry as a person reads it: which goods, from where, at what cost.
 * What the engine adds for costs that are not whole is shown when they are not. */
const goods = ({ columns, rows }: Review): Review => {
  const whole = rows.every(
    (row) => row[columns.indexOf('Coverage')] === 'complete',
  );
  const left = whole ? ['Coverage', 'Uncovered quantity', 'Cost object'] : [];
  const kept = columns.flatMap((name, at) => (left.includes(name) ? [] : [at]));
  return {
    columns: kept.map((at) =>
      columns[at] === 'Frozen value' ? 'Cost' : columns[at]!,
    ),
    rows: rows.map((row) =>
      kept.map((at) =>
        columns[at] === 'Frozen value'
          ? (row[at] ?? '').replace(/ -(?=\d)/gu, ' ')
          : (row[at] ?? ''),
      ),
    ),
  };
};
const table = (caption: string, review: Review) =>
  `<table class="customize-table"><caption>${escapeHtml(caption)}</caption><thead><tr>${review.columns.map((c) => `<th scope="col">${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody>${review.rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table>`;
/** An instant as the wall clock of the booking says it. */
const wall = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(instant));
const span = ({ from, to, zone }: LaterBookingLine) =>
  `${wall(from, zone)} to ${to ? wall(to, zone) : 'no end agreed'}`;
type Link = (entityId: string, recordId: string) => string | null;
const named = (one: Named, link: Link, unseen: string) => {
  const href = one.label === null ? null : link(one.entityId, one.recordId);
  const label = escapeHtml(one.label ?? unseen);
  return href ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
};
const laterLine = (one: LaterBookingLine, link: Link) =>
  one.label === null
    ? `A booking that is not shown to you, ${escapeHtml(span(one))}`
    : `${named(one, link, '')}, ${escapeHtml(span(one))}`;

const confirmForm = (
  ask: LossPageAsk,
  confirmation: { readonly digest: string; readonly token: string },
  requestKey: string,
  button: string,
) =>
  `<form method="post" action="${escapeHtml(lossReportHref(ask))}"><input type="hidden" name="lossToken" value="${escapeHtml(confirmation.token)}"><input type="hidden" name="lossDigest" value="${escapeHtml(confirmation.digest)}"><input type="hidden" name="lossKey" value="${escapeHtml(requestKey)}"><button type="submit" class="primary-action">${button}</button></form>`;

const dateForm = (ask: DatedAsk) =>
  `<form method="get" action="/"><input type="hidden" name="${LOSS_REPORT_PARAMETER}" value="${escapeHtml(ask.recordId)}"><input type="hidden" name="type" value="${escapeHtml(ask.entityId)}"><input type="hidden" name="slot" value="${escapeHtml(ask.slotId)}">${ask.company ? `<input type="hidden" name="company" value="${escapeHtml(ask.company)}">` : ''}<label for="lost-on">The day it was lost</label> <input id="lost-on" type="date" name="lostOn" required value="${escapeHtml(ask.lostOn ?? '')}"> <button type="submit" class="${ask.lostOn ? 'secondary-action' : 'primary-action'}">Show every figure</button></form>`;

function reportBody(
  ask: DatedAsk,
  answer: Reviewed<LossFiguresPage> | null,
  held: string | undefined,
  link: Link,
  requestKey: string,
): string {
  const intro =
    '<p>Use this when a unit that is out will not come back. Enter the day it was lost and read every figure; nothing happens until you confirm.</p>';
  if (!answer) return intro + dateForm(ask);
  if (answer.kind === 'refused')
    return `${dateForm(ask)}<p role="alert" data-loss-refused>${escapeHtml(lossRefusalWords(answer))}</p>`;
  const f = answer.figures;
  const money = (amount: string) => `${f.currency} ${amount}`;
  const charges = f.lines.filter(({ kind }) => kind === 'charge');
  const other = f.lines.filter(({ kind }) => kind === 'other');
  return [
    dateForm(ask),
    `<h2>${escapeHtml(f.unit)} was lost on ${escapeHtml(f.lostOn)}</h2>`,
    `<section data-loss-booking><h3>The booking</h3><p>${escapeHtml(f.record)} ends on ${escapeHtml(f.lostOn)}, and its rent with it; that day is charged. ${escapeHtml(f.unit)} then shows as Lost and cannot be booked or handed out.</p></section>`,
    `<section data-loss-invoice><h3>The invoice</h3><p>Issued to ${escapeHtml(f.customer)}, dated ${escapeHtml(f.day)}.</p><table class="customize-table"><thead><tr><th scope="col">Line</th><th scope="col">Amount</th></tr></thead><tbody>${f.lines
      .map(
        (line) =>
          `<tr data-loss-line="${line.kind}"><td>${escapeHtml(line.words || (line.kind === 'charge' ? 'Rent' : 'A line without words'))}</td><td>${escapeHtml(money(line.amount))}</td></tr>`,
      )
      .join(
        '',
      )}</tbody><tfoot><tr><th scope="row">Total</th><td data-loss-total>${escapeHtml(money(f.total))}</td></tr></tfoot></table>${charges.length ? '' : '<p>No rent is left to bill until that day.</p>'}${other.length ? '<p><strong>This draft already had lines of its own.</strong> They are issued with it: read them above.</p>' : ''}${table('What it posts', f.issue)}</section>`,
    f.stock
      ? `<section data-loss-stock><h3>Stock</h3><p>One ${escapeHtml(f.stock.item)} leaves stock from ${escapeHtml(f.stock.place)} on ${escapeHtml(f.day)}, at its cost in the books. Where the books keep stock, that cost goes from inventory to cost of sales.</p>${table('What leaves stock', goods(f.stock))}</section>`
      : `<section data-loss-stock><h3>Stock</h3><p>${escapeHtml(f.unit)} is not in stock, so nothing leaves stock.</p></section>`,
    f.tooMuch
      ? `<section data-loss-too-much role="note"><h3>Rent already billed past that day</h3><p>${escapeHtml(f.tooMuch.invoices.join(', '))} ${f.tooMuch.invoices.length === 1 ? 'bills' : 'bill'} time after ${escapeHtml(f.lostOn)}. ${escapeHtml(f.tooMuch.words.join(' '))} This press does not take it off: give the customer a credit note afterwards.</p></section>`
      : '',
    f.otherDrafts
      ? `<p data-loss-drafts>${f.otherDrafts === 1 ? 'Another draft invoice still carries' : `${String(f.otherDrafts)} other draft invoices still carry`} rent of this record. It stays; issue it as you would without this.</p>`
      : '',
    f.later.length
      ? `<section data-loss-later role="note"><h3>Booked later: ${f.later.length === 1 ? 'needs another unit' : 'these need another unit'}</h3>${list(f.later.map((one) => laterLine(one, link)))}<p>They keep their unit, dates and stage, and are marked until somebody gives them another unit.</p></section>`
      : '<p data-loss-later>Nobody booked this unit for later.</p>',
    held ? `<p data-loss-held role="note">${escapeHtml(held)}</p>` : '',
    '<p>All of this happens, or none of it. It can be undone until somebody pays or credits the invoice.</p>',
    f.undoNeeds.length
      ? `<p data-loss-undo-needs role="note">You cannot undo it yourself: an undo also uses ${escapeHtml(f.undoNeeds.map((one) => `“${one}”`).join(', '))}, which you may not. Somebody who may use all of it can.</p>`
      : '',
    confirmForm(ask, answer.confirmation, requestKey, 'Report lost'),
  ].join('');
}

function undoBody(
  ask: LossPageAsk & { lossId: string },
  answer: Reviewed<UndoFiguresPage>,
  requestKey: string,
): string {
  if (answer.kind === 'refused')
    return `<p role="alert" data-loss-refused>${escapeHtml(lossRefusalWords(answer))}</p>`;
  const f = answer.figures;
  return [
    `<h2>${escapeHtml(f.unit)}, reported lost on ${escapeHtml(f.lostOn)}</h2>`,
    list([
      `Invoice ${escapeHtml(f.invoice)} of ${escapeHtml(f.currency)} ${escapeHtml(f.total)} is voided. Its number stays used.`,
      f.stock
        ? `One ${escapeHtml(f.stock.item)} comes back into stock at ${escapeHtml(f.stock.place)}, at exactly the cost it left at.`
        : 'Nothing had left stock, so nothing comes back.',
      `${escapeHtml(f.record)} is open again with this unit, and its rent goes on. Bill it as before.`,
      'Bookings that waited for another unit keep what somebody gave them meanwhile; the others have this one again.',
    ]),
    f.stock ? `${table('What comes back into stock', goods(f.stock))}` : '',
    `<p>The opposite entries are dated ${escapeHtml(f.day)}. All of it happens, or none of it.</p>`,
    confirmForm(ask, answer.confirmation, requestKey, 'Undo loss report'),
  ].join('');
}

export function lossReportBody(
  ask: LossPageAsk,
  answer:
    | { readonly of: 'report'; readonly told: Reviewed<LossFiguresPage> | null }
    | { readonly of: 'undo'; readonly told: Reviewed<UndoFiguresPage> }
    | { readonly of: 'pressed'; readonly told: Pressed },
  held: string | undefined,
  link: Link,
  invoiceEntityId: string | null,
  requestKey: string,
): { readonly title: string; readonly html: string } {
  const undo = 'lossId' in ask;
  const title = undo ? 'Undo loss report' : 'Report lost';
  const back = link(ask.entityId, ask.recordId);
  const home = back
    ? `<p><a href="${escapeHtml(back)}">Back to the record</a></p>`
    : '';
  const body = () => {
    if (answer.of === 'pressed') {
      if (answer.told.kind === 'refused')
        return `<p role="alert" data-loss-refused>${escapeHtml(lossRefusalWords(answer.told))}</p><p><a href="${escapeHtml(lossReportHref(ask))}">Read every figure again</a></p>`;
      const invoice = named(
        {
          entityId: invoiceEntityId ?? '',
          recordId: answer.told.invoiceId,
          label: answer.told.invoice,
        },
        link,
        'an invoice that is not shown to you',
      );
      return undo
        ? `<p role="status" data-loss-done>The report is undone. The unit is out on this record again, and ${invoice} is void.</p>`
        : `<p role="status" data-loss-done>Reported lost. The invoice is issued: ${invoice}.</p>`;
    }
    return answer.of === 'undo'
      ? undoBody(
          ask as LossPageAsk & { lossId: string },
          answer.told,
          requestKey,
        )
      : reportBody(ask as DatedAsk, answer.told, held, link, requestKey);
  };
  return { title, html: `<h1>${title}</h1>${body()}${home}` };
}

/** A lost unit's own stage is not its state: the badge beside its name says
 * Lost while the report stands. */
export const lossBadge = (page: string, told: LossNoticesPage): string =>
  told.reports.some((one) => one.as === 'unit' && !one.undone)
    ? page.replace(
        /<span class="composition-business-status"[^>]*>[^<]*<\/span>/u,
        '<span class="composition-business-status" data-status-role="blocked" data-lost>Lost</span>',
      )
    : page;

/** What a record's page says at its top. */
export function lossNoticesHtml(
  at: Ask,
  told: LossNoticesPage,
  link: Link,
): string {
  const parts: string[] = [];
  const standing = told.reports.filter(({ undone }) => !undone);
  for (const one of standing) {
    const undo = `<a class="secondary-action" data-undo-loss href="${escapeHtml(lossReportHref({ ...at, lossId: one.lossId }))}">Undo loss report</a>`;
    const invoice = named(one.invoice, link, 'an invoice not shown to you');
    parts.push(
      one.as === 'unit'
        ? `<p data-unit-lost><strong>Lost</strong> since ${escapeHtml(one.lostOn)}, reported on ${named(one.record, link, 'a record not shown to you')}. It cannot be booked or handed out. ${undo}</p>`
        : `<p data-booking-lost><strong>${escapeHtml(one.unit ?? 'The unit')} was reported lost</strong> on ${escapeHtml(one.lostOn)}. This booking ended that day; billed on ${invoice}. ${undo}</p>`,
    );
  }
  const own = told.waiting.filter((one) => one.own);
  if (own.length)
    parts.push(
      `<p role="alert" data-needs-another-unit><strong>Needs another unit.</strong> ${escapeHtml(own[0]!.unit ?? 'The booked one')} was reported lost. ${own.length === 1 ? `This booking, ${escapeHtml(span(own[0]!))}, keeps it until you exchange it for another or cancel.` : 'These bookings keep it until you exchange it for another or cancel.'}</p>`,
    );
  const others = told.waiting.filter((one) => !one.own);
  if (others.length)
    parts.push(
      `<div data-later-bookings><p><strong>Booked later, needs another unit:</strong></p>${list(others.map((one) => laterLine(one, link)))}</div>`,
    );
  for (const offer of told.offers)
    parts.push(
      offer.missing.length
        ? `<p data-loss-missing>“Report lost” cannot work here yet. Missing: ${escapeHtml(offer.missing.join(' '))}</p>`
        : `<p><a class="secondary-action" data-report-lost href="${escapeHtml(lossReportHref({ ...at, slotId: offer.slotId, lostOn: null }))}">Report lost</a></p>`,
    );
  return parts.length
    ? `<section class="panel" data-loss>${parts.join('')}</section>`
    : '';
}
