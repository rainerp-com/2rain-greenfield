/** BUY-FROM-LIST-1 and MADE-PLAN-1 as lists with a button (TICK-ACT-1), read and
 * pressed as a person does it: every press sends the fields of the page's own
 * form, changed or not. */
import assert from 'node:assert/strict';

import {
  MADE_PLAN_SOURCE,
  TO_ORDER_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import { expectedSourceIds } from '../../packages/canonical-model/src/expected-source.js';
import { COMPANY } from '../agent/agent-world.js';
import { DREAMS, OUTLOOK } from './expected.js';
import {
  changed,
  entity,
  field,
  ns,
  ORDER,
  relation,
} from './part-for-record-designs.js';
import type { partForRecordService } from './part-for-record-world.js';
import { readyList } from './source-lists.js';
import { tickBoxes, tickFields } from './tick-pages.js';
import { pageText } from './visible-text.js';

type World = Awaited<ReturnType<typeof partForRecordService>>;
type Pool = Parameters<typeof partForRecordService>[4];
export interface Page {
  readonly status: number;
  readonly html: string;
  readonly text: string;
  /** What its form would send now, as it is. */
  readonly sent: Readonly<Record<string, string>>;
  /** The boxes of a page that asks, by question and item. */
  readonly fields: Readonly<Record<string, string>>;
}
const boxes = (page: Page, items: readonly string[]) =>
  tickBoxes(page.html, items);

/** The stage is a column of its own, or one the platform derives. */
export function stageColumn(w: Pick<World, 'storage'>): string {
  const stage = `${ns}derived_state_field.machine.${ORDER}`;
  const stored = w.storage.entities.find((e) => e.entityId === entity(ORDER))!;
  return (stored.columns.find((c) => c.canonicalFieldId === stage) ??
    stored.derivedStateFields.find((d) => d.fieldId === stage))!.physicalName;
}

/** `change` on `design`, and the ready-made list over what must be ordered, or
 * over the plan for made parts, with its button, as Customize offers it: one
 * change that puts both live. Without a change the list is in the design. */
export function withBuyingList(
  design: Record<string, unknown>,
  change?: Readonly<Record<string, unknown>>,
  what: Buying = 'order',
): readonly [Record<string, unknown>, unknown] {
  const list = readyList(LISTS[what].source)(
    change ? changed(design, change) : design,
  );
  if (!change) return [changed(design, list), undefined];
  const members = (of: Readonly<Record<string, unknown>>) =>
    of.kind === 'changeSet' ? (of.patches as readonly unknown[]) : [of];
  return [
    design,
    { kind: 'changeSet', patches: [...members(change), ...members(list)] },
  ];
}
type Buying = 'order' | 'plan' | 'expected' | 'misses' | 'dreams';
const LISTS = {
  order: {
    source: TO_ORDER_SOURCE,
    surface: 'custom_what_to_order',
    button: 'Order',
    asks: ['supplier', 'quantity', 'price', 'currency'],
    once: ['place', 'expected'],
    // The query beneath the list is that of the orders.
    over: ORDER,
  },
  // DEMAND-1: what is likely to come, kept by its own button.
  expected: {
    source: expectedSourceIds(entity(OUTLOOK)).things,
    surface: 'custom_what_is_likely_to_come',
    button: 'Keep as expected',
    asks: [],
    once: [],
    over: OUTLOOK,
  },
  // DEMAND-1: a plan that is only tried, and comes true.
  dreams: {
    source: expectedSourceIds(entity(OUTLOOK)).plans,
    surface: 'custom_plans_to_try',
    button: 'Take it over',
    asks: [],
    once: [],
    over: DREAMS,
  },
  // DEMAND-1: how far off the numbers were, taken as the spare amount.
  misses: {
    source: expectedSourceIds(entity(OUTLOOK)).misses,
    surface: 'custom_how_far_off',
    button: 'Take as spare amount',
    asks: ['spare'],
    once: [],
    over: OUTLOOK,
  },
  plan: {
    source: MADE_PLAN_SOURCE,
    surface: 'custom_plan_for_made_parts',
    button: 'Make the drafts',
    asks: ['quantity', 'supplier', 'price', 'currency'],
    once: ['place', 'madeAt', 'expected'],
    over: ORDER,
  },
} as const;
/** What stands under each heading of a row of the list. */
const cells = (row: string): Record<string, string> =>
  Object.fromEntries(
    [
      ...row.matchAll(
        /<t[dh][^>]*data-column-label="([^"]*)"[^>]*>([\s\S]*?)<\/t[dh]>/gu,
      ),
    ].map(([, label, cell]) => [label!, pageText(cell!).trim()]),
  );

/**
 * "Order" over the list of what must be ordered, or "Make the drafts" over the
 * plan. A page that asks has its boxes under the names `<question>_<item>`
 * (`quantity_…`) and, for one answer for all, `<question>`.
 */
export function buyingPages(w: World, pool: Pool, what: Buying = 'order') {
  const own = LISTS[what];
  const at = (surface: string) => {
    const url = new URL('/', w.origin);
    url.searchParams.set('surface', `${ns}surface.${surface}`);
    return url;
  };
  const worklist = at('item_buying_list');
  worklist.searchParams.set(
    `${ns}parameter.item_buying_list_legal_entity_scope`,
    COMPANY,
  );
  const url = at(`${own.surface}_list`);
  url.searchParams.set(
    `${ns}parameter.${own.over}_list_legal_entity_scope`,
    COMPANY,
  );
  /** The name a box has on the page, by the question and the item. */
  const boxOf = (name: string): string => {
    const [question, item] = name.split('_') as [string, string | undefined];
    const once = own.once as readonly string[];
    const index = once.indexOf(question);
    if (item === undefined) return index < 0 ? name : `once_${String(index)}`;
    const inRow = (own.asks as readonly string[]).indexOf(question);
    return inRow < 0 ? name : `row_${String(once.length + inRow)}_${item}`;
  };
  const named = (fields: Readonly<Record<string, string>>) => {
    const all = [...own.once, ...own.asks];
    return Object.fromEntries(
      Object.entries(fields).flatMap(([name, value]) => {
        const [, kind, index, item] =
          /^(once|row)_(\d+)(?:_([0-9a-f-]{36}))?$/u.exec(name) ?? [];
        return kind
          ? [[`${all[Number(index)]!}${item ? `_${item}` : ''}`, value]]
          : [];
      }),
    );
  };
  const answer = async (
    to: URL,
    body?: Readonly<Record<string, string>>,
    actor = 'manager',
  ): Promise<Page> => {
    const response = await fetch(to, {
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: to.origin }),
      },
      ...(body && {
        method: 'POST',
        redirect: 'manual' as const,
        body: new URLSearchParams(body),
      }),
    });
    const html = await response.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    const form = /name="tickStep"/u.test(main)
      ? tickFields(main, /type="hidden" name="tickButton"/u)
      : {};
    return {
      status: response.status,
      html: main,
      text: pageText(main),
      sent: form,
      fields: named(form),
    };
  };
  const orders = w.table(entity(ORDER));
  const lines = w.table(entity(`${ORDER}_lines`));
  /** The page that asks: what the row starts with, unless it is typed over. */
  const typedOver = (page: Page, typed: Readonly<Record<string, string>>) => ({
    ...page.sent,
    ...Object.fromEntries(
      Object.entries(typed).map(([name, value]) => [boxOf(name), value]),
    ),
  });
  return {
    worklist: (actor?: string) => answer(worklist, undefined, actor),
    open: (actor?: string) => answer(url, undefined, actor),
    /** Whether an item has a box to tick. */
    box: (page: Page, item: string) => `tick_${item}` in boxes(page, [item]),
    /** Ticks these items and presses the button: the page that asks. */
    ask: (page: Page, items: readonly string[], actor?: string) =>
      answer(url, { tickButton: own.button, ...boxes(page, items) }, actor),
    /** The button, with boxes nobody offered. */
    press: (ticked: Readonly<Record<string, string>>, actor?: string) =>
      answer(url, { tickButton: own.button, ...ticked }, actor),
    /** Reads what will happen, with what is typed over what it starts with. */
    read: (
      page: Page,
      typed: Readonly<Record<string, string>> = {},
      actor?: string,
    ) => answer(url, { ...typedOver(page, typed), tickStep: 'review' }, actor),
    /** The yes of a page that was read. */
    confirm: (page: Page, actor?: string) =>
      answer(url, { ...page.sent, tickStep: 'press' }, actor),
    /** The row of an item on the list, under its headings. */
    row(page: Page, sku: string): Record<string, string> {
      const found = [...page.html.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
        .map(([row]) => row)
        .filter((row) => row.includes(`${sku} · `));
      assert.equal(
        found.length,
        1,
        `${sku} is on the page ${String(found.length)} times`,
      );
      return cells(found[0]!);
    },
    /** Every stored line of an item on any order, oldest first. */
    async stored(item: string) {
      const h = (local: string) =>
        `o.${orders.column(field(`${ORDER}_${local}`))}`;
      const l = (local: string) =>
        `l.${lines.column(field(`${ORDER}_lines_${local}`))}`;
      const { rows } = await pool.query<Record<string, string | null>>(
        `SELECT ${h('name')} AS name, ${h('currency')} AS currency,
                trim_scale(${l('requested')})::text AS quantity,
                trim_scale(${l('unit_rate')})::text AS price,
                ${l('amount')}::text AS amount, ${l('unit')} AS unit,
                o.${orders.link(relation(`${ORDER}_supplier`))}::text AS supplier,
                o.${orders.link(relation(`${ORDER}_location`))}::text AS place,
                ${expectedColumn()} AS expected,
                split_part(o.${stageColumn(w)}, '_orders_', 2) AS state
           FROM ${lines.name} l JOIN ${orders.name} o
             ON o.record_id = l.${lines.link(relation(`${ORDER}_lines_parent`))}
          WHERE l.${lines.link(relation(`${ORDER}_lines_product`))} = $1
            AND l.archived_at IS NULL AND o.archived_at IS NULL
          ORDER BY name, ${l('line_number')}`,
        [item],
      );
      return rows;
    },
    async count() {
      const { rows } = await pool.query<{ n: string }>(
        `SELECT (SELECT count(*) FROM ${orders.name})::text || '/' || (SELECT count(*) FROM ${lines.name})::text AS n`,
      );
      return rows[0]!.n;
    },
  };
  function expectedColumn() {
    const day = w.storage.entities
      .find((e) => e.entityId === entity(ORDER))!
      .columns.find(
        (c) => c.canonicalFieldId === field(`${ORDER}_expected_on`),
      );
    return day ? `o.${day.physicalName}::text` : 'NULL::text';
  }
}
