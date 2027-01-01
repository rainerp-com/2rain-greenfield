// postgres-suite: postgres-918 (estimate 170 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: what happens between two presses, and how a person goes on. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  type Answered,
  ledgerOf,
  withHarbour,
} from '../helpers/older-papers-harbour.js';
import {
  CREDIT,
  EVE,
  firstBefore,
  INVOICE,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';

test('between two presses', { timeout: 900_000 }, async (t) => {
  await withHarbour('read-adopt-middle', async (w) => {
    const l = ledgerOf(t);
    let n = 0;
    /** Four customers with one invoice each of 10, 20, 30, 40; the yes is given and the page closed behind it. */
    const world = async (code: string) => {
      const at = await w.company(code);
      const who: string[] = [];
      const papers: (readonly [string, string])[] = [];
      for (const amount of ['10', '20', '30', '40']) {
        who.push(await w.supplier(`M ${String((n += 1))}`));
        papers.push([INVOICE, await w.paper(at, INVOICE, who.at(-1)!, amount)]);
      }
      const old = [PAYMENT, await w.paper(at, PAYMENT, who[1]!, '5')] as const;
      const credit = [CREDIT, await w.paper(at, CREDIT, who[2]!, '3')] as const;
      await w.begin(at);
      const review = await w.look(at);
      const key = randomUUID();
      return {
        at,
        who,
        papers,
        old,
        credit,
        review,
        key,
        yes: () => w.agreeAs('manager', at, review, key),
        on: () => w.say(at, review, { key }),
      };
    };
    const brief = (a: Answered) => ({
      kind: a.kind,
      reason: a.reason,
      sentence: a.sentence,
      says: a.says,
      left: a.left,
      stopped: a.stopped,
      more: a.more,
      goesOn: !!a.goesOn,
    });
    const on = async (x: { on: () => Promise<unknown> }, what: string) => {
      const began = performance.now();
      let a: Readonly<Record<string, unknown>>;
      try {
        a = brief((await x.on()) as Answered);
      } catch (error) {
        a = { threw: String(error).slice(0, 300) };
      }
      l.told(what, { ...a, ms: Math.round(performance.now() - began) });
      return a;
    };

    await t.test('a use, a void, a new payment and a credit', async () => {
      const x = await world('ACTS');
      await x.yes();
      await w.use(x.old, [x.papers[1]![1], '5']); // both papers of customer 2 change
      let voided = 'ok';
      try {
        await w.voidIt(x.papers[3]!);
      } catch (error) {
        voided = String(error).slice(0, 300);
      }
      l.told('a void of a paper that is in no books', voided);
      await w.paper(x.at, PAYMENT, x.who[0]!, '4', { day: w.today() }); // new money, on nothing
      await on(x, 'goes on after them');
      l.told('tie', await w.tie(x.at));
      const t1 = await w.tie(x.at);
      l.same(t1.papers, t1.account, 'papers and account after acts between');
      await w.bringAll(x.at);
      l.same(
        await w.tie(x.at),
        // With ADOPT-4 the void of 40.00 goes, so that paper never enters.
        { papers: 4_800, account: 4_800 },
        'read again: all in: 100 - 40 void - 5 - 3 - 4',
      );
    });
    await t.test('the month is closed, and opened again', async () => {
      const x = await world('CLOSE');
      await x.yes();
      await w.closeThrough(EVE, x.at);
      await on(x, 'closed month');
      l.same(await w.entriesOf(x.at), 0, 'nothing in a closed month');
      const a = await w.look(x.at);
      l.told('read again while closed', brief(a));
      l.told(
        'the list while closed',
        (await w.list(x.at)).rows.map((r) => r.stays)[0],
      );
      await w.closeThrough(null, x.at);
      await on(x, 'opened again');
      l.same(
        await w.tie(x.at),
        { papers: 9_200, account: 9_200 },
        'goes on under the same yes',
      );
    });
    await t.test('the first day is moved, and moved back', async () => {
      const x = await world('DAY');
      await x.yes();
      const other = firstBefore(START);
      await w.asOwner(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [x.at, other],
      );
      await on(x, 'another first day');
      l.same(await w.entriesOf(x.at), 0, 'nothing under another day');
      await w.asOwner(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [x.at, START],
      );
      await on(x, 'the day is back');
      l.same(
        await w.tie(x.at),
        { papers: 9_200, account: 9_200 },
        'and it goes on',
      );
    });
    await t.test('a second account for customers', async () => {
      const x = await world('ACCT');
      await x.yes();
      const second = randomUUID();
      const put = (active: boolean) =>
        w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
          [
            x.at,
            second,
            '1101',
            'northstar.ledger:role.receivable',
            'Customers abroad',
            active,
          ],
        );
      await put(true);
      await on(x, 'a second account');
      l.same(await w.entriesOf(x.at), 0, 'nothing');
      const a = await w.look(x.at);
      l.told('read again with two', [brief(a), a.lines]);
      await put(false);
      await on(x, 'one again');
      l.same(await w.tie(x.at), { papers: 9_200, account: 9_200 }, 'goes on');
    });
    await t.test('somebody holds a paper for six seconds', async () => {
      const x = await world('HELD');
      await x.yes();
      const c = await w.pool.connect();
      await c.query('BEGIN');
      await c.query(
        `SELECT 1 FROM ${w.table(`northstar.app:entity.${INVOICE}`).name} WHERE record_id=$1 FOR UPDATE`,
        [x.papers[2]![1]],
      );
      const pressing = on(x, 'while it is held');
      await new Promise((r) => setTimeout(r, 6_000));
      await c.query('ROLLBACK');
      c.release();
      const a = await pressing;
      l.told('entries after it', await w.entriesOf(x.at));
      if (a.kind !== 'done') await on(x, 'pressed again');
      l.same(
        await w.tie(x.at),
        { papers: 9_200, account: 9_200 },
        'nothing is lost',
      );
    });
    await t.test('two people, and two yeses, at once', async () => {
      const x = await world('TWO');
      const other = await w.look(x.at);
      const k2 = randomUUID();
      await x.yes();
      await w.agreeAs('manager', x.at, other, k2);
      const both = await Promise.all([
        on(x, 'one'),
        on({ on: () => w.say(x.at, other, { key: k2 }) }, 'the other'),
      ]);
      void both;
      await on(x, 'one again');
      await on({ on: () => w.say(x.at, other, { key: k2 }) }, 'other again');
      l.same(
        [await w.entriesOf(x.at), await w.tie(x.at)],
        [6, { papers: 9_200, account: 9_200 }],
        'each paper once',
      );
    });
    await t.test(
      'balances that hold the same debt are typed between the yes and the next press',
      async () => {
        const x = await world('LATE');
        await x.yes();
        await w.typedBalance(
          x.at,
          '1300',
          'other_current_asset',
          'Still to come from customers',
          9_200,
        );
        const a = await on(x, 'asks about the new balances');
        assert.equal(a.kind, 'refused', 'it goes on beside them');
        l.same(
          /1300 Still to come from customers, CAD 92\.00/u.test(
            String(a.sentence),
          ),
          true,
          'they are named',
        );
        l.same(await w.entriesOf(x.at), 1, 'the balances alone are booked');
        // Read again, the list asks as it always did; the same yes never goes on.
        const same = await w.look(x.at, { tax: 'no', same: 'yes' });
        l.same(same.kind, 'refused', 'the same debt stops it');
        const { done } = await w.bringAll(x.at, { tax: 'no', same: 'no' });
        l.told('another debt', brief(done as Answered));
        l.same(
          await w.tie(x.at),
          { papers: 9_200, account: 9_200 },
          'another debt: all in',
        );
      },
    );
    await t.test('the yes is a day old', async () => {
      const x = await world('OLD');
      await x.yes();
      const c = await w.pool.connect();
      await c.query('BEGIN');
      await c.query('SET LOCAL session_replication_role=replica');
      await c.query(
        "UPDATE platform.open_item_adopt_yeses SET given_at=given_at-interval '25 hours', ends_at=ends_at-interval '25 hours' WHERE company_id=$1",
        [x.at],
      );
      await c.query('COMMIT');
      c.release();
      await on(x, 'a day later');
      l.same(await w.entriesOf(x.at), 0, 'nothing by an old yes');
      await w.bringAll(x.at);
      l.same(
        await w.tie(x.at),
        { papers: 9_200, account: 9_200 },
        'read again',
      );
    });
    await t.test('PostgreSQL counts: who waits for it', async () => {
      const x = await world('COUNT');
      await x.yes();
      const { yes } = await w.one<{ yes: string }>(
        'SELECT yes_id AS yes FROM platform.open_item_adopt_yeses WHERE company_id=$1',
        [x.at],
      );
      const count = () =>
        w.toldTo(
          w.manager,
          'SELECT platform.open_item_adopt_count($1) AS told',
          [yes],
        );
      const time = async (f: () => Promise<unknown>) => {
        const b = performance.now();
        let s = 'ok';
        try {
          await f();
        } catch (e) {
          s = String(e).slice(0, 160);
        }
        return `${s} ${String(Math.round(performance.now() - b))} ms`;
      };
      l.told('one count', await time(count));
      l.told('thirty at once', [
        ...new Set(
          (
            await Promise.all(Array.from({ length: 30 }, () => time(count)))
          ).map((s) => s.split(' ')[0]),
        ),
      ]);
      const c = await w.runtimePool.connect();
      await c.query('BEGIN');
      await c.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, w.manager],
      );
      await c.query('SELECT platform.open_item_adopt_count($1)', [yes]); // held open: its locks stay
      l.told(
        'locks held while it is open',
        (
          await w.pool.query(
            `SELECT DISTINCT mode, relation::regclass::text AS r FROM pg_locks WHERE pid<>pg_backend_pid() AND relation::regclass::text ~ 'ledger_(lines|entries)$'`,
          )
        ).rows,
      );
      l.told('a count beside an open one', await time(count));
      await on(x, 'somebody books beside an open count');
      l.same(
        await w.tie(x.at),
        { papers: 9_200, account: 9_200 },
        'books go on beside a count',
      );
      l.told(
        'a cleaning of the table beside an open count',
        await time(async () => {
          const v = await w.pool.connect();
          try {
            await v.query("SET lock_timeout='1s'");
            await v.query('VACUUM platform.ledger_lines');
          } finally {
            await v.query('RESET lock_timeout');
            v.release();
          }
        }),
      );
      await c.query('ROLLBACK');
      c.release();
      l.told(
        'as the login, by itself',
        await time(async () => {
          await w.runtimePool.query('ANALYZE platform.ledger_lines');
        }),
      );
    });
    l.done();
  });
});
