// postgres-suite: postgres-894 (estimate 70 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-4: two companies to the cent, the day itself, old numbers. Every figure was worked out by hand first. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { oldBills, TAKES_OLD_BILLS } from '../helpers/old-bills.js';
import {
  BILL,
  BILL_PAYMENT,
  CREDIT,
  EVE,
  firstOf,
  INVOICE,
  issueRight,
  LINE_CREDIT,
  NS,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';

const DAY = 86_400_000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

test(
  'ADOPT-JOIN-1, old bills money and days',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers(
      'read-adopt-4',
      async (w) => {
        const { bringOld, notes, asPerson, firstDay } = oldBills(w);
        const party = await w.supplier('Party One');
        const other = await w.supplier('Party Two');
        const make = async (
          at: string,
          type: string,
          amount: string,
          opts: object = {},
        ): Promise<Paper> => [
          type,
          await w.paper(
            at,
            type,
            type.includes('office') ? other : party,
            amount,
            opts,
          ),
        ];
        /** Cents open on all papers, in the books or not: receivable less credits. */
        const open = async (at: string, types: readonly [string, number][]) => {
          let sum = 0;
          for (const [type, sign] of types) {
            const tb = w.table(`${NS}:entity.${type}`);
            sum +=
              sign *
              Number(
                (
                  await w.one<{ n: string }>(
                    `SELECT coalesce(sum(${tb.column(`${NS}:field.${type}_balance`)}),0)*100 AS n FROM ${tb.name} WHERE legal_entity_id=$1 AND ${tb.column(`${NS}:derived_state_field.machine.${type}`)} NOT LIKE '%draft'`,
                    [at],
                  )
                ).n,
              );
          }
          return sum;
        };
        const customers = (at: string) =>
          open(at, [
            [INVOICE, 1],
            [PAYMENT, -1],
            [CREDIT, -1],
            [LINE_CREDIT, -1],
          ]);
        const suppliers = (at: string) =>
          open(at, [
            [BILL, -1],
            [BILL_PAYMENT, 1],
          ]);

        for (const toCome of [false, true])
          await t.test(
            `1. ${toCome ? 'first day in two months, other order' : 'no first day'}: to the cent`,
            async () => {
              const at = await w.company(toCome ? 'RTWO' : 'RONE');
              if (toCome) await w.begin(at, firstOf(2));
              const o1 = await bringOld(at, INVOICE, party, 'K 01', '120.10');
              const o2 = await bringOld(at, INVOICE, party, 'K 02', '80.40');
              const o3 = await bringOld(at, INVOICE, party, 'K 03', '33.33');
              const o4 = await bringOld(at, INVOICE, party, 'K 04', '80');
              const s1 = await bringOld(at, BILL, other, 'S 01', '210.05');
              const i1 = await make(at, INVOICE, '50');
              const i2 = await make(at, INVOICE, '45');
              const p1 = await make(at, PAYMENT, '100');
              const offO1 = await w.use(p1, [o1[1], '70.05']);
              const offO2 = await w.use(p1, [o2[1], '20']);
              void offO2;
              const c1 = await make(at, CREDIT, '30');
              await w.use(c1, [o3[1], '13.33']);
              const lc = await make(at, LINE_CREDIT, '15', { credits: i1[1] });
              await w.use(lc, [i1[1], '15']);
              const bp = await make(at, BILL_PAYMENT, '100.05');
              await w.use(bp, [s1[1], '100.05']);
              await w.voidIt(i2);
              await w.voidIt(o4);
              const o4b = await bringOld(at, INVOICE, party, 'K 04', '88');
              for (const used of [o1, o3, i1, s1])
                assert.notEqual(
                  await saidBy(w.voidIt(used)),
                  'ok',
                  'void with money on it',
                );
              assert.deepEqual(
                [
                  await customers(at),
                  await suppliers(at),
                  await w.entriesOf(at),
                ],
                [22683, -11000, 0],
              );
              if (toCome) await firstDay(at, START);
              else await w.begin(at);
              assert.deepEqual(
                [
                  await customers(at),
                  await suppliers(at),
                  await w.entriesOf(at),
                ],
                [22683, -11000, 0],
              );
              const groups: Paper[][] = [
                [o1, p1, o2],
                [o3, c1],
                [i1, lc],
                [o4b],
                [s1, bp],
              ];
              const yes = await w.agree(at, groups);
              const after = [10050, 333, 3500, 8800, 0];
              let sum = 0;
              for (const g of toCome ? [5, 4, 3, 2, 1] : [1, 2, 3, 4, 5]) {
                await w.enter(at, yes, g);
                sum += after[g - 1]!;
                await w.stands(at, sum, `group ${String(g)}`);
              }
              await w.stands(at, 22683, 'customers');
              await w.stands(at, -11000, 'suppliers', '2000');
              assert.equal(await customers(at), 22683);
              await offO1();
              await w.stands(at, 22683, 'use taken off');
              await w.voidIt(o1);
              await w.stands(at, 10673, 'old bill void');
              const n = await make(at, PAYMENT, '50', { day: w.today() });
              await w.stands(at, 5673, 'new money');
              await w.use(n, [o2[1], '50']);
              await w.stands(at, 5673, 'used');
              await bringOld(at, INVOICE, party, 'k 01', '5');
              await w.stands(at, 6173, 'number typed again');
              assert.equal(await customers(at), 6173);
              // What is owed, as the page reads it, on three days.
              for (const day of [EVE, START, w.today()]) {
                const page = await w.visit(
                  `${w.app.baseUrl}/?openAccounts=receivable&company=${at}&day=${day}`,
                );
                t.diagnostic(
                  `${day}: ${/Compared with the ledger.{0,260}/u.exec(page.text.replace(/\s+/gu, ' '))?.[0] ?? page.text.slice(0, 400)}`,
                );
              }
            },
          );

        const clock = (timeZone: string, boundary = '00:00') =>
          seedBusinessCalendar(w.pool, {
            tenantId: w.tenantId,
            timeZone,
            boundary,
          });
        // The business day begins at another hour: not yet today, or today already.
        const TODAY = dayOf(Date.now());
        const YESTERDAY = dayOf(Date.parse(TODAY) - DAY);
        const notYet = () => clock('UTC', '23:59');
        const come = () => clock('UTC');

        await t.test(
          '2a. before and after; dated before and issued after; money from before',
          async () => {
            await notYet();
            const at = await w.company('RDAY');
            await w.begin(at, TODAY);
            const d = { day: YESTERDAY };
            const said = { said: { booksStart: TODAY } };
            const pay = await make(at, PAYMENT, '40', d);
            assert.deepEqual(await notes(pay), [
              'openItem.issue booksNotStarted',
            ]);
            assert.match(
              await saidBy(make(at, INVOICE, '1', { day: TODAY })),
              /forwardDate/u,
            );
            await come();
            assert.match(
              await saidBy(make(at, INVOICE, '9', d)),
              /beforeBooksStart/u,
            );
            const after = await make(at, INVOICE, '100', { day: TODAY });
            assert.deepEqual(await notes(after), ['openItem.issue entry']);
            assert.match(
              await saidBy(w.use(pay, [after[1], '40'])),
              /carryInRequired|older|books/u,
            );
            await w.stands(at, 10000, 'the bill alone');
            await w.enter(at, await w.agree(at, [[pay]], said));
            await w.stands(at, 6000, 'the payment is in');
            await w.use(pay, [after[1], '40']);
            await w.stands(at, 6000, 'and used');
          },
        );

        await t.test(
          '2b. the first day moved earlier, later, away',
          async () => {
            const at = await w.company('RMOVE');
            await w.begin(at, firstOf(2));
            const inv = await make(at, INVOICE, '70', { day: TODAY });
            await firstDay(at, firstOf(3));
            const later = await make(at, INVOICE, '5', { day: TODAY });
            await firstDay(at, null);
            const away = await make(at, INVOICE, '6', { day: TODAY });
            for (const p of [inv, later, away])
              assert.deepEqual(await notes(p), [
                'openItem.issue booksNotStarted',
              ]);
            await firstDay(at, START);
            t.diagnostic(`over a paper: ${await saidBy(w.agree(at, [[inv]]))}`);
            assert.match(await saidBy(w.agree(at, [[inv]])), /datedInside/u);
            for (const p of [inv, later, away]) await w.voidIt(p);
            await w.stands(at, 0, 'void outside');
            const again = await make(at, INVOICE, '70', { day: TODAY });
            assert.deepEqual(await notes(again), ['openItem.issue entry']);
            await w.stands(at, 7000, 'issued again');
            assert.match(
              await saidBy(firstDay(at, firstOf(2))),
              /booksStart/u,
              'the first day moved away under an entry',
            );
          },
        );

        await t.test('2c. people at work while the day turns', async () => {
          const seen = new Set<string>();
          for (let round = 0; round < 6; round += 1) {
            await notYet();
            const at = await w.company(`RTURN${String(round)}`);
            await w.begin(at, TODAY);
            const old = await make(at, INVOICE, '20', { day: YESTERDAY });
            const money = await make(at, PAYMENT, '8', { day: YESTERDAY });
            const wrong = await make(at, INVOICE, '3', { day: YESTERDAY });
            const wait = (ms: number) =>
              new Promise((done) => setTimeout(done, ms));
            const answers = await Promise.all([
              wait(round * 25)
                .then(come)
                .then(() => 'turned'),
              saidBy(make(at, INVOICE, '11', { day: YESTERDAY })),
              wait(20).then(() =>
                saidBy(make(at, INVOICE, '12', { day: YESTERDAY })),
              ),
              saidBy(w.use(money, [old[1], '8'])),
              wait(30).then(() => saidBy(w.voidIt(wrong))),
            ]);
            await come();
            for (const a of answers.slice(1, 3)) {
              assert.match(a, /^ok$|beforeBooksStart|previewChanged/u);
              seen.add(a.slice(0, 40));
            }
            assert.deepEqual([answers[3], answers[4]], ['ok', 'ok']);
            assert.equal(await w.entriesOf(at), 0);
            const tb = w.table(`${NS}:entity.${INVOICE}`);
            const { rows } = await w.pool.query<{
              id: string;
              n: number;
              st: string;
            }>(
              `SELECT h.record_id AS id, h.${tb.column(`${NS}:derived_state_field.machine.${INVOICE}`)}::text AS st,
             (SELECT count(*)::int FROM platform.open_item_post_dispositions d WHERE d.record_id=h.record_id AND d.reason_code<>'openItem.void') AS n
             FROM ${tb.name} h WHERE h.legal_entity_id=$1`,
              [at],
            );
            for (const r of rows)
              assert.equal(r.n, /draft/u.test(r.st) ? 0 : 1, JSON.stringify(r));
            const extra = rows
              .filter((r) => !/draft|void/u.test(r.st) && r.id !== old[1])
              .map((r): Paper[] => [[INVOICE, r.id]]);
            const groups = [[old, money], ...extra];
            const yes = await w.agree(at, groups, {
              said: { booksStart: TODAY },
            });
            for (let g = 1; g <= groups.length; g += 1)
              await w.enter(at, yes, g);
            const { papers, account } = await w.tie(at);
            assert.equal(papers, account);
            assert.equal(papers, await customers(at));
          }
          t.diagnostic(`seen: ${[...seen].join(' | ')}`);
        });

        await t.test('4. one old number', async () => {
          await come();
          const at = await w.company('RNUM');
          const own = await w.company('RNUM2');
          const first = await bringOld(at, INVOICE, party, 'Ab/12', '10');
          for (const [who, number] of [
            [party, 'Ab/12'],
            [other, 'AB/12'],
            [other, '  ab/12 '],
          ] as const)
            assert.match(
              await saidBy(bringOld(at, INVOICE, who, number, '10')),
              /legacyNumberTaken/u,
              number,
            );
          assert.equal(
            await saidBy(bringOld(own, INVOICE, party, 'Ab/12', '10')),
            'ok',
          );
          for (const number of ['Ab /12', 'Ab/12\t', 'Ab/12\u00a0'])
            t.diagnostic(
              `${JSON.stringify(number)}: ${await saidBy(bringOld(at, INVOICE, party, number, '10'))}`,
            );
          await w.voidIt(first);
          const both = await Promise.all(
            [party, other].map((who) =>
              saidBy(bringOld(at, INVOICE, who, 'aB/12', '11')),
            ),
          );
          assert.equal(
            both.filter((one) => one === 'ok').length,
            1,
            both.join(' | '),
          );
          // One presses while the books begin, one just after.
          const at3 = await w.company('RNUM3');
          await w.begin(at3);
          await firstDay(at3, null);
          const race = await Promise.all([
            saidBy(bringOld(at3, INVOICE, party, 'Z-1', '10')),
            firstDay(at3, START).then(() =>
              saidBy(bringOld(at3, INVOICE, other, 'z-1', '10')),
            ),
          ]);
          assert.equal(
            race.filter((one) => one === 'ok').length,
            1,
            race.join(' | '),
          );
        });

        await t.test(
          '5. who may: the right to issue is not the right to bring in',
          async () => {
            const at = await w.company('RWHO');
            const clerk = await w.person(at, [issueRight(INVOICE)]);
            const told = await asPerson<{
              begun: boolean;
              sets_up: boolean;
              day_set: boolean;
            }>(
              'SELECT begun, sets_up, day_set FROM platform.books_first_day($1)',
              [at],
              clerk,
            );
            assert.deepEqual(told, [
              { begun: false, sets_up: false, day_set: false },
            ]);
            assert.deepEqual(
              await asPerson(
                'SELECT * FROM platform.books_first_day($1)',
                [at],
                randomUUID(),
              ),
              [],
            );
            for (const sql of [
              'SELECT north_star_internal.books_begun($1)',
              "SELECT north_star_internal.open_item_old_number_free($1,'x',$1,'y','z',false)",
            ])
              await assert.rejects(asPerson(sql, [at]), /permission denied/u);
            const grants = await w.pool
              .query(`SELECT p.proname, coalesce(array_agg(a.grantee::regrole::text) FILTER (WHERE a.grantee<>p.proowner),'{}')::text AS who FROM pg_proc p LEFT JOIN LATERAL aclexplode(p.proacl) a ON true
        WHERE p.proname IN ('books_begun','open_item_old_number_free','books_first_day','books_first_day_of') GROUP BY p.oid, p.proname ORDER BY 1`);
            t.diagnostic(JSON.stringify(grants.rows));
          },
        );
      },
      TAKES_OLD_BILLS,
    );
  },
);
