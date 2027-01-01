// postgres-suite: postgres-285 (estimate 60 s)
/**
 * ADOPT-4 on PostgreSQL: a company without books brings in the open bills of its
 * old program, is paid on them, credits and voids. No entry is written, each old
 * number stands once, and none waits to be sent. When its books begin the bills
 * enter as older papers (ADOPT-1), and after every later act, in two orders,
 * papers and account are equal to the cent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { oldBills, TAKES_OLD_BILLS } from '../helpers/old-bills.js';
import {
  BILL,
  BILL_PAYMENT,
  CREDIT,
  EVE,
  INVOICE,
  NS,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';

test(
  'old bills come in without books, and enter the books when they begin',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers(
      'old-bills-without-books',
      async (w) => {
        const { bringOld, notes, asPerson, taxInside, firstDay } = oldBills(w);
        const party = await w.supplier('Party A');
        const other = await w.supplier('Party B');
        const outside = async (at: string, what: string) =>
          assert.equal(await w.entriesOf(at), 0, what);
        const waiting = async (type: string, ids: readonly string[]) =>
          (
            await w.asOwner<{ id: string }>(
              `SELECT u.id FROM unnest($2::uuid[]) u(id) WHERE u.id NOT IN (SELECT record_id FROM north_star_internal.open_items_not_waiting($1,$2))`,
              [`${NS}:entity.${type}`, ids],
            )
          ).map((row) => row.id);

        for (const turned of [false, true])
          await t.test(
            `twelve old bills are paid, credited and voided, then the books begin${turned ? ', in the other order' : ''}`,
            async () => {
              const at = await w.company(turned ? 'TWELVEB' : 'TWELVEA');
              const customers: Paper[] = [];
              for (let n = 1; n <= 8; n += 1)
                customers.push(
                  await bringOld(
                    at,
                    INVOICE,
                    party,
                    `OLD-${String(n)}`,
                    `${String(n * 10)}.25`,
                  ),
                );
              const suppliers: Paper[] = [];
              for (let n = 1; n <= 4; n += 1)
                suppliers.push(
                  await bringOld(at, BILL, other, `S-${String(n)}`, '100.15'),
                );
              // 8 bills of 10.25 to 80.25: 362.00. 4 bills of 100.15: 400.60.
              for (const bill of [...customers, ...suppliers])
                assert.deepEqual(await notes(bill), [
                  'openItem.issue booksNotStarted',
                ]);
              const sent = await w.paper(at, INVOICE, party, '7');
              assert.deepEqual(
                await waiting(INVOICE, [
                  ...customers.map(([, id]) => id),
                  sent,
                ]),
                [sent],
                'an old bill waits to be sent',
              );
              const pays: Paper = [
                PAYMENT,
                await w.paper(at, PAYMENT, party, '50'),
              ];
              const offFirst = await w.use(pays, [customers[7]![1], '30.25']);
              await w.use(pays, [customers[0]![1], '10.25']);
              const credit: Paper = [
                CREDIT,
                await w.paper(at, CREDIT, party, '20'),
              ];
              await w.use(credit, [customers[1]![1], '20']);
              await w.voidIt(customers[2]!);
              const paid: Paper = [
                BILL_PAYMENT,
                await w.paper(at, BILL_PAYMENT, other, '100.15'),
              ];
              await w.use(paid, [suppliers[0]![1], '100.15']);
              await outside(at, 'something was booked without books');

              await w.begin(at);
              // The bill of 80.25 and its payment, which also paid the first.
              const groups: Paper[][] = [
                [customers[7]!, customers[0]!, pays],
                [customers[1]!, credit],
                ...customers.slice(3, 7).map((one) => [one]),
                ...suppliers.slice(1).map((one) => [one]),
                [[INVOICE, sent]],
              ];
              const yes = await w.agree(at, groups);
              const order = groups.map((_, at) => at + 1);
              for (const one of turned ? order.reverse() : order) {
                await w.enter(at, yes, one);
                const { papers, account } = await w.tie(at);
                assert.equal(papers, account, `after group ${String(one)}`);
              }
              // 362.00 less the void 30.25, less 40.50 and 20.00 used, less 9.50
              // of the payment that is left, and 7.00 of the ordinary one.
              await w.stands(at, 26875, 'all of them entered');
              await w.stands(at, -30045, 'and the suppliers', '2000');
              assert.deepEqual(
                await waiting(INVOICE, [
                  ...customers.map(([, id]) => id),
                  sent,
                ]),
                [sent],
                'an old bill waits to be sent once it is in the books',
              );
              assert.equal(
                (
                  await w.asOwner<{ n: number }>(
                    `SELECT count(*)::int AS n FROM north_star_internal.open_item_sends_read($1,ARRAY[$2::uuid],NULL) WHERE carried_in`,
                    [`${NS}:entity.${INVOICE}`, at],
                  )
                )[0]!.n,
                8,
                'an old bill is told twice, or not at all',
              );

              const fresh: Paper = [
                PAYMENT,
                await w.paper(at, PAYMENT, party, '40.25', { day: w.today() }),
              ];
              await w.stands(at, 22850, 'new money');
              const acts: (() => Promise<unknown>)[] = [
                () => w.use(fresh, [customers[3]![1], '40.25']),
                offFirst,
                () => w.voidIt(customers[7]!),
                () => w.voidIt(customers[4]!),
              ];
              // A bill is made void only once nothing is used on it.
              for (const act of turned
                ? [acts[3]!, acts[1]!, acts[2]!, acts[0]!]
                : acts) {
                await act();
                const { papers, account } = await w.tie(at);
                assert.equal(papers, account, 'after a later act');
              }
              // Less 80.25 and 50.25, which are void.
              await w.stands(at, 9800, 'after every later act');
              await w.voidIt(suppliers[1]!);
              await w.stands(at, -20030, 'a supplier bill is void', '2000');
              assert.deepEqual(await notes(customers[7]!), [
                'openItem.carryIn entry',
                'openItem.issue booksNotStarted',
                'openItem.void entry',
              ]);
            },
          );

        await t.test(
          'an old number stands once in a company, before its books begin and after',
          async () => {
            const at = await w.company('NUMBERS');
            const first = await bringOld(at, INVOICE, party, 'A-7', '10');
            const taken = /openItemCarryIn\.legacyNumberTaken/u;
            const again = (number: string, company = at, type = INVOICE) =>
              saidBy(bringOld(company, type, party, number, '10'));
            for (const number of ['A-7', 'a-7', ' A-7 '])
              assert.match(
                await again(number),
                taken,
                'an old number came in twice',
              );
            assert.equal(
              await again('A-7', await w.company('NUMBERS2')),
              'ok',
              'the number of another company is in the way',
            );
            // Two suppliers may have the same number, one supplier not.
            await bringOld(at, BILL, party, 'A-7', '10');
            await bringOld(at, BILL, other, 'A-7', '10');
            assert.match(await again('A-7', at, BILL), taken);
            // The company's own numbers are never old ones.
            assert.match(
              await again('MI-000900'),
              /openItemCarryIn\.numberInSeriesRange/u,
            );
            assert.match(
              await saidBy(
                bringOld(at, INVOICE, party, 'A-9', '10', {
                  day: '2999-01-01',
                }),
              ),
              /openItemPost\.forwardDate/u,
            );
            assert.match(
              await saidBy(bringOld(at, INVOICE, party, 'A-9', '0')),
              /amountNotPositive/u,
            );
            await outside(at, 'an old number was booked');

            await w.begin(at);
            assert.match(
              await again('A-7'),
              taken,
              'an old number came in a second time once the books began',
            );
            await w.bring(at, [first]);
            await w.stands(at, 1000, 'the old bill entered');
            assert.match(
              await again('A-7'),
              taken,
              'the number of a bill that is in the books came in a second time',
            );
            await w.voidIt(first);
            await w.stands(at, 0, 'the old bill is void');
            // Wrong amount, voided, typed again: now it comes in with its entry.
            const right = await bringOld(at, INVOICE, party, 'A-7', '12');
            assert.deepEqual(await notes(right), ['openItem.carryIn entry']);
            await w.stands(at, 1200, 'typed again');
            assert.match(await again('A-7'), taken);
          },
        );

        await t.test(
          'two people type one old number in the same moment',
          async () => {
            for (const lag of [0, 10, 30, 60]) {
              const at = await w.company(`TWO${String(lag)}`);
              const said = await Promise.all([
                saidBy(bringOld(at, INVOICE, party, 'B-1', '10')),
                sleep(lag).then(() =>
                  saidBy(bringOld(at, INVOICE, party, 'b-1', '10')),
                ),
              ]);
              assert.equal(
                said.filter((one) => one === 'ok').length,
                1,
                `one number twice: ${said.join(' | ')}`,
              );
              assert.match(said.join(' '), /legacyNumberTaken/u);
            }
          },
        );

        await t.test(
          'a paper that is in no books is made void without an entry, once they began too',
          async () => {
            const at = await w.company('VOIDS');
            const make = async (amount = '10'): Promise<Paper> => [
              INVOICE,
              await w.paper(at, INVOICE, party, amount),
            ];
            const [plain, taxed, used, later] = [
              await make(),
              await make(),
              await make(),
              await make('30'),
            ];
            const old = await bringOld(at, INVOICE, party, 'V-1', '15');
            const pays: Paper = [
              PAYMENT,
              await w.paper(at, PAYMENT, party, '4'),
            ];
            const off = await w.use(pays, [used[1], '4']);
            await taxInside(at, taxed);
            await w.begin(at);

            await w.voidIt(plain);
            assert.deepEqual(await notes(plain), [
              'openItem.issue booksNotStarted',
              'openItem.void booksNotStarted',
            ]);
            await w.voidIt(old);
            assert.equal(
              await saidBy(bringOld(at, INVOICE, party, 'V-1', '16')),
              'ok',
              'a void keeps its old number',
            );
            await w.stands(at, 1600, 'only the bill typed again is booked');
            assert.match(
              await saidBy(w.voidIt(taxed)),
              /openItemPost\.voidTaxBeforeBooks/u,
              'a paper with sales tax was made void outside the books',
            );
            assert.match(
              await saidBy(w.voidIt(used)),
              /cannot be voided|openItem\.(?:applied|notOpen)/u,
              'a paper with money on it was made void',
            );
            assert.match(
              await saidBy(w.agree(at, [[plain]])),
              /openItemAdopt\.paperVoid/u,
              'a void paper enters the books',
            );
            await off();
            await w.voidIt(used);
            await w.voidIt(pays);
            await w.stands(at, 1600, 'money and bill are void outside');
            // In the books its void is the opposite on the same day.
            await w.bring(at, [later]);
            await w.stands(at, 4600, 'entered');
            await w.voidIt(later);
            await w.stands(at, 1600, 'void in the books');
            assert.deepEqual(await notes(later), [
              'openItem.carryIn entry',
              'openItem.issue booksNotStarted',
              'openItem.void entry',
            ]);
            // What is void and was in no books is missing nowhere.
            const [told] = await asPerson<{ told: { rows: Told[] } }>(
              `SELECT platform.ledger_posting_coverage($1,p.release_id,p.fence,'northstar.current-policy/'||platform.lock_current_policy_epoch($2,$3),'2000-01-01',$4,NULL,50) AS told
                 FROM platform.active_release_pointers p WHERE p.tenant_id=$2`,
              [at, w.tenantId, w.environmentId, w.today()],
            );
            const missing = told!.told.rows.map((row) => row.record_id);
            assert.ok(
              missing.includes(taxed[1]),
              'a paper outside is not told',
            );
            for (const [, id] of [plain, old, used, pays])
              assert.ok(
                !missing.includes(id),
                'a void paper is told as missing',
              );
          },
        );

        await t.test(
          'a paper enters while it is made void: one of the two, never both by halves',
          async () => {
            const seen = new Set<string>();
            for (const lag of [0, 15, 40, 80, 140])
              for (const turned of [false, true]) {
                const at = await w.company(
                  `RACE${String(lag)}${String(turned)}`,
                );
                const bill = await bringOld(at, INVOICE, party, 'R-1', '10');
                await w.begin(at);
                const yes = await w.agree(at, [[bill]]);
                const wait = (first: boolean) => sleep(first ? 0 : lag);
                const [entered, gone] = await Promise.all([
                  wait(!turned).then(() => saidBy(w.enter(at, yes))),
                  wait(turned).then(() => saidBy(w.voidIt(bill))),
                ]);
                const what = `${entered} | ${gone}`;
                assert.equal(gone, 'ok', what);
                if (entered !== 'ok')
                  assert.match(entered, /openItemAdopt\.paperVoid/u, what);
                await w.stands(at, 0, what);
                assert.equal(
                  await w.entriesOf(at),
                  entered === 'ok' ? 2 : 0,
                  what,
                );
                assert.equal(
                  await saidBy(bringOld(at, INVOICE, party, 'R-1', '10')),
                  'ok',
                  `the number is kept: ${what}`,
                );
                seen.add(entered === 'ok' ? 'entered' : 'void');
              }
            assert.deepEqual([...seen].sort(), ['entered', 'void']);
          },
        );

        await t.test(
          'nobody writes the table of old numbers, and a row changes only by its void',
          async () => {
            const at = await w.company('KEPT');
            await bringOld(at, INVOICE, party, 'K-1', '10');
            await assert.rejects(
              asPerson('SELECT * FROM platform.open_item_old_numbers', []),
              /permission denied/u,
            );
            for (const change of [
              "UPDATE platform.open_item_old_numbers SET legacy_number='K-2' WHERE company_id=$1",
              'DELETE FROM platform.open_item_old_numbers WHERE company_id=$1',
            ])
              await assert.rejects(w.pool.query(change, [at]), /immutable/u);
          },
        );

        await t.test(
          'the first day comes in the same moment as an old bill',
          async () => {
            for (const lag of [0, 10, 25, 50, 90]) {
              const at = await w.company(`DAY${String(lag)}`);
              await w.begin(at);
              await firstDay(at, null);
              const [said] = await Promise.all([
                bringOld(at, INVOICE, party, 'D-1', '10'),
                sleep(lag).then(() => firstDay(at, START)),
              ]);
              const [note] = await notes(said);
              if (note === 'openItem.issue booksNotStarted') {
                await w.stands(at, 0, 'an old bill outside');
                await w.bring(at, [said]);
              } else assert.equal(note, 'openItem.carryIn entry');
              await w.stands(at, 1000, String(note));
              assert.equal(
                (
                  await w.one<{ day: string }>(
                    'SELECT accounting_date::text AS day FROM platform.ledger_entries WHERE company_id=$1',
                    [at],
                  )
                ).day,
                EVE,
              );
            }
          },
        );
      },
      TAKES_OLD_BILLS,
    );
  },
);

interface Told {
  readonly record_id?: string;
}
