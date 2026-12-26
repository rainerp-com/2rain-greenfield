import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import type {
  LinePutBackAsk,
  LinePutBackChoice,
} from '../../packages/runtime/src/line-put-back.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { type Json, entity, field, ns } from './part-for-record-designs.js';
import {
  partForRecordWorld,
  type PartForRecordWorld,
} from './part-for-record-world.js';

/** LINES-FOLLOW-1: the same small steps for every record type whose lines hold
 * and take stock, and one sum of what is held, taken and free. */
export function followingSteps(w: PartForRecordWorld, pool: Pool) {
  const revision = async (type: string, id: string) =>
    (await w.world.read(type, id)).revision;
  /** Goods nobody is named for, on the shelf, at a cost each. */
  const shelve = async (
    item: string,
    quantity: string,
    cost = '2',
    at = w.main,
    /** Yesterday noon where nothing is said. */
    received?: ReturnType<typeof w.now>,
  ) => {
    const name = `Shelf ${randomUUID().slice(0, 8)}`;
    const o = await w.order(name, [{ item, quantity }], false, at);
    await w.receive(
      await w.arrival(
        name,
        o.recordId,
        [{ item, quantity, origin: o.lines[0]!, cost, at }],
        received,
      ),
    );
  };
  const of = (type: string) => {
    const stock = deriveLineStockIds(entity(`${type}_lines`));
    const slipType = `${type}_lines_stock_slip`;
    const add = async (
      record: string,
      item: string,
      needed: string,
      number = '9',
      /** Where the design bills its lines: the price of one. */
      price?: string,
    ) =>
      (
        await w.world.create(
          `${type}_lines`,
          {
            line_number: number,
            description: 'Part',
            needed,
            ...(price && {
              price,
              charge: String(Number(price) * Number(needed)),
            }),
          },
          { parent: record, product: item },
        )
      ).recordId;
    /** A line in words alone, its item chosen later. */
    const describe = async (
      record: string,
      words: string,
      needed: string,
      number: string,
      price: string,
    ) =>
      (
        await w.world.create(
          `${type}_lines`,
          {
            line_number: number,
            description: words,
            needed,
            price,
            charge: String(Number(price) * Number(needed)),
          },
          { parent: record },
        )
      ).recordId;
    /** The item link of these lines, and the action that sets it later. */
    const itemLink = `${ns}relation.${type}_lines_product`;
    const choose = async (
      line: string,
      target: string | null,
      rev?: number,
    ) => {
      const operationId = `${itemLink.replace(':relation.', ':operation.')}_set`;
      const input = {
        recordId: line,
        expectedRevision: rev ?? (await revision(`${type}_lines`, line)),
        target,
      };
      return w.runtime.entry.run(w.manager, (view) =>
        w.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            confirmationGrant: w.runtime.operationMediation.issueOrdinaryGrant(
              view,
              operationId,
              input,
            ),
            idempotencyKey: randomUUID(),
          },
          w.runtime.operationMediation.issueInvocation(view, 'UI', w.scope[2]!),
        ),
      );
    };
    const save = async (line: string, values: Json) =>
      w.world.invoke(`${type}_lines_update`, {
        recordId: line,
        expectedRevision: await revision(`${type}_lines`, line),
        patch: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [
            field(`${type}_lines_${k}`),
            v,
          ]),
        ) as never,
      });
    const write = async (line: string, needed: string | null) => {
      const operationId = `${ns}operation.${type}_lines_${needed === null ? 'archive' : 'update'}`;
      const input = {
        recordId: line,
        expectedRevision: await revision(`${type}_lines`, line),
        ...(needed !== null && {
          patch: { [field(`${type}_lines_needed`)]: needed },
        }),
      };
      return { operationId, input };
    };
    const slip = async (
      record: string,
      quantities?: Readonly<Record<string, string>>,
    ) =>
      w.succeeded(
        await w.press(stock.takeOperationId, {
          recordId: record,
          ...(quantities && {
            quantities: Object.entries(quantities).map(
              ([lineId, quantity]) => ({ lineId, quantity }),
            ),
          }),
        }),
      ).recordId;
    /** The record with its lines, still in its first stage. */
    const start = async (
      name: string,
      parts: readonly (readonly [string, string])[],
      at = w.main,
      price?: string,
    ) => {
      const { recordId } = await w.world.create(
        type,
        { name, ...(price && { currency: 'CAD' }) },
        { customer: w.customer, location: at },
      );
      const lines: string[] = [];
      for (const [k, [item, needed]] of parts.entries())
        lines.push(await add(recordId, item, needed, String(k + 1), price));
      return { recordId, lines };
    };
    return {
      type,
      start,
      stock,
      slipType,
      add,
      describe,
      choose,
      itemLink,
      save,
      slip,
      open: async (...given: Parameters<typeof start>) => {
        const made = await start(...given);
        await w.move(type, made.recordId, 'open');
        return made;
      },
      need: async (line: string, needed: string) =>
        w.succeeded(await save(line, { needed })),
      needs: async (line: string) =>
        Number(
          (await w.world.read(`${type}_lines`, line)).values[
            field(`${type}_lines_needed`)
          ],
        ),
      remove: async (line: string) =>
        w.world.invoke(`${type}_lines_archive`, {
          recordId: line,
          expectedRevision: await revision(`${type}_lines`, line),
        }),
      /** What the page asks when the line goes to `needed`, or is removed. */
      ask: async (line: string, needed: string | null) => {
        const { operationId, input } = await write(line, needed);
        return w.runtime.entry.run(w.manager, (view) =>
          w.runtime.operationGateway.previewLinePutBack(
            view,
            operationId,
            input,
            w.scope[2]!,
          ),
        );
      },
      /** The one yes: `rows` of quantity and place, or what the page filled in. */
      answer: async (
        line: string,
        needed: string | null,
        ask: LinePutBackAsk,
        rows?: LinePutBackChoice['rows'],
        key: string = randomUUID(),
        given?: Awaited<ReturnType<typeof write>>,
      ) => {
        const { operationId, input } = given ?? (await write(line, needed));
        return w.runtime.entry.run(w.manager, (view) =>
          w.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              confirmationGrant:
                needed === null
                  ? w.runtime.operationMediation.issueOrdinaryGrant(
                      view,
                      operationId,
                      input,
                    )
                  : null,
              idempotencyKey: key,
            },
            w.runtime.operationMediation.issueInvocation(
              view,
              'UI',
              undefined,
              undefined,
              undefined,
              {
                told: ask.told,
                rows:
                  rows ??
                  ask.rows.map((row) => ({
                    slipLineId: row.slipLineId,
                    quantity: row.suggested,
                    place: null,
                  })),
              },
            ),
          ),
        );
      },
      write,
      stage: async (record: string) =>
        (await w.world.read(type, record)).values[
          `${ns}derived_state_field.machine.${type}`
        ],
      take: async (
        record: string,
        quantities?: Readonly<Record<string, string>>,
      ) => {
        const id = await slip(record, quantities);
        await w.posted(stock.issueOperationId, id);
        return id;
      },
      confirm: (id: string) => w.posted(stock.issueOperationId, id),
      tryTake: (id: string) => w.post(stock.issueOperationId, id),
      review: (id: string) =>
        w.runtime.entry.run(w.manager, (view) =>
          w.runtime.operationGateway.prepareIssueConfirmation(
            view,
            stock.issueOperationId,
            id,
            w.scope[2]!,
          ),
        ),
    };
  };
  /** At one place: on hand, held in all, and what is free of it. */
  const shelf = async (item: string, at = w.main) => {
    const r = w.table(entity('posted_stock_balance'));
    const c = (name: string) => r.column(field(`posted_stock_balance_${name}`));
    const { rows } = await pool.query<{ n: string }>(
      `SELECT coalesce(sum(${c('posted_quantity')}), 0)::text AS n FROM ${r.name}
        WHERE ${c('item_id')} = $1 AND ${c('location_id')} = $2 AND archived_at IS NULL`,
      [item, at],
    );
    const s = w.table(entity('reservation'));
    const d = (name: string) => s.column(field(`reservation_${name}`));
    const { rows: held } = await pool.query<{ n: string }>(
      `SELECT coalesce(sum(${d('quantity')}), 0)::text AS n FROM ${s.name}
        WHERE ${d('item_id')} = $1 AND ${d('location_id')} = $2
          AND ${d('state')} = $3 AND archived_at IS NULL`,
      [item, at, `${ns}option.reservation_state_active`],
    );
    const here = Number(rows[0]!.n);
    return {
      here,
      held: Number(held[0]!.n),
      free: here - Number(held[0]!.n),
    };
  };
  return { shelve, of, shelf };
}

export async function linesFollowWorld(
  authored: Json,
  slug: string,
  connection: PoolConfig,
  pool: Pool,
) {
  const w = await partForRecordWorld(authored, slug, connection, pool);
  return { ...w, ...followingSteps(w, pool) };
}

/** Saved, or the code and words of the refusal. */
export const refusal = async (work: Promise<unknown>) => {
  try {
    return `saved ${JSON.stringify(await work)}`;
  } catch (error) {
    const { code, reason, cause } = error as {
      code?: string;
      reason?: string;
      cause?: Error;
    };
    assert.ok(error instanceof Error);
    return `${String(code ?? reason)}: ${error.message}${cause ? ` (${cause.message})` : ''}`;
  }
};
