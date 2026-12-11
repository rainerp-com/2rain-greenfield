// postgres-suite: postgres-64 (estimate 200 s)
/**
 * BOM-5 ITEM-FLOW on PostgreSQL (`docs/design-notes/BOM-PLANNING.md` §5,
 * design read amendments 13 and 14), through the Customize service a person
 * uses: the repair order of PARTS-FROM-STOCK counts its parts as demand,
 * with a "Used" number of its own; a transfer in, built the same way, counts
 * its lines as supply. Read on the served Buying worklist and Stock by item.
 *
 * - Committed and On order add exactly the open remainder of the lines of
 *   records in the declared states; a line used beyond its quantity counts
 *   zero, never less (C2, silent harm: under-buying).
 * - A record in its first state (a draft) or a cancelled one is never
 *   counted, so an old forgotten draft transfer never hides a shortage (C3).
 * - Without read access to the lines, the List is refused by their query's
 *   name -- never shown without that demand (C4).
 * - With four flows the List statement stays inside its budget (C5).
 *
 * A repair order and a transfer in are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  itemFlowMember,
  state,
  usedField,
} from '../helpers/item-flow-fixture.js';
import { ent, fld, hostChange, rel } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app';
const BUYING = `${NS}:surface.item_buying_list`;
const STOCK = `${NS}:surface.item_stock_list`;

/** The served List, read the way a person reads it: rows and cells. */
async function listPage(baseUrl: string, surfaceId: string) {
  const url = new URL(baseUrl);
  url.searchParams.set('surface', surfaceId);
  url.searchParams.set(
    `${NS}:parameter.${surfaceId.split(':surface.')[1]!}_legal_entity_scope`,
    COMPANY,
  );
  const response = await fetch(url, {
    redirect: 'manual',
    headers: MANAGER.headers,
  });
  const html = await response.text();
  const rows = [
    ...html.matchAll(
      /<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu,
    ),
  ].map((match) => ({
    recordId: match[1]!,
    cells: Object.fromEntries(
      [
        ...match[2]!.matchAll(
          /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map((cell) => [cell[1]!, cell[2]!.replace(/<[^>]+>/gu, '').trim()]),
    ),
  }));
  return { status: response.status, html, rows };
}

const number = (cell: string | undefined) => {
  assert.ok(cell !== undefined && /^-?[\d,]+(?:\.\d+)?$/u.test(cell), cell);
  return Number(cell.replaceAll(',', ''));
};

const transferIn = {
  kind: 'changeSet',
  patches: [
    usedField,
    ...hostChange({ label: 'Transfer in' }).patches,
    // Demand: parts of repair orders in work, less what each line used.
    itemFlowMember({
      settled: { kind: 'field', field: fld('repair_order_lines_used') },
    }),
    // Supply: lines of transfers on their way (not Open, the draft).
    itemFlowMember({
      label: 'Transfers in',
      direction: 'supply',
      recordType: ent('transfer_in'),
      lines: rel('transfer_in_lines_parent'),
      item: rel('transfer_in_lines_item'),
      quantity: fld('transfer_in_lines_qty'),
      states: [state('transfer_in', 'parts_used')],
    }),
  ],
};

test(
  'BOM-5: lines of records built in Customize count as Committed and On order',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres('item-flow', async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'item-flow', {
        lineStock: false,
      });
      try {
        const row = async (surfaceId: string) => {
          const page = await listPage(w.app.baseUrl, surfaceId);
          assert.equal(page.status, 200, page.html.slice(0, 2000));
          const found = page.rows.find((r) => r.recordId === w.item);
          assert.ok(found, 'the item is listed');
          return found.cells;
        };
        // The item is always to buy (a manual reorder point far above any
        // stock), so the Buying worklist's one view keeps it.
        const item = await w.world.read('item', w.item);
        w.succeeded(
          await w.world.invoke('item_update', {
            recordId: w.item,
            expectedRevision: (item as unknown as { revision: number })
              .revision,
            patch: {
              [`${NS}:field.item_reorder_rule`]: `${NS}:option.item_reorder_rule_manual`,
              [`${NS}:field.item_reorder_point`]: '100000',
            },
          }),
        );
        // Before any flow: the columns as REPLENISHMENT shipped them.
        const before = await row(BUYING);
        assert.ok('Incoming' in before && 'Open demand' in before);
        assert.ok(!('Committed' in before) && !('On order' in before));

        await w.ship(transferIn);
        const baseline = await row(BUYING);
        assert.equal(
          number(baseline.Committed),
          number(baseline['Sales orders']),
        );
        assert.equal(
          number(baseline['On order']),
          number(baseline['Purchase orders']),
        );

        const record = async (
          type: 'repair_order' | 'transfer_in',
          name: string,
          lines: readonly { qty: string; used?: string }[],
          moves: readonly string[],
        ) => {
          const recordId = randomUUID();
          w.succeeded(
            await w.world.invoke(`custom_${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [fld(`${type}_name`)]: name },
              relations: { [rel(`${type}_take_from`)]: w.van },
            }),
          );
          for (const [index, line] of lines.entries())
            w.succeeded(
              await w.world.invoke(`custom_${type}_lines_create`, {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [fld(`${type}_lines_line_number`)]: String(index + 1),
                  [fld(`${type}_lines_description`)]:
                    `${name}/${String(index + 1)}`,
                  [fld(`${type}_lines_qty`)]: line.qty,
                  ...(line.used
                    ? { [fld(`${type}_lines_used`)]: line.used }
                    : {}),
                },
                relations: {
                  [rel(`${type}_lines_parent`)]: recordId,
                  [rel(`${type}_lines_item`)]: w.item,
                },
              }),
            );
          for (const [index, move] of moves.entries())
            w.succeeded(
              await w.world.invoke(`custom_${type}_action_${move}`, {
                recordId,
                expectedRevision: index + 1,
              }),
            );
          return recordId;
        };

        await t.test(
          'C2: Committed adds each counted line less what it used, never below zero',
          async () => {
            await record(
              'repair_order',
              'RO-1',
              [{ qty: '3' }],
              ['parts_used'],
            );
            await record(
              'repair_order',
              'RO-2',
              [{ qty: '5', used: '2' }],
              ['parts_used', 'done'],
            );
            // Used beyond its quantity: this line counts 0, never -2.
            await record(
              'repair_order',
              'RO-3',
              [{ qty: '4', used: '6' }],
              ['parts_used'],
            );
            const now = await row(BUYING);
            assert.equal(
              number(now.Committed),
              number(baseline.Committed) + 3 + 3,
            );
            assert.equal(number(now.Projected), number(baseline.Projected) - 6);
          },
        );

        await t.test(
          'C3: a draft or cancelled record never counts; supply in work adds into On order',
          async () => {
            const committed = number((await row(BUYING)).Committed);
            // Open is each record type's first state: a draft.
            await record('repair_order', 'RO-4', [{ qty: '7' }], []);
            await record('repair_order', 'RO-5', [{ qty: '11' }], ['cancel']);
            // An old, forgotten draft transfer must not hide a shortage.
            await record('transfer_in', 'TI-OLD', [{ qty: '20' }], []);
            await record('transfer_in', 'TI-1', [{ qty: '9' }], ['parts_used']);
            const buying = await row(BUYING);
            assert.equal(number(buying.Committed), committed);
            assert.equal(
              number(buying['On order']),
              number(baseline['On order']) + 9,
            );
            assert.equal(
              number(buying.Projected),
              number(baseline.Projected) - 6 + 9,
            );
            // Stock by item reads the same figures.
            const stock = await row(STOCK);
            assert.equal(number(stock.Committed), number(buying.Committed));
            assert.equal(number(stock['On order']), number(buying['On order']));
            assert.equal(number(stock.Projected), number(buying.Projected));
          },
        );

        await t.test(
          "C4: without read access to the lines, the List is refused by the lines' query",
          async () => {
            const permission = (
              await pool.query<{ permission_id: string }>(
                `SELECT DISTINCT permission_id FROM platform.current_policy_permission_grants
                  WHERE tenant_id = $1 AND environment_id = $2
                    AND permission_id = $3`,
                [
                  w.app.runtime.identity.tenantId,
                  w.app.runtime.identity.environmentId,
                  `${NS}:permission.custom_repair_order_lines_read`,
                ],
              )
            ).rows[0]?.permission_id;
            assert.ok(permission, 'the lines have a read permission');
            const grants = (revoked: boolean) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                  WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`,
                [
                  w.app.runtime.identity.tenantId,
                  w.app.runtime.identity.environmentId,
                  permission,
                ],
              );
            await grants(true);
            try {
              const flow = `${NS}:list_figure.item_buying_list_flow_repair_orders`;
              const refused = await w.app.runtime.entry
                .run(MANAGER, (view) =>
                  w.app.runtime.queryGateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}:query.item_buying_list`,
                    arguments: {
                      includeArchived: false,
                      [`${NS}:parameter.item_buying_list_legal_entity_scope`]:
                        COMPANY,
                      list: {
                        cursor: null,
                        figures: {
                          sums: [
                            {
                              figureId: flow,
                              rows: {
                                matchFieldId: rel('repair_order_lines_item'),
                                matchThrough: 'relation',
                                queryId: `${NS}:query.custom_repair_order_lines_list`,
                                quantityFieldId: fld('repair_order_lines_qty'),
                              },
                              sum: 'rows',
                            },
                          ],
                        },
                        matchMode: 'substring',
                        pageSize: 10,
                        relationLabels: [],
                        schemaVersion: SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                      },
                    },
                  }),
                )
                .then(
                  () => null,
                  (error: unknown) => error,
                );
              assert.ok(
                refused instanceof SemanticQueryPolicyDeniedError,
                String(refused),
              );
              assert.equal(
                refused.queryId,
                `${NS}:query.custom_repair_order_lines_list`,
              );
              const page = await listPage(w.app.baseUrl, BUYING);
              assert.equal(page.rows.length, 0);
              assert.match(page.html, /data-diagnostic-code="/u);
            } finally {
              await grants(false);
            }
            assert.ok((await row(BUYING)).Committed !== undefined);
          },
        );

        await t.test(
          'C5: four flows on the stock Lists read inside the budget',
          async () => {
            await w.ship({
              kind: 'changeSet',
              patches: [
                itemFlowMember({
                  label: 'Repair returns',
                  direction: 'supply',
                }),
                itemFlowMember({
                  label: 'Transfers out',
                  recordType: ent('transfer_in'),
                  lines: rel('transfer_in_lines_parent'),
                  item: rel('transfer_in_lines_item'),
                  quantity: fld('transfer_in_lines_qty'),
                  states: [state('transfer_in', 'parts_used')],
                }),
              ],
            });
            const committed = number((await row(BUYING)).Committed);
            // A warm read, then the measured one: the statement with four
            // flows answers well inside the 2 s a List page is given.
            const started = performance.now();
            const page = await listPage(w.app.baseUrl, BUYING);
            const elapsed = performance.now() - started;
            assert.equal(page.status, 200);
            assert.ok(elapsed < 2_000, `${String(Math.round(elapsed))} ms`);
            // TI-1's 9 now also count as demand, RO-1..3's 3 + 5 + 4 as supply.
            const cells = page.rows.find((r) => r.recordId === w.item)!.cells;
            assert.equal(number(cells.Committed), committed);
            assert.equal(
              number(cells['On order']),
              number(baseline['On order']) + 9 + 3 + 5 + 4,
            );
          },
        );
      } finally {
        await w.close();
      }
    });
  },
);
