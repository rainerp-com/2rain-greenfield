/**
 * SETS-1 on PostgreSQL: the design of `sets-design.ts`, shipped through the
 * Customize service, and the presses a person makes on its records.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { prepareLineStockWorld } from './line-stock-world.js';
import { comesIn } from './tracked-documents.js';
import {
  editableChange,
  ent,
  fld,
  holdChange,
  NS,
  OFFERS,
  ORDER,
  orderChange,
  PIECES,
  QUIB,
  quibChange,
  rel,
  setsChange,
  STOCK,
  stockChange,
} from './sets-design.js';

export const ISSUE = `${NS}operation.custom_${STOCK}_slip_take`;
export const SLIP = ent(`${STOCK}_slip`);

const { stock: held } = holdChange;
export const MANAGER_COOKIE = {
  headers: { cookie: 'northstar-demo-actor=manager' },
};
/** Held when it is agreed, changeable then, and by which link a line stands. */
export const following = (by: 'quib' | 'thing') => ({
  ...editableChange,
  stock: { ...held, sets: setsChange(by).stock.sets },
});

type Runtime = Awaited<
  ReturnType<typeof prepareLineStockWorld>
>['app']['runtime'];
/** The rows of a list over what an engine says, as the manager reads it. */
export const rowsOfSource = async (runtime: Runtime, source: string) => {
  const read = await runtime.entry.run(MANAGER_COOKIE, (view) => {
    const { surfaces } = view.projections.surface.payload as unknown as {
      surfaces: {
        dataSourceQueryId: string;
        list?: { source?: { sourceId: string } };
      }[];
    };
    const { queries } = view.projections.query.payload as unknown as {
      queries: {
        queryId: string;
        legalEntityScope?: { operand: { parameterId: string } };
      }[];
    };
    const { dataSourceQueryId: queryId } = surfaces.find(
      ({ list }) => list?.source?.sourceId === source,
    )!;
    const scope = queries.find((q) => q.queryId === queryId)?.legalEntityScope
      ?.operand.parameterId;
    return runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId,
      arguments: {
        ...(scope && { [scope]: COMPANY }),
        includeArchived: false,
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: 100,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
          source,
        },
      },
    } as never);
  });
  return read.records.map(({ values }) => values);
};

export type SetsWorld = Awaited<ReturnType<typeof setsWorld>>;
export async function setsWorld(
  connection: Parameters<typeof prepareLineStockWorld>[0],
  pool: Pool,
  slug: string,
  {
    first = [stockChange(), following('quib')],
    then = [],
  }: {
    /** Changes published with the types. */
    readonly first?: readonly unknown[];
    /** Changes published after them, one release each. */
    readonly then?: readonly unknown[];
  } = {},
) {
  const w = await prepareLineStockWorld(connection, pool, slug, {
    host: false,
    lineStock: false,
    before: [
      {
        kind: 'changeSet',
        patches: [...quibChange.patches, ...orderChange.patches, ...first],
      },
      ...then,
    ],
  });
  await w.reloadPlan();
  type Links = Readonly<Record<string, string>>;
  const invoke = (
    local: string,
    input: Record<string, unknown>,
    on = w.world,
  ) => on.invoke(local, input as Record<string, ImmutableJsonValue>);
  const makes = async (
    type: string,
    values: Links,
    links: Links = {},
    company: string = COMPANY,
    on = w.world,
  ) => {
    const recordId = randomUUID();
    w.succeeded(
      await invoke(
        `custom_${type}_create`,
        {
          recordId,
          legalEntityId: company,
          values: Object.fromEntries(
            Object.entries(values).map(([k, v]) => [fld(`${type}_${k}`), v]),
          ),
          relations: Object.fromEntries(
            Object.entries(links).map(([k, v]) => [rel(`${type}_${k}`), v]),
          ),
        },
        on,
      ),
    );
    return recordId;
  };
  /** A parts list: `[how many, item or list]` for each line. */
  const quib = async (
    name: string,
    lines: readonly {
      readonly qty: string;
      readonly item?: string;
      readonly list?: string;
    }[],
    more: { readonly makes?: string; readonly item?: string } = {},
  ) => {
    const recordId = await makes(
      QUIB,
      { name, ...(more.makes && { makes: more.makes }) },
      more.item ? { makes_item: more.item } : {},
    );
    for (const [at, { qty, item, list }] of lines.entries())
      await makes(
        `${QUIB}_lines`,
        { line_number: String(at + 1), qty },
        {
          parent: recordId,
          ...(item && { item }),
          ...(list && { sub_list: list }),
        },
      );
    return recordId;
  };
  const wimble = (name: string) => makes(ORDER, { name }, { take_from: w.van });
  const offer = (
    order: string,
    line: number,
    howMany: string,
    thing: Links,
    price = '100',
  ) =>
    makes(
      OFFERS,
      { line_number: String(line), words: 'Set', how_many: howMany, price },
      { parent: order, ...thing },
    );
  const revision = async (type: string, recordId: string) =>
    Number(
      (
        await pool.query<{ revision: string }>(
          `SELECT revision::text AS revision FROM ${w.table(ent(type))} WHERE record_id = $1`,
          [recordId],
        )
      ).rows[0]!.revision,
    );
  const change = async (
    type: string,
    recordId: string,
    values: Readonly<Record<string, string>>,
  ) =>
    invoke(`custom_${type}_update`, {
      recordId,
      expectedRevision: await revision(type, recordId),
      patch: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [fld(`${type}_${k}`), v]),
      ),
    });
  const act = async (type: string, action: string, recordId: string) =>
    invoke(`custom_${type}_${action}`, {
      recordId,
      expectedRevision: await revision(type, recordId),
    });
  /** The live parts of a record: `[item, how many, line they stand for]`. */
  const pieces = async (order: string) =>
    (
      await pool.query<{ item: string; qty: string; of: string | null }>(
        `SELECT ${w.relation(rel(`${PIECES}_item`))}::text AS item,
                trim_scale(${w.column(ent(PIECES), fld(`${PIECES}_pieces`))})::text AS qty,
                ${w.relation(rel(`${PIECES}_part_of`))}::text AS of
           FROM ${w.table(ent(PIECES))}
          WHERE ${w.relation(rel(`${PIECES}_parent`))} = $1 AND archived_at IS NULL
          ORDER BY ${w.column(ent(PIECES), fld(`${PIECES}_line_number`))}`,
        [order],
      )
    ).rows.map(({ item, qty, of }) => [item, qty, of] as const);
  const slips = async (order: string) =>
    (
      await pool.query<{ id: string; state: string }>(
        `SELECT record_id::text AS id,
                ${w.column(SLIP, `${NS}derived_state_field.machine.custom_${STOCK}_slip`)}::text AS state
           FROM ${w.table(SLIP)}
          WHERE ${w.relation(rel(`${STOCK}_slip_wimble`))} = $1
          ORDER BY record_id`,
        [order],
      )
    ).rows;
  const take = (order: string, on = w.world) =>
    invoke(`custom_${STOCK}_draft_take`, { recordId: order }, on);
  /** Take, read and say yes: what leaves the stock. */
  const takeAll = async (order: string, stock = STOCK) => {
    const made = w.succeeded(
      await invoke(`custom_${stock}_draft_take`, { recordId: order }),
    );
    const issue = `${NS}operation.custom_${stock}_slip_take`;
    w.succeeded(await w.post(await w.review(made.recordId, issue), issue));
    return made.recordId;
  };
  /** So many of these lines only, taken; the slip. */
  const takeOf = async (
    order: string,
    stock: string,
    counts: Readonly<Record<string, string>>,
  ) => {
    const { recordId } = w.succeeded(
      await invoke(`custom_${stock}_draft_take`, {
        recordId: order,
        quantities: Object.entries(counts).map(([lineId, quantity]) => ({
          lineId,
          quantity,
        })),
      }),
    );
    const issue = `${NS}operation.custom_${stock}_slip_take`;
    w.succeeded(await w.post(await w.review(recordId, issue), issue));
    return recordId;
  };
  /** More of an item comes in where the orders take from. */
  const bring = (item: string, many: string) =>
    comesIn(w.world, item, w.van, [['', many]]);
  /** The thing of a saved line, chosen on the page of its record. */
  const choose = async (line: string, thing: string) => {
    const { operationId } = await w.app.runtime.entry.run(
      MANAGER_COOKIE,
      (view) =>
        (
          view.projections.operation.payload as unknown as {
            operations: {
              operationId: string;
              lineStock?: { host: { itemLater?: { setBy: string } } };
            }[];
          }
        ).operations.flatMap(({ lineStock }) =>
          lineStock?.host.itemLater
            ? [{ operationId: lineStock.host.itemLater.setBy }]
            : [],
        )[0]!,
    );
    const input = {
      recordId: line,
      expectedRevision: await revision(OFFERS, line),
      target: thing,
    };
    const { operationGateway, operationMediation } = w.app.runtime;
    return w.app.runtime.entry.run(MANAGER_COOKIE, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          confirmationGrant: operationMediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          ),
          idempotencyKey: randomUUID(),
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
  };
  /** What is held now: `[item, how many]`. */
  const held = async () =>
    (await w.world.list(`${NS}query.reservation_list`))
      .flatMap(({ values }) =>
        String(values[`${NS}field.reservation_state`]).endsWith('_active')
          ? [
              [
                String(values[`${NS}field.reservation_item_id`]),
                Number(values[`${NS}field.reservation_quantity`]),
              ] as const,
            ]
          : [],
      )
      .sort(([a], [b]) => (a < b ? -1 : 1));
  const partId = async (line: string | null, item: string, live = true) =>
    (
      await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${w.table(ent(PIECES))}
          WHERE ${w.relation(rel(`${PIECES}_part_of`))} IS NOT DISTINCT FROM $1
            AND ${w.relation(rel(`${PIECES}_item`))} = $2 AND (archived_at IS NULL) = $3`,
        [line, item, live],
      )
    ).rows[0]!.id;
  /** So many of one item of a slip back, and not sent again. */
  const putBack = async (
    slip: string,
    counts: Readonly<Record<string, string>>,
    stock = STOCK,
  ) => {
    const lines = await pool.query<{ id: string; item: string }>(
      `SELECT record_id::text AS id, ${w.relation(rel(`${stock}_slip_lines_item`))}::text AS item
         FROM ${w.table(ent(`${stock}_slip_lines`))}
        WHERE ${w.relation(rel(`${stock}_slip_lines_parent`))} = $1`,
      [slip],
    );
    const putsBack = `${NS}operation.custom_${stock}_return_put_back`;
    const back = w.succeeded(
      await invoke(`custom_${stock}_draft_put_back`, {
        recordId: slip,
        quantities: lines.rows.flatMap(({ id, item }) =>
          counts[item] ? [{ lineId: id, quantity: counts[item] }] : [],
        ),
        sendAgain: true,
      }),
    ).recordId;
    w.succeeded(await w.post(await w.review(back, putsBack), putsBack));
  };
  /** The sentence a press was refused with. */
  const refused = async (press: Promise<unknown>): Promise<string> => {
    try {
      const result = (await press) as string | { outcome?: string };
      // What a line's own create gives back is its ID.
      assert.ok(typeof result !== 'string', 'it was not refused');
      assert.notEqual(result.outcome, 'succeeded', 'it was not refused');
      return JSON.stringify(result);
    } catch (error) {
      const words: string[] = [];
      for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause)
        words.push(String((e as Error).message ?? e));
      return words.join(' | ');
    }
  };
  /** The right goes from everybody, or comes back. */
  const mayAll = async (permission: string, on: boolean) => {
    const { rowCount } = await pool.query(
      on
        ? `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
            WHERE permission_id = $1`
        : `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
            WHERE permission_id = $1 AND revoked_at IS NULL`,
      [permission],
    );
    assert.ok(rowCount, `no grant of ${permission}`);
  };
  const elsewhere = async () => {
    const company = randomUUID();
    w.succeeded(
      await w.world.invoke('legal_entity_create', {
        recordId: company,
        relations: {},
        values: {
          [`${NS}field.legal_entity_name`]: 'Second company',
          [`${NS}field.legal_entity_code`]: 'SECOND',
          [`${NS}field.legal_entity_is_default`]: false,
          [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
      }),
    );
    return {
      company,
      world: worldOver(
        w.app.runtime,
        w.world.databaseName,
        '',
        w.world.tenantSlug,
        company,
      ),
    };
  };
  return {
    ...w,
    company: COMPANY,
    revision,
    mayAll,
    invoke,
    makes,
    quib,
    wimble,
    offer,
    change,
    act,
    pieces,
    slips,
    takeSlip: take,
    takeAll,
    takeOf,
    bring,
    choose,
    held,
    partId,
    putBack,
    refused,
    elsewhere,
  };
}
