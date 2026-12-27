import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import { escapeHtml } from './html.js';

/**
 * INTERCO-STOCK-1: "Move goods to another company": one page to choose, read
 * and say yes, and to take it back. What may move is the server's decision
 * (`company-moves.ts` of the provider); here are the address, the form and the
 * words. It works without a script.
 */
export const COMPANY_MOVE_PARAMETER = 'companyMove';
export const COMPANY_MOVE_TITLE = 'Move goods to another company';
/** Lines a form shows at first, and the most it takes. */
const ROWS = 5;
const MOST_ROWS = 100;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

interface Named {
  readonly id: string;
  readonly name: string;
}
interface MoveLine {
  readonly item: Named;
  readonly quantity: string;
  readonly unit: string;
  readonly number: string | null;
  readonly fromPlace: Named;
  readonly toPlace: Named;
  readonly cost: string | null;
}
interface EntryLine {
  readonly side: 'debit' | 'credit';
  readonly account: string;
  readonly amount: string | null;
}
interface Shown {
  readonly from: Named;
  readonly to: Named;
  readonly lines: readonly MoveLine[];
  readonly books: boolean;
  readonly withheld: boolean;
  readonly undo: boolean;
  readonly total: string | null;
}
export type CompanyMoveAnswer =
  | { readonly kind: 'refused'; readonly sentence: string }
  | (Shown & {
      readonly kind: 'preview';
      readonly entries: {
        readonly from: readonly EntryLine[];
        readonly to: readonly EntryLine[];
      } | null;
      readonly digest: string;
      readonly token: string;
      readonly requestKey: string;
    })
  | (Shown & {
      readonly kind: 'moved';
      readonly moveId: string;
      readonly at: string;
      readonly fromDocument: string;
      readonly toDocument: string;
      readonly documentEntity: string;
      readonly entryNumbers: {
        readonly from: number | null;
        readonly to: number | null;
      };
      readonly undoes: string | null;
      readonly undoneBy: string | null;
    });
interface MoveGoods {
  readonly from: string;
  readonly to: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly lines: readonly {
    readonly item: string;
    readonly quantity: string;
    readonly number?: string;
  }[];
}
export type CompanyMoveSubject =
  { readonly ask: MoveGoods } | { readonly undoes: string };
export interface CompanyMoveRecent {
  readonly moveId: string;
  readonly at: string;
  readonly from: string;
  readonly to: string;
  readonly undo: boolean;
  readonly undone: boolean;
}
/** Half of a move, as the page of its stock document may say it. */
export type CompanyMoveHalf =
  | { readonly side: 'from' | 'to'; readonly undo: boolean }
  | {
      readonly moveId: string;
      readonly other: string;
      readonly side: 'from' | 'to';
      readonly undo: boolean;
    };
export interface CompanyMovePageGateway {
  companies(view: never): Promise<readonly Named[]>;
  /** One product or place, as this person's own reads name it. */
  nameOf(view: never, what: 'product' | 'place', id: string): Promise<string>;
  recent(view: never): Promise<readonly CompanyMoveRecent[]>;
  read(view: never, moveId: string): Promise<CompanyMoveAnswer>;
  preview(
    view: never,
    subject: CompanyMoveSubject,
    requestKey: string,
  ): Promise<CompanyMoveAnswer>;
  confirm(
    view: never,
    subject: CompanyMoveSubject,
    yes: {
      readonly requestKey: string;
      readonly digest: string;
      readonly token: string;
    },
  ): Promise<CompanyMoveAnswer>;
  ofDocument(
    view: never,
    entityId: string,
    recordId: string,
  ): Promise<CompanyMoveHalf | null>;
}

/** What the address says: a move to read or take back, or the form as typed. */
export type CompanyMoveAsk =
  | { readonly kind: 'move'; readonly moveId: string; readonly undo: boolean }
  | {
      readonly kind: 'form';
      readonly from: string;
      readonly to: string;
      /** A record's ID, or what somebody typed. */
      readonly fromPlace: string;
      readonly toPlace: string;
      readonly rows: readonly {
        readonly item: string;
        readonly quantity: string;
        readonly number: string;
      }[];
      /** "Review" was pressed. */
      readonly review: boolean;
    };

/** The page's own address; each value may be given once. */
export function readCompanyMoveAsk(url: URL): CompanyMoveAsk | null {
  const query = url.searchParams;
  if ([...new Set(query.keys())].some((key) => query.getAll(key).length > 1))
    return null;
  const which = query.get(COMPANY_MOVE_PARAMETER) ?? '';
  if (UUID.test(which))
    return { kind: 'move', moveId: which, undo: query.has('undo') };
  if (which !== 'new') return null;
  const text = (name: string) => (query.get(name) ?? '').trim().slice(0, 160);
  const rows = Array.from({ length: MOST_ROWS }, (_, at) => ({
    item: text(`item${String(at + 1)}`),
    quantity: text(`quantity${String(at + 1)}`),
    number: text(`number${String(at + 1)}`),
  }));
  const last = rows.findLastIndex((r) => r.item || r.quantity || r.number);
  return {
    kind: 'form',
    from: text('from'),
    to: text('to'),
    fromPlace: text('fromPlace'),
    toPlace: text('toPlace'),
    rows: rows.slice(0, last + 1),
    review: query.has('review'),
  };
}

export const companyMoveReadHref = (moveId: string, undo = false): string =>
  `/?${new URLSearchParams({
    [COMPANY_MOVE_PARAMETER]: moveId,
    ...(undo && { undo: '1' }),
  }).toString()}`;

/** The form, with what is known already: a place, an item, or everything. */
export function companyMoveHref(
  known: {
    readonly from?: string;
    readonly to?: string;
    readonly fromPlace?: string;
    readonly toPlace?: string;
    readonly lines?: MoveGoods['lines'];
    readonly item?: string;
    readonly review?: true;
  } = {},
): string {
  const query = new URLSearchParams({ [COMPANY_MOVE_PARAMETER]: 'new' });
  for (const name of ['from', 'to', 'fromPlace', 'toPlace'] as const)
    if (known[name]) query.set(name, known[name]);
  if (known.item) query.set('item1', known.item);
  for (const [at, line] of (known.lines ?? []).entries()) {
    const n = String(at + 1);
    query.set(`item${n}`, line.item);
    query.set(`quantity${n}`, line.quantity);
    if (line.number) query.set(`number${n}`, line.number);
  }
  if (known.review) query.set('review', '1');
  return `/?${query.toString()}`;
}

/** "05.50" as the stock keeps it: "5.5". Anything else is left as typed. */
export const plainQuantity = (typed: string): string =>
  /^\d+(?:\.\d+)?$/u.test(typed)
    ? typed
        .replace(/^0+(?=\d)/u, '')
        .replace(/(\.\d*?)0+$/u, '$1')
        .replace(/\.$/u, '')
    : typed;

/** One record a name was looked up in. */
export interface CompanyMoveChoice {
  readonly recordId: string;
  readonly name: string;
  readonly detail: string;
}
/** The one record that was typed, or why there is none. */
export function chosenRecord(
  typed: string,
  found: readonly CompanyMoveChoice[],
  what: 'product' | 'place',
): { readonly recordId: string } | { readonly problem: string } {
  const same = (value: string) =>
    value.trim().toLowerCase() === typed.trim().toLowerCase();
  const exact = found.filter(
    (one) =>
      same(one.name) ||
      one.detail.split(' · ').some(same) ||
      same(choiceText(one)),
  );
  const [only] = exact.length ? exact : found;
  if (only && (exact.length === 1 || found.length === 1))
    return { recordId: only.recordId };
  return {
    problem: found.length
      ? `“${typed}” is more than one ${what}: ${found.slice(0, 5).map(choiceText).join(', ')}. Type the whole name or the code.`
      : `No ${what} is called “${typed}”.`,
  };
}
export const choiceText = (one: CompanyMoveChoice): string =>
  one.detail ? `${one.name} (${one.detail.split(' · ')[0]!})` : one.name;

export interface CompanyMoveForm {
  readonly companies: readonly Named[];
  readonly from: string;
  readonly to: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly rows: Extract<CompanyMoveAsk, { kind: 'form' }>['rows'];
  readonly places: readonly CompanyMoveChoice[];
  readonly items: readonly CompanyMoveChoice[];
  readonly problems: readonly string[];
  readonly recent: readonly CompanyMoveRecent[];
}

const heading = (title: string) =>
  `<header><h1>${escapeHtml(title)}</h1></header>`;
const refusal = (sentence: string) =>
  `<p role="alert" data-company-move-refused>${escapeHtml(sentence)}</p>`;

export function companyMoveFormBody(form: CompanyMoveForm): string {
  if (form.companies.length < 2)
    return `${heading(COMPANY_MOVE_TITLE)}${refusal(
      'Goods cannot be moved between companies here. You need the right to post stock and the right to book between companies in two companies.',
    )}`;
  const company = (name: string, label: string, chosen: string) =>
    `<label>${label} <select name="${name}" required><option value="">Choose a company</option>${form.companies
      .map(
        (one) =>
          `<option value="${escapeHtml(one.id)}"${one.id === chosen ? ' selected' : ''}>${escapeHtml(one.name)}</option>`,
      )
      .join('')}</select></label>`;
  const typed = (
    name: string,
    label: string,
    value: string,
    list: string,
    required = true,
  ) =>
    `<label>${label} <input name="${name}" list="${list}" value="${escapeHtml(value)}" maxlength="160" autocomplete="off"${required ? ' required' : ''}></label>`;
  const options = (id: string, choices: readonly CompanyMoveChoice[]) =>
    `<datalist id="${id}">${choices.map((one) => `<option value="${escapeHtml(choiceText(one))}"></option>`).join('')}</datalist>`;
  const rows = Math.min(
    MOST_ROWS,
    Math.max(ROWS, form.rows.length + (form.rows.length >= ROWS ? ROWS : 0)),
  );
  const cell = (name: string, label: string, value: string, more = '') =>
    `<td><input name="${name}" aria-label="${escapeHtml(label)}" value="${escapeHtml(value)}" autocomplete="off"${more}></td>`;
  const lines = Array.from({ length: rows }, (_, at) => {
    const n = String(at + 1);
    const row = form.rows[at];
    return `<tr>${cell(`item${n}`, `Product, line ${n}`, row?.item ?? '', ' list="company-move-items" maxlength="160"')}${cell(`quantity${n}`, `Quantity, line ${n}`, row?.quantity ?? '', ' inputmode="decimal" maxlength="37"')}${cell(`number${n}`, `Lot or serial number, line ${n}`, row?.number ?? '', ' maxlength="80"')}</tr>`;
  }).join('');
  const recent = form.recent.length
    ? `<h2>Moved lately</h2><ul data-company-moves-recent>${form.recent
        .map(
          (one) =>
            `<li><a href="${escapeHtml(companyMoveReadHref(one.moveId))}">${escapeHtml(one.from)} to ${escapeHtml(one.to)}, ${escapeHtml(companyMomentWords(one.at, null))}</a>${one.undo ? ' (taken back an earlier move)' : one.undone ? ' (taken back)' : ''}</li>`,
        )
        .join('')}</ul>`
    : '';
  return `${heading(COMPANY_MOVE_TITLE)}<p>The goods leave one of your companies and come to another at what they cost, in both or in neither. There is no price and no sale: for that, make an invoice.</p>${form.problems.map(refusal).join('')}<form method="get" action="/" data-company-move-form><input type="hidden" name="${COMPANY_MOVE_PARAMETER}" value="new"><fieldset><legend>From</legend>${company('from', 'Company', form.from)}${typed('fromPlace', 'Place', form.fromPlace, 'company-move-places')}</fieldset><fieldset><legend>To</legend>${company('to', 'Company', form.to)}${typed('toPlace', 'Place', form.toPlace, 'company-move-places')}</fieldset><table><thead><tr><th scope="col">Product</th><th scope="col">Quantity</th><th scope="col">Lot or serial number</th></tr></thead><tbody>${lines}</tbody></table><p class="hint">One line for each lot or serial number. Lines left empty are not used.</p>${options('company-move-places', form.places)}${options('company-move-items', form.items)}<button type="submit" name="review" value="1" class="primary-action">Review</button></form>${recent}`;
}

const linesTable = (shown: Shown): string => {
  const costs = shown.books && !shown.withheld;
  return `<table data-company-move-lines><thead><tr><th scope="col">Product</th><th scope="col">Quantity</th><th scope="col">From</th><th scope="col">To</th>${costs ? '<th scope="col">Cost</th>' : ''}</tr></thead><tbody>${shown.lines
    .map(
      (l) =>
        `<tr><td>${escapeHtml(l.item.name)}${l.number === null ? '' : ` ${escapeHtml(l.number)}`}</td><td>${escapeHtml(l.quantity)} ${escapeHtml(l.unit)}</td><td>${escapeHtml(l.fromPlace.name)}</td><td>${escapeHtml(l.toPlace.name)}</td>${costs ? `<td>${escapeHtml(l.cost ?? '')}</td>` : ''}</tr>`,
    )
    .join('')}</tbody></table>`;
};
const entryTable = (company: string, lines: readonly EntryLine[]): string =>
  `<h3>${escapeHtml(company)}</h3><table data-company-move-entry><thead><tr><th scope="col">Account</th><th scope="col">Debit</th><th scope="col">Credit</th></tr></thead><tbody>${lines
    .map((l) => {
      const amount = escapeHtml(l.amount ?? 'not shown to you');
      return `<tr><td>${escapeHtml(l.account)}</td><td>${l.side === 'debit' ? amount : ''}</td><td>${l.side === 'credit' ? amount : ''}</td></tr>`;
    })
    .join('')}</tbody></table>`;

const what = (shown: Shown) =>
  shown.undo
    ? `This takes a move back: the goods leave ${shown.from.name} and are in ${shown.to.name} again.`
    : `These goods leave ${shown.from.name} and come to ${shown.to.name}.`;

/** What is read before the yes, for both companies, and the yes. */
export function companyMoveReviewBody(
  shown: Extract<CompanyMoveAnswer, { kind: 'preview' }>,
  action: string,
  back: string,
): string {
  const books = !shown.books
    ? `<p>Neither company keeps its stock in the books, so only the pieces move and nothing is booked. The goods come to ${escapeHtml(shown.to.name)} without a known cost.</p>`
    : shown.withheld
      ? `<p>It is booked in both companies at what the goods cost. The amounts are not shown to you.</p>`
      : `<p>Cost: <strong data-company-move-total>${escapeHtml(shown.total ?? '')}</strong>, the same in both companies.</p>`;
  const later =
    shown.books && !shown.undo
      ? `<p data-company-move-later>If a supplier's bill or freight for these goods comes in later at another cost, the difference stays in ${escapeHtml(shown.from.name)} and is a cost there.</p>`
      : '';
  const entries = shown.entries
    ? `<h2>What is booked today</h2>${entryTable(shown.from.name, shown.entries.from)}${entryTable(shown.to.name, shown.entries.to)}`
    : '';
  const title = shown.undo ? 'Take back a move' : COMPANY_MOVE_TITLE;
  return `${heading(title)}<p data-company-move-review>${escapeHtml(what(shown))}</p>${linesTable(shown)}${books}${later}${entries}<form method="post" action="${escapeHtml(action)}"><input type="hidden" name="companyMoveToken" value="${escapeHtml(shown.token)}"><input type="hidden" name="companyMoveDigest" value="${escapeHtml(shown.digest)}"><input type="hidden" name="companyMoveKey" value="${escapeHtml(shown.requestKey)}"><button type="submit" class="primary-action">${shown.undo ? 'Take it back in both companies' : 'Move in both companies'}</button></form><p><a href="${escapeHtml(back)}">Change something</a></p>`;
}

/** A move that stands, with both documents, both entries and the way back. */
export function companyMoveBody(
  moved: Extract<CompanyMoveAnswer, { kind: 'moved' }>,
  link: (entityId: string, recordId: string, company: string) => string | null,
  /** The person just said yes to it. */
  fresh: boolean,
): string {
  const half = (
    side: 'from' | 'to',
    company: Named,
    document: string,
  ): string => {
    const href = link(moved.documentEntity, document, company.id);
    const entry = moved.entryNumbers[side];
    const name = side === 'from' ? 'Goods out' : 'Goods in';
    return `<li data-company-move-half="${side}">${escapeHtml(company.name)}: ${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}${entry === null ? '' : `, journal entry ${String(entry)}`}</li>`;
  };
  const again = moved.undoneBy
    ? `<p role="status" data-company-move-undone>This move was <a href="${escapeHtml(companyMoveReadHref(moved.undoneBy))}">taken back</a>.</p>`
    : moved.undoes
      ? `<p>It took back <a href="${escapeHtml(companyMoveReadHref(moved.undoes))}">an earlier move</a>.</p>`
      : `<p><a class="secondary-action" data-company-move-undo href="${escapeHtml(companyMoveReadHref(moved.moveId, true))}">Take this move back</a></p>`;
  return `${heading(moved.undo ? 'A move taken back' : 'Goods moved between companies')}${fresh ? '<p role="status" data-company-moved>Done in both companies.</p>' : ''}<p>${escapeHtml(moved.from.name)} to ${escapeHtml(moved.to.name)}, ${escapeHtml(companyMomentWords(moved.at, null))}.</p>${linesTable(moved)}${moved.total === null ? '' : `<p>Cost: <strong data-company-move-total>${escapeHtml(moved.total)}</strong>, the same in both companies.</p>`}<ul>${half('from', moved.from, moved.fromDocument)}${half('to', moved.to, moved.toDocument)}</ul>${again}<p><a href="${escapeHtml(companyMoveHref())}">Move other goods</a></p>`;
}

export const companyMoveRefusedBody = (
  sentence: string,
  back: string,
): string =>
  `${heading(COMPANY_MOVE_TITLE)}${refusal(sentence)}<p><a href="${escapeHtml(back)}">Go back</a></p>`;

/** On the page of either stock document. */
export function companyMoveHalfHtml(half: CompanyMoveHalf): string {
  const went = half.side === 'from' ? 'left' : 'came';
  if (!('moveId' in half))
    return `<p class="panel" data-company-move-of>${half.undo ? 'With this a move between companies was taken back.' : `These goods ${went} in a move between companies.`}</p>`;
  return `<p class="panel" data-company-move-of>${half.undo ? 'With this' : `These goods ${went} in`} <a href="${escapeHtml(companyMoveReadHref(half.moveId))}">a move ${half.side === 'from' ? 'to' : 'from'} ${escapeHtml(half.other)}</a>${half.undo ? ' an earlier one was taken back' : ''}.</p>`;
}
