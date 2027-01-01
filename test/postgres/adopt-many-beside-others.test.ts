// postgres-suite: postgres-910 (estimate 240 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: one group of 250, and 5,000 papers whole, with somebody else who books meanwhile. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ledgerOf, withHarbour } from '../helpers/older-papers-harbour.js';
import { NO_TAX, type Shown } from '../helpers/older-papers-act.js';
import { INVOICE, PAYMENT } from '../helpers/older-papers-world.js';

test('250 at once and 5,000 whole', { timeout: 1_200_000 }, async (t) => {
  await withHarbour('read-adopt-many', async (w) => {
    const l = ledgerOf(t);
    const ash = await w.supplier('Ash');
    const s = (b: number) => `${((performance.now() - b) / 1000).toFixed(2)} s`;
    const size = async (at: string, what: string) => {
      let b = performance.now();
      const review = await w.look(at);
      l.told(`${what}: the plan`, [
        s(b),
        review.kind,
        review.lines.slice(0, 3),
      ]);
      b = performance.now();
      const list = await w.list(at);
      l.told(`${what}: the list`, [s(b), list.total]);
      return review;
    };
    const go = async (at: string, review: Shown, what: string) => {
      const other = await w.supplier(`Other ${what}`);
      let worst = 0;
      let over = false;
      const waits: number[] = [];
      const beside = (async () => {
        while (!over) {
          const b = performance.now();
          const id = await w
            .paper(at, INVOICE, other, '1', { day: w.today() })
            .then(
              () => 'ok',
              (e: unknown) => String(e).slice(0, 200),
            );
          waits.push(performance.now() - b);
          if (id !== 'ok') l.told(`${what}: the other person was told`, id);
          await new Promise((r) => setTimeout(r, 300));
        }
      })();
      const key = randomUUID();
      const began = performance.now();
      let n = 0;
      let done = await w.say(at, review, { key });
      n += 1;
      worst = performance.now() - began;
      while (done.kind === 'done' && done.goesOn) {
        const b = performance.now();
        done = await w.say(at, done, {
          key,
          answers: NO_TAX,
          carry: done.goesOn,
        });
        n += 1;
        worst = Math.max(worst, performance.now() - b);
      }
      const took = s(began);
      over = true;
      await beside;
      l.told(`${what}: all in`, {
        took,
        presses: n,
        worst: Math.round(worst),
        done:
          done.kind === 'done' ? [done.says, done.left, done.stopped] : done,
      });
      l.told(`${what}: one invoice of somebody else, ms`, {
        worst: Math.round(Math.max(...waits)),
        typical: Math.round(
          [...waits].sort((a, b) => a - b)[Math.floor(waits.length / 2)]!,
        ),
        many: waits.length,
      });
      return waits.length;
    };
    // One payment that pays 249 invoices: they hold each other's money, so they are one press.
    const big = await w.company('BIG');
    const inv = [INVOICE, await w.paper(big, INVOICE, ash, '10')] as const;
    const pay = [PAYMENT, await w.paper(big, PAYMENT, ash, '1000')] as const;
    await w.use(pay, [inv[1], '4']);
    const more = await w.copies([inv], 248);
    const t2 = w.table('northstar.app:entity.custom_payment_use');
    const [from, to] = w.ends('custom_payment_use');
    const c = await w.pool.connect();
    await c.query('BEGIN');
    await c.query('SET LOCAL session_replication_role=replica');
    const cols = (
      await c.query(
        "SELECT attname AS a FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''",
        [t2.name],
      )
    ).rows
      .map((r) => `"${r.a}"`)
      .join(',');
    await c.query(
      `INSERT INTO ${t2.name} (${cols}) SELECT ${cols} FROM (SELECT (jsonb_populate_record(o,jsonb_build_object('record_id',gen_random_uuid(),'${to.replaceAll('"', '')}',m.id))).* FROM ${t2.name} o CROSS JOIN unnest($2::uuid[]) m(id) WHERE o.${from}=$1) x`,
      [pay[1], more.map(([one]) => one![1])],
    );
    const p = w.table(`northstar.app:entity.${PAYMENT}`);
    const f = (x: string) => p.column(`northstar.app:field.${PAYMENT}_${x}`);
    const found = w.storage.entities
      .find((e) => e.entityId === `northstar.app:entity.${PAYMENT}`)!
      .columns.map((x) => x.canonicalFieldId);
    const applied = found.find((x) => /applied/u.test(x))!;
    await c.query(
      `UPDATE ${p.name} SET ${p.column(applied)}=996, ${f('balance')}=4 WHERE record_id=$1`,
      [pay[1]],
    );
    await c.query('COMMIT');
    c.release();
    await w.begin(big);
    const r1 = await size(big, '250');
    let extra = await go(big, r1, '250');
    const a = await w.tie(big);
    l.same(
      [a.papers, a.account],
      [249_000 - 100_000 + extra * 100, 249_000 - 100_000 + extra * 100],
      '250: 249 invoices of 10.00 less 1,000.00, and the other person',
    );
    const five = await w.company('FIVE');
    const i = [INVOICE, await w.paper(five, INVOICE, ash, '100')] as const;
    const y = [PAYMENT, await w.paper(five, PAYMENT, ash, '40')] as const;
    await w.use(y, [i[1], '40']);
    const lone = [INVOICE, await w.paper(five, INVOICE, ash, '10')] as const;
    await w.copies([i, y], 1_249);
    await w.copies([lone], 2_499);
    await w.begin(five);
    const r5 = await size(five, '5,000');
    extra = await go(five, r5, '5,000');
    const b = await w.tie(five);
    l.same(
      [b.papers, b.account],
      [10_000_000 + extra * 100, 10_000_000 + extra * 100],
      '5,000: 1,250 x 60.00 + 2,500 x 10.00',
    );
    l.told('5,000 in: the button again', [(await w.look(five)).kind]);
    l.told(
      'the database, MB',
      (
        await w.pool.query(
          'SELECT pg_database_size(current_database())/1048576 AS mb',
        )
      ).rows[0],
    );
    l.done();
  });
});
