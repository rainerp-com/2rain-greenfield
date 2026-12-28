// postgres-suite: postgres-454 (estimate 292 s)
/**
 * TAKE-QUANTITY-1 and LINE-OWED-1 on PostgreSQL, over the record type an
 * owner builds in Customize whose lines take stock (a repair order is a test
 * case only). No design declares a quantity box: every one has it.
 *
 * - A person types how much to take per line; exactly that is on the slip.
 *   More than is owed, nothing, too many decimals, an unknown or repeated
 *   line, or a line that takes no stock is refused in words and writes no
 *   slip. A line left out stays owed. Without quantities Take is unchanged.
 * - A retry repeats the first answer; two at once make one slip.
 * - The record page shows ordered, taken, put back and still owed, read with
 *   the person's own rights; one refused read shows "Not shown to you" and
 *   never a number.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { LineStockFigures } from '../../packages/canonical-model/src/line-stock.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent } from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  TAKE,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const OTHER_COMPANY = randomUUID();
const HOST = ent('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
const rejected = async (promise: Promise<unknown>) => {
  try {
    const r = (await promise) as { outcome?: string };
    return `not refused: ${String(r.outcome)}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

test('TAKE-QUANTITY-1: a person takes a chosen quantity and reads what is still owed', async (t) => {
  await withEphemeralPostgres(
    'take-quantity',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'take-quantity');
      try {
        const kit = await w.stockItem('KIT-1', '40');
        const read = lineStockPositionRead(w.app.runtime.queryGateway);
        const figures = (recordId: string, company: string = COMPANY) =>
          w.app.runtime.entry.run(MANAGER, (view) =>
            read(view, company, { entityId: HOST, recordId }),
          );
        const row = (all: readonly LineStockFigures[], lineId: string) => {
          const [table] = all;
          assert.ok(table?.status === 'ready', JSON.stringify(all));
          const line = table.lines.find((l) => l.lineId === lineId);
          return line && [line.ordered, line.taken, line.putBack, line.owed];
        };
        const take = (
          recordId: string,
          quantities: unknown,
          idempotencyKey: string = randomUUID(),
        ) =>
          w.world.invoke(
            TAKE,
            { recordId, quantities } as Record<string, ImmutableJsonValue>,
            { idempotencyKey },
          );
        const confirm = async (recordId: string) => {
          const slip = (await w.slips(recordId)).find((s) =>
            s.state.endsWith('_ready'),
          );
          assert.ok(slip, 'no slip waits');
          w.succeeded(await w.post(await w.review(slip.id)));
          return slip;
        };

        const order = await w.order('RP-1', [
          { description: 'Kits', qty: '10', item: kit },
          { description: 'More kits', qty: '4', item: kit },
          { description: 'Labour', qty: '2', item: w.labour },
        ]);
        const [kits, more, labour] = order.lineIds as [string, string, string];

        await t.test(
          'a quantity that cannot be taken is refused and nothing is written',
          async () => {
            const cases: [unknown, RegExp][] = [
              [
                [{ lineId: kits, quantity: '11' }],
                /Line 1: only 10 is left to take, not 11\./u,
              ],
              [[{ lineId: kits, quantity: '0' }], /above zero/u],
              [[{ lineId: kits, quantity: '-1' }], /above zero/u],
              [[{ lineId: kits, quantity: '1e1' }], /above zero/u],
              [[{ lineId: kits, quantity: '1.234' }], /at most 2 decimals/u],
              [
                [{ lineId: randomUUID(), quantity: '1' }],
                /a line that is not on this record/u,
              ],
              [
                [
                  { lineId: kits, quantity: '1' },
                  { lineId: kits, quantity: '1' },
                ],
                /only once/u,
              ],
              [
                [{ lineId: labour, quantity: '1' }],
                /Line 3: nothing is left to take/u,
              ],
              [[], /at least one line/u],
              ['7', /at least one line/u],
              [[null], /needs its line/u],
              [
                [{ lineId: kits, quantity: '1', unit: 'EA' }],
                /needs its line and nothing else/u,
              ],
              // One wrong line refuses the whole slip.
              [
                [
                  { lineId: more, quantity: '1' },
                  { lineId: kits, quantity: '10.5' },
                ],
                /only 10 is left/u,
              ],
            ];
            for (const [quantities, sentence] of cases)
              assert.match(
                await rejected(take(order.recordId, quantities)),
                sentence,
                JSON.stringify(quantities),
              );
            assert.deepEqual(
              await w.slips(order.recordId),
              [],
              'a refused quantity wrote a slip',
            );
          },
        );

        await t.test(
          'exactly the typed quantity is on the slip; a line left out stays owed; a retry repeats the answer',
          async () => {
            const before = await w.onHand(kit);
            const key = randomUUID();
            const typed = [{ lineId: kits, quantity: '7.00' }];
            const first = w.succeeded(await take(order.recordId, typed, key));
            const again = w.succeeded(await take(order.recordId, typed, key));
            assert.equal(again.recordId, first.recordId);
            assert.match(
              await rejected(
                take(order.recordId, [{ lineId: kits, quantity: '6' }], key),
              ),
              /^(?!not refused)/u,
              'one request key took two different quantities',
            );
            const slips = await w.slips(order.recordId);
            assert.equal(slips.length, 1, 'a retry made a second slip');
            assert.deepEqual(
              (await w.slipLines(slips[0]!.id)).map((l) => [
                l.host_line,
                l.quantity,
              ]),
              [[kits, '7']],
            );
            const waiting = await figures(order.recordId);
            assert.deepEqual(
              row(waiting, kits),
              ['10', '0', '0', '10'],
              'a slip nobody confirmed was counted as taken',
            );
            assert.equal(
              waiting[0]?.status === 'ready' && waiting[0].waiting,
              slips[0]!.name,
            );
            assert.match(
              await rejected(
                take(order.recordId, [{ lineId: more, quantity: '1' }]),
              ),
              /is waiting\. Take or discard it first\./u,
            );
            await confirm(order.recordId);
            assert.equal(await w.onHand(kit), before - 7);
            const after = await figures(order.recordId);
            assert.deepEqual(row(after, kits), ['10', '7', '0', '3']);
            assert.deepEqual(row(after, more), ['4', '0', '0', '4']);
            assert.equal(
              row(after, labour),
              undefined,
              'labour takes no stock',
            );
            assert.match(
              await rejected(
                take(order.recordId, [{ lineId: kits, quantity: '4' }]),
              ),
              /Line 1: only 3 is left to take, not 4\./u,
              'more was taken than is owed',
            );
          },
        );

        await t.test('two at once make one slip', async () => {
          const both = await Promise.allSettled(
            ['3', '3'].map((quantity) =>
              take(order.recordId, [{ lineId: kits, quantity }]),
            ),
          );
          assert.equal(
            both.filter(
              (r) =>
                r.status === 'fulfilled' && r.value.outcome === 'succeeded',
            ).length,
            1,
          );
          await confirm(order.recordId);
          assert.deepEqual(row(await figures(order.recordId), kits), [
            '10',
            '10',
            '0',
            '0',
          ]);
        });

        await t.test(
          'a slip put back is owed again and reads as put back; Put back takes no quantity',
          async () => {
            const [slip] = await w.slips(order.recordId);
            assert.match(
              await rejected(
                w.world.invoke(PUT_BACK, {
                  recordId: slip!.id,
                  quantities: [{ lineId: kits, quantity: '1' }],
                }),
              ),
              /key outside its compiled contract/u,
            );
            const back = w.succeeded(
              await w.world.invoke(PUT_BACK, { recordId: slip!.id }),
            );
            w.succeeded(
              await w.post(await w.review(back.recordId, RETURN), RETURN),
            );
            assert.deepEqual(row(await figures(order.recordId), kits), [
              '10',
              '10',
              '7',
              '7',
            ]);
          },
        );

        await t.test('without quantities Take is what it was', async () => {
          w.succeeded(await w.take(order.recordId));
          const slip = (await w.slips(order.recordId)).find((s) =>
            s.state.endsWith('_ready'),
          )!;
          assert.deepEqual(
            (await w.slipLines(slip.id)).map((l) => [l.host_line, l.quantity]),
            [
              [more, '4'],
              [kits, '7'],
            ],
          );
          w.succeeded(
            await w.world.invoke(
              'custom_repair_order_lines_stock_slip_action_discard',
              { recordId: slip.id, expectedRevision: 2 },
            ),
          );
        });

        // The page, as a browser without scripts posts it.
        const detail = `${NS}surface.custom_repair_order_detail`;
        const scope = `${NS}parameter.custom_repair_order_get_legal_entity_scope`;
        const path = `/?${new URLSearchParams({ surface: detail, record: order.recordId, [scope]: COMPANY }).toString()}`;
        const page = async (form?: Record<string, string>) => {
          const response = await fetch(w.app.baseUrl + path, {
            headers: {
              ...MANAGER.headers,
              ...(form && { origin: w.app.baseUrl }),
            },
            ...(form && { method: 'POST', body: new URLSearchParams(form) }),
          });
          return (await response.text()).replaceAll('&#39;', "'");
        };
        const panel = (html: string) =>
          /<section class="panel"[^>]* data-record-part="[^"]*northstar\.outstanding:source\.(?:taken_and_owed|slip_still_out)"[^>]*>.*?<\/section>/su.exec(
            html,
          )?.[0] ?? '';
        const words = (html: string) =>
          html
            .replace(/<[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' ')
            .trim();
        const hidden = (html: string, name: string) =>
          new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
          '';
        const action = `${NS}action.${TAKE}`;

        await t.test(
          'the page shows the figures, and Take asks for each owed line',
          async () => {
            assert.equal(
              words(panel(await page())),
              'Parts taken and still owed Line Unit Ordered Taken Put back Still owed Line 1 · KIT-1 EA 10 10 7 7 Line 2 · KIT-1 EA 4 0 0 4',
            );
            const opened = await page({ compositionAction: action });
            const box = (lineId: string) => `take-quantity.${lineId}`;
            assert.equal(
              hidden(opened, box(kits)),
              '7',
              'the box is not filled',
            );
            assert.equal(hidden(opened, box(more)), '4');
            assert.match(opened, /Line 1 · KIT-1 · 7 EA left to take/u);
            assert.doesNotMatch(opened, new RegExp(box(labour), 'u'));
            const task = {
              compositionAction: action,
              taskToken: hidden(opened, 'taskToken'),
            };
            const prepare = (a: string, b: string) =>
              page({
                ...task,
                taskStage: 'prepare',
                [box(kits)]: a,
                [box(more)]: b,
              });
            assert.match(
              await prepare('8', ''),
              /Only 7 is left to take, not 8\./u,
              'the page let a person review more than is owed',
            );
            assert.match(
              await prepare('', ''),
              /Enter a quantity for at least one line\./u,
              'emptied boxes were read as everything',
            );
            const reviewed = await prepare('2', '');
            const done = await page({
              ...task,
              taskStage: 'confirm',
              preparedId: hidden(reviewed, 'preparedId'),
            });
            assert.match(words(done), /Take parts from stock: done/u);
            const slip = (await w.slips(order.recordId)).find((s) =>
              s.state.endsWith('_ready'),
            )!;
            assert.deepEqual(
              (await w.slipLines(slip.id)).map((l) => [
                l.host_line,
                l.quantity,
              ]),
              [[kits, '2']],
              'the slip is not what the person typed',
            );
            assert.match(
              words(panel(await page())),
              new RegExp(
                `${slip.name} is waiting to be confirmed and is not counted here\\.$`,
                'u',
              ),
            );
          },
        );

        await t.test(
          'a refusal at Confirm keeps the boxes and says why',
          async () => {
            const opened = await page({ compositionAction: action });
            const task = {
              compositionAction: action,
              taskToken: hidden(opened, 'taskToken'),
            };
            const reviewed = await page({
              ...task,
              taskStage: 'prepare',
              [`take-quantity.${kits}`]: '5',
            });
            const refused = await page({
              ...task,
              taskStage: 'confirm',
              preparedId: hidden(reviewed, 'preparedId'),
            });
            assert.match(refused, /is waiting\. Take or discard it first\./u);
            assert.equal(hidden(refused, `take-quantity.${kits}`), '5');
          },
        );

        await t.test(
          'a person without one of the reads is told so and never reads a number',
          async () => {
            const { tenantId, environmentId } = w.app.runtime.identity;
            const grant = async (permission: string, revoked: boolean) => {
              const changed = await pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at = CASE WHEN $4::boolean THEN clock_timestamp() END
                  WHERE (tenant_id, environment_id, permission_id) = ($1, $2, $3)`,
                [tenantId, environmentId, permission, revoked],
              );
              assert.ok(changed.rowCount, permission + ' is granted to nobody');
            };
            for (const local of [
              'custom_repair_order_lines_stock_slip',
              'custom_repair_order_lines_stock_slip_lines',
              'custom_repair_order_lines_stock_return',
            ]) {
              const permission = `${NS}permission.${local}_read`;
              await grant(permission, true);
              try {
                assert.deepEqual(
                  await figures(order.recordId),
                  [
                    {
                      takeOperationId: NS + 'operation.' + TAKE,
                      noun: 'parts',
                      status: 'withheld',
                    },
                  ],
                  'hidden slips were shown as nothing taken: ' + local,
                );
                assert.equal(
                  words(panel(await page())),
                  'Parts taken and still owed Not shown to you.',
                );
                // Without the slips themselves the page does not offer Take.
                if (!local.endsWith('_slip'))
                  assert.match(
                    words(await page({ compositionAction: action })),
                    /this prepares everything still to take, up to any limit per slip on a line\./u,
                  );
              } finally {
                await grant(permission, false);
              }
            }
            // The same record ID read in another company names nothing here.
            const other = await figures(order.recordId, OTHER_COMPANY);
            assert.ok(
              other[0]?.status === 'withheld' || !other[0]?.lines.length,
              'another company read this one',
            );
          },
        );
        const size = await pool.query<{ mb: string }>(
          'SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database',
        );
        t.diagnostic(`databases at the end: ${size.rows[0]!.mb} MB`);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
