import { escapeHtml as h } from './html.js';

/**
 * SHOP-STOCK-1: two pages of daily stock. "Pick list": what is to be taken
 * next, by place, to print. "Expiry dates of lots": what ends within a number
 * of days, the date of each lot and the yes to an expired one. Both exist only
 * where they were opened here and a company added them; the database and the
 * reader's own rights decide everything shown and written.
 */
export const LOT_EXPIRY_PARAMETER = 'lotExpiry';
export const PICK_LIST_PARAMETER = 'pickList';
export const LOT_EXPIRY_TITLE = 'Expiry dates of lots';
export const PICK_LIST_TITLE = 'Pick list';
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value: string) =>
  DAY.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const lotExpiryHref = (company: string | null, itemId?: string) =>
  `/?${new URLSearchParams({ [LOT_EXPIRY_PARAMETER]: '', ...(company && { company }), ...(itemId && { item: itemId }) }).toString()}`;
export const pickListHref = () => `/?${PICK_LIST_PARAMETER}=`;

export interface DailyStockShown {
  readonly lotExpiry: boolean;
  readonly pickList: boolean;
  readonly owner: boolean;
  /** What each company the reader works in has added. */
  readonly added: readonly {
    readonly company: string;
    readonly part: 'lotExpiry' | 'pickList';
    readonly item: string | null;
  }[];
}
/** Whether a menu may name the page: it leads somewhere for this reader. */
export const leadsTo = (
  shown: DailyStockShown,
  part: 'lotExpiry' | 'pickList',
): boolean =>
  shown[part] && (shown.owner || shown.added.some((one) => one.part === part));
export interface DailyStockGateway {
  shown(view: never): Promise<DailyStockShown>;
  parts(
    view: never,
    company: string,
  ): Promise<{
    readonly pickList: boolean;
    readonly items: ReadonlySet<string>;
  }>;
  setPart(
    view: never,
    change: {
      readonly company: string;
      readonly part: 'lotExpiry' | 'pickList';
      readonly itemId: string | null;
      readonly on: boolean;
    },
  ): Promise<string | null>;
  setDate(
    view: never,
    change: {
      readonly company: string;
      readonly itemId: string;
      readonly lot: string;
      readonly expires: string | null;
    },
  ): Promise<string | null>;
  allow(
    view: never,
    yes: {
      readonly company: string;
      readonly itemId: string;
      readonly lot: string;
      readonly expires: string;
      readonly quantity: string;
      readonly reason: string;
    },
  ): Promise<string | null>;
  page(
    view: never,
    company: string,
    asked: { readonly days: number; readonly itemId: string | null },
  ): Promise<LotExpiryView | 'withheld'>;
  readonly pick: {
    types(view: never, company: string): Promise<readonly PickTypeView[]>;
    list(
      view: never,
      company: string,
      asked: {
        readonly type: PickTypeView;
        readonly dayField: string | null;
        readonly day: string | null;
        readonly recordIds: readonly string[];
      },
    ): Promise<PickListView>;
  };
}
interface LotExpiryView {
  readonly today: string;
  readonly mayDate: boolean;
  readonly lots: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly lot: string;
    readonly place: string;
    readonly quantity: string;
    readonly expires: string | null;
    readonly expired: boolean;
  }[];
  readonly item: {
    readonly id: string;
    readonly label: string;
    readonly mode: 'none' | 'batch' | 'unit';
    readonly unit: string | null;
    readonly on: boolean;
    readonly dates: readonly {
      readonly lot: string;
      readonly expires: string | null;
      readonly by: string | null;
      readonly at: string;
    }[];
    readonly yeses: readonly {
      readonly lot: string;
      readonly expires: string;
      readonly quantity: string;
      readonly reason: string;
      readonly by: string | null;
      readonly at: string;
      readonly taken: string | null;
      readonly takenOn: string | null;
    }[];
  } | null;
}
interface PickTypeView {
  readonly entityId: string;
  readonly label: string;
  readonly days: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}
interface PickRecordView {
  readonly entityId: string;
  readonly recordId: string;
  readonly name: string;
  readonly day: string | null;
}
export interface PickListView {
  readonly records: readonly PickRecordView[];
  readonly more: boolean;
  readonly rows: readonly {
    readonly record: PickRecordView;
    readonly place: string | null;
    readonly what: string;
    readonly unit: string | null;
    readonly take: string;
    readonly here: string | null;
    readonly short: string | null;
    readonly lots: string | null;
    readonly from: string | null;
    readonly held: { readonly until: string | null } | null;
    readonly unknown: 'expired' | 'unit' | 'place' | null;
  }[];
  readonly stockWithheld: boolean;
  readonly unread: readonly {
    readonly what: 'lines' | 'bookings';
    readonly denied: boolean;
    readonly names: readonly string[];
  }[];
}

export type DailyStockPage =
  | { readonly kind: 'absent' }
  | { readonly kind: 'go'; readonly to: string }
  | {
      readonly kind: 'page';
      readonly title: string;
      readonly body: string;
      readonly status: number;
      readonly print?: true;
    };
type Form = Readonly<Record<string, string>>;
export interface DailyStockContext {
  readonly gateway: DailyStockGateway;
  readonly companies: readonly { readonly id: string; readonly name: string }[];
  readonly hrefOf: (
    record: { readonly entityId: string; readonly recordId: string },
    company: string,
  ) => string | null;
}

const hidden = (values: Form) =>
  Object.entries(values)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');
const alert = (problem: string | null) =>
  problem
    ? `<p class="panel" role="alert" data-daily-stock-refused>${h(problem)}</p>`
    : '';
const table = (heads: readonly string[], rows: string) =>
  `<div class="table-scroll print-table"><table><thead><tr>${heads.map((head) => `<th scope="col">${h(head)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
const number = (value: string) => `<td data-cell-kind="number">${value}</td>`;

function companyForm(
  context: DailyStockContext,
  parameter: string,
  chosen: string,
  rest: Form = {},
): string {
  return context.companies.length < 2
    ? ''
    : `<form class="panel" method="get">${hidden({ [parameter]: '', ...rest })}<label>Company <select name="company">${context.companies.map((c) => `<option value="${h(c.id)}"${c.id === chosen ? ' selected' : ''}>${h(c.name)}</option>`).join('')}</select></label> <button type="submit">Show</button></form>`;
}

const pageOf = (title: string, body: string, status = 200): DailyStockPage => ({
  kind: 'page',
  title,
  body: `<h1>${h(title)}</h1>${body}`,
  status,
});

/** The page a request asks for, or that there is none here. */
export async function dailyStockPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
): Promise<DailyStockPage> {
  const expiry = url.searchParams.has(LOT_EXPIRY_PARAMETER);
  const shown = await context.gateway.shown(view);
  if (!(expiry ? shown.lotExpiry : shown.pickList)) return { kind: 'absent' };
  // Who is not the owner sees only the companies that added it, whichever
  // comes first; the owner sees them all, to add it.
  const part = expiry ? 'lotExpiry' : 'pickList';
  const adds = (id: string) =>
    shown.added.some((one) => one.company === id && one.part === part);
  const companies = context.companies.filter(
    ({ id }) => shown.owner || adds(id),
  );
  const asked = url.searchParams.get('company');
  const company = asked
    ? companies.find(({ id }) => id === asked)?.id
    : (companies.find(({ id }) => adds(id)) ?? companies[0])?.id;
  if (!company) return { kind: 'absent' };
  context = { ...context, companies };
  return expiry
    ? expiryPage(view, url, context, form, shown, company)
    : pickPage(view, url, context, form, shown, company);
}

async function expiryPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  const { gateway } = context;
  const askedItem = url.searchParams.get('item');
  const itemId = askedItem && UUID.test(askedItem) ? askedItem : null;
  let problem: string | null = null;
  if (form) {
    if (!itemId) return { kind: 'absent' };
    const { act } = form;
    const at = { company, itemId, lot: form.lot ?? '' };
    if (act === 'on' || act === 'off')
      problem = await gateway.setPart(view, {
        company,
        part: 'lotExpiry',
        itemId,
        on: act === 'on',
      });
    else if (act === 'date')
      problem =
        form.expires && !realDay(form.expires)
          ? 'That is not a day a lot can expire on. Nothing was changed.'
          : await gateway.setDate(view, {
              ...at,
              expires: form.expires || null,
            });
    else if (act === 'allow')
      problem = !/^\d{1,18}(?:\.\d{1,9})?$/u.test(form.quantity ?? '')
        ? 'Enter how many, as a number above zero. Nothing was changed.'
        : !realDay(form.shown ?? '')
          ? 'This lot has another date now, or it is not expired. Nothing was changed. Look at it again.'
          : await gateway.allow(view, {
              ...at,
              expires: form.shown!,
              quantity: form.quantity!,
              reason: form.reason ?? '',
            });
    else return { kind: 'absent' };
    if (problem === null)
      return { kind: 'go', to: lotExpiryHref(company, itemId) };
  }
  const typed = url.searchParams.get('days') ?? '';
  const days = /^\d{1,4}$/u.test(typed) ? Number(typed) : 30;
  const read = await gateway.page(view, company, { days, itemId });
  const title = LOT_EXPIRY_TITLE;
  if (read === 'withheld')
    return pageOf(
      title,
      `${companyForm(context, LOT_EXPIRY_PARAMETER, company)}<p class="panel" data-lot-expiry-withheld>You may not see the stock movements of this company, so its lots are not shown to you.</p>`,
    );
  const dayOf = (lot: { expires: string | null; expired: boolean }) =>
    lot.expires
      ? `${h(lot.expires)}${lot.expired ? ' <strong data-lot-expired>Expired</strong>' : ''}`
      : 'No date';
  const { item } = read;
  if (!item) {
    const rows = read.lots
      .map(
        (lot) =>
          `<tr data-lot="${h(lot.lot)}"><td>${dayOf(lot)}</td><td><a href="${h(lotExpiryHref(company, lot.itemId))}">${h(lot.item)}</a></td><td>${h(lot.lot)}</td><td>${h(lot.place)}</td>${number(h(lot.quantity))}</tr>`,
      )
      .join('');
    return pageOf(
      title,
      `${companyForm(context, LOT_EXPIRY_PARAMETER, company, { days: String(days) })}<form class="panel" method="get">${hidden({ [LOT_EXPIRY_PARAMETER]: '', company })}<label>Expires within <input name="days" value="${String(days)}" inputmode="numeric" size="4"> days</label> <button type="submit">Show</button></form>${
        read.lots.length
          ? `<section class="panel print-section" data-lots-expiring>${table(['Expires', 'Item', 'Lot', 'Place', 'On hand'], rows)}</section>`
          : `<p class="panel" data-lots-none>Nothing on hand expires within ${String(days)} days, and nothing on hand is expired.</p>`
      }<p class="panel">Only lots that have a date are listed. A lot gets its date on the page of its item: open the item, then “${h(title)}”.</p>`,
    );
  }
  const switchForm = shown.owner
    ? `<form method="post">${hidden({ act: item.on ? 'off' : 'on' })}<button type="submit" class="secondary-action">${item.on ? 'Turn off for this item' : 'Turn on for this item'}</button></form>`
    : '<p>Only the owner can change this.</p>';
  const lots = [...new Map(read.lots.map((lot) => [lot.lot, lot])).values()];
  const quantityOf = (lot: string) =>
    read.lots
      .filter((one) => one.lot === lot)
      .map((one) => `${one.quantity} at ${one.place}`)
      .join(', ');
  const dates = item.on
    ? `<section class="panel print-section" data-lot-dates><h2>Lots on hand</h2>${
        lots.length
          ? table(
              ['Lot', 'On hand', 'Expires'],
              lots
                .map(
                  (lot) =>
                    `<tr data-lot="${h(lot.lot)}"><td>${h(lot.lot)}</td><td>${h(quantityOf(lot.lot))}</td><td>${dayOf(lot)}${
                      read.mayDate
                        ? ` <form method="post">${hidden({ act: 'date', lot: lot.lot })}<input type="date" name="expires" value="${h(lot.expires ?? '')}" aria-label="${h(`Lot ${lot.lot} expires on`)}"> <button type="submit">Save the date</button></form>`
                        : ''
                    }</td></tr>`,
                )
                .join(''),
            )
          : '<p>No lot of this item is on hand.</p>'
      }<p>A lot is good to the end of its day. Leave the day empty to take a date off.${read.mayDate ? '' : ' Dates are entered by a person who may bring stock in here.'}</p></section>`
    : '';
  const expired = lots.filter((lot) => lot.expired);
  const allow = expired.length
    ? `<section class="panel" data-lot-allow><h2>Take an expired lot</h2><p>An expired lot is not shipped or taken until you say yes here. Your yes is for one shipment or slip that you confirm yourself within a day, and stays on this page with your name.</p>${expired
        .map(
          (lot) =>
            `<form method="post" data-lot-yes="${h(lot.lot)}">${hidden({ act: 'allow', lot: lot.lot, shown: lot.expires! })}<p><strong>Lot ${h(lot.lot)}</strong>, expired ${h(lot.expires!)}</p><label>How many${item.unit ? ` ${h(item.unit)}` : ' (in its own unit)'} <input name="quantity" inputmode="decimal" autocomplete="off" required></label> <label>Why <input name="reason" minlength="3" maxlength="300" autocomplete="off" required></label> <button type="submit">Yes, I take it although it is expired</button></form>`,
        )
        .join('')}</section>`
    : '';
  const yeses = item.yeses.length
    ? `<section class="panel print-section" data-lot-yeses><h2>Expired lots that were allowed</h2>${table(
        ['Lot', 'Expired', 'Allowed', 'By', 'When', 'Why', 'Taken'],
        item.yeses
          .map(
            (yes) =>
              `<tr><td>${h(yes.lot)}</td><td>${h(yes.expires)}</td>${number(h(yes.quantity))}<td>${h(yes.by ?? 'A person without a name here')}</td><td>${h(yes.at.slice(0, 16).replace('T', ' '))} UTC</td><td>${h(yes.reason)}</td><td>${yes.taken ? h(`${yes.taken} on ${yes.takenOn!}`) : 'Not used'}</td></tr>`,
          )
          .join(''),
      )}</section>`
    : '';
  const history = item.dates.length
    ? `<details class="panel print-section" data-lot-date-history><summary>Who entered these dates</summary>${table(
        ['Lot', 'Expires', 'By', 'When'],
        item.dates
          .map(
            (one) =>
              `<tr><td>${h(one.lot)}</td><td>${h(one.expires ?? 'Taken off')}</td><td>${h(one.by ?? 'A person without a name here')}</td><td>${h(one.at.slice(0, 16).replace('T', ' '))} UTC</td></tr>`,
          )
          .join(''),
      )}</details>`
    : '';
  return pageOf(
    title,
    `${alert(problem)}<section class="panel" data-lot-expiry-item><h2>${h(item.label)}</h2><p>${
      item.mode === 'batch'
        ? item.on
          ? 'Its lots can have an expiry date in this company. The one that ends first is offered first.'
          : 'Its lots have no expiry date in this company.'
        : 'Only an item followed by lot can have expiry dates.'
    }</p>${item.mode === 'batch' || item.on ? switchForm : ''}</section>${dates}${allow}${yeses}${history}<p class="panel"><a href="${h(lotExpiryHref(company))}">Everything that expires soon</a></p>`,
    problem === null ? 200 : 422,
  );
}

const atTime = (instant: string) =>
  `${instant.slice(0, 16).replace('T', ' ')} UTC`;
/** A unit that is only held may lapse: it is not said to be booked. */
const bookedWords = (
  from: string,
  held: { readonly until: string | null } | null,
) =>
  held
    ? `Only held${held.until ? ` until ${atTime(held.until)}` : ''}, not confirmed; from ${atTime(from)}`
    : `Booked from ${atTime(from)}`;
const some = (names: readonly string[]) =>
  names.length > 5
    ? `${names.slice(0, 5).join(', ')} and ${String(names.length - 5)} more`
    : names.join(', ');

/** The head of the list. It says "nothing" only of what was read and known. */
export function pickListSaid(list: PickListView, which: string): string {
  const count = (n: number, one: string, many: string) =>
    `${String(n)} ${n === 1 ? one : many}`;
  const lines = list.rows.filter((row) => row.from === null);
  const short = lines.filter((row) => row.short !== null && row.short !== '0');
  const unknown = lines.filter((row) => row.short === null);
  const because = (why: 'expired' | 'unit' | 'place') =>
    unknown.filter((row) => row.unknown === why).length;
  const quiet = list.records.filter(
    (record) =>
      !list.rows.some((row) => row.record.recordId === record.recordId),
  ).length;
  const sorted = because('expired');
  return [
    `${count(list.records.length, 'record', 'records')}${which}.`,
    short.length && `${count(short.length, 'line is', 'lines are')} short.`,
    unknown.length &&
      `Of ${count(unknown.length, 'line', 'lines')} it is not known whether anything is short.`,
    lines.length &&
      !short.length &&
      !unknown.length &&
      !list.unread.length &&
      'Nothing is short.',
    !list.rows.length &&
      (list.unread.length
        ? 'Nothing was found to take in what could be read.'
        : 'Nothing is to be taken.'),
    quiet &&
      list.rows.length &&
      !list.unread.length &&
      `${count(quiet, 'of them has', 'of them have')} nothing to take.`,
    list.more &&
      'There are more records than this list reads; choose a day to see the others.',
    list.stockWithheld && 'What is here and what is short is not shown to you.',
    sorted &&
      `You may not see stock movements, so expired stock could not be taken off for ${count(sorted, 'line', 'lines')}.`,
    because('unit') &&
      `${count(because('unit'), 'line is', 'lines are')} in another unit than the product is counted in.`,
    because('place') &&
      `${count(because('place'), 'line names', 'lines name')} no place to take from.`,
    lines.length &&
      !list.stockWithheld &&
      'Short counts only the records on this list, in the order of their day and name.',
    ...list.unread.map(({ what, denied, names }) =>
      denied
        ? `You may not read the ${what} of ${some(names)}, so what they need is not on this list.`
        : `The ${what} of ${some(names)} could not be read, so what they need may be missing. Open this list again.`,
    ),
  ]
    .filter(Boolean)
    .join(' ');
}

async function pickPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  const { gateway } = context;
  const title = PICK_LIST_TITLE;
  const here = `/?${new URLSearchParams({ [PICK_LIST_PARAMETER]: '', company }).toString()}`;
  let problem: string | null = null;
  if (form) {
    if (form.act !== 'on' && form.act !== 'off') return { kind: 'absent' };
    problem = await gateway.setPart(view, {
      company,
      part: 'pickList',
      itemId: null,
      on: form.act === 'on',
    });
    if (problem === null) return { kind: 'go', to: here };
  }
  const { pickList: on } = await gateway.parts(view, company);
  const choose = companyForm(context, PICK_LIST_PARAMETER, company);
  if (!on)
    return shown.owner
      ? pageOf(
          title,
          `${alert(problem)}${choose}<section class="panel" data-pick-list-off><p>One list by place of what is to be taken from stock next, to print. This company does not have it yet.</p><form method="post">${hidden({ act: 'on' })}<button type="submit" class="primary-action">Add the pick list to this company</button></form></section>`,
          problem === null ? 200 : 422,
        )
      : { kind: 'absent' };
  const types = await gateway.pick.types(view, company);
  const type =
    types.find(({ entityId }) => entityId === url.searchParams.get('type')) ??
    types[0];
  const off = shown.owner
    ? `<form class="panel" method="post">${hidden({ act: 'off' })}<button type="submit" class="secondary-action">Take the pick list off this company</button></form>`
    : '';
  if (!type)
    return pageOf(
      title,
      `${choose}<p class="panel" data-pick-list-none>No record you may read takes something from stock or books a unit that is kept at a place.</p>${off}`,
    );
  const dayField =
    type.days.find(({ fieldId }) => fieldId === url.searchParams.get('by')) ??
    type.days[0] ??
    null;
  const typedDay = url.searchParams.get('day') ?? '';
  const day = dayField && realDay(typedDay) ? typedDay : null;
  const ticked = [
    ...new Set(url.searchParams.getAll('record').filter((id) => UUID.test(id))),
  ].slice(0, 60);
  const list = await gateway.pick.list(view, company, {
    type,
    dayField: dayField?.fieldId ?? null,
    day: ticked.length ? null : day,
    recordIds: ticked,
  });
  const print = url.searchParams.has('print');
  const link = (record: PickRecordView) => {
    const href = print ? null : context.hrefOf(record, company);
    return href ? `<a href="${h(href)}">${h(record.name)}</a>` : h(record.name);
  };
  const places = Map.groupBy(list.rows, (row) => row.place ?? '');
  const sections = [...places]
    .map(
      ([place, rows]) =>
        `<section class="${print ? '' : 'panel '}print-section" data-pick-place="${h(place)}"><h2>${h(place || 'No place named')}</h2>${table(
          ['Take', 'What', 'For', 'Here', 'Short', 'Which first', 'Taken'],
          rows
            .map(
              (row) =>
                `<tr data-pick-for="${h(row.record.name)}">${number(`${h(row.take)}${row.unit ? ` ${h(row.unit)}` : ''}`)}<td>${h(row.what)}</td><td>${link(row.record)}${row.record.day ? ` <small>${h(row.record.day)}</small>` : ''}</td>${number(h(row.here ?? (row.from ? '' : 'Not known')))}${number(row.short === null ? (row.from ? '' : 'Not known') : row.short === '0' ? '0' : `<strong data-pick-short>${h(row.short)}</strong>`)}<td>${h(row.lots ?? (row.from ? bookedWords(row.from, row.held) : ''))}</td><td aria-label="Tick by hand">☐</td></tr>`,
            )
            .join(''),
        )}</section>`,
    )
    .join('');
  const said = pickListSaid(
    list,
    ticked.length
      ? ' you ticked'
      : day
        ? ` with ${dayField!.label} ${day}`
        : ', all that are open',
  );
  const facts = `<p class="${print ? 'print-note' : 'panel'}" data-pick-said>${h(said)}</p>`;
  if (print)
    return {
      kind: 'page',
      title,
      status: 200,
      print: true,
      body: `<article class="print-document"><header class="print-header"><h1>${h(title)}</h1><p>${h(context.companies.find(({ id }) => id === company)!.name)} · ${h(type.label)}</p></header>${facts}${sections}</article>`,
    };
  const at = {
    [PICK_LIST_PARAMETER]: '',
    company,
    type: type.entityId,
    ...(dayField && { by: dayField.fieldId }),
  };
  const printHref = new URLSearchParams([
    ...Object.entries(at),
    ...(day && !ticked.length ? [['day', day]] : []),
    ...ticked.map((id) => ['record', id]),
    ['print', '1'],
  ]).toString();
  const chooser = `<form class="panel" method="get" data-pick-day>${hidden({ [PICK_LIST_PARAMETER]: '', company })}<label>Records <select name="type">${types.map((one) => `<option value="${h(one.entityId)}"${one === type ? ' selected' : ''}>${h(one.label)}</option>`).join('')}</select></label>${dayField ? ` <label>Their day <select name="by">${type.days.map((one) => `<option value="${h(one.fieldId)}"${one === dayField ? ' selected' : ''}>${h(one.label)}</option>`).join('')}</select></label> <label>Day (empty: all that are open) <input type="date" name="day" value="${h(day ?? '')}"></label>` : ''} <button type="submit">Show</button></form>`;
  const ticks = `<form class="panel" method="get" data-pick-ticks>${hidden(at)}<fieldset><legend>Only these records</legend>${list.records.map((record) => `<label class="stock-number"><input type="checkbox" name="record" value="${h(record.recordId)}"${ticked.includes(record.recordId) ? ' checked' : ''}> ${h(record.name)}${record.day ? ` <small>${h(record.day)}</small>` : ''}</label>`).join('')}</fieldset><button type="submit">Show only the ticked</button></form>`;
  return pageOf(
    title,
    `${choose}${chooser}${facts}${list.rows.length ? `<p class="panel"><a class="primary-action" href="/?${h(printHref)}">Page to print</a> Take with the buttons of each record.</p>` : ''}${sections}${list.records.length ? ticks : ''}${off}`,
  );
}
