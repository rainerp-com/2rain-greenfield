/** Slips over both days, a paper that waits over them, and a company that is
 * turned on while a posting of it is under way. */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import {
  BATCHES,
  drafted,
  followedWorld,
  HUT,
  ownCompany,
  whilePaperIsHeld,
} from '../../test/helpers/followed-world.js';
import {
  NS,
  prepareLineStockWorld,
  TAKE,
} from '../../test/helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../test/helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../../test/helpers/stock-tracking-owner.js';
import { itemsOf } from '../../test/helpers/tracked-documents.js';
import { misfits, note, restate, said, under } from './lib.js';

const SLIPS = 'custom_repair_order_lines_stock';
const RETURN = `${NS}operation.${SLIPS}_return_put_back`;

test('B: slips over both days', { timeout: 900_000 }, async (t) =>
  withEphemeralPostgres(
    'read-followed-slips',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'read-followed-slips',
        { member: { partReturns: true } },
      );
      try {
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        const seat = await seatStaffAccount(pool, scope, 'staff-owner');
        await switchStockTracking(pool, scope, seat, COMPANY);
        await ownCompany(w.world, pool, scope, HUT, 'Hut');
        const follow = followedWorld(pool, scope, seat);
        const item = itemsOf(w);
        const [wax, cord, felt] = [
          await item('none', 'WAX-R'),
          await item('none', 'CORD-R'),
          await item('batch', 'FELT-R'),
        ];
        const put = async (
          c: string,
          of: string,
          n: string | null,
          q: string,
          at?: string,
        ) => said((await drafted(w.world, c, of, w.van, [[n, q]], at))());
        assert.equal(await put(COMPANY, wax, null, '20'), 'done');
        assert.equal(await put(COMPANY, cord, null, '20'), 'done');
        await follow.declare();
        await follow.carry();
        const over = (a: string | null, b: string | null, n: string) =>
          restate(pool, COMPANY, wax, w.van, a, b, n);
        const take = async (
          name: string,
          waxes: string,
          number?: string,
          cords?: string,
        ) => {
          const order = await w.order(name, [
            { description: 'Wax', qty: waxes, item: wax },
            ...(cords ? [{ description: 'Cord', qty: cords, item: cord }] : []),
          ]);
          w.succeeded(
            await w.world.invoke(TAKE, {
              recordId: order.recordId,
              ...(number && {
                quantities: [
                  {
                    lineId: order.lineIds[0]!,
                    quantity: waxes,
                    trackingNumber: number,
                  },
                ],
              }),
            } as Record<string, ImmutableJsonValue>),
          );
          const slip = (await w.slips(order.recordId)).find((s) =>
            s.state.endsWith('_ready'),
          )!;
          return { order, slip: slip.id };
        };
        const go = async (slip: string) =>
          w.succeeded(await w.post(await w.review(slip)));
        const linesOf = async (slip: string) =>
          Object.fromEntries(
            (
              await pool.query<{ i: string; l: string }>(
                'SELECT item_id::text AS i,source_line_id::text AS l FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [slip],
              )
            ).rows.map((r) => [r.i, r.l]),
          );
        const back = (slip: string, quantities: object[]) =>
          w.world.invoke(`${SLIPS}_draft_put_back`, {
            recordId: slip,
            quantities,
            sendAgain: false,
          } as unknown as Record<string, ImmutableJsonValue>);
        const confirm = async (id: string) =>
          w.succeeded(await w.post(await w.review(id, RETURN), RETURN));
        const discard = async (kind: 'slip' | 'return', id: string) => {
          for (const revision of [2, 1, 3]) {
            const done = await said(
              w.world
                .invoke(`${SLIPS}_${kind}_action_discard`, {
                  recordId: id,
                  expectedRevision: revision,
                })
                .then((x) => w.succeeded(x)),
            );
            if (done === 'done') return 'done';
            if (revision === 3) return done;
          }
          return '';
        };

        let out0 = '';
        await t.test('papers that wait over the start', async () => {
          const out = await take('OUT', '4', undefined, '2');
          await go(out.slip);
          out0 = out.slip;
          const l = await linesOf(out.slip);
          const waits = await take('WAITS', '3', undefined, '1');
          const draft = w.succeeded(
            await back(out.slip, [{ lineId: l[wax], quantity: '1' }]),
          ).recordId;
          await over(null, 'L-1', '16');
          await follow.begin(COMPANY, BATCHES, wax);
          const slip = await said(
            w
              .review(waits.slip)
              .then((r) => w.post(r))
              .then((r) => w.succeeded(r)),
          );
          note('a slip that waited over the start', slip);
          assert.notEqual(slip, 'done');
          assert.equal(await discard('slip', waits.slip), 'done');
          const ret = await said(confirm(draft));
          note('a return that waited over the start', ret);
          assert.notEqual(ret, 'done');
          const blocked = await said(
            back(out.slip, [
              { lineId: l[wax], quantity: '1', trackingNumber: 'L-1' },
            ]),
          );
          note('another return beside the one that waits', blocked);
          assert.equal(await discard('return', draft), 'done');
          // Both lines on one return: only the wax needs a number.
          await confirm(
            w.succeeded(
              await back(out.slip, [
                { lineId: l[wax], quantity: '1', trackingNumber: 'L-1' },
                { lineId: l[cord], quantity: '1' },
              ]),
            ).recordId,
          );
          assert.deepEqual(
            [await under(pool, COMPANY, wax), await under(pool, COMPANY, cord)],
            [{ 'L-1': 17 }, { '-': 19 }],
          );
        });

        await t.test(
          'start, end and start again: all that is out comes back',
          async () => {
            const s1 = await take('ONE', '2', 'L-1');
            await go(s1.slip);
            const l1 = (await linesOf(s1.slip))[wax];
            const draft = w.succeeded(
              await back(s1.slip, [{ lineId: l1, quantity: '1' }]),
            ).recordId;
            const late = await take('LATE', '1', 'L-1');
            await over('L-1', null, '15');
            await follow.end(COMPANY, BATCHES, wax);
            // Prepared with its batch, confirmed when nobody follows it.
            const ret = await said(confirm(draft));
            note('a return that waited over the end', ret);
            const lateSlip = await said(
              w
                .review(late.slip)
                .then((r) => w.post(r))
                .then((r) => w.succeeded(r)),
            );
            note('a slip with a number that waited over the end', lateSlip);
            if (lateSlip !== 'done')
              assert.equal(await discard('slip', late.slip), 'done');
            const s2 = await take('TWO', '1');
            await go(s2.slip);
            const l2 = (await linesOf(s2.slip))[wax];
            const lies = (await under(pool, COMPANY, wax))['-']!;
            await over(null, 'M-1', String(lies));
            await follow.begin(COMPANY, BATCHES, wax);
            const l0 = (await linesOf(out0))[wax];
            for (const [slip, line, q] of [
              [out0, l0, '3'],
              [s2.slip, l2, '1'],
              [s1.slip, l1, ret === 'done' ? '1' : '2'],
            ] as const) {
              const bare = await said(
                back(slip, [{ lineId: line, quantity: q }]),
              );
              note('back without a number', bare);
              assert.notEqual(bare, 'done');
            }
            // Two people give the same three back at once.
            const two = await Promise.all(
              [0, 1].map(() =>
                said(
                  (async () =>
                    confirm(
                      w.succeeded(
                        await back(out0, [
                          {
                            lineId: l0,
                            quantity: '3',
                            trackingNumber: 'Batch not known',
                          },
                        ]),
                      ).recordId,
                    ))(),
                ),
              ),
            );
            note('two give back the same', two);
            assert.equal(two.filter((x) => x === 'done').length, 1);
            await confirm(
              w.succeeded(
                await back(s2.slip, [
                  { lineId: l2, quantity: '1', trackingNumber: 'M-1' },
                ]),
              ).recordId,
            );
            await confirm(
              w.succeeded(
                await back(s1.slip, [
                  {
                    lineId: l1,
                    quantity: ret === 'done' ? '1' : '2',
                    trackingNumber: 'M-2',
                  },
                ]),
              ).recordId,
            );
            const held = await under(pool, COMPANY, wax);
            note('held', held);
            assert.equal(
              Object.values(held).reduce((a, b) => a + b, 0),
              lateSlip === 'done' ? 19 : 20,
            );
            for (const [n, q] of Object.entries(held))
              assert.equal(await put(COMPANY, wax, n, `-${String(q)}`), 'done');
          },
        );

        await t.test(
          'D: turned on while a posting of that company is under way',
          async () => {
            const ends: string[] = [];
            for (const wait of [0, 700]) {
              const one = wait ? await item('batch', 'FELT-2') : felt;
              const paper = await drafted(w.world, HUT, one, w.van, [
                [null, '5'],
              ]);
              let turned: Promise<string> = Promise.resolve('');
              let posted: Promise<string> = Promise.resolve('');
              await whilePaperIsHeld(pool, paper.id, async () => {
                posted = said(paper());
                await new Promise((r) => setTimeout(r, 600));
                turned = said(switchStockTracking(pool, scope, seat, HUT));
                await new Promise((r) => setTimeout(r, wait || 2600));
              });
              ends.push(`${await posted} / ${await turned}`);
              assert.deepEqual(await misfits(pool, HUT, one), []);
              const { mode } = await follow.of(HUT, one);
              const held = await under(pool, HUT, one);
              ends.push(`${mode} ${JSON.stringify(held)}`);
              // Whatever stands there can go out, by the answer of now.
              for (const [n, q] of Object.entries(held))
                assert.equal(
                  await put(HUT, one, n === '-' ? null : n, `-${String(q)}`),
                  'done',
                  ends.join(' ; '),
                );
              assert.equal(
                await put(HUT, one, mode === 'none' ? null : 'F-1', '1'),
                'done',
                ends.join(' ; '),
              );
            }
            note('turned on beside a posting', ends);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
