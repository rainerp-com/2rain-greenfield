// postgres-suite: postgres-593 (estimate 110 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JOURNAL_LINE_SHOP,
  BILL_SHOP,
  CREDITED,
  CREDITED_LINE,
  LINE_SHOP,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { cents, PERIOD, reportOf } from '../helpers/result-report-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

// SHOP-RESULT-1B: the income statement with a column for each shop. The
// amounts are those of the design; every paper is issued as a person does it.
test(
  'income and cost stand in the column of their shop, and the whole is the income statement',
  { timeout: 1_200_000 },
  async (t) => {
    await withResultMarks('result-report', 'lines', async (w) => {
      const r = await reportOf(w);
      const DAY = '2025-01-10';
      const company = async () => {
        const owner = await w.company();
        const id: Record<string, string> = {};
        for (const [code, kind] of [
          ['1000', 'cash'],
          ['1300', 'inventory_asset'],
          ['5000', 'cost_of_sales'],
          ['6000', 'expense'],
          ['6500', 'bank_fees'],
        ] as const)
          id[code] = await r.accountOf(owner, code, kind);
        return { owner, id };
      };
      const invoice = async (
        owner: string,
        amount: string,
        shop?: string,
        line?: string,
      ) => {
        const paper = await w.document(
          'fee_note',
          owner,
          DAY,
          [{ amount, ...(line && { links: { [LINE_SHOP]: line } }) }],
          undefined,
          undefined,
          shop ? { [BILL_SHOP]: shop } : {},
        );
        await paper.issue(amount);
        return paper;
      };
      const rent = async (owner: string, amount: string, shop?: string) =>
        (
          await w.journal(owner, [
            [
              '6000',
              'debit',
              amount,
              shop ? { [JOURNAL_LINE_SHOP]: shop } : {},
            ],
            ['1000', 'credit', amount],
          ])
        ).post();

      const main = await company();
      const North = await w.shop(main.owner, 'North');
      const South = await w.shop(main.owner, 'South');

      await t.test(
        'before anything is marked the whole stands under not marked, and says so',
        async () => {
          const { owner } = await company();
          const { found, names } = await r.byShop(owner);
          assert.deepEqual(names, ['Not marked', 'Whole company']);
          assert.ok(
            found.notes.includes(
              'No amount names a shop in this period or before it.',
            ),
          );
          await invoice(owner, '40');
          await r.agrees(owner, 'with nothing marked');
          // The report calls what stands there goods: nothing else may book it.
          await r.accountOf(owner, '5100', 'purchase_price_variance');
          const byHand = await w.journal(owner, [
            ['5100', 'debit', '3'],
            ['1000', 'credit', '3'],
          ]);
          await assert.rejects(byHand.post(), /originClaimRequired/u);
        },
      );

      await t.test(
        '1,000.00 North, 600.00 South, 50.00 not marked, 1,650.00 in all; goods and the bank are named as not divided',
        async () => {
          const { owner, id } = main;
          await invoice(owner, '1000', North);
          await invoice(owner, '600', North, South);
          await invoice(owner, '50');
          await rent(owner, '200', North);
          await rent(owner, '100', South);
          await r.book(owner, 'bank.fee', id['6500']!, id['1000']!, 1_200);
          await r.book(owner, 'stock.issue', id['5000']!, id['1300']!, 65_000);
          const { found, table, names, line } = await r.byShop(owner);
          assert.deepEqual(names, [
            'North',
            'South',
            'Not marked',
            'Whole company',
          ]);
          assert.deepEqual(
            line('4000'),
            {
              North: '1000.00',
              South: '600.00',
              'Not marked': '50.00',
              'Whole company': '1650.00',
            },
            'an invoice is in the wrong column',
          );
          assert.deepEqual(line('6000'), {
            North: '200.00',
            South: '100.00',
            'Not marked': '0.00',
            'Whole company': '300.00',
          });
          assert.deepEqual(line('6500'), {
            North: '0.00',
            South: '0.00',
            'Not marked': '12.00',
            'Whole company': '12.00',
          });
          // Only the whole company has a result.
          assert.deepEqual(line('Marked so far'), {
            North: '800.00',
            South: '500.00',
          });
          assert.deepEqual(line('Not marked'), { 'Not marked': '-612.00' });
          assert.deepEqual(line('Result'), { 'Whole company': '688.00' });
          assert.equal(table.rows.at(-1)!.cells[3], 'Result');
          for (const said of [
            'Amounts name a shop since 2025-01-10. Nothing booked before that day is marked.',
            'Not marked, CAD: revenue 50.00, expenses 662.00.',
            'Not divided yet, and part of what is not marked, CAD: bank fees and interest, expenses 12.00; goods sold, used or counted, expenses 650.00. So a column is not yet the result of its shop.',
          ])
            assert.ok(
              found.notes.includes(said),
              `not said: ${said}\n${found.notes.join('\n')}`,
            );
          await r.agrees(owner, 'after the brief');
        },
      );

      await t.test(
        'a click opens the entries of that column only',
        async () => {
          const { found, table } = await r.byShop(main.owner);
          assert.equal(
            await r.opens(main.owner, found),
            7,
            'not every amount opens',
          );
          const sales = table.rows.find(({ cells }) => cells[2] === '4000')!;
          const at = (column: number) =>
            sales.drills!.find((d) => d.column === column)!;
          const north = (await r.report(main.owner, at(4).parameters))!;
          assert.deepEqual(
            north.tables[0]!.rows.map(({ cells }) => cells[6]),
            ['1000.00'],
            'another column stands among the entries of North',
          );
          assert.match(north.notes[0]!, /^North: 4000 .*CAD 1000\.00$/u);
          // The whole opens the ledger as the statement does.
          assert.match(at(7).queryId, /bookkeeping_gl_detail$/u);
          assert.equal(sales.drills!.length, 4);
        },
      );

      await t.test('the income statement leads to it, and back', async () => {
        const plain = (await r.report(main.owner, PERIOD))!;
        assert.deepEqual(plain.links, [
          { label: 'By Shop', parameters: { by: 'shop', ...PERIOD } },
        ]);
        const { found } = await r.byShop(main.owner);
        assert.deepEqual(found.links, [
          { label: 'Without columns', parameters: PERIOD },
        ]);
        assert.deepEqual(found.keep, { by: 'shop' });
      });

      await t.test(
        'who may not read the list gets the statement as it is, and a sentence',
        async () => {
          const plain = (await r.report(main.owner, PERIOD))!;
          await w.withoutShopRead(async () => {
            const got = (await r.report(main.owner, {
              ...PERIOD,
              by: 'shop',
            }))!;
            assert.deepEqual(
              got.tables,
              plain.tables,
              'who may not read the list of shops gets columns',
            );
            assert.ok(
              got.notes.includes(
                'Not shown by Shop: you may not see the whole list, so only the whole company is shown.',
              ),
            );
            assert.doesNotMatch(JSON.stringify(got), /North|South/u);
            assert.equal(
              await r.direct(main.owner),
              'listHidden',
              'the database tells the records of a list this person may not read',
            );
            assert.equal(
              await r.report(main.owner, {
                ...PERIOD,
                by: 'shop',
                mark: North,
                account: (
                  await w.pool.query<{ id: string }>(
                    "SELECT account_id AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='4000'",
                    [main.owner],
                  )
                ).rows[0]!.id,
                currency: 'CAD',
              }),
              null,
              'the entries of one shop open without the right to its list',
            );
          });
        },
      );

      await t.test(
        'one shop a person may not see has its amount and never its name',
        async () => {
          await w.pool.query(
            `CREATE POLICY hide_south ON ${w.table} AS RESTRICTIVE FOR SELECT USING (record_id<>'${South}')`,
          );
          try {
            const { found, names, line } = await r.byShop(main.owner);
            assert.deepEqual(names, [
              'North',
              'Shops you may not see',
              'Not marked',
              'Whole company',
            ]);
            assert.equal(line('4000')['Shops you may not see'], '600.00');
            assert.doesNotMatch(JSON.stringify(found), /South/u);
            assert.ok(
              !JSON.stringify(found).includes(South),
              'the hidden shop is told by its ID',
            );
            await r.agrees(main.owner, 'with one shop hidden');
            assert.equal(await r.opens(main.owner, found), 7);
          } finally {
            await w.pool.query(`DROP POLICY hide_south ON ${w.table}`);
          }
        },
      );

      await t.test(
        'another company, its shops and its amounts are never in it',
        async () => {
          const other = { owner: await w.company() };
          await r.accountOf(other.owner, '1000', 'cash');
          await r.accountOf(other.owner, '6000', 'expense', main.id['6000']);
          const East = await w.shop(other.owner, 'East');
          await invoice(other.owner, '777', East);
          await rent(other.owner, '333', East);
          await r.agrees(main.owner, 'beside another company');
          const { found, names } = await r.byShop(main.owner);
          assert.deepEqual(names.slice(0, 2), ['North', 'South']);
          const text = JSON.stringify(found);
          assert.ok(!text.includes(East), "another company's shop is named");
          // An id of this company, or the moment it was read ("14:01:54.300333"),
          // may hold those digits by chance.
          assert.doesNotMatch(
            text
              .replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/giu, '')
              .replace(/T\d\d:\d\d:\d\d\.\d+/gu, ''),
            /East|777|333/u,
          );
          const theirs = (await r.byShop(other.owner)).table.rows[0]!;
          const { parameters } = theirs.drills![0]!;
          assert.equal(
            await r.report(main.owner, parameters),
            null,
            "another company's entries open from this one",
          );
          const own = (await r.byShop(main.owner)).table.rows[0]!.drills![0]!
            .parameters;
          assert.equal(
            await r.report(main.owner, { ...own, mark: East }),
            null,
            "another company's shop opens a column here",
          );
        },
      );

      await t.test(
        'who may not read the books reads no column of them',
        async () => {
          await w.pool.query(
            "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id='northstar.ledger:permission.journal_read'",
          );
          try {
            assert.equal(
              await r.report(main.owner, { ...PERIOD, by: 'shop' }),
              null,
            );
            assert.equal(
              await r.direct(main.owner),
              null,
              'the database tells the books to who may not read them',
            );
          } finally {
            await w.pool.query(
              "UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id='northstar.ledger:permission.journal_read'",
            );
          }
          assert.equal(await r.direct(main.owner), 'result');
        },
      );

      await t.test(
        'a word that is no kind, or half an address, opens nothing',
        async () => {
          for (const ask of [
            { by: 'depot' },
            { by: 'costObject' },
            { by: 'shop', record: North },
            { by: 'shop', mark: North },
            { mark: North },
            { by: 'shop', account: main.id['6000']! },
          ])
            assert.equal(
              await r.report(main.owner, { ...PERIOD, ...ask }),
              null,
              JSON.stringify(ask),
            );
        },
      );

      await t.test(
        'a closed shop keeps its column; of fourteen the eleven largest stand alone',
        async () => {
          const { owner } = await company();
          const shops: string[] = [];
          for (let n = 1; n <= 14; n += 1)
            shops.push(await w.shop(owner, `Shop ${String(n)}`));
          await (
            await w.journal(owner, [
              ...shops.map(
                (shop, n) =>
                  [
                    '6000',
                    'debit',
                    String((n + 1) * 10),
                    { [JOURNAL_LINE_SHOP]: shop },
                  ] as const,
              ),
              ['1000', 'credit', '1050'],
            ])
          ).post();
          await w.setShopArchived(shops[13]!, true);
          const { found, names, line } = await r.byShop(owner);
          assert.deepEqual(names, [
            ...Array.from({ length: 11 }, (_, n) => `Shop ${String(14 - n)}`),
            'Others (3)',
            'Not marked',
            'Whole company',
          ]);
          assert.equal(line('6000')['Shop 14'], '140.00');
          assert.equal(line('6000')['Others (3)'], '60.00');
          await r.agrees(owner, 'with others');
          assert.equal(await r.opens(owner, found), 12);
        },
      );

      await t.test(
        'with three currencies the page and the opened amount name the same shops',
        async () => {
          const { owner } = await company();
          const shops: string[] = [];
          for (let n = 1; n <= 14; n += 1)
            shops.push(await w.shop(owner, `S${String(n)}`));
          // The largest in dollars here are the smallest in the other ones.
          const sold = async (currency: string, amounts: readonly number[]) =>
            (
              await w.journal(
                owner,
                [
                  [
                    currency === 'CAD' ? '1000' : '1900',
                    'debit',
                    String(amounts.reduce((sum, one) => sum + one, 0)),
                  ],
                  ...amounts.flatMap((amount, n) =>
                    amount
                      ? [
                          [
                            '4000',
                            'credit',
                            String(amount),
                            { [JOURNAL_LINE_SHOP]: shops[n]! },
                          ] as const,
                        ]
                      : [],
                  ),
                ],
                {},
                { currency },
              )
            ).post();
          await sold(
            'CAD',
            shops.map((_, n) => 1_400 - n * 100),
          );
          await r.accountOf(owner, '1900', 'other_current_asset');
          await useOtherCurrencies(w.pool, owner, {
            EUR: [['2025-03-01', '1.5']],
            USD: [['2025-03-01', '1.35']],
          });
          await sold(
            'USD',
            shops.map((_, n) => n + 1),
          );
          const two = await r.byShop(owner);
          assert.equal(await r.opens(owner, two.found), 24);
          // Only one shop has this one, and it stands among the others.
          await sold(
            'EUR',
            shops.map((_, n) => (n === 12 ? 5 : 0)),
          );
          const { found, names, table } = await r.byShop(owner);
          assert.deepEqual(names, [
            ...Array.from({ length: 11 }, (_, n) => `S${String(n + 1)}`),
            'Others (3)',
            'Not marked',
            'Whole company',
          ]);
          assert.deepEqual(
            table.rows
              .filter(({ cells }) => cells[2] === '4000')
              .map(({ cells }) => [cells[0], cells[15]]),
            [
              ['CAD', '600.00'],
              ['EUR', '5.00'],
              ['USD', '39.00'],
            ],
          );
          assert.equal(await r.opens(owner, found), 25);
          await r.agrees(owner, 'with three currencies');
          for (const [currency, amounts] of [
            ['CAD', 12],
            ['EUR', 1],
            ['USD', 12],
          ] as const) {
            const one = await r.byShop(owner, { ...PERIOD, currency });
            assert.deepEqual(one.names, names, `other shops in ${currency}`);
            assert.deepEqual(
              one.table.rows.map(({ cells }) => cells),
              table.rows
                .filter(({ cells }) => cells[0] === currency)
                .map(({ cells }) => cells),
            );
            assert.equal(await r.opens(owner, one.found), amounts);
          }
        },
      );

      await t.test(
        'invoices, credits, journals, fees and every undo, mixed: the whole is the statement after each',
        async () => {
          const { owner, id } = await company();
          // An undo is dated today, so the period runs on.
          const ask = { ...PERIOD, asOf: '2099-12-31' };
          const own = [
            await w.shop(owner, 'North'),
            await w.shop(owner, 'South'),
            await w.shop(owner, 'West'),
          ];
          let seed = 20_251_225;
          const next = (below: number) => {
            seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
            return Math.floor((seed / 2 ** 32) * below);
          };
          const shop = () => own[next(own.length + 1)];
          const paper = async (credited?: {
            recordId: string;
            line: string;
          }) => {
            const price = `${String(1 + next(900))}.${String(1 + next(9))}${String(1 + next(9))}`;
            const line = shop();
            const made = credited
              ? await w.document(
                  'credit_note',
                  owner,
                  DAY,
                  [{ amount: '1', links: { [CREDITED_LINE]: credited.line } }],
                  undefined,
                  undefined,
                  { [CREDITED]: credited.recordId },
                )
              : await w.document(
                  'fee_note',
                  owner,
                  DAY,
                  [
                    {
                      amount: price,
                      ...(line && { links: { [LINE_SHOP]: line } }),
                    },
                  ],
                  undefined,
                  undefined,
                  ((head) => (head ? { [BILL_SHOP]: head } : {}))(shop()),
                );
            await made.issue(credited ? '1' : price);
            return made;
          };
          const live: Awaited<ReturnType<typeof paper>>[] = [];
          const done = new Map<string, number>();
          for (let step = 0; step < 28; step += 1) {
            const what = [
              'invoice',
              'journal',
              'void',
              'credit',
              'fee',
              'goods',
            ][next(6)]!;
            if ((what === 'void' || what === 'credit') && !live.length)
              continue;
            if (what === 'invoice') live.push(await paper());
            else if (what === 'journal')
              await rent(owner, `${String(1 + next(500))}.37`, shop());
            else if (what === 'void')
              await live.splice(next(live.length), 1)[0]!.void();
            else if (what === 'credit') {
              const [sold] = live.splice(next(live.length), 1);
              const back = await paper({
                recordId: sold!.recordId,
                line: sold!.lineIds[0]!,
              });
              if (next(2)) {
                await r.agrees(
                  owner,
                  `after step ${String(step)}, a credit`,
                  ask,
                );
                await back.void();
              }
            } else if (what === 'fee')
              await r.book(
                owner,
                'bank.fee',
                id['6500']!,
                id['1000']!,
                1 + next(5_000),
              );
            else
              await r.book(
                owner,
                'stock.issue',
                id['5000']!,
                id['1300']!,
                1 + next(50_000),
              );
            done.set(what, (done.get(what) ?? 0) + 1);
            await r.agrees(owner, `after step ${String(step)}, ${what}`, ask);
            // The marks themselves are the books' own, not only the sums.
            const { table, names } = await r.byShop(owner, ask);
            const booked = await w.byShop(owner, {
              North: own[0]!,
              South: own[1]!,
              West: own[2]!,
            });
            for (const [i, name] of names.slice(0, -1).entries())
              assert.equal(
                table.rows
                  .filter(({ cells }) => cells[2] !== '')
                  .reduce(
                    (sum, { cells }) =>
                      sum +
                      cents(cells[4 + i]!) *
                        (/income$/iu.test(cells[1]!) ? -1 : 1),
                    0,
                  ),
                booked[name === 'Not marked' ? '-' : name] ?? 0,
                `${name} is not what was booked for it`,
              );
          }
          assert.equal(done.size, 6, JSON.stringify([...done]));
          await r.opens(owner, (await r.byShop(owner, ask)).found);
        },
      );
    });
  },
);
