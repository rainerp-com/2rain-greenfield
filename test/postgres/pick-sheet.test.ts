// postgres-suite: postgres-653 (estimate 260 s)
/**
 * PICK-LIST-1 on PostgreSQL: one list for the day over the kinds of record a
 * company chose. A distributor's orders and its kits to build; by place and
 * item, the older order first; a box of twelve; two companies; and who may not
 * see all of it reads a sentence and no part of the list.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { pickSheetRead } from '../../packages/postgres-provider/src/pick-sheet-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticQueryRequestEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  choosePicks,
  managerIsOwner,
  openDailyStock,
  pickListUrl,
  sheetRows,
} from '../helpers/daily-stock-world.js';
import {
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const MONDAY = '2027-05-03';
const TUESDAY = '2027-05-04';
type Values = Record<string, ImmutableJsonValue>;

test('PICK-LIST-1 the list of the day', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'pick-sheet',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'pick-sheet', {
        lineStock: false,
      });
      /** The server's own login, for the reads asked beside the pages. */
      const runtimePool = new pg.Pool({
        host: String(connection.host),
        port: Number(connection.port),
        database: String(connection.database),
        user: 'north_star_runtime',
      });
      try {
        const { world, succeeded, baseUnit: EA } = w;
        const base = w.app.baseUrl;
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        const dated = (label: string) => ({
          kind: 'addField',
          entity: ent(label),
          field: { label: 'Needed by', type: 'date' },
        });
        const KIT = { label: 'Kit build', unit: true };
        await w.ship(hostChange(KIT));
        await w.ship({
          kind: 'changeSet',
          patches: [
            dated('repair_order'),
            dated('kit_build'),
            {
              kind: 'addField',
              entity: ent('repair_order_lines'),
              field: { label: 'Unit', type: 'text' },
            },
          ],
        });
        await w.ship(lineStockMember({ noun: 'parts', unit: true }));
        // Kits are taken for only once they are begun; the company has them
        // picked before that.
        await w.ship(
          lineStockMember(
            { ...KIT, noun: 'parts' },
            {
              take: {
                when: 'button',
                inStates: [`${NS}state.custom_kit_build_parts_used`],
              },
            },
          ),
        );
        await w.reloadPlan();
        const place = (await world.read('location', w.van)).values;
        const placeNamed = async (name: string) => {
          const recordId = randomUUID();
          succeeded(
            await world.invoke('location_create', {
              recordId,
              values: {
                ...(Object.fromEntries(
                  Object.entries(place).filter(([, value]) => value !== null),
                ) as Values),
                [`${NS}field.location_code`]: name,
                [`${NS}field.location_name`]: name,
              },
              relations: {},
            }),
          );
          return recordId;
        };
        const [north, south] = [
          await placeNamed('North'),
          await placeNamed('South'),
        ];
        const item = itemsOf(w);
        /** Goods without a number, at one place. */
        const goods = async (name: string, qty: string, at = north) => {
          const id = await item('none', name);
          const recordId = randomUUID();
          const now = new Date().toISOString();
          await world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: now,
              recorded_at: now,
              reason_code: 'SETUP',
              reason_narrative: `Opening balance ${name}`,
              source_id: recordId,
              source_type: 'inventoryTransaction',
              state: `${NS}option.inventory_transaction_state_draft`,
              type: `${NS}option.inventory_transaction_type_adjustment`,
            },
            {},
            recordId,
          );
          await world.create(
            'inventory_transaction_line',
            {
              item_id: id,
              to_location_id: at,
              line_number: '1',
              quantity: qty,
              unit_id: EA,
            },
            { transaction: recordId },
          );
          succeeded(
            await world.invoke('inventory_transaction_post', {
              recordId,
              expectedRevision: 1,
            }),
          );
          return id;
        };
        const make = async (
          type: 'repair_order' | 'kit_build',
          name: string,
          day: string | null,
          lines: readonly (readonly [
            item: string,
            qty: string,
            unit?: string,
          ])[],
          at = north,
        ) => {
          const recordId = randomUUID();
          succeeded(
            await world.invoke(`custom_${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: {
                [fld(`${type}_name`)]: name,
                ...(day && { [fld(`${type}_needed_by`)]: day }),
              },
              relations: { [rel(`${type}_take_from`)]: at },
            }),
          );
          const lineIds: string[] = [];
          for (const [index, [id, qty, unit]] of lines.entries()) {
            const lineId = randomUUID();
            lineIds.push(lineId);
            succeeded(
              await world.invoke(`custom_${type}_lines_create`, {
                recordId: lineId,
                legalEntityId: COMPANY,
                values: {
                  [fld(`${type}_lines_line_number`)]: String(index + 1),
                  [fld(`${type}_lines_qty`)]: qty,
                  ...(unit && { [fld(`${type}_lines_unit`)]: unit }),
                },
                relations: {
                  [rel(`${type}_lines_parent`)]: recordId,
                  [rel(`${type}_lines_item`)]: id,
                },
              }),
            );
          }
          return { recordId, lineIds };
        };
        const move = async (type: string, name: string, recordId: string) =>
          succeeded(
            await world.invoke(`custom_${type}_action_${name}`, {
              recordId,
              expectedRevision: (await world.read(`custom_${type}`, recordId))
                .revision,
            } as Values),
          );
        const page = async (
          asked: Parameters<typeof pickListUrl>[1] = {},
          cookie = MANAGER.headers.cookie,
        ) => {
          const response = await fetch(pickListUrl(base, asked), {
            headers: { cookie },
          });
          return { status: response.status, html: await response.text() };
        };
        const day = { from: MONDAY, to: MONDAY };
        const STAGES = {
          stages: [`${NS}state.custom_repair_order_open`],
          by: fld('repair_order_needed_by'),
        };
        const KITS = {
          stages: [`${NS}state.custom_kit_build_open`],
          by: fld('kit_build_needed_by'),
        };

        const filter = await goods('FILTER', '5');
        const belt = await goods('BELT', '10');
        // The younger number is made first: the older order goes first, not the
        // one whose name or day comes first.
        const first = await make('repair_order', 'Order 101', MONDAY, [
          [filter, '4'],
          [belt, '2'],
        ]);
        await make('repair_order', 'Order 100b', MONDAY, [[filter, '3']]);
        const off = await make('repair_order', 'Order 103', MONDAY, [
          [filter, '9'],
        ]);
        await move('repair_order', 'cancel', off.recordId);
        await make('repair_order', 'Order 104', MONDAY, [[filter, '6']], south);

        await openDailyStock(pool, scope, ['pickList']);
        await t.test(
          'the database itself lets nobody but the owner choose',
          async () => {
            assert.match(
              (await w.app.runtime.entry.run(MANAGER, (view) =>
                pickSheetRead(
                  runtimePool,
                  w.app.runtime.queryGateway,
                ).setSource(
                  view,
                  COMPANY,
                  {
                    entityId: ent('repair_order'),
                    stages: STAGES.stages,
                    dayField: STAGES.by,
                  },
                  true,
                ),
              )) ?? 'changed',
              /^Only the owner can change this/u,
            );
          },
        );
        await t.test(
          'nobody but the owner chooses, and only once the list is added',
          async () => {
            const open = await choosePicks(base, ent('repair_order'), STAGES);
            assert.equal(open.status, 403, 'not the owner yet');
            const owner = await managerIsOwner(w, pool, scope);
            await switchStockTracking(pool, scope, owner, COMPANY);
            assert.equal(
              (await choosePicks(base, ent('repair_order'), STAGES)).status,
              403,
              'the list is not added',
            );
            assert.equal(
              (
                await fetch(pickListUrl(base), {
                  method: 'POST',
                  redirect: 'manual',
                  headers: { ...MANAGER.headers, origin: base },
                  body: new URLSearchParams({ act: 'on' }),
                })
              ).status,
              303,
            );
            const { html } = await page({ choose: '1' });
            const form = html
              .split('data-pick-source="')
              .find((part) => part.startsWith(ent('repair_order')))!;
            assert.match(words(form), /Open.*Parts used.*Done/u);
            // Marked as cancelled by the design: never offered.
            assert.doesNotMatch(form.split('</form>')[0]!, /_cancelled/u);
            const cancelled = await choosePicks(base, ent('repair_order'), {
              ...STAGES,
              stages: [`${NS}state.custom_repair_order_cancelled`],
            });
            assert.equal(cancelled.status, 422);
            assert.equal(
              (await choosePicks(base, ent('repair_order'), STAGES)).status,
              303,
            );
          },
        );

        await t.test(
          'Monday, North: 7 needed, 5 there, 2 short: 101 takes 4, the younger 1 of 3',
          async () => {
            const { html, status } = await page({ ...day, place: north });
            assert.equal(status, 200);
            assert.deepEqual(sheetRows(html), [
              [
                'North',
                'BELT (BELT)',
                `2 ${EA}`,
                '10',
                '0',
                'Order 101 takes 2',
              ],
              [
                'North',
                'FILTER (FILTER)',
                `7 ${EA}`,
                '5',
                '2',
                'Order 101 takes 4; Order 100b takes 1 of 3',
              ],
            ]);
            assert.match(words(html), /Made \d{4}-\d\d-\d\d \d\d:\d\d/u);
            assert.doesNotMatch(
              html.slice(html.indexOf('<main')),
              /103|104|CAD|USD|cost/iu,
            );
          },
        );
        await t.test('all places: South stands apart', async () => {
          const rows = sheetRows((await page(day)).html);
          assert.deepEqual(rows.at(-1), [
            'South',
            'FILTER (FILTER)',
            `6 ${EA}`,
            '0',
            '6',
            'Order 104 takes 0 of 6',
          ]);
        });

        await t.test(
          'reading and printing write nothing and hold nothing',
          async () => {
            const written = async () =>
              (
                await pool.query<{ n: string }>(
                  `SELECT (SELECT count(*) FROM platform.trust_business_change_documents)::text
                          ||'/'||(SELECT count(*) FROM platform.pick_list_sources)::text AS n`,
                )
              ).rows[0]!.n;
            const before = await written();
            const { html } = await page({ ...day, print: '1' });
            assert.match(html, /class="standalone print-page"/u);
            assert.doesNotMatch(html.slice(html.indexOf('<main')), /<form/u);
            assert.equal(sheetRows(html).length, 3);
            assert.equal(await written(), before);
          },
        );

        await t.test(
          'a part that was taken is needed no more; a kit brings its parts beside the orders',
          async () => {
            succeeded(
              await w.take(first.recordId, {
                recordId: first.recordId,
                quantities: [{ lineId: first.lineIds[0], quantity: '3' }],
              }),
            );
            const [slip] = await w.slips(first.recordId);
            // Prepared and not confirmed: it lies on the shelf and is picked.
            assert.equal(
              sheetRows((await page({ ...day, place: north })).html)[1]![2],
              `7 ${EA}`,
            );
            succeeded((await w.post(await w.review(slip!.id))) as never);
            const kits = await make('kit_build', 'Kit 7', MONDAY, [
              [filter, '2'],
              [belt, '4'],
            ]);
            // Not chosen: kits are on no list.
            assert.deepEqual(
              sheetRows((await page({ ...day, place: north })).html)[1],
              [
                'North',
                'FILTER (FILTER)',
                `4 ${EA}`,
                '2',
                '2',
                'Order 101 takes 1; Order 100b takes 1 of 3',
              ],
            );
            assert.equal(
              (await choosePicks(base, ent('kit_build'), KITS)).status,
              303,
            );
            assert.deepEqual(
              sheetRows((await page({ ...day, place: north })).html).map(
                (row) => row.slice(1),
              ),
              [
                [
                  'BELT (BELT)',
                  `6 ${EA}`,
                  '10',
                  '0',
                  'Order 101 takes 2; Kit 7 takes 4',
                ],
                [
                  'FILTER (FILTER)',
                  `6 ${EA}`,
                  '2',
                  '4',
                  'Order 101 takes 1; Order 100b takes 1 of 3; Kit 7 takes 0 of 2',
                ],
              ],
            );
            // A stage that was not chosen is not on it.
            await move('kit_build', 'parts_used', kits.recordId);
            assert.equal(
              sheetRows((await page({ ...day, place: north })).html)[0]![5],
              'Order 101 takes 2',
            );
          },
        );

        await t.test(
          'several days; without a day and with an earlier one are counted in words',
          async () => {
            const bulb = await goods('BULB', '3');
            await make('repair_order', 'Order 105', TUESDAY, [[bulb, '1']]);
            await make('repair_order', 'Order 106', null, [[bulb, '1']]);
            const at = { from: TUESDAY, to: '2027-05-05', place: north };
            const { html } = await page(at);
            assert.deepEqual(
              sheetRows(html).map((row) => row.slice(1)),
              [
                [
                  'BULB (BULB)',
                  `1 ${EA}`,
                  '3',
                  '0',
                  `Order 105 ${TUESDAY} takes 1`,
                ],
              ],
            );
            assert.match(words(html), /1 record has no day/u);
            assert.match(words(html), /2 records have an earlier day/u);
            assert.deepEqual(
              sheetRows((await page({ ...at, undated: '1' })).html).map(
                (row) => row[5],
              ),
              [`Order 105 ${TUESDAY} takes 1; Order 106 takes 1`],
            );
          },
        );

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
          },
        );

        await t.test(
          '500 open lines stand on one page, in seconds',
          async () => {
            const FAR = '2027-09-01';
            const many: string[] = [];
            for (let n = 0; n < 50; n++)
              many.push(await item('none', `PART-${String(n)}`));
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
              assert.deepEqual(row.slice(2, 5), [`20 ${EA}`, '0', '20']);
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
                  place: null,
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
          'the choice is one company’s: the other has no list and no choice',
          async () => {
            const { rows } = await pool.query<{ company: string }>(
              `SELECT DISTINCT company_id::text AS company FROM platform.pick_list_sources`,
            );
            assert.deepEqual(rows, [{ company: COMPANY }]);
            // FIXTURE: a second company that added the list and chose nothing.
            const beside = randomUUID();
            await pool.query(
              `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,turned_on,principal_id)
               SELECT tenant_id,environment_id,$1,part,true,principal_id
                 FROM platform.stock_part_switches WHERE part='pickList' LIMIT 1`,
              [beside],
            );
            const other = await w.app.runtime.entry.run(MANAGER, (view) =>
              pickSheetRead(runtimePool, w.app.runtime.queryGateway).sources(
                view,
                beside,
              ),
            );
            assert.deepEqual(other, []);
          },
        );
        await t.test('taken off again, the page is as before', async () => {
          for (const type of ['repair_order', 'kit_build'])
            assert.equal(
              (await choosePicks(base, ent(type), null)).status,
              303,
            );
          assert.match((await page()).html, /data-pick-day/u);
        });
      } finally {
        await runtimePool.end();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
