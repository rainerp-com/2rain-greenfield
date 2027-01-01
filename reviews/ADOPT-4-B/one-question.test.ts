/**
 * READ-ADOPT-4-B: the places that ask "are there books" held against each other,
 * on the lane's made-up types. Put this beside test/postgres and run it there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { seedBusinessCalendar } from '../../test/helpers/business-calendar-seed.js';
import { oldBills, TAKES_OLD_BILLS } from '../../test/helpers/old-bills.js';
import {
  BOOKS_RIGHT,
  EVE,
  firstOf,
  INVOICE,
  issueRight,
  NS,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../../test/helpers/older-papers-world.js';
import { useOtherCurrencies } from '../../test/helpers/other-currency.js';

const DAY = 86_400_000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const now = Date.now();
const early = new Date(now).getUTCHours() < 11;
const FIRST = early ? dayOf(now) : dayOf(now + DAY);
const DAY_BEFORE = dayOf(Date.parse(FIRST) - DAY);
const BEFORE = early ? 'Etc/GMT+12' : 'UTC';
const COME = early ? 'UTC' : 'Etc/GMT-14';

test('one question', { timeout: 600_000 }, async (t) => {
  await withOlderPapers(
    'read-adopt-4-b',
    async (w) => {
      const { bringOld, notes, asPerson, firstDay, taxInside } = oldBills(w);
      const party = await w.supplier('Party A');
      const clock = (timeZone: string) =>
        seedBusinessCalendar(w.pool, {
          tenantId: w.tenantId,
          timeZone,
          boundary: '00:00',
        });
      const coverage = async (at: string) =>
        (
          await asPerson<{
            told: { rows: { record_id?: string; reason: string }[] };
          }>(
            `SELECT platform.ledger_posting_coverage($1,p.release_id,p.fence,'northstar.current-policy/'||platform.lock_current_policy_epoch($2,$3),'2000-01-01','2999-01-01',NULL,50) AS told
               FROM platform.active_release_pointers p WHERE p.tenant_id=$2`,
            [at, w.tenantId, w.environmentId],
          )
        )[0]!.told.rows;
      const owedPage = async (at: string, day: string) =>
        (
          await w.visit(
            `${w.app.baseUrl}/?openAccounts=receivable&company=${at}&day=${day}`,
          )
        ).text.replace(/\s+/gu, ' ');

      await t.test('1 the last day before: one booked, one not', async () => {
        await clock(BEFORE);
        const at = await w.company('EVEB');
        await w.begin(at, FIRST);
        const old = await bringOld(at, INVOICE, party, 'E-1', '15');
        assert.deepEqual(await notes(old), ['openItem.carryIn entry']);
        const pays: Paper = [
          PAYMENT,
          await w.paper(at, PAYMENT, party, '15', { day: DAY_BEFORE }),
        ];
        assert.deepEqual(await notes(pays), ['openItem.issue booksNotStarted']);
        const onEve = await saidBy(w.use(pays, [old[1], '15']));
        t.diagnostic(`use on the last day: ${onEve.slice(0, 300)}`);
        assert.notEqual(onEve, 'ok', 'half a pair in the books');
        await w.stands(at, 1500, 'the last day');
        await clock(COME);
        const said = { said: { booksStart: FIRST } };
        await w.enter(at, await w.agree(at, [[pays]], said));
        await w.stands(at, 0, 'the payment entered');
        await w.use(pays, [old[1], '15']);
        await w.stands(at, 0, 'used once the day came');
        await clock('UTC');
      });

      await t.test('2 the first day moved back over papers', async () => {
        const at = await w.company('BACK');
        await w.begin(at, firstOf(2));
        const plain: Paper = [INVOICE, await w.paper(at, INVOICE, party, '20')];
        const taxed: Paper = [INVOICE, await w.paper(at, INVOICE, party, '10')];
        const old = await bringOld(at, INVOICE, party, 'B-1', '5');
        await taxInside(at, taxed);
        const back = firstOf(-3);
        await firstDay(at, back);
        for (const one of [plain, old])
          assert.match(
            await saidBy(w.agree(at, [[one]], { said: { booksStart: back } })),
            /datedInsideTheBooks/u,
          );
        const told = (await coverage(at)).map((r) => r.record_id);
        for (const one of [plain, taxed, old])
          assert.ok(told.includes(one[1]), 'nobody is told');
        await w.voidIt(plain);
        await w.voidIt(old);
        assert.match(await saidBy(w.voidIt(taxed)), /voidTaxBeforeBooks/u);
        assert.match(
          await saidBy(w.agree(at, [[taxed]], { said: { booksStart: back } })),
          /openItemAdopt\./u,
        );
        // Nothing is booked, so the day still moves and the taxed one is void.
        await firstDay(at, firstOf(2));
        await w.voidIt(taxed);
        assert.equal(await w.entriesOf(at), 0);
      });

      await t.test(
        '3 a day that is past, after a use was taken off and its bill made void outside',
        async () => {
          const at = await w.company('PAST');
          const bill: Paper = [
            INVOICE,
            await w.paper(at, INVOICE, party, '100'),
          ];
          const pays: Paper = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '40'),
          ];
          const off = await w.use(pays, [bill[1], '40']);
          await w.begin(at);
          await off();
          await w.voidIt(bill);
          await w.bring(at, [pays]);
          await w.stands(at, -4000, 'today');
          for (const day of [EVE, START, w.today()]) {
            const text = await owedPage(at, day);
            t.diagnostic(
              `owed on ${day}: ${/Compared with the ledger.{0,420}/u.exec(text)?.[0] ?? text.slice(0, 500)}`,
            );
          }
        },
      );

      await t.test('4 a note planted into books that began', async () => {
        const at = await w.company('PLANT');
        await w.begin(at);
        const draft = await w.paper(at, INVOICE, party, '30', {
          day: w.today(),
        });
        await w.stands(at, 3000, 'booked');
        // The owner of the tables turns an issued paper into one outside.
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(
            `UPDATE platform.open_item_post_dispositions SET entry_id=NULL, not_posted='booksNotStarted' WHERE record_id=$1`,
            [draft],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
        const rows = await coverage(at);
        assert.deepEqual(
          rows.map((r) => [r.record_id, r.reason]),
          [[draft, 'booksNotStarted']],
        );
        const tie = await w.tie(at);
        t.diagnostic(`planted: ${JSON.stringify(tie)}`);
        // And a void beside it that no press made: the paper is still open.
        const again = await w.pool.connect();
        try {
          await again.query('BEGIN');
          await again.query("SET LOCAL session_replication_role='replica'");
          await again.query(
            `INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
             SELECT tenant_id,environment_id,company_id,entity_id,record_id,'openItem.void',gen_random_uuid(),NULL,currency_code,'booksNotStarted'
               FROM platform.open_item_post_dispositions WHERE record_id=$1`,
            [draft],
          );
          await again.query('COMMIT');
        } finally {
          again.release();
        }
        t.diagnostic(
          `a planted void hides an open paper from the coverage: ${String((await coverage(at)).length === 0)}`,
        );
      });

      await t.test('5 who reads that there is a first day', async () => {
        const mine = await w.company('MINE');
        const other = await w.company('OTHER');
        await w.begin(other, firstOf(2));
        const ask = (at: string, by: string) =>
          asPerson<object>(
            'SELECT * FROM platform.books_first_day($1)',
            [at],
            by,
          );
        const keeper = await w.person(mine, [BOOKS_RIGHT, issueRight(INVOICE)]);
        assert.deepEqual(await ask(other, keeper), [], 'another own company');
        assert.deepEqual(await ask(other, randomUUID()), [], 'a stranger');
        assert.deepEqual(await ask(randomUUID(), w.manager), [], 'no company');
        const clerk = await w.person(other, [issueRight(INVOICE)]);
        assert.deepEqual(await ask(other, clerk), [
          { begun: false, sets_up: false, reads: false, day_set: false },
        ]);
        // By a paper of the other company: its own answer, not that of this one.
        const paper = await w.paper(other, INVOICE, party, '10');
        assert.deepEqual(
          await asPerson(
            'SELECT * FROM platform.books_first_day_of($1,$2,$3)',
            [w.releaseId, `${NS}:entity.${INVOICE}`, paper],
            keeper,
          ),
          [],
        );
        // The same question under another customer: nothing of this one.
        const client = await w.runtimePool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [randomUUID(), w.environmentId, w.manager],
          );
          const { rows } = await client.query(
            'SELECT * FROM platform.books_first_day($1)',
            [other],
          );
          assert.deepEqual(rows, [], 'another customer');
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
        await assert.rejects(
          asPerson('SELECT north_star_internal.books_begun($1)', [mine]),
          /permission denied/u,
        );
      });

      await t.test(
        '6 another currency, void outside after the start',
        async () => {
          const at = await w.company('USDVOID');
          const usd = { currency: 'USD' };
          const bill: Paper = [
            INVOICE,
            await w.paper(at, INVOICE, party, '100', usd),
          ];
          const pays: Paper = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '40', usd),
          ];
          const off = await w.use(pays, [bill[1], '40']);
          await w.begin(at);
          await useOtherCurrencies(w.pool, at, { USD: [[EVE, '1.3527']] });
          await off();
          await w.voidIt(pays);
          await w.voidIt(bill);
          assert.equal(await w.entriesOf(at), 0);
          assert.deepEqual(await w.tie(at, '1100', 'USD'), {
            papers: 0,
            account: 0,
          });
        },
      );

      await t.test('7 a void outside in a closed month', async () => {
        const at = await w.company('SHUT');
        const bill: Paper = [INVOICE, await w.paper(at, INVOICE, party, '10')];
        await w.begin(at);
        await w.closeThrough(EVE, at);
        await w.voidIt(bill);
        assert.equal(await w.entriesOf(at), 0);
        assert.deepEqual(await notes(bill), [
          'openItem.issue booksNotStarted',
          'openItem.void booksNotStarted',
        ]);
      });
    },
    TAKES_OLD_BILLS,
  );
});
