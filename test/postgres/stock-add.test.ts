// postgres-suite: postgres-960 (estimate 60 s)
/**
 * STOCK-ADD-1: "Add" and "Take off" with a number and nothing else, on
 * PostgreSQL through the released operations. A made-up seed library: what has
 * one possible answer is filled in, again behind the lock; everything else is
 * asked by a box that is marked; and what is posted is what the page posts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  acquireStockIdentityLocks,
  planStockIdentityLocks,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import { engineHttp, N, placedButton } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  boxes,
  correctedStock,
  correcting,
  correctingApplication,
  sentence,
  WALKS,
  type Way,
} from '../helpers/stock-correct-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const until = async (what: () => Promise<boolean>) => {
  for (let tried = 0; tried < 200; tried += 1) {
    if (await what()) return;
    await new Promise((again) => setTimeout(again, 25));
  }
  assert.fail('it never came to that');
};

test(
  'stock is put in and taken off with a number alone',
  { timeout: 300_000 },
  async (t) =>
    withOrderEntryFixture(
      async (fixture) => {
        const { app, pool, scope: company, location: room } = fixture;
        const at = {
          tenantId: app.runtime.identity.tenantId,
          environmentId: app.runtime.identity.environmentId,
        };
        const w = await correctedStock(fixture);
        const c = correcting(app.runtime, company);
        await w.onlyPlace(room);

        await t.test('a company asked today is asked, by boxes', async () => {
          const beans = await w.product('Runner beans');
          const why = ['quantity', 'reason', 'happened'];
          assert.deepEqual(boxes(await c.read('addStock', beans)), why);
          // Left out one at a time: asked for beside its box, never refused.
          const whole = {
            quantity: '3',
            reason: 'FOUND',
            happened: 'Behind the shelf',
          };
          for (const left of why) {
            const seen = await c.read('addStock', beans, {
              ...whole,
              [left]: '',
            });
            assert.deepEqual(boxes(seen), why, left);
            assert.match(
              (seen as { problem: string }).problem,
              /^Fill in “/u,
              left,
            );
          }
          const before = await w.everything();
          await c.done('addStock', beans, whole);
          const page = await w.product('Runner beans');
          await w.byThePage({
            item: page,
            quantity: '3',
            place: room,
            reason: 'FOUND',
            words: 'Behind the shelf',
          });
          assert.deepEqual(await w.written(beans), await w.written(page));
          assert.notDeepEqual(await w.everything(), before);
        });

        await w.settings('codeOnly');
        const peas = await w.product('Sugar peas');
        await t.test('10 in, 2 off, 8 stand: one box', async () => {
          for (const way of ['addStock', 'takeOffStock'] as const)
            assert.deepEqual(boxes(await c.read(way, peas)), ['quantity']);
          await c.done('addStock', peas, { quantity: '10' });
          const { seen, yes } = await c.look('takeOffStock', peas, {
            quantity: '2',
          });
          assert.match(JSON.stringify(seen), /"now":"10 EA","becomes":"8 EA"/u);
          const answer = await yes();
          assert.match(
            JSON.stringify(answer),
            /2 EA of Sugar peas \(SEED-\d\) were taken off at Calgary/u,
          );
          assert.equal(await w.onHand(peas), 8);
        });

        await t.test(
          'the page and the button leave the same rows',
          async () => {
            const page = await w.product('Sugar peas');
            for (const [quantity, reason] of [
              ['10', 'ADDED'],
              ['-2', 'TAKEN_OFF'],
            ] as const)
              await w.byThePage({
                item: page,
                quantity,
                place: room,
                reason,
                words: null,
              });
            const byButton = await w.written(peas);
            assert.equal(byButton.papers.length, 2);
            assert.equal(byButton.movements.length, 2);
            assert.deepEqual(byButton, await w.written(page));
          },
        );

        await t.test('clicked: one box, three presses', async () => {
          const radish = await w.product('Radish');
          const http = engineHttp(app.baseUrl, {
            cookie: 'northstar-demo-actor=buyer',
          });
          const path = `/?${new URLSearchParams({
            surface: `${N}surface.item_detail`,
            record: radish,
            [`${N}parameter.item_get_legal_entity_scope`]: company,
          }).toString()}`;
          const actionId = placedButton('addStock', 'item', 'detail');
          const page = await (
            await fetch(new URL(path, app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=buyer' },
            })
          ).text();
          assert.match(page, new RegExp(actionId, 'u'));
          const form = await http.open(path, actionId);
          const asked = [...form.html.matchAll(/name="ask:([a-z]+)"/gu)];
          assert.deepEqual(
            asked.map(([, id]) => id),
            ['quantity'],
          );
          const review = await http.review(path, actionId, { quantity: '4' });
          const fields = Object.fromEntries(
            [
              .../<form method="post" data-step-review[^>]*>.*?<\/form>/su
                .exec(review.html)![0]
                .matchAll(
                  /<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu,
                ),
            ].map(([, name, value]) => [name!, value!]),
          );
          await http.post(path, fields);
          assert.equal(await w.onHand(radish), 4);
        });

        await t.test(
          'on a type of the company’s own, any product',
          async () => {
            const walk = await fixture.create(WALKS, { name: 'Morning' });
            const on = { type: WALKS, recordId: walk.recordId };
            assert.deepEqual(boxes(await c.read('addStock', on)), [
              'item',
              'quantity',
            ]);
            await c.done('addStock', on, { item: peas, quantity: '1' });
            assert.equal(await w.onHand(peas), 9);
            await c.done('takeOffStock', on, { item: peas, quantity: '1' });
          },
        );

        await t.test('the unit is the product’s own', async () => {
          const twine = await w.product('Garden twine', 'none', 'M');
          await c.done('addStock', twine, { quantity: '2.5' });
          await c.done('takeOffStock', twine, { quantity: '1.25' });
          assert.equal(await w.onHand(twine), 1.25);
          assert.equal(
            JSON.stringify((await w.written(twine)).lines).match(/"M"/gu)
              ?.length,
            2,
          );
        });

        await t.test('more than there is: said before the yes', async () => {
          const before = await w.everything();
          assert.equal(
            sentence(await c.read('takeOffStock', peas, { quantity: '9' })),
            'There are fewer there than you take off. Nothing was changed.',
          );
          assert.deepEqual(await w.everything(), before);
          assert.equal(await w.onHand(peas), 8);
        });

        await t.test('two people at once: one of them gets it', async () => {
          const both = await Promise.all(
            (['buyer', 'manager'] as const).map((who) =>
              c.look('takeOffStock', peas, { quantity: '5' }, who),
            ),
          );
          const answers = await Promise.all(both.map(({ yes }) => yes()));
          assert.deepEqual(
            answers.map((one) => one?.kind).toSorted(),
            ['done', 'refused'],
            JSON.stringify(answers),
          );
          assert.match(
            sentence(answers.find((one) => one?.kind === 'refused')!),
            /There are fewer there than you take off/u,
          );
          assert.equal(await w.onHand(peas), 3);
        });

        await t.test('the same form twice does it once', async () => {
          const key = randomUUID();
          const { yes } = await c.look('addStock', peas, { quantity: '5' });
          const answers = await Promise.all([yes(key), yes(key)]);
          assert.deepEqual(
            answers.map((one) => one?.kind),
            ['done', 'done'],
            JSON.stringify(answers),
          );
          assert.match(JSON.stringify(await yes(key)), /done already/u);
          assert.equal(await w.onHand(peas), 8);
        });

        await t.test(
          'lots and serial numbers, where they are followed',
          async () => {
            const owner = await seatStaffAccount(pool, at, 'staff-owner');
            await switchStockTracking(pool, at, owner, company);
            const lots = await w.product('Marigold', 'batch');
            assert.deepEqual(boxes(await c.read('addStock', lots)), [
              'number',
              'quantity',
            ]);
            await c.done('addStock', lots, { number: 'L-1', quantity: '6' });
            await c.done('takeOffStock', lots, {
              number: 'L-1',
              quantity: '2',
            });
            assert.equal(await w.onHand(lots), 4);
            assert.match(
              sentence(
                await c.read('takeOffStock', lots, {
                  number: 'L-2',
                  quantity: '1',
                }),
              ),
              /fewer there than you take off/u,
            );
            // One number is one piece: its quantity is no question.
            const tool = await w.product('Dibber', 'unit');
            assert.deepEqual(boxes(await c.read('addStock', tool)), ['number']);
            await c.done('addStock', tool, { number: 'D-1' });
            assert.match(
              sentence(await c.read('addStock', tool, { number: 'D-1' })),
              /A piece with this number is in stock already/u,
            );
            await c.done('takeOffStock', tool, { number: 'D-1' });
            assert.equal(await w.onHand(tool), 0);
          },
        );

        await t.test('above an amount the company wants a yes', async () => {
          await w.settings('codeOnly', '4');
          assert.match(
            sentence(await c.read('addStock', peas, { quantity: '5' })),
            /wants an approval for a correction of this size/u,
          );
          await w.settings('codeOnly');
        });

        await t.test('without the right there is no button', async () => {
          const offered = (way: Way) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              async (view) =>
                (
                  await app.runtime.stepButtons.offered(view, {
                    surfaceId: `${N}surface.item_detail`,
                    company,
                    recordId: peas,
                  })
                ).some(
                  ({ actionId }) =>
                    actionId === placedButton(way, 'item', 'detail'),
                ),
            );
          assert.equal(await offered('addStock'), true);
          const { yes } = await c.look('addStock', peas, { quantity: '1' });
          await fixture.measure(
            'deny',
            undefined,
            undefined,
            'inventory_transaction_post',
          );
          try {
            assert.equal(await offered('addStock'), false);
            assert.equal((await yes())?.kind, 'refused');
          } finally {
            await fixture.measure(
              'allow',
              undefined,
              undefined,
              'inventory_transaction_post',
            );
          }
          assert.equal(await w.onHand(peas), 8);
        });

        let annex = '';
        await t.test(
          'a second place made a moment before refuses it, by name',
          async () => {
            const { yes } = await c.look('addStock', peas, { quantity: '1' });
            const before = await w.onHand(peas);
            // Somebody holds the stock of this product here, so the press waits.
            const other = await pool.connect();
            const identity = {
              ...at,
              legalEntityId: company,
              itemId: peas,
              locationId: room,
            };
            await other.query('BEGIN');
            await acquireStockIdentityLocks(other, [identity]);
            const [{ identityKey }] = planStockIdentityLocks([identity]) as [
              { identityKey: number },
            ];
            let pressed: ReturnType<typeof yes>;
            try {
              pressed = yes();
              await until(
                async () =>
                  (
                    await pool.query(
                      "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid=($1::int8 & 4294967295)::oid",
                      [identityKey],
                    )
                  ).rows.length > 0,
              );
              annex = await w.place('Back room');
            } finally {
              await other.query('COMMIT');
              other.release();
            }
            assert.equal(
              sentence(await pressed),
              'There is a second place now: Back room (BACK-ROOM). Say which one you mean. Nothing was changed.',
            );
            assert.equal(await w.onHand(peas), before);
          },
        );

        await t.test('two places: it is asked, and never guessed', async () => {
          for (const way of ['addStock', 'takeOffStock'] as const)
            assert.deepEqual(boxes(await c.read(way, peas)), [
              'quantity',
              'place',
            ]);
          const seen = await c.read('addStock', peas, { quantity: '1' });
          assert.equal(
            (seen as { problem: string }).problem,
            'Fill in “Place”.',
          );
          await c.done('addStock', peas, { quantity: '3', place: annex });
          assert.match(
            sentence(
              await c.read('takeOffStock', peas, {
                quantity: '4',
                place: annex,
              }),
            ),
            /fewer there than you take off/u,
          );
          await c.done('takeOffStock', peas, { quantity: '3', place: annex });
          assert.equal(await w.onHand(peas), 8);
        });

        await t.test(
          'a record answer that could not have been offered is refused',
          async () => {
            const before = await w.everything();
            const walk = await fixture.create(WALKS, { name: 'Evening' });
            const on = { type: WALKS, recordId: walk.recordId };
            const nobody = randomUUID();
            for (const way of ['addStock', 'takeOffStock'] as const) {
              for (const forged of [
                { item: nobody, place: room },
                { item: peas, place: nobody },
                // A record that is there, and is no place and no product.
                { item: room, place: room },
                { item: peas, place: peas },
              ])
                assert.equal(
                  sentence(await c.read(way, on, { ...forged, quantity: '1' })),
                  'That is not here, or you cannot open it.',
                  JSON.stringify([way, forged]),
                );
            }
            assert.deepEqual(
              { ...(await w.everything()), receipts: '', done: '' },
              { ...before, receipts: '', done: '' },
            );
          },
        );

        await t.test(
          'two companies: it is asked, starting with the page’s',
          async () => {
            const second = await fixture.create(
              'legal_entity',
              {
                code: 'NORTH',
                name: 'Northern beds',
                status: `${N}option.legal_entity_status_active`,
                is_default: false,
              },
              {},
              false,
            );
            const seen = await c.read('addStock', peas);
            assert.deepEqual(boxes(seen), ['company', 'quantity', 'place']);
            assert.equal(
              (seen as { asks: readonly { value: string }[] }).asks[0]!.value,
              company,
            );
            assert.match(
              sentence(
                await c.read('addStock', peas, {
                  company: second.recordId,
                  quantity: '1',
                  place: room,
                }),
              ),
              /its stock has to be set up first/u,
            );
            await c.done('addStock', peas, {
              company,
              quantity: '1',
              place: room,
            });
            assert.equal(await w.onHand(peas), 9);
            // One company follows a product by lot and this one does not: today
            // that is a dead end there, and it is said before anything is typed.
            await w.setUp(second.recordId);
            const lots = await w.product('Poppy', 'batch');
            assert.match(
              sentence(
                await c.read('addStock', lots, { company: second.recordId }),
              ),
              /this company does not follow them/u,
            );
          },
        );
      },
      'demo',
      0,
      0,
      correctingApplication(),
    ),
);
