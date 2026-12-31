import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import type { countBooks, Counted, Step } from './count-books-world.js';

type Counts = Awaited<ReturnType<typeof countBooks>>;

/** COUNT-ORDER-1: counts of one shelf posted in any order, and what the ledger
 * holds afterwards, added up in PostgreSQL and never read from a page. */
export function countOrder(
  pool: Pool,
  storage: StorageTargetPayloadV1,
  c: Counts,
  place: string,
  company: string = COMPANY,
) {
  const entity = (local: string) =>
    storage.entities.find(({ entityId }) =>
      entityId.endsWith(`:entity.${local}`),
    )!;
  const movement = entity('inventory_movement');
  const m = (name: string) =>
    fulfillmentColumn(movement, `inventory_movement_${name}`);
  const onHand = async (item: string, at = place, number?: string) =>
    (
      await pool.query<{ held: string }>(
        `SELECT trim_scale(coalesce(sum(${m('quantity_delta')}),0))::text AS held
           FROM ${fulfillmentTable(movement)}
          WHERE ${m('item_id')}=$1 AND ${m('location_id')}=$2
            AND ${movement.legalEntity!.column}=$4
            AND ($3::text IS NULL OR ${number === undefined ? '$3' : m('tracking_number')}=$3)`,
        [item, at, number ?? null, company],
      )
    ).rows[0]!.held;
  /** Posts what was reviewed, as a person who read what the page said. */
  const post = async (step: Step) => {
    const shown = await c.preview(step);
    return c.confirm(step, shown);
  };
  /** 'posted', or the code and the words of the refusal. */
  const outcome = async (step: Step) => {
    try {
      assert.equal((await post(step)).outcome, 'succeeded');
      return { code: 'posted', words: '' };
    } catch (error) {
      assert.ok(error instanceof InventoryPostingError, String(error));
      return {
        code: error.code as string,
        words: String(error.details.sentence ?? error.message),
      };
    }
  };
  /** Return to counting: the count as it stands then. */
  const reopen = async (step: Step) => ({
    recordId: step.recordId,
    revision: await c.command('reopen', step.recordId, step.expectedRevision),
  });
  /** Review pressed: the count to post, or the code and words of a refusal. */
  const reviewing = async (count: Parameters<Counts['review']>[0]) => {
    try {
      return { code: 'reviewed', words: '', step: await c.review(count) };
    } catch (error) {
      assert.ok(error instanceof InventoryPostingError, String(error));
      const words = String(error.details.sentence ?? error.message);
      return { code: error.code as string, words, step: null };
    }
  };
  /** One line taken off a count, as Remove and Save do it. */
  const removeLine = async (line: string) => {
    const made = await c.archive('stock_count_line', line);
    assert.equal(made.outcome, 'succeeded');
  };
  /** What a refused Post offers instead, as the page's button. */
  const wayOut = async (step: Step) => {
    const shown = await c.preview(step);
    assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
    return shown.ways?.[0] ?? null;
  };
  /** That button pressed: the count as it is then, still reviewed. */
  const takeOut = async (
    step: Step,
    key: string = randomUUID(),
    way?: Awaited<ReturnType<typeof wayOut>>,
  ): Promise<Step> => {
    const offered = way ?? (await wayOut(step));
    assert.ok(offered, 'no way out is offered');
    const done = await c.press(offered.operationId, offered.input, key);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { ...step, expectedRevision: done.readBack!.revision };
  };
  /** Goods written down by hand: `at` when they came or went. */
  const adjust = async (
    item: string,
    quantity: string,
    options: {
      location?: string;
      number?: string;
      unit?: string;
      at?: string;
    } = {},
  ) => {
    const { at, ...line } = options;
    const step = await c.adjustment([{ item, quantity, ...line }], 'FOUND', at);
    assert.equal((await post(step)).outcome, 'succeeded');
  };
  /** Two counts of the same shelf, both read before either is posted. */
  const pair = async (
    monday: readonly Counted[],
    tuesday: readonly Counted[] = monday,
    location = place,
  ) => ({
    monday: await c.reviewed(monday, { location }),
    tuesday: await c.reviewed(tuesday, { location }),
  });
  const count = entity('stock_count');
  const field = (name: string) =>
    fulfillmentColumn(count, `stock_count_${name}`);
  const numberOf = async (step: Step) =>
    (
      await pool.query<{ number: string }>(
        `SELECT ${field('number')} AS number FROM ${fulfillmentTable(count)} WHERE record_id=$1`,
        [step.recordId],
      )
    ).rows[0]!.number;
  return {
    adjust,
    count,
    field,
    numberOf,
    onHand,
    outcome,
    pair,
    post,
    removeLine,
    reopen,
    reviewing,
    takeOut,
    wayOut,
  };
}

/** An item kept in another unit than a piece. */
export const itemIn = async (
  world: Pick<AgentWorld, 'invoke'>,
  ns: string,
  unit: string,
) => {
  const recordId = randomUUID();
  const made = await world.invoke('item_create', {
    recordId,
    relations: {},
    values: {
      [ns + 'field.item_sku']: 'IN-' + unit,
      [ns + 'field.item_name']: 'Kept in ' + unit,
      [ns + 'field.item_base_unit']: unit,
    },
  });
  assert.equal(made.outcome, 'succeeded');
  return recordId;
};
