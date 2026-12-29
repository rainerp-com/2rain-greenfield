// postgres-suite: postgres-525 (estimate 222 s)
/**
 * RETURN-PART-1: putting back part of a slip, in a company whose stock is in
 * the books. A return names lines of the original slip and a quantity each;
 * its cost is the cost the parts went out at, its journal its own new lines on
 * the accounts and the record of the issue.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

test(
  'parts of a slip come back at the cost they went out at, to the cent',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const { cost: job } = w;

        // [quantity out, [received quantity, unit cost], put back, cents]
        const cases = [
          [
            '3',
            [
              ['1', '3.34'],
              ['2', '3.33'],
            ],
            ['1', '1', '1'],
            '333 334 333',
          ],
          [
            '3',
            [
              ['1', '0.01'],
              ['2', '0'],
            ],
            ['1', '1', '1'],
            '0 1 0',
          ],
          [
            '3',
            [
              ['2', '0.01'],
              ['1', '0'],
            ],
            ['1', '1', '1'],
            '1 0 1',
          ],
          [
            '7',
            [
              ['1', '10'],
              ['6', '0'],
            ],
            ['2', '3', '2'],
            '286 428 286',
          ],
          [
            '6',
            [
              ['1', '10'],
              ['5', '0'],
            ],
            ['1', '1', '1', '1', '1', '1'],
            '167 166 167 167 166 167',
          ],
          [
            '2.5',
            [
              ['1', '3.33'],
              ['1.5', '0'],
            ],
            ['0.5', '2'],
            '67 266',
          ],
          [
            '2',
            [
              ['1', '0.05'],
              ['1', '0'],
            ],
            ['1', '1'],
            '3 2',
          ],
          ['4', [['4', '0']], ['1'], '0'],
        ] as const;
        for (const [index, [out, costs, parts, cents]] of cases.entries())
          await t.test(
            `case ${String(index + 1)}: ${out} out, ${parts.join(' + ')} back is ${cents} cents`,
            async () => {
              const slip = await p.slipOf(out, costs);
              const ids: string[] = [];
              for (const quantity of parts)
                ids.push((await p.putBack(slip, quantity)).id);
              const back = await p.returns(slip);
              assert.deepEqual(
                back.map((r) => r.quantity),
                [...parts],
              );
              assert.equal(back.map((r) => r.minor).join(' '), cents);
              for (const [i, r] of back.entries()) {
                assert.equal(r.line, slip.line, 'the fact names the slip line');
                assert.equal(
                  r.outcome,
                  r.minor === '0' ? 'zeroValue' : 'posted',
                );
                assert.deepEqual(
                  await p.journal(ids[i]!),
                  r.minor === '0'
                    ? []
                    : [
                        {
                          reason: 'stock.shipmentPartReturn',
                          line: 1,
                          account: 'cost',
                          side: 'C',
                          amount: r.minor,
                          named: job,
                        },
                        {
                          reason: 'stock.shipmentPartReturn',
                          line: 2,
                          account: 'asset',
                          side: 'D',
                          amount: r.minor,
                          named: null,
                        },
                      ],
                  'a part debits stock and credits cost of sales on the same record',
                );
              }
              await p.agrees('after ' + cents);
            },
          );

        await t.test(
          'the cost is the one it went out at, whatever the average is now',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            await p.receive(slip.item, [['5', '6']]);
            const { reviewed } = await p.putBack(slip, '2');
            assert.match(
              reviewed.review.summary,
              /^Return stock from issue .*\. Restore 2 of 7 and reverse CAD 10\.00 of the original cost of sales/u,
            );
            assert.equal((await p.returns(slip))[0]!.minor, '1000');
            await p.agrees('after a part return at the old cost');
          },
        );
      },
      true,
      'enrol',
    ),
);
