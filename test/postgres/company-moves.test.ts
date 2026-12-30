// postgres-suite: postgres-787 (estimate 120 s)
/**
 * INTERCO-STOCK-1: goods go from one of your own companies to another with one
 * press, at cost, in both or in neither. The amounts are this file's own
 * arithmetic. 12 filters cost 58.80; 5 of them are 24.50.
 */
import '../helpers/use-orders-design.js';
import {
  movementFacts,
  oneLineMore,
  oneLineTwice,
} from '../helpers/posting-statements.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import {
  companyMoves,
  FABRICATION,
  RENTAL,
} from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

test(
  'goods go from one own company to another at cost, both or neither',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.company(FABRICATION, 'Fabrication', true);
        await m.pair(SHOP, RENTAL);
        await m.pair(SHOP, FABRICATION);
        const filter = await p.newItem();
        await p.receive(filter, [['12', '4.9']]);

        await t.test('12 filters cost 58.80 in the shop', async () => {
          assert.equal(await m.stock(SHOP), 5880);
          assert.equal(await m.stock(RENTAL), 0);
        });

        /** What each of the two documents says about the other. */
        const halves = (moved: {
          readonly documentEntity: string;
          readonly fromDocument: string;
          readonly toDocument: string;
        }) =>
          w.runtime.entry.run(w.manager, async (view) => {
            const said: (string | undefined)[] = [];
            for (const id of [moved.fromDocument, moved.toDocument])
              said.push(
                (
                  await w.runtime.companyMoves.ofDocument(
                    view,
                    moved.documentEntity,
                    id,
                  )
                )?.sentence,
              );
            return said;
          });
        const five = m.goods(SHOP, RENTAL, [{ item: filter, quantity: '5.0' }]);
        let first = '';
        await t.test(
          '5 of them: 34.30 left, 24.50 owed on both sides, 0.00 together',
          async () => {
            const { shown, moved } = await m.move(five);
            first = moved.moveId;
            assert.equal(shown.total, 'CAD 24.50');
            assert.equal(shown.lines[0]!.quantity, '5');
            // What any review can show before the yes, in words.
            assert.deepEqual(shown.told, [
              'These goods leave DEFAULT and come to RENTAL.',
              'Cost: CAD 24.50, the same in both companies.',
              "If a supplier's bill or freight for these goods comes in later at another cost, the difference stays in DEFAULT and is a cost there.",
              'Make no invoice between the two companies for these goods as well: they would be owed twice.',
            ]);
            assert.deepEqual(
              [shown.lines[0]!.cost, shown.books, shown.withheld],
              ['24.50', true, false],
            );
            assert.deepEqual(
              shown.entries!.from.map((l) => [l.side, l.amount]),
              [
                ['debit', '24.50'],
                ['credit', '24.50'],
              ],
            );
            assert.equal(await m.stock(SHOP), 3430);
            assert.equal(await m.stock(RENTAL), 2450);
            assert.equal(await m.owed(SHOP, RENTAL), 2450);
            assert.equal(await m.owes(RENTAL, SHOP), 2450);
            assert.deepEqual(await m.book(SHOP, filter), [7, 3430]);
            assert.deepEqual(await m.book(RENTAL, filter), [5, 2450]);
            assert.deepEqual(await m.together([SHOP, RENTAL]), {
              stock: 5880,
              between: 0,
              differences: 0,
            });
            await m.agrees(SHOP, 'after the move');
            await m.agrees(RENTAL, 'after the move');
            assert.ok(moved.entryNumbers.from && moved.entryNumbers.to);
            assert.deepEqual(await halves(moved), [
              'These goods left in a move to RENTAL.',
              'These goods came in a move from DEFAULT.',
            ]);
          },
        );

        // BATCH-282, with INTERCO-REPORT-1.
        await t.test(
          'put together: 24.50 on both sides is taken out whole',
          async () => {
            const year = new Date().getUTCFullYear();
            const answer = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.companiesTogether.read(view, {
                companies: [SHOP, RENTAL],
                from: `${String(year - 1)}-01-01`,
                through: `${String(year + 1)}-12-31`,
              }),
            );
            assert.ok(answer.kind === 'together', JSON.stringify(answer));
            assert.deepEqual(answer.owed, [
              {
                owed: SHOP,
                owing: RENTAL,
                saysOwed: '24.50',
                saysOwing: '24.50',
                difference: null,
                signed: '0.00',
                accounts: [true, true],
              },
            ]);
            assert.deepEqual(
              [answer.balance.left, answer.linked],
              ['0.00', []],
            );
          },
        );

        await t.test('the same press again moves nothing', async () => {
          const subject = m.goods(SHOP, RENTAL, [
            { item: filter, quantity: '1' },
          ]);
          const shown = m.said(await m.preview(subject));
          const [a, b] = await Promise.all([
            m.confirm(subject, shown),
            m.confirm(subject, shown),
          ]);
          const again = m.done(await m.confirm(subject, shown));
          assert.equal(m.done(a).moveId, m.done(b).moveId);
          assert.equal(again.moveId, m.done(a).moveId);
          assert.deepEqual(await m.book(RENTAL, filter), [6, 2940]);
          await m.move({ undoes: again.moveId });
          assert.deepEqual(await m.book(RENTAL, filter), [5, 2450]);
        });

        await t.test('undone: 58.80 and 0.00, once', async () => {
          const { shown, moved } = await m.move({ undoes: first });
          assert.equal(shown.undo, true);
          assert.equal(moved.undoes, first);
          assert.deepEqual(shown.told, [
            'This takes a move back: the goods leave RENTAL and are in DEFAULT again.',
            'Cost: CAD 24.50, the same in both companies.',
          ]);
          assert.deepEqual(await halves(moved), [
            'With this move to DEFAULT an earlier one was taken back.',
            'With this move from RENTAL an earlier one was taken back.',
          ]);
          const recent = await w.runtime.entry.run(w.manager, (view) =>
            w.runtime.companyMoves.recent(view),
          );
          assert.deepEqual(
            recent
              .filter((r) => [first, moved.moveId].includes(r.moveId))
              .map((r) => [r.from, r.to, r.undo, r.undone]),
            [
              ['RENTAL', 'DEFAULT', true, false],
              ['DEFAULT', 'RENTAL', false, true],
            ],
          );
          assert.equal(await m.stock(SHOP), 5880);
          assert.equal(await m.stock(RENTAL), 0);
          assert.equal(await m.owed(SHOP, RENTAL), 0);
          assert.equal(await m.owes(RENTAL, SHOP), 0);
          assert.equal(await m.owed(RENTAL, SHOP), 0);
          await m.agrees(SHOP, 'after the undo');
          await m.agrees(RENTAL, 'after the undo');
          await m.refused({ undoes: first }, /taken back already/u);
          await m.refused(
            { undoes: moved.moveId },
            /Goods cannot be moved between these companies|taken back/u,
          );
        });

        await t.test(
          '3 plates at 100.00, one by one: never a cent lost',
          async () => {
            const plate = await p.newItem();
            await p.receive(plate, [
              ['1', '33.34'],
              ['1', '33.33'],
              ['1', '33.33'],
            ]);
            const costs: string[] = [];
            for (let n = 0; n < 3; n += 1)
              costs.push(
                (
                  await m.move(
                    m.goods(SHOP, FABRICATION, [
                      { item: plate, quantity: '1' },
                    ]),
                  )
                ).shown.lines[0]!.cost!,
              );
            assert.deepEqual([...costs].sort(), ['33.33', '33.33', '33.34']);
            assert.deepEqual(await m.book(SHOP, plate), [0, 0]);
            assert.deepEqual(await m.book(FABRICATION, plate), [3, 10000]);
            assert.equal(await m.owes(FABRICATION, SHOP), 10000);
            await m.agrees(SHOP, 'after three plates');
            await m.agrees(FABRICATION, 'after three plates');
          },
        );

        await t.test(
          'the cents that left come in, not the average that is there',
          async () => {
            const part = await p.newItem();
            await p.receive(part, [['3', '10']]);
            await m.receiveIn(RENTAL, part, [{ quantity: '2', unitCost: '4' }]);
            await m.move(
              m.goods(SHOP, RENTAL, [{ item: part, quantity: '1' }]),
            );
            assert.deepEqual(await m.book(RENTAL, part), [3, 1800]);
            assert.deepEqual(await m.book(SHOP, part), [2, 2000]);
            // Two lines of one item are one sum, to the cent.
            await m.move(
              m.goods(RENTAL, SHOP, [
                { item: part, quantity: '1' },
                { item: part, quantity: '1' },
              ]),
            );
            assert.deepEqual(await m.book(RENTAL, part), [1, 600]);
            assert.deepEqual(await m.book(SHOP, part), [4, 3200]);
            await m.agrees(RENTAL, 'after both ways');
          },
        );

        await t.test(
          'two people at one moment in opposite directions both get through',
          async () => {
            const part = await p.newItem();
            await p.receive(part, [['5', '2']]);
            await m.receiveIn(RENTAL, part, [{ quantity: '5', unitCost: '3' }]);
            const there = m.goods(SHOP, RENTAL, [
              { item: part, quantity: '5' },
            ]);
            const back = m.goods(RENTAL, SHOP, [{ item: part, quantity: '5' }]);
            const shown = [
              m.said(await m.preview(there)),
              m.said(await m.preview(back)),
            ] as const;
            const answers = await Promise.all([
              m.confirm(there, shown[0]),
              m.confirm(back, shown[1]),
            ]);
            // Whoever comes second reads changed figures; nobody circles.
            const moved = answers.filter((a) => a.kind === 'moved').length;
            assert.ok(moved >= 1, JSON.stringify(answers));
            for (const a of answers)
              if (a.kind === 'refused')
                assert.match(a.sentence, /Something changed since you read/u);
            const [here, away] = [
              await m.book(SHOP, part),
              await m.book(RENTAL, part),
            ];
            assert.equal(here[0]! + away[0]!, 10);
            assert.equal(here[1]! + away[1]!, 2500);
            await m.agrees(SHOP, 'after both at once');
            await m.agrees(RENTAL, 'after both at once');
          },
        );

        await t.test(
          'figures that changed since the review move nothing',
          async () => {
            const part = await p.newItem();
            await p.receive(part, [['2', '5']]);
            const one = m.goods(SHOP, RENTAL, [{ item: part, quantity: '1' }]);
            const shown = m.said(await m.preview(one));
            await p.receive(part, [['2', '9']]);
            const before = await m.everything();
            const answer = await m.confirm(one, shown);
            assert.equal(answer.kind, 'refused');
            assert.match(
              (answer as { sentence: string }).sentence,
              /Something changed since you read/u,
            );
            assert.deepEqual(await m.everything(), before);
            // Nor does a yes to one move carry another.
            const other = await m
              .confirm(m.goods(SHOP, RENTAL, [{ item: part, quantity: '2' }]), {
                ...m.said(await m.preview(one)),
                requestKey: randomUUID(),
              })
              .catch((error: unknown) => ({
                kind: 'refused' as const,
                sentence: String(error),
              }));
            assert.equal(other.kind, 'refused');
            assert.deepEqual(await m.book(RENTAL, part), [0, 0]);
          },
        );

        await t.test(
          'goods that left the other company since are not taken back',
          async () => {
            const part = await p.newItem();
            await p.receive(part, [['4', '6']]);
            const { moved } = await m.move(
              m.goods(SHOP, RENTAL, [{ item: part, quantity: '4' }]),
            );
            await m.move(
              m.goods(RENTAL, SHOP, [{ item: part, quantity: '1' }]),
            );
            await m.refused(
              { undoes: moved.moveId },
              /has left RENTAL since these goods came/u,
            );
          },
        );

        // COUNT-SPEED-1: the closing question of a side of a move.
        // Last, for nothing here follows a move that should not have been.
        for (const [name, wrong] of [
          [
            'a confirmed line of a move without a movement is refused',
            (run: () => Promise<unknown>) =>
              oneLineMore(run, 'a move', () => movementFacts(w.pool)),
          ],
          [
            'a line of a move moved twice beside one that did not is refused',
            (run: () => Promise<unknown>) =>
              oneLineTwice(w.pool, run, 'a move'),
          ],
        ] as const)
          await t.test(name, async () => {
            const part = await p.newItem();
            await p.receive(part, [['4', '2.5']]);
            const two = m.goods(SHOP, RENTAL, [
              { item: part, quantity: '1' },
              { item: part, quantity: '1' },
            ]);
            const shown = m.said(await m.preview(two));
            const before = await m.everything();
            await wrong(() => m.confirm(two, shown));
            assert.deepEqual(await m.everything(), before);
            // And as it was confirmed, it goes.
            m.done(await m.confirm(two, shown));
            assert.deepEqual(await m.book(SHOP, part), [2, 500]);
            assert.deepEqual(await m.book(RENTAL, part), [2, 500]);
          });
      },
      true,
      'purchases',
    ),
);
