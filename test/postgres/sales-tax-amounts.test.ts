// postgres-suite: postgres-463 (estimate 340 s)
/**
 * SALES-TAX-T3A, the money: an invoice with two taxes, its entry, its void and
 * its paper; a rate that changes afterwards; and credits that take it back in
 * parts, to exactly its tax and never a cent more, whatever is voided between.
 * Rates are invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { usedOn } from '../helpers/credit-ahead-world.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import { withHires } from '../helpers/rate-hires.js';
import {
  atOnce,
  CREDIT,
  INVOICE,
  paper,
  salesTax,
  TAX_A,
  TAX_B,
  TAX_ON,
} from '../helpers/sales-tax-world.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Time rates',
  units: ['day'],
  prices: ['100'],
} as const;
const JANUARY = '2026-01-15';
const MARCH = '2026-03-10';
const three = (amount: string, code: string) =>
  [1, 2, 3].map((n) => ({ amount, code, item: `Work ${String(n)}` }));

test(
  'SALES-TAX-T3A: the entry, the void, the paper and the credits of a taxed invoice',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'sales-tax-amounts',
      [HIRES],
      false,
      async (hires) => {
        const { app, pool, world, customer } = hires;
        const books = await hireInvoices({ app, pool, world });
        const tax = await salesTax(hires, books);
        const party = await customer('Harbour Works');
        const issued = async (type: string, id: string) => {
          const { confirm, said } = await tax.press(type, id);
          const { status, html } = await confirm();
          assert.ok(status < 400, `${said}\n${html.slice(0, 500)}`);
          return said;
        };
        const billed = async (
          lines = three('33.33', 'BOTH'),
          day = JANUARY,
        ) => {
          const bill = await tax.byHand(party, day, lines);
          await issued(INVOICE, bill.invoice);
          return bill;
        };
        const credited = async (
          bill: Awaited<ReturnType<typeof billed>>,
          line: number,
          amount: string,
          day = MARCH,
        ) => {
          const credit = await tax.creditOf(bill, day, [
            [bill.lines[line]!, amount],
          ]);
          await issued(CREDIT, credit);
          const [, taxed, total] = await tax.figure(CREDIT, credit);
          return { credit, taxed: taxed!, total: total! };
        };

        await t.test(
          'three lines of 33.33: A 10.00, B 4.00, 113.99; the entry and its void',
          async () => {
            const bill = await tax.byHand(
              party,
              JANUARY,
              three('33.33', 'BOTH'),
            );
            const { said, confirm } = await tax.press(INVOICE, bill.invoice);
            assert.match(said, /Total CAD 113\.99/u);
            assert.match(said, /2100 2100 tax payable Tax A 10\.00/u);
            assert.match(said, /2110 2110 tax payable Tax B 4\.00/u);
            await confirm();
            assert.deepEqual(await tax.figure(INVOICE, bill.invoice), [
              '99.99',
              '14.00',
              '113.99',
              '113.99',
            ]);
            const issue = [
              'openItem.issue',
              '1100 D 11399',
              '2100 C 1000',
              '2110 C 400',
              '4000 C 9999',
            ];
            assert.deepEqual(await tax.entries(bill.invoice), [issue]);
            await tax.voided(INVOICE, bill.invoice);
            assert.deepEqual(await tax.entries(bill.invoice), [
              issue,
              [
                'openItem.void',
                '1100 C 11399',
                '2100 D 1000',
                '2110 D 400',
                '4000 D 9999',
              ],
            ]);
            assert.ok(
              Object.values(await tax.balances()).every((net) => net === 0),
              'a voided invoice left a balance',
            );
          },
        );

        const january = await billed();
        const kept = await billed();
        const parts = await billed();
        const between = await billed();
        const booked = await billed();

        await t.test(
          'the paper names each tax, its rate, what it was taken on and the tax number',
          async () => {
            const text = await tax.printed(INVOICE, january.invoice);
            assert.match(text, /Tax A\n10 %\n99\.99\n10\.00/u);
            assert.match(text, /Tax B\n4 %\n99\.99\n4\.00/u);
            assert.match(text, /Place 1, tax number: NO-31/u);
          },
        );

        await tax.code('BOTH', { [TAX_A]: '12', [TAX_B]: '4' }, '2026-02-01');
        await t.test(
          'A is 12 % from 1 February: the January bill prints and gives back 10.00; a February bill bears 12.00',
          async () => {
            assert.match(
              await tax.printed(INVOICE, january.invoice),
              /Tax A\n10 %\n99\.99\n10\.00/u,
            );
            await tax.voided(INVOICE, january.invoice);
            const [, back] = await tax.entries(january.invoice);
            assert.deepEqual(back, [
              'openItem.void',
              '1100 C 11399',
              '2100 D 1000',
              '2110 D 400',
              '4000 D 9999',
            ]);
            assert.match(
              await tax.printed(INVOICE, january.invoice),
              /Tax A\n10 %\n99\.99\n10\.00/u,
              'a voided bill prints another tax than it was issued with',
            );
            const later = await billed(three('33.33', 'BOTH'), '2026-02-01');
            assert.equal(
              (await tax.figure(INVOICE, later.invoice))[1],
              '16.00',
            );
            await tax.voided(INVOICE, later.invoice);
          },
        );

        await t.test(
          'credited in three parts at the rates of the invoice: 37.99, 38.01, 37.99, and nothing is left',
          async () => {
            const before = await tax.balances();
            const totals = [];
            for (const line of [0, 1, 2])
              totals.push((await credited(parts, line, '33.33')).total);
            assert.deepEqual(totals, ['37.99', '38.01', '37.99']);
            const after = await tax.balances();
            assert.deepEqual(
              ['1100', '2100', '2110', '4000'].map(
                (account) => after[account]! - before[account]!,
              ),
              [-11399, 1000, 400, 9999],
              'the credits do not give back exactly what the invoice booked',
            );
            assert.equal((await tax.figure(INVOICE, parts.invoice))[3], '0.00');
            const more = await tax.creditOf(parts, MARCH, [
              [parts.lines[0]!, '0.01'],
            ]);
            const { said } = await tax.press(CREDIT, more);
            assert.match(
              said,
              /Only CAD 0(?:\.00)? of an invoice line is left/u,
            );
          },
        );

        await t.test(
          'one of three parts voided in between and given again: still exactly 14.00',
          async () => {
            const first = await credited(between, 0, '33.33');
            const second = await credited(between, 1, '33.33');
            await tax.voidCredit(first.credit);
            const third = await credited(between, 2, '33.33');
            const again = await credited(between, 0, '33.33');
            assert.deepEqual(
              [first, second, third, again].map((one) => one.taxed),
              ['4.66', '4.68', '4.66', '4.66'],
            );
          },
        );

        await t.test(
          'cents: a tax already given back is never taken back again, and the last part closes it',
          async () => {
            // 0.15 at 10 % is 0.02. The parts give 0.01, 0.00 and 0.01.
            const small = await billed(three('0.05', 'ONLY-A'));
            const given = [];
            for (const line of [0, 1, 2])
              given.push(await credited(small, line, '0.05'));
            assert.deepEqual(
              given.map((one) => one.taxed),
              ['0.01', '0.00', '0.01'],
            );
            // 0.02 given back on 0.10: more than its 0.01, so 0.01 more gives none.
            await tax.voidCredit(given[1]!.credit);
            assert.equal((await credited(small, 1, '0.01')).taxed, '0.00');
            assert.equal((await credited(small, 1, '0.04')).taxed, '0.00');
          },
        );

        await t.test(
          'any order of parts and voids ends at the tax of the invoice and never passes it',
          async () => {
            let seed = 7;
            const next = (below: number) => {
              seed = (seed * 48271) % 2147483647;
              return seed % below;
            };
            for (let round = 0; round < 2; round += 1) {
              const amounts = [0, 1, 2].map(() => 1 + next(400));
              const bill = await billed(
                amounts.map((cents, n) => ({
                  amount: String(cents / 100),
                  code: n === 1 ? 'ONLY-A' : 'BOTH',
                  item: `Part ${String(n)}`,
                })),
              );
              const whole = Number(
                (await tax.figure(INVOICE, bill.invoice))[1],
              );
              const left = [...amounts];
              const live: {
                credit: string;
                line: number;
                cents: number;
                taxed: number;
              }[] = [];
              const sum = () =>
                Math.round(live.reduce((all, one) => all + one.taxed, 0) * 100);
              for (let step = 0; step < 6; step += 1) {
                const line = next(3);
                if (live.length && next(3) === 0) {
                  const [gone] = live.splice(next(live.length), 1);
                  await tax.voidCredit(gone!.credit);
                  left[gone!.line]! += gone!.cents;
                } else if (left[line]!) {
                  const cents = 1 + next(left[line]!);
                  const one = await credited(bill, line, String(cents / 100));
                  left[line]! -= cents;
                  live.push({ ...one, line, cents, taxed: Number(one.taxed) });
                }
                assert.ok(
                  sum() <= Math.round(whole * 100),
                  `round ${String(round)}: ${String(sum())} given back of ${String(whole)}`,
                );
              }
              for (const line of [0, 1, 2])
                if (left[line]!)
                  live.push({
                    ...(await credited(
                      bill,
                      line,
                      String(left[line]! / 100),
                    ).then((one) => ({ ...one, taxed: Number(one.taxed) }))),
                    line,
                    cents: left[line]!,
                  });
              assert.equal(
                sum(),
                Math.round(whole * 100),
                `round ${String(round)}: the whole invoice credited is not its tax`,
              );
            }
          },
        );

        await t.test(
          'a credit with its tax and every other credit together never pass the invoice',
          async () => {
            const { use } = usedOn(books);
            // 80.00 of 113.99 is taken: 33.33 would fit, with its tax it does not.
            const first = await billed();
            await use('custom_goodwill', party, first.invoice, '80');
            const over = await tax.creditOf(first, MARCH, [
              [first.lines[0]!, '33.33'],
            ]);
            assert.match(
              (await tax.press(CREDIT, over)).said,
              /only CAD 33\.99 is left to credit, and this credit takes 37\.99/u,
              'the tax of a credit is not counted against the invoice',
            );
            // The other way round: 37.99 is given back, so 76.01 is too much.
            const second = await billed();
            await credited(second, 0, '33.33');
            await assert.rejects(
              use('custom_goodwill', party, second.invoice, '76.01'),
              'a credit beside the tax given back passed the invoice',
            );
            // 37.99 and 40.00 are taken, so 36.00 is left. Without the tax of
            // the first credit it would be 40.66, and this one would fit.
            await use('custom_goodwill', party, second.invoice, '40');
            const third = await tax.creditOf(second, MARCH, [
              [second.lines[1]!, '33.33'],
            ]);
            assert.match(
              (await tax.press(CREDIT, third)).said,
              /only CAD 36\.00 is left to credit, and this credit takes 38\.01/u,
              'the tax an earlier credit gave back is not counted',
            );
          },
        );

        await t.test(
          'who may not read the invoice reads nothing of its tax',
          async () => {
            const { tenant, environment } = tax.scope;
            const reads = async (principal: string) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [tenant, environment, principal],
                );
                await client.query('SET LOCAL ROLE north_star_runtime');
                const { rows } = await client.query<{ printed: unknown }>(
                  `SELECT platform.document_tax_printed(p.release_id,$1,$2) AS printed
                     FROM (SELECT $3::uuid AS release_id) p`,
                  [
                    `northstar.app:query.${INVOICE}_get`,
                    january.invoice,
                    release,
                  ],
                );
                return rows[0]!.printed;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            const { release, principal } = await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve({
                  release: view.release.releaseId,
                  principal: view.principalId,
                }),
            );
            assert.ok(await reads(principal));
            assert.equal(
              await reads(randomUUID()),
              null,
              'a stranger read the tax of an invoice',
            );
          },
        );

        await t.test(
          'two people credit two parts at once: the second counts the first',
          async () => {
            const drafts = await Promise.all(
              [0, 1].map((line) =>
                tax.creditOf(kept, MARCH, [[kept.lines[line]!, '33.33']]),
              ),
            );
            const pressed = await Promise.all(
              drafts.map((id) => tax.press(CREDIT, id)),
            );
            await Promise.all(pressed.map((one) => one.confirm()));
            const figures = await Promise.all(
              drafts.map((id) => tax.figure(CREDIT, id)),
            );
            const done = figures.filter((one) => one[2] !== null);
            // The one that came second was reviewed at 37.99 and is asked again.
            assert.equal(
              done.length,
              1,
              'both were issued as they were reviewed',
            );
            const waiting =
              drafts[figures.findIndex((one) => one[2] === null)]!;
            await issued(CREDIT, waiting);
            assert.equal((await tax.figure(CREDIT, waiting))[2], '38.01');
          },
        );

        await t.test(
          'the account of a tax changes: the credit goes back to the one the invoice was booked on',
          async () => {
            await tax.account('2199', TAX_A);
            const { credit } = await credited(booked, 0, '33.33');
            assert.deepEqual(await tax.entries(credit), [
              [
                'openItem.issue',
                '1100 C 3799',
                '2100 D 333',
                '2110 D 133',
                '4000 D 3333',
              ],
            ]);
            const text = await tax.printed(CREDIT, credit);
            assert.match(text, /Tax A\n10 %\n33\.33\n3\.33/u);
            const evidence = await pool.query(
              'SELECT 1 FROM platform.document_tax_assessments WHERE record_id=$1 AND credited_assessment_id IS NOT NULL',
              [credit],
            );
            assert.equal(evidence.rowCount, 1);
          },
        );

        await t.test(
          'an invoice is voided and one of its lines credited at once: one waits for the other, in either order',
          async () => {
            const { tenant, environment, company } = tax.scope;
            for (const creditFirst of [true, false]) {
              const bill = await billed();
              const credit = await tax.creditOf(bill, MARCH, [
                [bill.lines[0]!, '33.33'],
              ]);
              const press = await tax.press(CREDIT, credit);
              const writers = [
                async () => {
                  await press.confirm();
                  if ((await tax.figure(CREDIT, credit))[2] === null)
                    throw new Error('not issued');
                },
                () => tax.voided(INVOICE, bill.invoice),
              ];
              const [first, second] = creditFirst
                ? writers
                : writers.toReversed();
              const [one, two, deadlocks] = await atOnce(
                pool,
                [tenant, environment, company],
                first!,
                second!,
              );
              assert.equal(
                deadlocks,
                0,
                'a void and a line credit ended in a deadlock (40P01)',
              );
              assert.equal(one, 'done');
              assert.notEqual(two, 'done', 'both were done');
            }
          },
        );

        await t.test(
          'an invoice in another currency is taxed and credited in it',
          async () => {
            const bill = await tax.byHand(
              party,
              JANUARY,
              three('33.33', 'BOTH'),
              'USD',
            );
            await issued(INVOICE, bill.invoice);
            const { rows } = await pool.query<{ of: string }>(
              `SELECT currency_code||' '||grand_total AS of FROM platform.document_tax_assessments WHERE record_id=$1`,
              [bill.invoice],
            );
            assert.deepEqual(rows, [{ of: 'USD 113.99' }]);
            const wrong = await tax.creditOf(bill, MARCH, [
              [bill.lines[0]!, '33.33'],
            ]);
            assert.match(
              (await tax.press(CREDIT, wrong)).said,
              /currency/u,
              'a credit in dollars of one country took back an invoice in another',
            );
            const credit = await tax.creditOf(
              bill,
              MARCH,
              [[bill.lines[0]!, '33.33']],
              'USD',
            );
            const { said, confirm } = await tax.press(CREDIT, credit);
            assert.match(
              said,
              /Total USD 37\.99/u,
              'a credit in another currency gives back no tax',
            );
            await confirm();
            assert.deepEqual((await tax.figure(CREDIT, credit)).slice(0, 3), [
              '33.33',
              '4.66',
              '37.99',
            ]);
          },
        );
      },
      {
        onTestClock: true,
        credits: true,
        payments: true,
        more: [
          paper(INVOICE, 'Hire invoice'),
          paper(CREDIT, 'Hire credit'),
          ...TAX_ON,
        ],
      },
    );
  },
);
