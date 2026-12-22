// postgres-suite: postgres-221 (estimate 110 s)
/**
 * RETURN-PART-2 on PostgreSQL, over a record type an owner builds in Customize
 * whose lines take stock (a repair order is a test case only).
 *
 * - A design published before asks nothing and puts a slip back whole. Its
 *   owner's own change adds part returns; what was confirmed before stays.
 * - Put back says how many of each line come back, refused in words above what
 *   is out, and asks whether they are sent again. "No" lowers what is owed; the
 *   ordered quantity stays what the person typed.
 * - Goods that are not to be offered go to a place whose stock is not offered.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { LineStockFigures } from '../../packages/canonical-model/src/line-stock.js';
import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, lineStockMember } from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  SLIP,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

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

test('RETURN-PART-2: part of a slip comes back, is sent again or not, and may be set aside', async (t) => {
  await withEphemeralPostgres(
    'put-back-part',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'put-back-part');
      try {
        const kit = await w.stockItem('KIT-1', '40');
        const gateway = () => w.app.runtime.queryGateway;
        const figures = (recordId: string) =>
          w.app.runtime.entry.run(MANAGER, (view) =>
            lineStockPositionRead(gateway())(view, COMPANY, {
              entityId: HOST,
              recordId,
            }),
          );
        const slipFigures = (recordId: string) =>
          w.app.runtime.entry.run(MANAGER, (view) =>
            slipStockPositionRead(gateway())(view, COMPANY, {
              entityId: SLIP,
              recordId,
            }),
          );
        const row = (all: readonly LineStockFigures[], lineId: string) => {
          const [table] = all;
          assert.ok(table?.status === 'ready', JSON.stringify(all));
          const l = table.lines.find((line) => line.lineId === lineId)!;
          return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
        };
        const slipRow = async (slipId: string) => {
          const slip = await slipFigures(slipId);
          assert.ok(slip?.status === 'ready', JSON.stringify(slip));
          return slip.lines.map((l) => [l.taken, l.putBack, l.stillOut]);
        };
        const slipLineIds = async (slipId: string) => {
          const slip = await slipFigures(slipId);
          assert.ok(slip?.status === 'ready');
          return slip.lines.map((l) => l.lineId);
        };
        const takeAll = async (recordId: string) => {
          w.succeeded(await w.take(recordId));
          const slip = (await w.slips(recordId)).find((s) =>
            s.state.endsWith('_ready'),
          )!;
          w.succeeded(await w.post(await w.review(slip.id)));
          return slip.id;
        };
        const draftBack = (
          recordId: string,
          input: Record<string, unknown> = {},
          idempotencyKey: string = randomUUID(),
        ) =>
          w.world.invoke(
            PUT_BACK,
            { recordId, ...input } as Record<string, ImmutableJsonValue>,
            { idempotencyKey },
          );
        const confirmBack = async (returnId: string) => {
          const reviewed = await w.review(returnId, RETURN);
          w.succeeded(await w.post(reviewed, RETURN));
          return reviewed.review.summary;
        };
        const place = async (name: string, status: string) => {
          const recordId = randomUUID();
          w.succeeded(
            await w.world.invoke('location_create', {
              recordId,
              values: {
                [`${NS}field.location_code`]: name.toUpperCase(),
                [`${NS}field.location_name`]: name,
                [`${NS}field.location_status`]: `${NS}option.location_status_${status}`,
              },
              relations: {},
            }),
          );
          return recordId;
        };
        const onHandAt = async (location: string) =>
          (await w.world.list(`${NS}query.posted_stock_balance_list`))
            .filter(
              (r) =>
                r.values[`${NS}field.posted_stock_balance_item_id`] === kit &&
                r.values[`${NS}field.posted_stock_balance_location_id`] ===
                  location,
            )
            .reduce(
              (sum, r) =>
                sum +
                Number(
                  r.values[`${NS}field.posted_stock_balance_posted_quantity`],
                ),
              0,
            );

        // ---- a design published before this packet
        const old = await w.order('OLD-1', [
          { description: 'Kits', qty: '4', item: kit },
        ]);
        const oldSlip = await takeAll(old.recordId);
        const older = await w.order('OLD-2', [
          { description: 'Kits', qty: '5', item: kit },
        ]);
        const openSlip = await takeAll(older.recordId);

        await t.test(
          'a published design puts a slip back whole until its owner changes it',
          async () => {
            const [line] = await slipLineIds(oldSlip);
            for (const input of [
              { quantities: [{ lineId: line!, quantity: '1' }] },
              { sendAgain: false },
              { place: w.van },
            ])
              assert.match(
                await rejected(draftBack(oldSlip, input)),
                /key outside its compiled contract/u,
                'a design changed without its owner',
              );
            const back = w.succeeded(await draftBack(oldSlip));
            await confirmBack(back.recordId);
            assert.deepEqual(
              row(await figures(old.recordId), old.lineIds[0]!),
              ['4', '4', '4', '0', '4'],
            );
          },
        );

        await w.ship(lineStockMember({ noun: 'parts' }, { partReturns: true }));
        await w.reloadPlan();

        await t.test(
          'after the change, what came back whole stays back and what was out comes back in part',
          async () => {
            assert.deepEqual(await slipRow(oldSlip), [['4', '4', '0']]);
            assert.match(
              await rejected(draftBack(oldSlip, { sendAgain: true })),
              /already been put back/u,
            );
            assert.deepEqual(await slipRow(openSlip), [['5', '0', '5']]);
            const [line] = await slipLineIds(openSlip);
            const back = w.succeeded(
              await draftBack(openSlip, {
                quantities: [{ lineId: line!, quantity: '2' }],
                sendAgain: true,
              }),
            );
            await confirmBack(back.recordId);
            assert.deepEqual(await slipRow(openSlip), [['5', '2', '3']]);
            assert.deepEqual(
              row(await figures(older.recordId), older.lineIds[0]!),
              ['5', '5', '2', '0', '2'],
            );
          },
        );

        // ---- ship 7: 2 back and not again, 1 set aside and sent again
        const order = await w.order('RP-1', [
          { description: 'Kits', qty: '7', item: kit },
          { description: 'More kits', qty: '3', item: kit },
        ]);
        const [kits, more] = order.lineIds as [string, string];
        const slip = await takeAll(order.recordId);
        const [first, second] = (await slipLineIds(slip)) as [string, string];
        const damaged = await place('Damaged bay', 'damaged');
        const shelf = await place('Second shelf', 'usable');

        await t.test(
          'more than is out, nothing, no answer and an offered place are refused in words',
          async () => {
            const one = [{ lineId: first, quantity: '1' }];
            const cases: [Record<string, unknown>, RegExp][] = [
              [
                {
                  quantities: [{ lineId: first, quantity: '8' }],
                  sendAgain: true,
                },
                /Line 1: only 7 is still out, not 8\./u,
              ],
              [
                {
                  quantities: [
                    { lineId: first, quantity: '1' },
                    { lineId: second, quantity: '3.5' },
                  ],
                  sendAgain: true,
                },
                /Line 2: only 3 is still out, not 3\.5\./u,
              ],
              [
                {
                  quantities: [
                    { lineId: first, quantity: '0' },
                    { lineId: second, quantity: '0' },
                  ],
                  sendAgain: true,
                },
                /at least one line that comes back/u,
              ],
              [
                {
                  quantities: [{ lineId: kits, quantity: '1' }],
                  sendAgain: true,
                },
                /a line that is not on this slip/u,
              ],
              [{ quantities: one }, /Say whether these goods are to be sent/u],
              [
                { quantities: one, sendAgain: 'no' },
                /Say whether these goods are to be sent/u,
              ],
              [
                { quantities: one, sendAgain: true, place: shelf },
                /Stock in this place is offered again\./u,
              ],
              [
                { quantities: one, sendAgain: true, place: randomUUID() },
                /Unavailable/u,
              ],
            ];
            for (const [input, sentence] of cases)
              assert.match(
                await rejected(draftBack(slip, input)),
                sentence,
                JSON.stringify(input),
              );
            assert.deepEqual(
              await slipRow(slip),
              [
                ['7', '0', '7'],
                ['3', '0', '3'],
              ],
              'a refused return was counted',
            );
          },
        );

        await t.test(
          '2 come back and are not sent again: the order says so and asks for nothing',
          async () => {
            const van = await w.onHand(kit);
            const key = randomUUID();
            const input = {
              quantities: [
                { lineId: first, quantity: '2' },
                { lineId: second, quantity: '0' },
              ],
              sendAgain: false,
            };
            const back = w.succeeded(await draftBack(slip, input, key));
            const again = w.succeeded(await draftBack(slip, input, key));
            assert.equal(
              again.recordId,
              back.recordId,
              'a retry drafted twice',
            );
            // Prepared is not back.
            assert.deepEqual(row(await figures(order.recordId), kits), [
              '7',
              '7',
              '0',
              '0',
              '0',
            ]);
            const summary = await confirmBack(back.recordId);
            assert.match(summary, /Restore 2 of 7\./u);
            assert.match(
              summary,
              /They are not sent again: they are no longer owed\. Nothing is credited/u,
            );
            assert.equal(await w.onHand(kit), van + 2);
            assert.deepEqual(
              row(await figures(order.recordId), kits),
              ['7', '7', '2', '2', '0'],
              'the order owes again what is not sent again',
            );
            assert.match(
              await rejected(w.take(order.recordId)),
              /Nothing on this record is left to take/u,
            );
          },
        );

        await t.test(
          '1 goes to a place that is not offered and is sent again from the shelf',
          async () => {
            const van = await w.onHand(kit);
            const back = w.succeeded(
              await draftBack(slip, {
                quantities: [{ lineId: first, quantity: '1' }],
                sendAgain: true,
                place: damaged,
              }),
            );
            const summary = await confirmBack(back.recordId);
            assert.match(
              summary,
              /They go to Damaged bay, whose stock is not offered\. They are owed again/u,
            );
            assert.equal(
              await w.onHand(kit),
              van,
              'damaged goods went back to the shelf',
            );
            assert.equal(await onHandAt(damaged), 1);
            assert.deepEqual(row(await figures(order.recordId), kits), [
              '7',
              '7',
              '3',
              '2',
              '1',
            ]);
            const next = await takeAll(order.recordId);
            assert.deepEqual(
              (await w.slipLines(next)).map((l) => [l.host_line, l.quantity]),
              [[kits, '1']],
              'exactly the one that is sent again is taken',
            );
            assert.equal(await w.onHand(kit), van - 1);
            assert.equal(await onHandAt(damaged), 1);
            assert.deepEqual(row(await figures(order.recordId), kits), [
              '7',
              '8',
              '3',
              '2',
              '0',
            ]);
          },
        );

        await t.test(
          'no quantities is everything still out, and then nothing more comes back',
          async () => {
            const back = w.succeeded(
              await draftBack(slip, { sendAgain: false }),
            );
            await confirmBack(back.recordId);
            assert.deepEqual(await slipRow(slip), [
              ['7', '7', '0'],
              ['3', '3', '0'],
            ]);
            assert.deepEqual(row(await figures(order.recordId), more), [
              '3',
              '3',
              '3',
              '3',
              '0',
            ]);
            assert.match(
              await rejected(draftBack(slip, { sendAgain: true })),
              /already been put back/u,
            );
          },
        );

        await t.test('the pages ask, show and say the same', async () => {
          const paged = await w.order('PG-1', [
            { description: 'Kits', qty: '6', item: kit },
          ]);
          const pagedSlip = await takeAll(paged.recordId);
          const [line] = (await slipLineIds(pagedSlip)) as [string];
          const page = async (
            entity: string,
            record: string,
            form?: Record<string, string>,
          ) => {
            const local = entity.split(':entity.')[1]!;
            const query = new URLSearchParams({
              surface: `${NS}surface.${local}_detail`,
              record,
              [`${NS}parameter.${local}_get_legal_entity_scope`]: COMPANY,
            }).toString();
            const response = await fetch(`${w.app.baseUrl}/?${query}`, {
              headers: {
                ...MANAGER.headers,
                ...(form && { origin: w.app.baseUrl }),
              },
              ...(form && { method: 'POST', body: new URLSearchParams(form) }),
            });
            return (await response.text()).replaceAll('&#39;', "'");
          };
          const words = (html: string) =>
            html
              .replace(/<[^>]+>/gu, ' ')
              .replace(/\s+/gu, ' ')
              .trim();
          const panel = (html: string) =>
            words(
              /<section class="panel" data-line-position=.*?<\/section>/su.exec(
                html,
              )?.[0] ?? '',
            );
          const hidden = (html: string, name: string) =>
            new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
            '';
          assert.equal(
            panel(await page(SLIP, pagedSlip)),
            'Taken with this slip and still out Line Unit Taken Put back Still out Line 1 · KIT-1 EA 6 0 6',
          );
          const action = `${NS}action.${PUT_BACK}`;
          const opened = await page(SLIP, pagedSlip, {
            compositionAction: action,
          });
          const box = `take-quantity.${line}`;
          assert.equal(hidden(opened, box), '6', 'the box is not filled');
          assert.match(opened, /Line 1 · KIT-1 · 6 EA still out/u);
          assert.match(opened, /Send them again\?/u);
          assert.match(opened, /Damaged bay/u);
          assert.doesNotMatch(opened, /Second shelf/u);
          const task = {
            compositionAction: action,
            taskToken: hidden(opened, 'taskToken'),
          };
          const prepare = (quantity: string, again: string) =>
            page(SLIP, pagedSlip, {
              ...task,
              taskStage: 'prepare',
              [box]: quantity,
              'put-back.send-again': again,
              'put-back.place': damaged,
            });
          assert.match(
            await prepare('7', 'no'),
            /Only 6 is still out, not 7\./u,
            'the page let a person review more than is out',
          );
          assert.match(await prepare('0', 'no'), /at least one line/u);
          assert.match(await prepare('2', ''), /Required\./u);
          const reviewed = await prepare('2', 'no');
          assert.match(words(reviewed), /No, they are no longer owed/u);
          await page(SLIP, pagedSlip, {
            ...task,
            taskStage: 'confirm',
            preparedId: hidden(reviewed, 'preparedId'),
          });
          const { rows } = await pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${w.table(ent('repair_order_lines_stock_return'))}
              WHERE ${w.relation(`${NS}relation.custom_repair_order_lines_stock_return_parts_slip`)} = $1`,
            [pagedSlip],
          );
          assert.equal(rows.length, 1, 'the press made no return');
          await confirmBack(rows[0]!.id);
          assert.equal(
            panel(await page(SLIP, pagedSlip)),
            'Taken with this slip and still out Line Unit Taken Put back Not sent again Still out Line 1 · KIT-1 EA 6 2 2 4 Nothing is credited when goods come back. If they were billed, credit the customer separately.',
          );
          assert.equal(
            panel(await page(HOST, paged.recordId)),
            'Parts taken and still owed Line Unit Ordered Taken Put back Not sent again Still owed Line 1 · KIT-1 EA 6 6 2 2 0 Nothing is credited when goods come back. If they were billed, credit the customer separately.',
          );
          assert.equal(await onHandAt(damaged), 3);
        });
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
