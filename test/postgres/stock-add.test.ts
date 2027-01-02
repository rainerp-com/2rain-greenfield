// postgres-suite: postgres-624 (estimate 150 s)
/**
 * STOCK-ADD-1: "Add" and "Take off" with a number and nothing else, on
 * PostgreSQL through the released operations. A made-up seed library: what has
 * one possible answer is filled in, again behind the lock; everything else is
 * asked by a box that is marked; and what is posted is what the page posts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { followedWorld, PIECES } from '../helpers/followed-world.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { engineHttp, N, placedButton } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  boxes,
  correctedStock,
  correcting,
  correctingApplication,
  correctingPages,
  notSaidBefore,
  sentence,
  WALKS,
  whileItWaits,
  withJustNames,
  type Way,
} from '../helpers/stock-correct-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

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
        const owner = await seatStaffAccount(pool, at, 'staff-owner');
        const c = correcting(app.runtime, company);
        await w.onlyPlace(room);
        const pages = correctingPages(app.baseUrl, company);
        const target = await governedStorageTarget();
        /** Filled in, read and agreed to over HTTP; then the document as it is
         * stored is laid beside what the review had said, box by box. */
        const said = async (
          way: Way,
          item: string,
          typed: Readonly<Record<string, string>>,
          by: Readonly<Record<string, string>> = {},
        ) => {
          const { facts, yes } = await pages.look(way, item, typed);
          const { done, words } = await yes(by);
          assert.ok(done, `${way} ${JSON.stringify(typed)}: ${words}`);
          assert.deepEqual(
            await notSaidBefore(pool, target, item, way, facts),
            [],
            'STOCK-ADD-CURE the document holds what the review did not say',
          );
          return facts;
        };

        // STOCK-REASON-1: a new company begins without; this one asks.
        await w.settings('codeAndNarrative');
        await t.test('a company asked today is asked, by boxes', async () => {
          const beans = await w.product('Runner beans');
          const why = ['quantity', 'reason', 'happened'];
          const start = await c.read('addStock', beans);
          assert.deepEqual(boxes(start), why);
          assert.ok(start?.kind === 'ask');
          const reasonAsk = start.asks.find(({ id }) => id === 'reason');
          assert.ok(reasonAsk && 'choices' in reasonAsk && reasonAsk.choices);
          assert.ok(reasonAsk.choices.some(({ id }) => id === 'FOUND'));
          assert.ok(
            !reasonAsk.choices.some(({ id }) => id === 'OPENING'),
            'BATCH-309 opening stock was offered as a correction',
          );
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
          for (const reason of ['OPENING', ' OPENING ', 'NO_SUCH']) {
            const seen = await c.read('addStock', beans, { ...whole, reason });
            assert.ok(
              seen?.kind === 'refused',
              'BATCH-309 the correction accepted a reason it did not offer',
            );
          }
          assert.deepEqual(await w.everything(), before);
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

        await t.test(
          'what the review said is what is written, box by box',
          async () => {
            const cress = await w.product('Cress');
            const added = await said('addStock', cress, { quantity: '4' });
            assert.equal(added.get('Reason'), 'Added');
            assert.equal(added.get('What happened'), undefined);
            assert.match(added.get('Company') ?? '', /\S/u);
            assert.match(
              added.get('Day') ?? '',
              /^\d{1,2} [A-Z][a-z]+ \d{4}$/u,
            );
            const off = await said('takeOffStock', cress, { quantity: '1' });
            assert.equal(off.get('Reason'), 'Taken off');
            const wire = await w.product('Wire', 'none', 'M');
            const metres = await said('addStock', wire, { quantity: '07.50' });
            assert.equal(metres.get('Put in'), '7.5 M');
            const lots = await w.product('Nasturtium', 'batch');
            await said('addStock', lots, { number: ' l-7 ', quantity: '3' });
            await said('takeOffStock', lots, { number: 'L-7', quantity: '2' });
            const tool = await w.product('Trowel', 'unit');
            await said('addStock', tool, { number: 'T-1' });
            await said('takeOffStock', tool, { number: 'T-1' });
            // Where the words are asked, the review says them again.
            await w.settings('codeAndNarrative');
            // A value sent by hand still has to be on the list.
            assert.match(
              sentence(
                await c.read('addStock', cress, {
                  quantity: '1',
                  reason: 'NO_SUCH',
                  happened: 'Behind the shelf',
                }),
              ),
              /Choose a reason from the list/u,
            );
            for (const way of ['addStock', 'takeOffStock'] as const) {
              const facts = await said(way, cress, {
                quantity: '1',
                reason: way === 'addStock' ? 'FOUND' : 'LOST',
                happened: 'Behind the “old” shelf & under it',
              });
              assert.equal(
                facts.get('Reason'),
                way === 'addStock' ? 'Found' : 'Lost',
              );
              assert.equal(
                facts.get('What happened'),
                'Behind the “old” shelf & under it',
              );
            }
            await w.settings('codeOnly');
          },
        );

        await t.test(
          'a value for a box that is not drawn is not read',
          async () => {
            const kale = await w.product('Kale');
            // One the list has: one that it has not is left out for that alone.
            const unasked = {
              reason: 'SCRAP',
              happened: 'Somebody took them',
              number: 'K-1',
              cost: '9.00',
            };
            for (const way of ['addStock', 'takeOffStock'] as const) {
              const facts = await said(way, kale, {
                quantity: '2',
                ...unasked,
              });
              assert.equal(
                facts.get('Reason'),
                way === 'addStock' ? 'Added' : 'Taken off',
              );
              for (const value of Object.values(unasked))
                assert.ok(![...facts.values()].includes(value), value);
            }
            // Written into the yes itself, after the review was read.
            const { facts, yes } = await pages.look('addStock', kale, {
              quantity: '1',
            });
            const { done } = await yes(
              Object.fromEntries(
                Object.entries(unasked).map(([id, value]) => [
                  `ask:${id}`,
                  value,
                ]),
              ),
            );
            const papers = JSON.stringify(await w.written(kale));
            assert.doesNotMatch(papers, /SCRAP|Somebody took|K-1/u);
            if (done)
              assert.deepEqual(
                await notSaidBefore(pool, target, kale, 'addStock', facts),
                [],
              );
          },
        );

        await t.test(
          'the day is the company’s, and another one is a change',
          async () => {
            const dill = await w.product('Dill');
            const { rows } = await pool.query<{ zone: string }>(
              'SELECT time_zone AS zone FROM platform.inventory_tenant_calendars WHERE tenant_id=$1',
              [at.tenantId],
            );
            const zone = (timeZone: string) =>
              seedBusinessCalendar(pool, { tenantId: at.tenantId, timeZone });
            try {
              // Twenty-five hours apart: never the same day.
              await zone('Pacific/Kiritimati');
              const east = await said('addStock', dill, { quantity: '3' });
              const { yes } = await c.look('addStock', dill, {
                quantity: '1',
              });
              const answer = await whileItWaits(
                pool,
                {
                  ...at,
                  legalEntityId: company,
                  itemId: dill,
                  locationId: room,
                },
                yes,
                () => zone('Pacific/Pago_Pago'),
              );
              assert.equal(
                answer?.kind,
                'refused',
                'STOCK-ADD-CURE it wrote a day nobody read',
              );
              assert.equal((answer as { reason: string }).reason, 'changed');
              assert.equal(await w.onHand(dill), 3);
              const west = await said('addStock', dill, { quantity: '1' });
              assert.notEqual(east.get('Day'), west.get('Day'));
            } finally {
              await zone(rows[0]!.zone);
            }
          },
        );

        await t.test(
          'a place that is held back: the review says so',
          async () => {
            const leek = await w.product('Leek');
            assert.equal(
              (await said('addStock', leek, { quantity: '2' })).get(
                'State of the place',
              ),
              undefined,
            );
            await w.state(room, 'quarantine');
            const facts = await said('addStock', leek, { quantity: '1' });
            assert.equal(facts.get('State of the place'), 'Quarantine');
            const { yes } = await c.look('addStock', leek, { quantity: '1' });
            const answer = await whileItWaits(
              pool,
              { ...at, legalEntityId: company, itemId: leek, locationId: room },
              yes,
              () => w.state(room, 'damaged'),
            );
            assert.equal((answer as { reason: string }).reason, 'changed');
            await w.state(room, 'usable');
            assert.equal(await w.onHand(leek), 3);
          },
        );

        await t.test('a place name says nothing about its state', async () => {
          const item = await w.product('Spring onion');
          const read = async () => {
            let words = '';
            await withJustNames(fixture, 'location', room, async () => {
              const seen = await c.read('addStock', item, { quantity: '1' });
              assert.equal(
                seen?.kind,
                'refused',
                'BATCH-309 a name disclosed the state of a place',
              );
              words = sentence(seen);
            });
            return words;
          };
          const usual = await read();
          assert.match(usual, /You may not see the places/u);
          await w.state(room, 'quarantine');
          try {
            assert.equal(
              await read(),
              usual,
              'BATCH-309 a name disclosed the state of a place',
            );
          } finally {
            await w.state(room, 'usable');
          }
        });

        await t.test(
          'an item name says nothing about its tracking',
          async () => {
            const walk = await fixture.create(WALKS, { name: 'Upland' }, {});
            const on = { type: WALKS, recordId: walk.recordId };
            const plain = await w.product('Mustard');
            const piece = await w.product('Trowel', 'unit');
            await withJustNames(fixture, 'item', plain, async () => {
              for (const item of [plain, piece]) {
                const seen = await c.read('addStock', on, { item });
                assert.equal(
                  seen?.kind,
                  'refused',
                  'BATCH-309 a name disclosed the tracking of an item',
                );
              }
            });
          },
        );

        await t.test(
          'who may not see the places is told so before the yes',
          async () => {
            const chard = await w.product('Chard');
            const before = await w.everything();
            await fixture.measure(
              'deny',
              undefined,
              undefined,
              'location_read',
            );
            try {
              for (const typed of [null, { quantity: '1' }]) {
                const seen = await pages.look('addStock', chard, typed);
                assert.match(
                  seen.html,
                  /You may not see the places where goods lie/u,
                );
                assert.equal(seen.reviewed, false);
              }
            } finally {
              await fixture.measure(
                'allow',
                undefined,
                undefined,
                'location_read',
              );
            }
            assert.deepEqual(await w.everything(), before);
          },
        );

        await t.test(
          'one filled link to a product is where the form starts',
          async () => {
            const chives = await w.product('Chives');
            const starts = async (relations: Record<string, string>) => {
              const walk = await fixture.create(
                WALKS,
                { name: 'Noon' },
                relations,
              );
              const on = { type: WALKS, recordId: walk.recordId };
              const seen = await c.read('addStock', on);
              assert.deepEqual(boxes(seen), ['item', 'quantity']);
              const { asks } = seen as {
                asks: readonly { id: string; value: string }[];
              };
              return { on, value: asks[0]!.value };
            };
            const one = await starts({ packet: chives });
            assert.equal(one.value, chives);
            // Over HTTP it stands there already, and another can be chosen.
            const form = await pages.look('addStock', one.on, null);
            assert.match(form.html, new RegExp(chives, 'u'));
            assert.match(form.html, /In EA\./u);
            const other = await pages.look('addStock', one.on, {
              item: peas,
              quantity: '1',
            });
            assert.match(other.facts.get('Product') ?? '', /^Sugar peas/u);
            const taken = await pages.look('addStock', one.on, {
              item: chives,
              quantity: '2',
            });
            assert.ok((await taken.yes()).done);
            assert.equal(await w.onHand(chives), 2);
            for (const none of [{}, { packet: chives, spare_packet: peas }])
              assert.equal((await starts(none)).value, '');
          },
        );

        await t.test('a check of the company says its own words', async () => {
          assert.equal(
            sentence(await c.read('addStock', peas, { quantity: '501' })),
            'Never more than 500 of one thing. Nothing was changed.',
          );
        });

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

        await t.test(
          'a right taken away while the press waits says so',
          async () => {
            const { yes } = await c.look('addStock', peas, { quantity: '1' });
            const right = (phase: 'deny' | 'allow') =>
              fixture.measure(
                phase,
                undefined,
                undefined,
                'inventory_transaction_post',
              );
            try {
              const answer = await whileItWaits(
                pool,
                {
                  ...at,
                  legalEntityId: company,
                  itemId: peas,
                  locationId: room,
                },
                yes,
                () => right('deny'),
              );
              assert.equal((answer as { reason: string }).reason, 'notAllowed');
              assert.equal(
                sentence(answer),
                'You do not have the right to correct the stock of this company.',
              );
            } finally {
              await right('allow');
            }
            assert.equal(await w.onHand(peas), 8);
          },
        );

        await t.test(
          'a second place saved before the yes: by name too',
          async () => {
            const { yes } = await c.look('addStock', peas, { quantity: '1' });
            await w.place('Attic');
            assert.equal(
              sentence(await yes()),
              'There is a second place now: Attic (ATTIC). Say which one you mean. Nothing was changed.',
            );
            assert.equal(await w.onHand(peas), 8);
            await w.onlyPlace(room);
          },
        );

        let annex = '';
        await t.test(
          'a second place made a moment before refuses it, by name',
          async () => {
            const { yes } = await c.look('addStock', peas, { quantity: '1' });
            const before = await w.onHand(peas);
            const answer = await whileItWaits(
              pool,
              { ...at, legalEntityId: company, itemId: peas, locationId: room },
              yes,
              async () => {
                annex = await w.place('Back room');
              },
            );
            assert.equal(
              answer?.kind,
              'refused',
              'STOCK-ADD-1 it guessed between two places',
            );
            assert.equal(
              sentence(answer),
              'There is a second place now: Back room (BACK-ROOM). Say which one you mean. Nothing was changed.',
            );
            assert.equal(await w.onHand(peas), before);
          },
        );

        await t.test('two places: it is asked, and never guessed', async () => {
          const before = await w.onHand(peas);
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
          assert.equal(await w.onHand(peas), before);
          // With several places the review says the one that was chosen.
          for (const way of ['addStock', 'takeOffStock'] as const) {
            const facts = await said(way, peas, {
              quantity: '1',
              place: annex,
              reason: 'SCRAP',
              happened: 'Somebody took them',
            });
            assert.equal(facts.get('Place'), 'Back room (BACK-ROOM)');
          }
          await fixture.measure('deny', undefined, undefined, 'location_read');
          try {
            assert.match(
              sentence(await c.read('addStock', peas)),
              /You may not see the places where goods lie/u,
            );
          } finally {
            await fixture.measure(
              'allow',
              undefined,
              undefined,
              'location_read',
            );
          }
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
            const before = await w.onHand(peas);
            const { yes } = await c.look('addStock', peas, {
              quantity: '1',
              place: room,
            });
            let second = '';
            const waiting = await whileItWaits(
              pool,
              { ...at, legalEntityId: company, itemId: peas, locationId: room },
              yes,
              async () => {
                second = (
                  await fixture.create(
                    'legal_entity',
                    {
                      code: 'ZZNORTH',
                      name: 'ZZ Northern beds',
                      status: `${N}option.legal_entity_status_active`,
                      is_default: false,
                    },
                    {},
                    false,
                  )
                ).recordId;
              },
            );
            assert.equal(
              waiting?.kind,
              'refused',
              'BATCH-309 a second page was mistaken for a single company',
            );
            assert.match(sentence(waiting), /another company/u);
            assert.equal(await w.onHand(peas), before);
            await w.notSetUp(second);
            const seen = await c.read('addStock', peas);
            assert.deepEqual(boxes(seen), ['company', 'quantity', 'place']);
            assert.equal(
              (seen as { asks: readonly { value: string }[] }).asks[0]!.value,
              company,
            );
            assert.match(
              sentence(
                await c.read('addStock', peas, {
                  company: second,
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
            assert.equal(await w.onHand(peas), before + 1);
            await said('takeOffStock', peas, {
              company,
              quantity: '1',
              place: room,
            });
            assert.equal(await w.onHand(peas), before);
            // One company follows a product by lot and this one does not: today
            // that is a dead end there, and it is said before anything is typed.
            await w.setUp(second);
            const lots = await w.product('Poppy', 'batch');
            assert.match(
              sentence(await c.read('addStock', lots, { company: second })),
              /this company does not follow them/u,
            );

            // The same item is counted here and there. Only the first company
            // subsequently starts following each piece. The earlier review
            // must not add an unnumbered piece after that change.
            const tool = await w.product('Dibber');
            const follow = followedWorld(pool, at, owner);
            await follow.declare();
            await follow.carry();
            const review = await c.look('addStock', tool, {
              company,
              place: room,
              quantity: '2',
            });
            await follow.begin(company, PIECES, tool);
            const ours = boxes(await c.read('addStock', tool, { company }));
            assert.ok(
              ours.includes('number') && !ours.includes('quantity'),
              'the correction ignored this company’s tracking',
            );
            const theirs = boxes(
              await c.read('addStock', tool, { company: second }),
            );
            assert.ok(
              !theirs.includes('number') && theirs.includes('quantity'),
              'the other company borrowed the tracking',
            );
            assert.equal((await review.yes())?.kind, 'refused');
            assert.equal(await w.onHand(tool), 0);
            await c.done('addStock', tool, {
              company,
              place: room,
              number: 'D-2',
            });
            assert.equal(await w.onHand(tool), 1);
          },
        );

        await t.test(
          'no right to places hides an empty list as well',
          async () => {
            // The fixture seeds a movement in the first place, so the ordinary
            // archive must refuse it. Model an empty list only at the end of
            // this disposable database, without touching the movement.
            const places = target.entities.find(
              ({ entityId }) => entityId === `${N}entity.location`,
            )!;
            const empty = await pool.query(
              `UPDATE north_star_module."${places.physicalTableName}" SET archived_at=clock_timestamp()
                WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
              [at.tenantId, at.environmentId],
            );
            assert.ok(empty.rowCount);
            const seen = await c.read('addStock', peas);
            assert.match(sentence(seen), /There is no place yet/u);
            await fixture.measure(
              'deny',
              undefined,
              undefined,
              'location_read',
            );
            try {
              assert.match(
                sentence(await c.read('addStock', peas)),
                /You may not see the places where goods lie/u,
                'BATCH-309 a hidden place count was revealed',
              );
            } finally {
              await fixture.measure(
                'allow',
                undefined,
                undefined,
                'location_read',
              );
            }
          },
        );
      },
      'demo',
      0,
      0,
      correctingApplication(1),
    ),
);
