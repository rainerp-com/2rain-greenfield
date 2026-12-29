// postgres-suite: postgres-850 (estimate 200 s)
/**
 * LIST-SPEED-1: a list that works figures out stays fast, for a record type no
 * code names (kilns) and for the built-in items. Not a time is asked, which
 * hangs on the machine, but what PostgreSQL read to answer, by its own account
 * (EXPLAIN ANALYZE): a page finds the lines of its records by an index, and a
 * view that keeps rows by a figure reads the lines once for all of them. A
 * figure that loses its index reads the whole table for every row, and is red.
 * Beside it the figures themselves, added up apart from the list's statement.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { stockListRows } from '../../packages/postgres-provider/src/buying-needs.js';
import { SharedListContractError } from '../../packages/runtime/src/list-behavior/index.js';
import {
  BUYING,
  cursorAt,
  DAYS_LATE,
  FIGURE,
  figureListsRelease,
  fillFigureLists,
  FIRING,
  GLAZE,
  KILN,
  KILNS,
  listAsker,
  LOAD,
  NICKNAME,
  SALES,
  STOCK,
  tableOf,
  type ListAsk,
} from '../helpers/figure-lists-world.js';
import { field, relation } from '../helpers/role-reads-fixture.js';
import { COMPANY } from '../agent/agent-world.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { writableColumns } from '../helpers/unit-stock-world.js';

const RECORDS = 1_000;
const LINES = RECORDS * 10;
const N = 'northstar.app:';

interface PlanNode {
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly 'Rows Removed by Index Recheck'?: number;
  readonly 'Rows Removed by Join Filter'?: number;
  readonly Plans?: readonly PlanNode[];
}
/** Rows a statement took from each table, those it threw away counted too. */
function readFrom(node: PlanNode, into = new Map<string, number>()) {
  const table = node['Relation Name'];
  if (table)
    into.set(
      table,
      (into.get(table) ?? 0) +
        node['Actual Loops'] *
          (node['Actual Rows'] +
            (node['Rows Removed by Filter'] ?? 0) +
            (node['Rows Removed by Index Recheck'] ?? 0)),
    );
  into.set(
    COMPARED,
    (into.get(COMPARED) ?? 0) +
      node['Actual Loops'] * (node['Rows Removed by Join Filter'] ?? 0),
  );
  for (const part of node.Plans ?? []) readFrom(part, into);
  return into;
}

/** Under this name: pairs of rows compared one by one and thrown away. */
const COMPARED = 'compared';

/** What each statement of a list read, while something listens. In place before
 * the application is, which keeps the way to ask it finds. */
let heard: ReadonlyMap<string, number>[] | null = null;
const prototype = pg.Client.prototype as unknown as {
  query: (...of: unknown[]) => unknown;
};
const asked = prototype.query;
prototype.query = function (this: unknown, ...of: unknown[]) {
  const [given, values] = of;
  const config = given as { readonly text?: string; readonly values?: unknown };
  const text = typeof given === 'string' ? given : config?.text;
  const into = heard;
  if (
    into === null ||
    !text?.includes('"table_source"') ||
    typeof of.at(-1) === 'function'
  )
    return asked.apply(this, of);
  return (async () => {
    const { rows } = (await asked.call(
      this,
      `EXPLAIN (ANALYZE, FORMAT JSON) ${text}`,
      values ?? config.values,
    )) as { rows: { 'QUERY PLAN': { Plan: PlanNode }[] }[] };
    into.push(readFrom(rows[0]!['QUERY PLAN'][0]!.Plan));
    return asked.apply(this, of);
  })();
};
async function watched(run: () => Promise<unknown>) {
  const read: ReadonlyMap<string, number>[] = [];
  heard = read;
  try {
    await run();
    return read;
  } finally {
    heard = null;
  }
}

const SEARCHES = [
  ['begins', 'Кр'],
  ['begins', '12'],
  ['begins', 'Ωμ'],
  ['begins', '北'],
  ['begins', 'stras'],
  ['begins', 'i'],
  ['begins', 'İst'],
  ['begins', 'cr'],
  ['exactly', 'КРАН'],
  ['exactly', 'кран 12'],
  ['exactly', '12'],
  ['exactly', 'ωμεγα'],
  ['exactly', '北京'],
  ['exactly', 'STRASSE'],
  ['exactly', 'straße'],
  ['exactly', 'İstanbul'],
  ['exactly', 'istanbul'],
  ['nearly', 'Крон'],
  ['nearly', 'ωμηγα'],
  ['nearly', 'strase'],
  ['nearly', 'istambul'],
  ['nearly', 'crame'],
  [undefined, 'ран'],
  [undefined, '京'],
  [undefined, 'RASS'],
] as const;
/** What the same words found before lists were made faster (main 5d5a975ddf). */
const FOUND: Readonly<Record<string, readonly string[]>> = {
  'begins 12': ['12'],
  'begins cr': ['Crane'],
  'begins i': ['İstanbul'],
  'begins stras': ['Straße'],
  'begins İst': [],
  'begins Ωμ': ['Ωμεγα'],
  'begins Кр': ['Кран', 'Кран 12'],
  'begins 北': ['北京', '北京 12'],
  'exactly 12': ['12'],
  'exactly STRASSE': ['Straße'],
  'exactly istanbul': ['İstanbul'],
  'exactly straße': ['Straße'],
  'exactly İstanbul': [],
  'exactly ωμεγα': ['Ωμεγα'],
  'exactly КРАН': ['Кран'],
  'exactly кран 12': ['Кран 12'],
  'exactly 北京': ['北京'],
  'holds RASS': ['Straße'],
  'holds ран': ['Кран', 'Кран 12'],
  'holds 京': ['北京', '北京 12'],
  'nearly crame': ['Crane'],
  'nearly istambul': ['İstanbul'],
  'nearly strase': ['Straße'],
  'nearly ωμηγα': ['Ωμεγα'],
  'nearly Крон': ['Кран', 'Кран 12'],
};

test(
  'LIST-SPEED-1: a list works its figures out by an index, on a type no code names',
  { timeout: 900_000 },
  async (t) => {
    const w = await roleReadsWorldOf('figure-lists', figureListsRelease());
    const { rows: pointers } = await w.admin.query<{
      plan: StorageTargetPayloadV1;
    }>(
      `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
         FROM platform.active_release_pointers WHERE tenant_id = $1`,
      [w.tenant],
    );
    const storage = pointers[0]!.plan;
    const writer = await w.admin.connect();
    try {
      await writer.query('SET session_replication_role = replica');
      await fillFigureLists(
        writer as never,
        storage,
        {
          tenant: w.tenant,
          environment: w.environment,
          otherCompany: w.companyB,
          keepers: [w.ana.worker, w.ben.worker],
        },
        RECORDS,
      );
    } finally {
      await writer.query('RESET session_replication_role');
      writer.release();
    }

    const bare = (local: string) =>
      tableOf(storage, local).found.physicalTableName;
    const ask = (
      who: typeof w.ana,
      what: ListAsk,
      offset = 0,
    ): ReturnType<ReturnType<typeof listAsker>> =>
      w.run(who.actor, async (view) => {
        const read = listAsker(w.world.runtime.queryGateway, view);
        if (offset === 0) return read(what);
        const first = await read(what);
        assert.ok(first.next, 'there is no other page');
        return read(what, cursorAt(first.next, offset));
      });

    /** What each kiln's figures are, from the stored rows one by one. */
    const [kiln, firing, load] = [KILN, FIRING, LOAD].map((local) =>
      tableOf(storage, local),
    ) as [
      ReturnType<typeof tableOf>,
      ReturnType<typeof tableOf>,
      ReturnType<typeof tableOf>,
    ];
    const stage = firing.column(`${N}derived_state_field.machine.${FIRING}`);
    const { rows: loads } = await w.admin.query<Record<string, string>>(
      `SELECT l.${load.link(relation(`${LOAD}_kiln`))}::text AS kiln,
              l.${load.column(field(`${LOAD}_quantity`))}::text AS quantity,
              coalesce(l.${load.column(field(`${LOAD}_used`))}, 0)::text AS used,
              split_part(f.${stage}, 'firings_', 2) AS stage
         FROM ${load.name} l
         JOIN ${firing.name} f ON f.record_id = l.${load.link(relation(`${LOAD}_parent`))}
        WHERE l.archived_at IS NULL AND l.legal_entity_id <> $1`,
      [w.companyB],
    );
    const { rows: kilns } = await w.admin.query<Record<string, string>>(
      `SELECT record_id::text AS id, ${kiln.column(field(`${KILN}_name`))} AS name,
              ${kiln.column(field(`${KILN}_level`))}::text AS level,
              ${kiln.link(relation(`${KILN}_keeper`))}::text AS keeper
         FROM ${kiln.name} WHERE archived_at IS NULL AND legal_entity_id <> $1`,
      [w.companyB],
    );
    const truth = new Map(
      kilns.map(({ id, name, level, keeper }) => {
        const own = loads.filter((one) => one.kiln === id);
        const sum = (rows: typeof own) =>
          rows.reduce((all, { quantity }) => all + Number(quantity), 0);
        const open = own
          .filter((one) => one.stage === 'burning')
          .reduce(
            (all, { quantity, used }) =>
              all + Math.max(Number(quantity) - Number(used), 0),
            0,
          );
        return [
          id!,
          {
            name: name!,
            keeper: keeper!,
            loaded: sum(own),
            done: sum(own.filter((one) => one.stage === 'done')),
            open,
            left: Number(level) - open,
            level: Number(level),
          },
        ] as const;
      }),
    );
    const short = [...truth].flatMap(([id, { left }]) =>
      left < 0 ? [id] : [],
    );
    assert.ok(short.length > 20, `too few to say anything: ${short.length}`);
    type Answer = Awaited<ReturnType<typeof ask>>;
    const right = ({ records }: Answer, what: string) => {
      for (const { recordId, values } of records)
        for (const name of ['loaded', 'done', 'open', 'left'] as const)
          assert.equal(
            Number(values[FIGURE(name)]),
            truth.get(recordId)?.[name],
            `${what}: ${name} of ${recordId}`,
          );
    };

    await t.test('the figures are those of the stored rows', async () => {
      const first = await ask(w.ana, { surface: KILNS });
      assert.equal(first.total, RECORDS);
      assert.equal(first.records.length, 100);
      right(first, 'the first page');
      const last = await ask(w.ana, { surface: KILNS }, RECORDS - 100);
      assert.equal(last.records.length, 100);
      assert.equal(last.next, null);
      assert.equal(last.total, RECORDS);
      right(last, 'the last page');
      const past = await ask(w.ana, { surface: KILNS }, RECORDS + 100);
      assert.deepEqual([past.records.length, past.total], [0, RECORDS]);
    });

    await t.test(
      'a view keeps every row its figure says, and counts them',
      async () => {
        const found = await ask(w.ana, {
          surface: KILNS,
          view: 'Too much',
          pageSize: 100,
        });
        assert.equal(found.total, short.length);
        right(found, 'too much');
        const ids = found.records.map(({ recordId }) => recordId);
        for (const id of ids)
          assert.ok(short.includes(id), `${id} is not short`);
        assert.equal(ids.length, Math.min(100, short.length));
      },
    );

    await t.test(
      'a list sorted by a figure keeps its order over pages',
      async () => {
        const sort = { field: DAYS_LATE, descending: true } as const;
        const seen: number[] = [];
        for (let offset = 0; offset < 300; offset += 100)
          for (const { values } of (
            await ask(w.ana, { surface: KILNS, sort }, offset)
          ).records)
            seen.push(Number(values[DAYS_LATE] ?? -1));
        assert.ok(seen[0]! > 0, 'no kiln is late');
        assert.deepEqual(
          seen,
          [...seen].sort((a, b) => b - a),
        );
      },
    );

    await t.test('whoever sees their own sees no other', async () => {
      const own = [...truth].filter(
        ([, { keeper }]) => keeper === w.ben.worker,
      );
      assert.ok(own.length > 0 && own.length < RECORDS);
      const found = await ask(w.ben, { surface: KILNS });
      assert.equal(found.total, own.length);
      right(found, 'own');
      const kept = await ask(w.ben, { surface: KILNS, view: 'Too much' });
      assert.equal(
        kept.total,
        own.filter(([, { left }]) => left < 0).length,
        'a count told of kilns that are not theirs',
      );
    });

    await t.test('another company’s stock moves no row in or out', async () => {
      const onHand = `${N}list_figure.item_stock_list_on_hand`;
      const all = await ask(w.ana, {
        surface: STOCK,
        view: 'All',
        search: 'S-0',
      });
      for (const { values } of all.records)
        assert.ok(
          Number(values[onHand]) < 1_000,
          'another company was counted',
        );
      // Each item short of its point stays short, whatever the other one has.
      const projected = `${N}list_figure.item_buying_list_projected`;
      const point = `${N}list_figure.item_buying_list_reorder_point`;
      const stock = `${N}list_figure.item_stock_list_projected`;
      const due = await ask(w.ana, { surface: BUYING });
      const shown = new Map<string, number>();
      const items = (await ask(w.ana, { surface: STOCK, view: 'All' })).total;
      for (let offset = 0; offset < items; offset += 100)
        for (const { recordId, values } of (
          await ask(w.ana, { surface: STOCK, view: 'All' }, offset)
        ).records)
          if (values[`${N}list_figure.item_stock_list_reorder_point`] !== null)
            shown.set(
              recordId,
              Number(values[stock]) -
                Number(values[`${N}list_figure.item_stock_list_reorder_point`]),
            );
      const wanted = [...shown].filter(([, over]) => over <= 0);
      assert.ok(wanted.length > 20);
      assert.equal(due.total, wanted.length, 'items to buy went missing');
      for (const { values } of due.records)
        assert.ok(Number(values[projected]) <= Number(values[point]));
    });

    await t.test(
      'a page reads the lines of its own rows, by an index',
      async () => {
        for (const [what, surface, offset, tables] of [
          ['kilns, first page', KILNS, 0, [LOAD]],
          ['kilns, last page', KILNS, RECORDS - 100, [LOAD]],
          [
            'items, last page',
            STOCK,
            RECORDS - 100,
            ['purchase_order_line', 'sales_order_line', 'posted_stock_balance'],
          ],
        ] as const) {
          const first = await ask(w.ana, { surface });
          const read = await watched(() =>
            w.run(w.ana.actor, (view) =>
              listAsker(w.world.runtime.queryGateway, view)(
                { surface },
                offset ? cursorAt(first.next!, offset) : null,
              ),
            ),
          );
          assert.equal(
            read.length,
            1,
            `${what}: the count is read apart again`,
          );
          for (const table of tables) {
            const rows = read[0]!.get(bare(table)) ?? 0;
            assert.ok(rows > 0, `${what}: nothing of ${table} was read`);
            assert.ok(
              rows <= 101 * 10 * 6,
              `${what}: ${String(rows)} rows of ${table} were read for a hundred records: a figure has lost its index`,
            );
          }
        }
      },
    );

    await t.test(
      'a view by a figure reads the lines once for all',
      async () => {
        for (const [what, surface, view, tables] of [
          ['kilns', KILNS, 'Too much', [LOAD]],
          [
            'items',
            STOCK,
            'Shortage',
            ['sales_order_line', 'purchase_order_line'],
          ],
        ] as const) {
          const read = await watched(() => ask(w.ana, { surface, view }));
          assert.equal(
            read.length,
            1,
            `${what}: the count is read apart again`,
          );
          for (const table of tables)
            assert.ok(
              (read[0]!.get(bare(table)) ?? 0) <= 4 * LINES,
              `${what}: ${String(read[0]!.get(bare(table)))} rows of ${table} were read`,
            );
        }
      },
    );

    await t.test(
      'rows with the same figure stand once each, in one order, over all pages',
      async () => {
        const rank = new Map(
          [...truth]
            .sort(([a, x], [b, y]) => x.level - y.level || (a < b ? -1 : 1))
            .map(([id], at) => [id, at]),
        );
        for (const sort of [
          { field: field(`${KILN}_level`) },
          { field: DAYS_LATE, descending: true },
        ] as const) {
          const seen: { id: string; late: number }[] = [];
          for (let offset = 0; offset < RECORDS; offset += 100)
            for (const { recordId, values } of (
              await ask(w.ana, { surface: KILNS, sort }, offset)
            ).records)
              seen.push({
                id: recordId,
                late: Number(values[DAYS_LATE] ?? -1),
              });
          assert.equal(seen.length, RECORDS);
          assert.equal(new Set(seen.map(({ id }) => id)).size, RECORDS);
          if (!('descending' in sort))
            assert.deepEqual(
              seen.map(({ id }) => rank.get(id)),
              [...rank.values()],
            );
          else
            assert.deepEqual(
              seen,
              [...seen].sort(
                (a, b) => b.late - a.late || (a.id < b.id ? -1 : 1),
              ),
            );
        }
      },
    );

    await t.test(
      'a text that is nearly the ID of an item counts for no item',
      async () => {
        const figures = async (what: ListAsk) => {
          const { records, total } = await ask(w.ana, what);
          return { total, rows: records.map(({ values }) => values) };
        };
        const asks = [
          { surface: STOCK, view: 'All' },
          { surface: STOCK, view: 'Shortage' },
          { surface: BUYING },
        ];
        const before = await Promise.all(asks.map(figures));
        const editor = await w.admin.connect();
        try {
          await editor.query('SET session_replication_role = replica');
          for (const [local, column] of [
            ['posted_stock_balance', 'posted_stock_balance_item_id'],
            ['sales_order_line', 'sales_order_line_item_id'],
            ['purchase_order_line', 'purchase_order_line_item_id'],
          ] as const) {
            const table = tableOf(storage, local);
            const item = table.column(field(column));
            const columns = (await writableColumns(editor, table.name)).split(
              ',',
            );
            const { rowCount } = await editor.query(
              `INSERT INTO ${table.name} (${columns.join(', ')})
               SELECT ${columns
                 .map((one) =>
                   one.replaceAll('"', '') === 'record_id'
                     ? 'gen_random_uuid()'
                     : one.replaceAll('"', '') === item
                       ? 'near.text'
                       : `r.${one}`,
                 )
                 .join(', ')}
                 FROM (SELECT * FROM ${table.name} WHERE archived_at IS NULL AND legal_entity_id <> $1 ORDER BY record_id LIMIT 200) r
                CROSS JOIN LATERAL (VALUES (upper(r.${item})), (' ' || r.${item}), (r.${item} || ' '), ('no item'), ('')) AS near(text)`,
              [w.companyB],
            );
            assert.equal(rowCount, 1_000, local);
          }
        } finally {
          await editor.query('RESET session_replication_role');
          editor.release();
        }
        assert.deepEqual(await Promise.all(asks.map(figures)), before);
      },
    );

    await t.test(
      'a view of a few records reads the lines of those and no others',
      async () => {
        const few = short.slice(0, 3);
        const kept = {
          surface: KILNS,
          view: 'Too much',
          narrow: { recordIds: few },
        };
        const found = await ask(w.ana, kept);
        assert.deepEqual(
          found.records.map(({ recordId }) => recordId).sort(),
          [...few].sort(),
        );
        right(found, 'a few kilns');
        const orders = await ask(w.ana, { surface: SALES, view: 'To ship' });
        const some = orders.records.slice(0, 3);
        assert.equal(some.length, 3);
        const open = {
          surface: SALES,
          view: 'To ship',
          narrow: { recordIds: some.map(({ recordId }) => recordId) },
        };
        const shown = await ask(w.ana, open);
        assert.equal(shown.total, 3);
        for (const one of shown.records)
          assert.deepEqual(
            one,
            some.find(({ recordId }) => recordId === one.recordId),
          );
        for (const [what, table] of [
          [kept, LOAD],
          [open, 'sales_order_line'],
          [open, 'sales_order_shipped'],
        ] as const) {
          const [read] = await watched(() => ask(w.ana, what));
          const rows = read!.get(bare(table)) ?? 0;
          // PostgreSQL rounds the rows of a step to a whole number for each time
          // it ran, so a few shipped lines may be told as none.
          assert.ok(
            rows > 0 || table === 'sales_order_shipped',
            `nothing of ${table} was read`,
          );
          assert.ok(
            rows <= 3 * 10 * 12,
            `${String(rows)} rows of ${table} were read for three records`,
          );
        }
        // One keeper's own kilns, by the link: the same rows, all of them.
        const own = [...truth].filter(
          ([, { keeper, left }]) => keeper === w.ben.worker && left < 0,
        );
        const by = await ask(w.ana, {
          surface: KILNS,
          view: 'Too much',
          narrow: {
            referenceScope: {
              relationId: relation(`${KILN}_keeper`),
              recordId: w.ben.worker,
            },
          },
        });
        assert.deepEqual(
          by.records.map(({ recordId }) => recordId).sort(),
          own.map(([id]) => id).sort(),
        );
        right(by, 'one keeper');
      },
    );

    await t.test(
      'the server reads a whole stock list at once, and nobody else does',
      async () => {
        const of = (local: string, portion?: number) =>
          w.run(w.ana.actor, (view) =>
            stockListRows(
              w.world.runtime.queryGateway,
              view,
              local,
              '_all',
              COMPANY,
              portion,
            ),
          );
        let all: Awaited<ReturnType<typeof of>>;
        const read = await watched(async () => {
          all = await of('item_stock_list');
        });
        const listed: unknown[] = [];
        for (let offset = 0; offset < all!.total; offset += 100)
          listed.push(
            ...(await ask(w.ana, { surface: STOCK, view: 'All' }, offset))
              .records,
          );
        assert.equal(all!.total, listed.length);
        // One by one: a difference names its row.
        const page = new Map(
          (listed as NonNullable<typeof all>['rows']).map((one) => [
            one.recordId,
            one,
          ]),
        );
        assert.equal(
          new Set(all!.rows.map((one) => one.recordId)).size,
          page.size,
        );
        for (const one of all!.rows)
          assert.deepEqual(one.values, page.get(one.recordId)?.values);
        assert.equal(read.length, 1, 'the list was read page by page');
        // A portion is no bound: whatever its size, the whole list comes.
        const parts = await of('item_stock_list', 300);
        assert.deepEqual(parts, all!);
        const ids = [...truth.keys()];
        const named = (portions: boolean, recordIds: readonly string[]) =>
          w.run(w.ana.actor, (view) =>
            listAsker(
              {
                invoke: (asker, request) =>
                  w.world.runtime.queryGateway.invoke(
                    asker,
                    request,
                    portions ? { listPortions: true } : {},
                  ),
              },
              view,
            )({
              surface: KILNS,
              view: 'Too much',
              pageSize: 2_000,
              narrow: { recordIds },
            }),
          );
        const portion = await named(true, ids);
        assert.equal(portion.records.length, short.length);
        right(portion, 'a portion of named kilns');

        // From outside a page stays a hundred, and names a hundred at most.
        const wide = await ask(w.ana, { surface: STOCK, pageSize: 2_000 });
        assert.equal(wide.records.length, 100);
        assert.ok(wide.next);
        await assert.rejects(named(false, ids.slice(0, 101)), /a hundred/u);
        for (const narrow of [
          { listPortions: true },
          { portions: true },
          { outputMode: 'listPortions' },
        ])
          await assert.rejects(
            ask(w.ana, { surface: STOCK, pageSize: 2_000, narrow }),
            SharedListContractError,
          );
      },
    );

    await t.test(
      'a word of any alphabet is found in a text outside the search key',
      async () => {
        const glaze = tableOf(storage, GLAZE).found;
        const nickname = glaze.columns.find(
          ({ canonicalFieldId }) =>
            canonicalFieldId === field(`${GLAZE}_nickname`),
        )!;
        assert.ok(
          !glaze.searchKey?.segments.some(
            ({ sourceColumn }) => sourceColumn === nickname.physicalName,
          ) &&
            !glaze.foldedColumns.some(
              ({ sourceColumn }) => sourceColumn === nickname.physicalName,
            ),
          `${NICKNAME} stands in the key: this asks nothing`,
        );
        for (const [at, text] of [
          'Кран',
          'Кран 12',
          'Ωμεγα',
          '北京',
          '北京 12',
          'Straße',
          'İstanbul',
          'Crane',
          '12',
        ].entries())
          await w.made(GLAZE, { name: `G${String(at)}`, nickname: text });
        const found = async (
          matchMode: 'begins' | 'exactly' | 'nearly' | undefined,
          search: string,
        ) =>
          (
            await ask(w.ana, {
              surface: `${N}surface.${GLAZE}_list`,
              search,
              ...(matchMode && { matchMode }),
            })
          ).records
            .map(({ values }) => String(values[field(`${GLAZE}_nickname`)]))
            .sort();
        const answers: Record<string, readonly string[]> = {};
        for (const [how, search] of SEARCHES)
          answers[`${how ?? 'holds'} ${search}`] = await found(how, search);
        assert.deepEqual(answers, FOUND);
      },
    );

    await t.test(
      'a company among fifty others is not compared line by line',
      async () => {
        // Where many companies share a table PostgreSQL expects one row of
        // each, and would meet every record with every sum in turn.
        const editor = await w.admin.connect();
        try {
          await editor.query('SET session_replication_role = replica');
          await editor.query(
            'CREATE TEMP TABLE others AS SELECT gen_random_uuid() AS tenant_id, gen_random_uuid() AS environment_id, gen_random_uuid() AS legal_entity_id FROM generate_series(1, 50)',
          );
          for (const [table, rows] of [
            [kiln, 500],
            [firing, 250],
            [load, 2_500],
          ] as const) {
            const columns = (await writableColumns(editor, table.name)).split(
              ',',
            );
            await editor.query(
              `INSERT INTO ${table.name} (${columns.join(', ')})
               SELECT ${columns
                 .map((one) =>
                   ['tenant_id', 'environment_id', 'legal_entity_id'].includes(
                     one.replaceAll('"', '').trim(),
                   )
                     ? `o.${one}`
                     : `r.${one}`,
                 )
                 .join(', ')}
                 FROM others o CROSS JOIN (SELECT * FROM ${table.name} WHERE tenant_id = $1 AND legal_entity_id <> $2 ORDER BY record_id LIMIT ${String(rows)}) r`,
              [w.tenant, w.companyB],
            );
            await editor.query(`ANALYZE ${table.name}`);
          }
        } finally {
          await editor.query('RESET session_replication_role');
          editor.release();
        }
        const what = { surface: KILNS, view: 'Too much' };
        const found = await ask(w.ana, what);
        assert.equal(found.total, short.length);
        right(found, 'among others');
        const [read] = await watched(() => ask(w.ana, what));
        const compared = read!.get(COMPARED) ?? 0;
        assert.ok(
          compared <= 4 * LINES,
          `${String(compared)} pairs of rows were compared one by one`,
        );
        const lines = read!.get(bare(LOAD)) ?? 0;
        assert.ok(lines <= 4 * LINES, `${String(lines)} loads were read`);
      },
    );
    await w.close();
  },
);
