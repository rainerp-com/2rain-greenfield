import {
  exactDecimal,
  exactUnits,
  MadePlanRefusal,
  partsFor,
  planMade,
  roundedUp,
  type BuyingFacts,
  type MadePlanRead,
  type PlanItem,
  type PlanRow,
  type WorkToMake,
} from '../../../packages/canonical-model/src/index.js';
import { escapeHtml } from './html.js';
import {
  buyingRow,
  isRecordId,
  uncountedWords,
  type BuyingItem,
  type BuyingRow,
  type Named,
} from './order-from-list.js';

/**
 * MADE-PLAN-1, "Plan for made parts": what the open orders still need to be
 * made and bought, one page, and the drafts a person ticks. This file joins the
 * figures, holds the forms and their words; the arithmetic is
 * `canonical-model/src/made-plan.ts`, the drafts for suppliers go the way of
 * "Order from this list".
 */
export const PLAN_FOR_MADE = 'plan';
/** Items of one company looked at. More are never left out in silence. */
export const MOST_ITEMS = 2000;
export const WORK_FIELD = 'work_';

/** What the plan makes, as the gateway says it. */
export interface PlanInto {
  readonly entityId: string;
  readonly placeEntityId: string | null;
  readonly due: boolean;
  readonly neededOn: boolean;
  readonly quantityPlaces: number;
  readonly partPlaces: number;
  readonly createOperationIds: readonly string[];
}
export interface MadeRow {
  readonly item: BuyingItem;
  readonly plan: PlanRow;
  readonly facts: BuyingFacts;
}
export interface MadePage {
  readonly rows: ReadonlyMap<string, MadeRow>;
  /** What one of each item takes, and the names a draft's lines get. */
  readonly parts: (listId: string, quantity: string) => WorkToMake['parts'];
}

/** The plan over the worklist's figures, or the sentence that stands instead. */
export function madePage(
  items: ReadonlyMap<string, BuyingItem & { readonly stocked: boolean }>,
  facts: ReadonlyMap<string, BuyingFacts>,
  read: Exclude<MadePlanRead, 'withheld'>,
  into: PlanInto,
): MadePage | { readonly refused: string } {
  if ('refused' in read) return read;
  const own: PlanItem[] = [...items.values()].map((item) => {
    const fact = facts.get(item.itemId)!;
    const row = buyingRow(item, fact);
    return {
      itemId: item.itemId,
      name: item.name,
      usable: item.usable,
      onOrder: row.onOrder,
      promised: exactDecimal(
        exactUnits(item.promised) +
          exactUnits(read.promisedMore.get(item.itemId) ?? '0'),
      ),
      drafted: fact.drafted,
      leadDays: fact.leadTimeDays,
      uncounted:
        read.uncounted.get(item.itemId) ??
        (fact.uncounted.length ? uncountedWords(fact.uncounted) : null),
      stocked: item.stocked,
    };
  });
  try {
    const planned = planMade({ ...read, items: own });
    return {
      rows: new Map(
        planned.map((plan) => [
          plan.itemId,
          {
            plan,
            item: items.get(plan.itemId)!,
            facts: facts.get(plan.itemId)!,
          },
        ]),
      ),
      parts: (listId, quantity) =>
        partsFor(read.lists, listId, quantity, into.partPlaces).map((p) => {
          const item = items.get(p.itemId);
          return {
            itemId: p.itemId,
            item: (item?.name ?? 'An item').slice(0, 240),
            unit: item?.unit ?? '',
            quantity: p.quantity,
          };
        }),
    };
  } catch (error) {
    if (error instanceof MadePlanRefusal) return { refused: error.message };
    throw error;
  }
}

/** What a person read of one row: anything else, and nothing is made of it. */
export const planBasis = ({ plan }: MadeRow, page: MadePage) =>
  [
    plan.act,
    plan.missing,
    plan.neededBy ?? '',
    plan.latest ?? '',
    plan.unclear?.kind ?? '',
    plan.listId === null
      ? ''
      : page
          .parts(plan.listId, '1')
          .map((p) => `${p.itemId}:${p.quantity}`)
          .join(','),
  ].join('/');
/** A row of the plan as "Order from this list" reads one. */
export const plannedRow = (made: MadeRow, page: MadePage): BuyingRow => ({
  ...buyingRow(made.item, made.facts),
  proposed: made.plan.unclear ? '0' : made.plan.missing,
  planned: planBasis(made, page),
});

// ---- Drafts that make something -------------------------------------------
/** What a person typed for one draft, and what they had read then. */
export interface TypedWork {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: string;
  readonly due: string;
  readonly placeId: string;
  readonly basis: string;
}
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export function typedWorks(
  submission: Readonly<Record<string, string>>,
): TypedWork[] {
  const found = new Map<string, Record<string, string>>();
  for (const [key, value] of Object.entries(submission)) {
    const match = new RegExp(
      `^${WORK_FIELD}(${ID})_(name|quantity|due|place|basis)$`,
      'u',
    ).exec(key);
    if (match)
      found.set(match[1]!, {
        ...found.get(match[1]!),
        [match[2]!]: value.trim(),
      });
  }
  return [...found].map(([itemId, w]) => ({
    itemId,
    name: w.name ?? '',
    quantity: w.quantity ?? '',
    due: w.due ?? '',
    placeId: w.place ?? '',
    basis: w.basis ?? '',
  }));
}
export interface ReviewedWork {
  readonly made: MadeRow;
  readonly typed: TypedWork;
}
const QUANTITY = /^\d{1,20}(?:\.\d{1,9})?$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const none = (quantity: string) =>
  QUANTITY.test(quantity) && exactUnits(quantity) === 0n;
export const keptWorks = (works: readonly ReviewedWork[]) =>
  works.filter((w) => !none(w.typed.quantity));

/** What a draft starts with. */
export const startWork = (
  made: MadeRow,
  page: MadePage,
  into: PlanInto,
  today: string,
  places: readonly Named[],
  mark: string,
): ReviewedWork => ({
  made,
  typed: {
    itemId: made.item.itemId,
    name: `${made.item.name.slice(0, 200)} ${today}`,
    quantity: roundedUp(made.plan.missing, into.quantityPlaces),
    due: made.plan.neededBy ?? '',
    placeId: places.length === 1 ? places[0]!.recordId : '',
    basis: `${planBasis(made, page)}|${mark}`,
  },
});

export const workProblems = (
  works: readonly ReviewedWork[],
  into: PlanInto,
): string[] =>
  keptWorks(works).flatMap(({ made, typed }) => {
    const say = (sentence: string) => `${made.item.name}: ${sentence}`;
    const [, fraction = ''] = typed.quantity.split('.');
    return [
      ...(typed.name === '' || typed.name.length > 240
        ? [say('give the draft a name of at most 240 characters.')]
        : []),
      ...(!QUANTITY.test(typed.quantity) ||
      fraction.replace(/0+$/u, '').length > into.quantityPlaces
        ? [
            say(
              `type how many to make, ${into.quantityPlaces ? `with at most ${String(into.quantityPlaces)} places after the point` : 'as a whole number'}, or 0 to leave it out.`,
            ),
          ]
        : []),
      ...(into.due &&
      typed.due !== '' &&
      (!DAY.test(typed.due) || Number.isNaN(Date.parse(typed.due)))
        ? [say('type the day it is needed as YYYY-MM-DD, or leave it empty.')]
        : []),
      ...(into.placeEntityId && !isRecordId(typed.placeId)
        ? [say('choose the place.')]
        : []),
    ];
  });

export const worksToMake = (
  works: readonly ReviewedWork[],
  page: MadePage,
  into: PlanInto,
): WorkToMake[] =>
  keptWorks(works).map(({ made, typed }) => ({
    itemId: made.item.itemId,
    name: typed.name,
    quantity: exactDecimal(exactUnits(typed.quantity)),
    due: into.due && typed.due !== '' ? typed.due : null,
    placeId: into.placeEntityId ? typed.placeId : null,
    listId: made.plan.listId!,
    parts: page.parts(made.plan.listId!, typed.quantity),
  }));

// ---- The page ---------------------------------------------------------------
const cell = (label: string, html: string) =>
  `<td data-label="${label}">${html}</td>`;
const table = (heads: readonly string[], rows: readonly string[]) =>
  `<table><thead><tr>${heads.map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const count = (row: MadeRow, quantity: string) =>
  escapeHtml(`${quantity}${row.item.unit ? ` ${row.item.unit}` : ''}`);
export const itemName = ({ item }: MadeRow) =>
  item.sku ? `${item.sku} · ${item.name}` : item.name;

/** The latest day, or why there is none; a day that is gone is said to be. */
export function latestWords({ plan, item }: MadeRow, today: string): string {
  if (plan.missing === '0') return '—';
  const part =
    plan.undated !== '0' && plan.undated !== plan.missing
      ? `; ${plan.undated} of it has no day`
      : '';
  if (plan.latest !== null)
    return `${plan.latest}${plan.latest < today ? ' (late)' : ''}${part}`;
  return plan.noDay === 'noLead'
    ? `Not known: ${item.name} has no lead time. Needed by ${plan.neededBy!}${part}`
    : 'Not known: no day is given';
}
export const unclearWords = ({ plan, item }: MadeRow): string =>
  plan.unclear === null
    ? ''
    : plan.unclear.kind === 'lists'
      ? `${item.name} has more than one parts list: ${plan.unclear.names.map((n) => `“${n}”`).join(', ')}. Mark one as the default, or archive the others.`
      : plan.unclear.kind === 'unit'
        ? `${plan.unclear.line} cannot be counted in ${item.unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
        : `${item.name} is not kept in stock, so it is not planned.`;

const HEADS = [
  'Item',
  'Needed for made parts',
  'On hand',
  'Promised',
  'On the way',
  'On drafts',
  'Missing',
  'Order or start by',
];
export interface PlanWords {
  readonly today: string;
  readonly workLabel: string;
  readonly orderLabel: string;
  readonly mayMake: boolean;
  readonly mayOrder: boolean;
  readonly neededOn: boolean;
  readonly cut: readonly string[];
  readonly problems: readonly string[];
  readonly chosen: ReadonlySet<string> | null;
  readonly links: {
    readonly list: string;
    readonly record: (entityId: string, recordId: string) => string | null;
  };
  /** The select of a supplier, as "Order from this list" shows it. */
  readonly supplier: (row: MadeRow) => string;
  readonly step: string;
  readonly pick: string;
  /** Records on the way to make an item, by item. */
  readonly making: ReadonlyMap<
    string,
    readonly { readonly html: string; readonly draft: boolean }[]
  >;
}
export function renderPlan(page: MadePage, words: PlanWords): string {
  const rows = [...page.rows.values()];
  const open = rows.filter((r) => r.plan.missing !== '0' && !r.plan.unclear);
  const unclear = rows.filter((r) => r.plan.unclear);
  const covered = rows.filter((r) => r.plan.missing === '0' && !r.plan.unclear);
  const figures = (row: MadeRow) => {
    const making = words.making.get(row.item.itemId) ?? [];
    return (
      cell('Item', escapeHtml(itemName(row))) +
      cell('Needed for made parts', count(row, row.plan.needed)) +
      cell('On hand', count(row, row.plan.onHand)) +
      cell('Promised', count(row, row.plan.promised)) +
      cell(
        'On the way',
        `${count(row, row.plan.onTheWay)}${making.map((m) => `<br>${m.html}`).join('')}`,
      ) +
      cell('On drafts', count(row, row.plan.drafted)) +
      cell('Missing', `<strong>${count(row, row.plan.missing)}</strong>`) +
      cell('Order or start by', escapeHtml(latestWords(row, words.today)))
    );
  };
  const mayDraft = (row: MadeRow) =>
    row.plan.act === 'make' ? words.mayMake : words.mayOrder;
  const act = (row: MadeRow) =>
    row.plan.act === 'make'
      ? escapeHtml(`Make: a draft of “${words.workLabel}”`)
      : mayDraft(row)
        ? `Buy from ${words.supplier(row)}`
        : 'Buy';
  const drafting = words.mayMake || words.mayOrder;
  const body = !open.length
    ? '<p>Nothing is missing for the open orders.</p>'
    : table(
        [...(drafting ? ['Draft'] : []), ...HEADS, 'How'],
        open.map(
          (row) =>
            `<tr>${
              drafting
                ? cell(
                    'Draft',
                    mayDraft(row)
                      ? `<input type="checkbox" name="${words.pick}${row.item.itemId}" value="yes" aria-label="Draft ${escapeHtml(row.item.name)}"${words.chosen?.has(row.item.itemId) ? ' checked' : ''}>`
                      : '—',
                  )
                : ''
            }${figures(row)}${cell('How', act(row))}</tr>`,
        ),
      );
  const form =
    open.length && drafting
      ? `<form method="post"><input type="hidden" name="${words.step}" value="review">${body}<p>Next you read the drafts and can change them. Nothing is made yet.</p><button type="submit">Read the drafts</button></form>`
      : body;
  const missingRight = [
    ...(words.mayMake ? [] : [words.workLabel]),
    ...(words.mayOrder ? [] : [words.orderLabel]),
  ];
  return `<header class="surface-heading"><div><h1>Plan for made parts</h1></div></header>${
    words.problems.length
      ? `<section class="panel" role="alert" aria-label="Not yet"><h2>Not yet</h2><ul>${words.problems.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
      : ''
  }<p>Missing = needed for made parts + promised − on hand − on the way − on drafts, for each item, through every level of the parts lists. “Promised” is what open orders and open work take themselves. What is on the way counts whatever day it comes. A minimum is not looked at here: see “Order from this list”.</p>${
    words.neededOn
      ? ''
      : '<p>No day of the orders is named in Customize, so no latest day is known.</p>'
  }${words.cut.map((s) => `<p>${escapeHtml(s)}</p>`).join('')}${
    missingRight.length
      ? `<p>You may read this plan but not make ${missingRight.map((l) => `“${escapeHtml(l)}”`).join(' or ')}.</p>`
      : ''
  }<section class="panel" aria-label="Missing"><h2>Missing</h2>${form}</section>${
    unclear.length
      ? `<section class="panel" aria-label="Not planned"><h2>Not planned</h2>${table(
          ['Item', 'Why'],
          unclear.map(
            (row) =>
              `<tr>${cell('Item', escapeHtml(itemName(row)))}${cell('Why', escapeHtml(unclearWords(row)))}</tr>`,
          ),
        )}</section>`
      : ''
  }${
    covered.length
      ? `<section class="panel" aria-label="Covered"><h2>Covered</h2>${table(
          HEADS,
          covered.map((row) => `<tr>${figures(row)}</tr>`),
        )}</section>`
      : ''
  }<p>Hours are not planned here.</p><p><a href="${escapeHtml(words.links.list)}">Back to the list</a></p>`;
}

/** The drafts that make something, as the review shows them. */
export function renderWorks(
  works: readonly ReviewedWork[],
  page: MadePage,
  into: PlanInto,
  places: readonly Named[],
  label: string,
): string {
  const input = (name: string, value: string, says: string, more = '') =>
    `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(says)}"${more}>`;
  return works
    .map(({ made, typed }) => {
      const at = `${WORK_FIELD}${typed.itemId}`;
      const { name } = made.item;
      const field = (says: string, html: string) =>
        `<p><label>${escapeHtml(says)} ${html}</label></p>`;
      const parts = QUANTITY.test(typed.quantity)
        ? page.parts(made.plan.listId!, typed.quantity)
        : [];
      return `<section class="panel" aria-label="${escapeHtml(`${label} for ${name}`)}"><h2>${escapeHtml(`Make ${name}`)}</h2><input type="hidden" name="${at}_basis" value="${escapeHtml(typed.basis)}">${field('Name', input(`${at}_name`, typed.name, `Name of the draft for ${name}`, ' maxlength="240"'))}${field(`How many${made.item.unit ? ` (${made.item.unit})` : ''}`, input(`${at}_quantity`, typed.quantity, `How many ${name} to make`, ' inputmode="decimal" autocomplete="off"'))}${
        into.due
          ? field(
              'Needed by',
              input(
                `${at}_due`,
                typed.due,
                `Day ${name} is needed`,
                ' type="date"',
              ),
            )
          : ''
      }${
        into.placeEntityId
          ? field(
              'Place',
              `<select name="${at}_place" aria-label="${escapeHtml(`Where ${name} is made`)}"><option value="">Choose…</option>${places.map((p) => `<option value="${p.recordId}"${p.recordId === typed.placeId ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>`,
            )
          : ''
      }${
        parts.length
          ? `<p>Its lines, for this number:</p>${table(
              ['Part', 'Quantity'],
              parts.map(
                (p) =>
                  `<tr>${cell('Part', escapeHtml(p.item))}${cell('Quantity', escapeHtml(`${p.quantity}${p.unit ? ` ${p.unit}` : ''}`))}</tr>`,
              ),
            )}`
          : '<p>Its parts list has no lines, so the draft gets none.</p>'
      }</section>`;
    })
    .join('');
}
