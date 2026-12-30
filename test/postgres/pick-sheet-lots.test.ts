// postgres-suite: postgres-794 (estimate 260 s)
/**
 * PICK-LIST-1 on PostgreSQL, the second half of pick-sheet with a company of its
 * own: lots, 500 lines on a page, who may not see all of it, and two companies.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { pickSheetRead } from '../../packages/postgres-provider/src/pick-sheet-read.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticQueryRequestEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  choosePicks,
  managerIsOwner,
  openDailyStock,
  sheetRows,
} from '../helpers/daily-stock-world.js';
import { ent } from '../helpers/line-stock-fixture.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { lotPress } from '../helpers/lot-press.js';
import { MONDAY, TUESDAY, withPickSheet } from '../helpers/pick-sheet-world.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

test(
  'PICK-LIST-1 lots, many lines, rights and two companies',
  { timeout: 900_000 },
  async (t) => {
    await withPickSheet(
      'pick-sheet-lots',
      async ({
        w,
        pool,
        runtimePool,
        world,
        succeeded,
        EA,
        base,
        scope,
        north,
        item,
        goods,
        make,
        page,
        day,
        STAGES,
        KITS,
      }) => {
        await openDailyStock(pool, scope, ['pickList']);
        const owner = await managerIsOwner(w, pool, scope);
        await switchStockTracking(pool, scope, owner, COMPANY);
        for (const [type, choice] of [
          ['repair_order', STAGES],
          ['kit_build', KITS],
        ] as const)
          assert.equal(
            (await choosePicks(base, ent(type), choice)).status,
            303,
          );
        // Something is needed on Monday and on Tuesday, by an order and a kit.
        const filter = await goods('FILTER', '5');
        await make('repair_order', 'Order 101', MONDAY, [[filter, '4']]);
        await make('kit_build', 'Kit 7', MONDAY, [[filter, '2']]);
        await make('repair_order', 'Order 105', TUESDAY, [[filter, '1']]);

        await t.test(
          'lots: the one a slip names stays, then the first to go',
          async () => {
            const paint = await item('batch', 'PAINT');
            await comesIn(
              world,
              paint,
              north,
              [['Z-OLD', '2']],
              new Date(Date.now() - 86_400_000).toISOString(),
            );
            await comesIn(world, paint, north, [
              ['A-NEW', '5'],
              ['B-NEW', '3'],
            ]);
            const WED = '2027-05-12';
            await make('repair_order', 'Job 1', WED, [[paint, '4']]);
            const two = await make('repair_order', 'Job 2', WED, [
              [paint, '3'],
            ]);
            succeeded(
              await w.take(two.recordId, {
                recordId: two.recordId,
                quantities: [
                  {
                    lineId: two.lineIds[0],
                    quantity: '3',
                    trackingNumber: 'B-NEW',
                  },
                ],
              }),
            );
            const [row] = sheetRows((await page({ from: WED, to: WED })).html);
            // The oldest first, though another comes first by its name.
            assert.equal(
              row![5],
              'Job 1 takes 4 (2 of Z-OLD, 2 of A-NEW); Job 2 takes 3 (3 of B-NEW, chosen)',
            );
            // A lot past its day is not there, and nobody is sent to it.
            await openDailyStock(pool, scope, ['lotExpiry']);
            const { rows } = await pool.query<{ day: string }>(
              `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())-1)::text AS day`,
              [scope.tenantId],
            );
            const expiry = `${base}/?${new URLSearchParams({ lotExpiry: '', company: COMPANY, item: paint }).toString()}`;
            assert.equal(
              (
                await fetch(expiry, {
                  method: 'POST',
                  redirect: 'manual',
                  headers: { ...MANAGER.headers, origin: base },
                  body: new URLSearchParams({ act: 'on' }),
                })
              ).status,
              303,
            );
            const dated = async (lot: string, expires: string) =>
              assert.ok(
                (await lotPress(base)(paint, { act: 'date', lot, expires }))
                  .given,
                lot,
              );
            await dated('Z-OLD', rows[0]!.day);
            await dated('A-NEW', '2098-01-31');
            assert.deepEqual(
              sheetRows((await page({ from: WED, to: WED })).html)[0]!.slice(2),
              [
                `7 ${EA}`,
                '8',
                '0',
                'Job 1 takes 4 (4 of A-NEW, expires 2098-01-31); Job 2 takes 3 (3 of B-NEW, chosen)',
              ],
            );
            // The chosen one ends too: it goes before nobody any more.
            await dated('B-NEW', rows[0]!.day);
            assert.deepEqual(
              sheetRows((await page({ from: WED, to: WED })).html)[0]!.slice(2),
              [
                `7 ${EA}`,
                '5',
                '2',
                'Job 1 takes 4 (4 of A-NEW, expires 2098-01-31); Job 2 takes 1 of 3 (3 of B-NEW, chosen, expired, 1 of A-NEW, expires 2098-01-31)',
              ],
            );
          },
        );

        await t.test(
          '500 open lines stand on one page, in seconds',
          async () => {
            const FAR = '2027-09-01';
            const many: string[] = [];
            // Every item followed by lot: each shelf reads its own lots.
            for (let n = 0; n < 50; n++) {
              many.push(await item('batch', `PART-${String(n)}`));
              await comesIn(world, many[n]!, north, [[`P-${String(n)}`, '5']]);
            }
            for (let n = 0; n < 100; n++)
              await make(
                'repair_order',
                `Large ${String(n)}`,
                FAR,
                [0, 1, 2, 3, 4].map(
                  (k) => [many[(n * 5 + k) % 50]!, '2'] as const,
                ),
              );
            const asked = { from: FAR, to: FAR };
            await page(asked);
            const started = performance.now();
            const rows = sheetRows((await page(asked)).html);
            const took = performance.now() - started;
            t.diagnostic(`500 lines: ${String(Math.round(took))} ms`);
            assert.equal(rows.length, 50);
            for (const row of rows)
              assert.deepEqual(row.slice(2, 5), [`20 ${EA}`, '5', '15']);
            assert.ok(took < 5_000, `500 lines took ${String(took)} ms`);
          },
        );

        await t.test(
          'who may not see all of it reads a sentence and no list',
          async () => {
            const as = (over: Record<string, unknown>) =>
              w.app.runtime.entry.run(MANAGER, async (view) => {
                const { queryGateway } = w.app.runtime;
                const gateway = {
                  invoke: queryGateway.invoke.bind(queryGateway),
                  previewEligibility:
                    queryGateway.previewEligibility.bind(queryGateway),
                  previewOwnRecordsOnly:
                    queryGateway.previewOwnRecordsOnly.bind(queryGateway),
                  previewWithheldFields:
                    queryGateway.previewWithheldFields.bind(queryGateway),
                  ...over,
                };
                const read = pickSheetRead(runtimePool, gateway as never);
                return read.sheet(view, COMPANY, {
                  from: MONDAY,
                  to: MONDAY,
                  undated: false,
                });
              });
            assert.ok('groups' in (await as({})));
            const { queryGateway } = w.app.runtime;
            const own = await as({
              previewOwnRecordsOnly: (_: unknown, queryId: string) =>
                Promise.resolve(queryId.includes('custom_repair_order')),
            });
            assert.deepEqual(Object.keys(own), ['withheld']);
            assert.match(JSON.stringify(own), /only your own/u);
            for (const denied of [
              'reservation_list',
              'posted_stock_balance_list',
              'custom_repair_order_lines_list',
            ]) {
              const got = await as({
                previewEligibility: (
                  ...asked: Parameters<typeof queryGateway.previewEligibility>
                ) =>
                  asked[1] === `${NS}query.${denied}`
                    ? Promise.resolve('denied')
                    : queryGateway.previewEligibility(...asked),
                invoke: (
                  ...asked: [
                    Parameters<typeof queryGateway.invoke>[0],
                    SemanticQueryRequestEnvelope,
                  ]
                ) =>
                  asked[1].queryId === `${NS}query.${denied}`
                    ? Promise.reject(
                        new SemanticQueryPolicyDeniedError(
                          asked[1].queryId,
                          asked[0],
                        ),
                      )
                    : queryGateway.invoke(...asked),
              });
              assert.deepEqual(Object.keys(got), ['withheld'], denied);
            }
          },
        );

        await t.test(
          'a second company has its own choice, records and stock, and nothing of the first',
          async () => {
            const cog = await goods('COG', '4');
            const theirs = await make('repair_order', 'Theirs 1', MONDAY, [
              [cog, '6'],
            ]);
            const before = sheetRows(
              (await page({ from: TUESDAY, to: TUESDAY })).html,
            );
            const beside = randomUUID();
            succeeded(
              await world.invoke('legal_entity_create', {
                recordId: beside,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'SECOND',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              }),
            );
            // FIXTURE: one order and all of one item's stock are the second
            // company's from now on.
            const session = await pool.connect();
            try {
              await session.query('SET session_replication_role = replica');
              const ids = [theirs.recordId, ...theirs.lineIds];
              for (const type of ['repair_order', 'repair_order_lines'])
                await session.query(
                  `UPDATE ${w.table(ent(type))} SET legal_entity_id=$2 WHERE record_id=ANY($1::uuid[])`,
                  [ids, beside],
                );
              for (const type of [
                'inventory_movement',
                'posted_stock_balance',
              ]) {
                const stock = `${NS}entity.${type}`;
                assert.equal(
                  (
                    await session.query(
                      `UPDATE ${w.table(stock)} SET legal_entity_id=$2 WHERE ${w.column(stock, `${NS}field.${type}_item_id`)}::text=$1`,
                      [cog, beside],
                    )
                  ).rowCount,
                  1,
                );
              }
            } finally {
              await session.query('RESET session_replication_role');
              session.release();
            }
            const sources = (company: string, actor = 'manager') =>
              w.app.runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                (view) =>
                  pickSheetRead(
                    runtimePool,
                    w.app.runtime.queryGateway,
                  ).sources(view, company),
              );
            assert.deepEqual(await sources(beside), []);
            assert.equal(
              (
                await choosePicks(
                  base,
                  ent('repair_order'),
                  { stages: STAGES.stages },
                  { company: beside },
                )
              ).status,
              303,
            );
            assert.equal((await sources(COMPANY)).length, 2);
            assert.deepEqual(
              sheetRows((await page({ ...day, company: beside })).html),
              [
                [
                  'North',
                  'COG (COG)',
                  `6 ${EA}`,
                  '4',
                  '2',
                  'Theirs 1 takes 4 of 6',
                ],
              ],
            );
            assert.doesNotMatch((await page(day)).html, /COG|Theirs/u);
            assert.deepEqual(
              sheetRows((await page({ from: TUESDAY, to: TUESDAY })).html),
              before,
            );
            // Somebody who works in the second company alone.
            const buyer = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) => Promise.resolve(view.principalId),
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE principal_id=$1',
              [buyer, beside],
            );
            assert.equal((await sources(beside, 'buyer')).length, 1);
            assert.deepEqual(await sources(COMPANY, 'buyer'), []);
          },
        );
        await t.test('taken off again: nobody has said', async () => {
          for (const type of ['repair_order', 'kit_build'])
            assert.equal(
              (await choosePicks(base, ent(type), null)).status,
              303,
            );
          assert.match(
            words((await page()).html),
            /Nobody has said yet which records take something from stock/u,
          );
        });
      },
    );
  },
);
