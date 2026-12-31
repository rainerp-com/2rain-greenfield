// postgres-suite: postgres-588 (estimate 60 s)
/**
 * PAY-ONLINE-1: what a stranger can do at the door, and what becomes of pages and connections
 * that do not end as they should. False messages are counted a little and never hold up a true
 * one; a key that cannot be opened looks from outside like an address that is not there; and an
 * installation that used the card connection of 0117 is not upgraded over its rows.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  type Connected,
  refusal,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import { SOUTH_MONEY, StandInService } from '../helpers/payment-stand-ins.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test(
  'pages, connections and messages that do not go as they should',
  { timeout: 400_000 },
  async (t) => {
    await withOnlinePayments('online-payment-door', async (w) => {
      const customer = await w.supplier('Ada Moss');
      await w.mayConnect();
      await w.mayAsk();
      const pageOf = async (at: Connected, id: string) =>
        at.there.pages.get((await w.link(id)).reference!)!;

      await t.test(
        'false messages without end: a few are counted, and a true one is kept at once',
        async () => {
          const at = await w.connect();
          const loose = at.there.payWithoutPage(900n, 'CAD');
          const falsely = at.there.tell(loose, { key: 'guess' });
          for (let round = 0; round < 13; round += 1)
            assert.deepEqual(
              await Promise.all(
                Array.from({ length: 10 }, () => w.tell(at, falsely)),
              ),
              Array.from({ length: 10 }, () => 'refused'),
            );
          assert.equal(await w.tell(at, at.there.tell(loose)), 'kept');
          await w.counted();
          const [count] = await w.asOwner<{ refused: number; signed: number }>(
            'SELECT refused::int, in_minute AS signed FROM platform.pay_knocks WHERE connection_id=$1',
            [at.id],
          );
          // Sixty a minute; the hundred and thirty may lie in two of them.
          assert.ok(
            count!.refused >= 60 && count!.refused <= 120,
            String(count!.refused),
          );
          assert.equal(count!.signed, 1);
        },
      );

      await t.test(
        'after sixty false ones in a minute the database is not asked to count any more',
        async () => {
          const at = await w.connect();
          const other = await w.connect();
          let clock = Date.now();
          let counted = 0;
          const pool = new Proxy(w.logins.listener, {
            get: (real, name) =>
              name === 'query'
                ? (sql: string, values: unknown[]) => {
                    if (sql.includes('pay_message_refused')) counted += 1;
                    return real.query(sql, values);
                  }
                : (Reflect.get(real, name) as unknown),
          });
          const listen = w.hear(() => clock, pool);
          const falsely = async (to: Connected, many: number) => {
            const { headers, body } = to.there.tell(
              to.there.payWithoutPage(900n, 'CAD'),
              { key: 'guess' },
            );
            for (let one = 0; one < many; one += 1)
              assert.equal(await listen(to.id, headers, body), 'refused');
          };
          await falsely(at, 70);
          assert.equal(counted, 60);
          // Another address has a count of its own, and so has the next minute.
          await falsely(other, 1);
          assert.equal(counted, 61);
          clock += 60_000;
          await falsely(at, 1);
          assert.equal(counted, 62);
          await w.counted();
        },
      );

      await t.test(
        'a key that cannot be opened answers as an address that is not there',
        async () => {
          const at = await w.connect();
          const signed = at.there.tell(at.there.payWithoutPage(900n, 'CAD'));
          await w.asPerson(
            'SELECT platform.connection_secret_put($1,$2,$3,2,$4,$5,$6)',
            [
              COMPANY,
              at.id,
              'signing',
              'test-1',
              randomBytes(12),
              randomBytes(48),
            ],
          );
          assert.deepEqual(
            [
              await w.tell(at, signed),
              await w.hear()(randomUUID(), signed.headers, signed.body),
            ],
            ['refused', 'refused'],
          );
        },
      );

      await t.test(
        'the program that calls the service puts no key in that checks its messages',
        async () => {
          const at = await w.connect();
          const put = (slot: string) =>
            w
              .asWorker(
                'SELECT platform.connection_secret_put($1,$2,$3,2,$4,$5,$6) AS told',
                [
                  COMPANY,
                  at.id,
                  slot,
                  'test-1',
                  randomBytes(12),
                  randomBytes(48),
                ],
              )
              .then(() => 'did it', refusal);
          assert.equal(await put('signing'), 'connection.denied');
          assert.equal(await put('calling'), 'did it');
        },
      );

      await t.test(
        'the yes to a connection says that it takes payments, and in what',
        async () => {
          const [made] = await w.asPerson<{ id: string }>(
            'SELECT platform.pay_connection_add($1,$2,1,$3,$4) AS id',
            [COMPANY, 'north-pay', 'acct-terms', ['USD', 'CAD']],
          );
          const [plain] = await w.asPerson<{ id: string }>(
            'SELECT platform.connection_add($1,$2,1,$3) AS id',
            [COMPANY, 'north-pay', 'acct-plain'],
          );
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SET LOCAL session_replication_role = 'replica'",
            );
            await client.query(
              "DELETE FROM north_star_internal.staff_store_mode; INSERT INTO north_star_internal.staff_store_mode (mode) VALUES ('demo')",
            );
            const terms = async (id: string) =>
              (
                await client.query<{ told: Record<string, unknown> }>(
                  "SELECT north_star_internal.connection_staff_terms($1,$2,NULL,$3,'connectionActivate','activate',$4) AS told",
                  [w.tenantId, w.environmentId, COMPANY, id],
                )
              ).rows[0]!.told;
            const told = await terms(made!.id);
            assert.deepEqual(
              [told.label, told.takesPaymentsIn],
              [
                'Connect north-pay account acct-terms to take payments of customers in CAD, USD',
                ['CAD', 'USD'],
              ],
            );
            const other = await terms(plain!.id);
            assert.deepEqual(
              [other.label, 'takesPaymentsIn' in other],
              ['Connect north-pay account acct-plain', false],
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        },
      );

      await t.test(
        'a page that stays open after it was paid is closed there',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 20000);
          await w.work(at.there);
          const page = await pageOf(at, id);
          at.there.pay(page);
          page.state = 'open';
          at.there.asked.length = 0;
          await w.wait(1, at);
          await w.work(at.there);
          assert.equal(page.state, 'closed');
          assert.equal((await w.link(id)).state, 'paid');
          assert.equal((await w.review(paper))?.came, 20000);
          assert.equal(
            at.there.asked.filter((one) => one === 'expire').length,
            1,
          );
          // The connection waited for that too: nothing of it can take money any more.
          at.there.asked.length = 0;
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual([...new Set(at.there.asked)], ['payouts']);
        },
      );

      await t.test(
        'a page the service forgot counts until its last day, and no longer',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 50000);
          await w.work(at.there);
          at.there.pages.clear();
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual(
            [(await w.link(id)).state, (await w.review(paper))?.free],
            ['open', 0],
          );
          await w.wait(8, at);
          await w.work(at.there);
          assert.deepEqual(
            [(await w.link(id)).state, (await w.review(paper))?.free],
            ['closed', 50000],
          );
        },
      );

      await t.test(
        'money that is still on its way on a page of ours holds the end of the connection',
        async () => {
          const at = await w.connect(new StandInService(SOUTH_MONEY));
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 20000);
          await w.work(at.there);
          const page = await pageOf(at, id);
          const [first, slow] = [
            at.there.pay(page),
            at.there.pay(page, { state: 'pending' }),
          ];
          await w.wait(1, at);
          await w.work(at.there);
          at.there.payOut([first]);
          await w.wait(1, at);
          await w.work(at.there);
          assert.equal(await w.end(at), 'closing');
          slow.state = 'taken';
          await w.wait(1, at);
          await w.work(at.there);
          const mine = (await w.payments()).filter(
            ({ link_id }) => link_id === id,
          );
          assert.deepEqual(
            mine.map(({ state }) => state),
            ['confirmed', 'confirmed'],
          );
          assert.equal(await w.end(at), 'closing');
          at.there.payOut([slow]);
          await w.wait(1, at);
          await w.work(at.there);
          const [now] = await w.asOwner<{ status: string }>(
            'SELECT status FROM platform.connections WHERE connection_id=$1',
            [at.id],
          );
          assert.equal(now!.status, 'revoked');
        },
      );

      await t.test(
        'who may make connections and not ask on such papers reads how much stays, and of no paper',
        async () => {
          const at = await w.connect();
          const id = await w.open(at, await w.invoice(customer, '500'), 30000);
          await w.work(at.there);
          at.there.pay(await pageOf(at, id));
          await w.wait(1, at);
          await w.work(at.there);
          await w.may(
            'northstar.runtime:permission.connector_configure',
            'northstar.runtime:connector.connections',
            'buyer',
          );
          const told = async (actor: string) =>
            (
              await w.asPerson<{
                told: { payments: Record<string, unknown>[]; after: string };
              }>(
                'SELECT platform.pay_connection_end_review($1,$2) AS told',
                [COMPANY, at.id],
                actor,
              )
            )[0]!.told;
          const [whole, less] = [await told('manager'), await told('buyer')];
          assert.match(
            whole.after,
            /nobody here hears of money that goes back to a payer later/u,
          );
          assert.deepEqual(Object.keys(whole.payments[0]!).sort(), [
            'amount',
            'booked',
            'currency',
            'paidOn',
            'paper',
            'reference',
          ]);
          assert.deepEqual(less.payments, [
            {
              amount: '30000',
              currency: 'CAD',
              paidOn: whole.payments[0]!.paidOn,
              booked: false,
            },
          ]);
        },
      );
    });
  },
);

test('rows of the older card connection stop the upgrade, and none is lost', async () => {
  await withEphemeralPostgres('online-payment-cards', async ({ pool }) => {
    const client = await pool.connect();
    try {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex(({ name }) =>
        name.endsWith('_online_payments.sql'),
      );
      assert.ok(at > 0);
      await runMigrations(client, all.slice(0, at));
      await client.query("SET session_replication_role = 'replica'");
      await client.query(
        'INSERT INTO platform.card_merchants (tenant_id, environment_id, company_id) VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid())',
      );
      await client.query("SET session_replication_role = 'origin'");
      await assert.rejects(
        runMigrations(client, all.slice(0, at + 1)),
        /pay\.cardRowsStand/u,
      );
      const { rows } = await client.query(
        'SELECT count(*)::int AS n FROM platform.card_merchants',
      );
      assert.deepEqual(rows, [{ n: 1 }]);
      // Without a row the same upgrade goes through.
      await client.query("SET session_replication_role = 'replica'");
      await client.query('DELETE FROM platform.card_merchants');
      await client.query("SET session_replication_role = 'origin'");
      await runMigrations(client, all.slice(0, at + 1));
    } finally {
      client.release();
    }
  });
});
