/** BUY-FROM-LIST-1: "Order from this list", read and pressed as a person does
 * it: every press sends the fields of the page's own form, changed or not. */
import assert from 'node:assert/strict';

import { COMPANY } from '../agent/agent-world.js';
import {
  entity,
  field,
  ns,
  ORDER,
  relation,
} from './part-for-record-designs.js';
import type { partForRecordService } from './part-for-record-world.js';

type World = Awaited<ReturnType<typeof partForRecordService>>;
type Pool = Parameters<typeof partForRecordService>[4];
export interface Page {
  readonly status: number;
  readonly html: string;
  readonly text: string;
  /** The names and values its form would send now. */
  readonly fields: Readonly<Record<string, string>>;
}

const plain = (html: string) =>
  html
    .replace(/<(?:style|script)\b[\s\S]*?<\/(?:style|script)\b[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    // Last, so that an escaped entity is decoded once, not twice.
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ');
const attribute = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
function fieldsOf(main: string): Record<string, string> {
  const form = /<form method="post">[\s\S]*?<\/form>/u.exec(main)?.[0] ?? '';
  const found: Record<string, string> = {};
  for (const [tag] of form.matchAll(/<input[^>]*>/gu)) {
    const name = attribute(tag, 'name');
    if (
      name &&
      (attribute(tag, 'type') !== 'checkbox' || / checked/u.test(tag))
    )
      found[name] = attribute(tag, 'value') ?? '';
  }
  for (const [select] of form.matchAll(/<select[\s\S]*?<\/select>/gu))
    found[attribute(select, 'name')!] =
      / value="([^"]*)" selected/u.exec(select)?.[1] ?? '';
  return found;
}

/** The stage is a column of its own, or one the platform derives. */
export function stageColumn(w: Pick<World, 'storage'>): string {
  const stage = `${ns}derived_state_field.machine.${ORDER}`;
  const stored = w.storage.entities.find((e) => e.entityId === entity(ORDER))!;
  return (stored.columns.find((c) => c.canonicalFieldId === stage) ??
    stored.derivedStateFields.find((d) => d.fieldId === stage))!.physicalName;
}

/** `what`: that page, or MADE-PLAN-1's plan beside it. */
export function buyingPages(w: World, pool: Pool, what: '1' | 'plan' = '1') {
  const url = new URL('/', w.origin);
  url.searchParams.set('surface', `${ns}surface.item_buying_list`);
  url.searchParams.set(
    `${ns}parameter.item_buying_list_legal_entity_scope`,
    COMPANY,
  );
  const orderUrl = new URL(url);
  orderUrl.searchParams.set('order', what);
  const answer = async (
    at: URL,
    body?: Record<string, string>,
    actor = 'manager',
  ): Promise<Page> => {
    const response = await fetch(at, {
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: at.origin }),
      },
      ...(body && {
        method: 'POST',
        redirect: 'manual' as const,
        body: new URLSearchParams(body),
      }),
    });
    const html = await response.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return {
      status: response.status,
      html: main,
      text: plain(main),
      fields: fieldsOf(main),
    };
  };
  const orders = w.table(entity(ORDER));
  const lines = w.table(entity(`${ORDER}_lines`));
  return {
    list: (actor?: string) => answer(url, undefined, actor),
    open: (actor?: string) => answer(orderUrl, undefined, actor),
    /** Step 1: tick these items, with another supplier where one is named. */
    review: (
      page: Page,
      picks: Readonly<Record<string, string | null>>,
      actor?: string,
    ) =>
      answer(
        orderUrl,
        {
          ...page.fields,
          ...Object.fromEntries(
            Object.entries(picks).flatMap(([item, supplier]) => [
              [`pick_${item}`, 'yes'],
              ...(supplier === null ? [] : [[`from_${item}`, supplier]]),
            ]),
          ),
        },
        actor,
      ),
    /** Step 2: confirm what the review shows, or what was typed over it. */
    confirm: (
      page: Page,
      typed: Readonly<Record<string, string>> = {},
      actor?: string,
      step = 'make',
    ) => answer(orderUrl, { ...page.fields, ...typed, buyStep: step }, actor),
    /** The row of an item on the first step, as words. */
    row(page: Page, sku: string) {
      const found = [...page.html.matchAll(/<tr>[\s\S]*?<\/tr>/gu)]
        .map(([row]) => row)
        .filter((row) => row.includes(`${sku} · `));
      assert.equal(
        found.length,
        1,
        `${sku} is on the page ${String(found.length)} times`,
      );
      return Object.fromEntries(
        [...found[0]!.matchAll(/<td data-label="([^"]*)">([\s\S]*?)<\/td>/gu)]
          .filter(([, label]) => !['Supplier', 'Order'].includes(label!))
          .map(([, label, cell]) => [label!, plain(cell!).trim()]),
      );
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
