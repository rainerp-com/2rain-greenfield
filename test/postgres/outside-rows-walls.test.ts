// postgres-suite: postgres-864 (estimate 60 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { line, RECONCILE } from '../helpers/bank-lines-world.js';
import {
  KEY,
  ROWS,
  withOutsideRows,
  type OutsideWorld,
} from '../helpers/outside-rows-world.js';
import {
  LINES_B,
  METER,
  standInAdapter,
  type Movement,
} from '../helpers/stand-in-rows-service.js';

// BANK-LINK-1: what a service, a taken-over process or a second person cannot do, and that
// no settled row is lost in silence. M1 to M8 are the musts of the design read.

const dayOf = (back: number) =>
  new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
  });
const move = (
  number: string,
  back: number,
  value: number,
  words: string,
  more: Partial<Movement> = {},
): Movement => ({ number, day: dayOf(back), value, words, ...more });

async function books(w: OutsideWorld, name: string) {
  const { id, account } = await w.company({
    '1000': 'cash',
    '4000': 'revenue',
  });
  const service = w.services.open(name);
  const at = account['1000']!;
  return {
    id,
    at,
    account,
    service,
    connect: (more = {}) =>
      w.connect(id, {
        accountId: at,
        accountThere: name,
        fromDay: dayOf(40),
        ...more,
      }),
    stand: () => w.standing(w.owner, id),
    file: (lines: Parameters<typeof w.came>[0], more = {}) =>
      w.bringIn(w.owner, id, w.came(lines, { bankAccountId: at, ...more })),
    step: (kind: Parameters<typeof w.step>[1], args: object) =>
      w.step(w.owner, kind, id, args as Record<string, unknown>),
    rows: async () =>
      (await w.outside(id))
        .map(({ words, stand, why }) =>
          `${words}: ${stand} ${why ?? ''}`.trim(),
        )
        .sort(),
  };
}
const code = (error: unknown) => (error as Error).message;

test('the walls of a connection', { timeout: 600_000 }, async (t) => {
  await withOutsideRows('outside-walls', async (w) => {
    await t.test(
      'M1: when a line goes by whatever way, its row waits, and comes back with it',
      async () => {
        const c = await books(w, 'M1-A');
        const one = await c.file([line(dayOf(20), 25_000, 'Hall hire')], {
          fileName: 'one.csv',
        });
        c.service.put(move('m-1', 20, 25_000, 'Hall hire'));
        await c.connect();
        await w.pass();
        assert.deepEqual(await c.rows(), ['Hall hire: stands']);
        const back = (importId: unknown) =>
          c.step('statement', { act: 'takeBack', importId, reason: 'wrong' });
        // A later file does not show it, and a person says that it is gone.
        const two = await c.file(
          [
            line(dayOf(21), -1, 'x', 'B0'),
            line(dayOf(20), 26_000, 'Hall hire'),
            line(dayOf(19), -1, 'y', 'B9'),
          ],
          { fileName: 'two.csv', says: { missing: 'gone' } },
        );
        assert.equal(two.said, 'done');
        assert.deepEqual(await c.rows(), ['Hall hire: waits gone']);
        assert.equal((await back(two.made!.importId)).said, 'done');
        assert.deepEqual(await c.rows(), ['Hall hire: stands']);
        assert.equal((await back(one.made!.importId)).said, 'done');
        assert.deepEqual(await c.stand(), []);
        assert.deepEqual(await c.rows(), ['Hall hire: waits gone']);
        assert.deepEqual(await w.lost(), []);
        const [feed] = await w.list<{ waits: string; waits_amount: string }>(
          w.owner,
          c.id,
          'outside_source_feeds',
        );
        assert.deepEqual([feed!.waits, feed!.waits_amount], ['1', '250.00']);
      },
    );

    await t.test(
      'M1: discarding the reconciliation a line was typed for leaves its row waiting',
      async () => {
        const c = await books(w, 'M1-B');
        const start = {
          bankAccountId: c.at,
          currency: 'CAD',
          periodStart: dayOf(25),
          periodEnd: dayOf(15),
          openingBalance: 0,
          closingBalance: 900,
          lines: [{ date: dayOf(20), amount: 900, description: 'Typed' }],
          reconciliationId: randomUUID(),
        };
        assert.equal((await c.step('statement', start)).said, 'done');
        c.service.put(move('d-1', 20, 900, 'Typed'));
        await c.connect();
        await w.pass();
        assert.deepEqual(await c.rows(), ['Typed: stands']);
        const gone = await c.step('discard', {
          bankAccountId: c.at,
          currency: 'CAD',
          reason: 'again',
        });
        assert.equal(gone.said, 'done');
        assert.deepEqual(await c.rows(), ['Typed: waits gone']);
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'M1: a later file that says a line changed takes its row along',
      async () => {
        const c = await books(w, 'M1-C');
        await c.file([line(dayOf(20), -10_000, 'Hotel', 'H7')]);
        c.service.put(move('h-1', 20, -10_000, 'Hotel', { bankNumber: 'H7' }));
        await c.connect();
        await w.pass();
        const later = await c.file([line(dayOf(20), -11_000, 'Hotel', 'H7')], {
          says: { changed: 'changed' },
        });
        assert.equal(later.said, 'done');
        assert.deepEqual(await c.rows(), ['Hotel: waits file']);
        assert.equal((await c.stand()).length, 1);
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'a line on a reconciliation, in closed books or from a file is never changed or withdrawn',
      async () => {
        const c = await books(w, 'W-1');
        c.service.put(
          move('held', 20, 900, 'On a reconciliation'),
          move('closed', 38, 700, 'In closed books'),
          move('file', 10, 500, 'By file'),
          move('free', 5, 300, 'Free'),
        );
        await c.file([line(dayOf(10), 500, 'By file')]);
        const feed = await c.connect();
        await w.pass();
        assert.equal((await c.stand()).length, 4);
        assert.equal(
          (
            await c.step('statement', {
              bankAccountId: c.at,
              currency: 'CAD',
              periodStart: dayOf(22),
              periodEnd: dayOf(18),
              openingBalance: 0,
              closingBalance: 900,
              reconciliationId: randomUUID(),
            })
          ).said,
          'done',
        );
        // Closing the books has its own act and its own test; here only the day counts.
        await w.as(randomUUID(), async (client) => {
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            'UPDATE platform.ledger_companies SET closed_through = $2 WHERE company_id = $1',
            [c.id, dayOf(30)],
          );
        });
        const before = await c.stand();
        c.service.put(
          move('held', 20, 901, 'On a reconciliation'),
          move('closed', 38, 701, 'In closed books'),
          move('file', 10, 501, 'By file'),
          // Its new day would lie in closed books.
          move('free', 35, 300, 'Free'),
        );
        await w.pool.query(
          'UPDATE platform.outside_feeds SET ask_all = true WHERE connection_id = $1',
          [feed],
        );
        await w.pass(feed);
        assert.deepEqual(await c.stand(), before);
        const differing = [
          'By file: waits file',
          'Free: waits closed',
          'In closed books: waits closed',
          'On a reconciliation: waits held',
        ];
        assert.deepEqual(await c.rows(), differing);
        c.service.takeBack('held', 'closed', 'file', 'free');
        await w.pool.query(
          'UPDATE platform.outside_feeds SET ask_all = true WHERE connection_id = $1',
          [feed],
        );
        await w.pass(feed);
        const stand = await c.stand();
        assert.deepEqual(
          stand,
          before.filter((one) => !one.endsWith('Free')),
        );
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'a person answers what waits: the same line, another one, what the service says now, or it stays',
      async () => {
        const c = await books(w, 'ANSWER');
        await c.file([
          line(dayOf(9), -4_500, 'POS 881'),
          line(dayOf(8), -700, 'POS 882'),
          line(dayOf(7), 100, 'By file'),
        ]);
        c.service.put(
          move('a1', 9, -4_500, 'Paint shop'),
          move('a2', 8, -700, 'Other shop'),
          move('a3', 7, 100, 'By file'),
          move('a4', 6, 200, 'Its own'),
        );
        const feed = await c.connect();
        await w.pass();
        const named = async (words: string) =>
          (
            await w.pool.query<{ rowId: string; version: number }>(
              'SELECT row_id AS "rowId", version FROM platform.outside_rows WHERE company_id = $1 AND words = $2',
              [c.id, words],
            )
          ).rows;
        const answer = async (
          words: string,
          said: string,
          rows?: readonly object[],
        ) =>
          (
            await c.step('statement', {
              act: 'answerRows',
              answer: said,
              rows: rows ?? (await named(words)),
            })
          ).said;
        assert.equal((await c.stand()).length, 4);
        assert.equal(
          await answer('Paint shop', 'same', [
            { ...(await named('Paint shop'))[0], version: 9 },
          ]),
          'bank.rowsChanged',
        );
        assert.equal(await answer('Paint shop', 'take'), 'bank.rowAnswer');
        assert.equal(await answer('Paint shop', 'same'), 'done');
        assert.equal((await c.stand()).length, 4);
        assert.equal(await answer('Other shop', 'other'), 'done');
        assert.equal((await c.stand()).length, 5);
        assert.equal(await answer('Other shop', 'other'), 'bank.rowsChanged');
        // Their word lasts: the same rows again ask nothing.
        await w.pass(feed);
        assert.ok((await c.rows()).every((one) => one.endsWith('stands')));
        c.service.put(move('a3', 7, 150, 'By file'));
        c.service.takeBack('a1');
        await w.pass(feed);
        assert.equal((await c.stand()).length, 5);
        assert.equal(await answer('By file', 'take'), 'done');
        assert.ok((await c.stand()).includes(`${dayOf(7)} 1.50 By file`));
        assert.equal(await answer('Paint shop', 'leave'), 'done');
        assert.ok((await c.stand()).includes(`${dayOf(9)} -45.00 POS 881`));
        await w.pass(feed);
        assert.ok((await c.rows()).includes('Paint shop: left'));
        // Somebody of another company, or without the right, answers nothing.
        const stranger = await w.person(
          [RECONCILE],
          (await books(w, 'A-2')).id,
        );
        c.service.put(move('a3', 7, 160, 'By file'));
        c.service.takeBack('a2');
        await w.pass(feed);
        assert.match(
          (
            await w.step(stranger, 'statement', c.id, {
              act: 'answerRows',
              answer: 'leave',
              rows: await named('Paint shop'),
            })
          ).said,
          /ledger\.unavailable/u,
        );
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'M2: a coming-in claims only the days that were shown whole',
      async () => {
        const c = await books(w, 'M2');
        c.service.wholeTo = null;
        c.service.put(
          move('a', 27, -100, 'Early'),
          move('b', 10, -200, 'Late'),
        );
        await c.connect();
        await w.pass();
        const claimed = async () =>
          (
            await w.pool.query<{ first: string | null; whole: boolean }>(
              'SELECT first_day::text AS first, whole FROM platform.bank_imports WHERE company_id = $1 ORDER BY recorded_at',
              [c.id],
            )
          ).rows;
        assert.deepEqual(await claimed(), [{ first: null, whole: false }]);
        assert.notEqual(
          (
            await w.list<{ missing: string }>(
              w.owner,
              c.id,
              'outside_source_feeds',
            )
          )[0]!.missing,
          '0',
        );
      },
    );

    await t.test(
      'M3: the key of one service is never handed to another',
      async () => {
        const c = await books(w, 'M3');
        const feed = await c.connect({ service: LINES_B });
        const [a, , meter] = w.services.adapters;
        const asked = w.services.state.asked.length;
        // Service B's name leads to service A by mistake: the transport refuses its key.
        const wrong = {
          ...a!,
          definition: {
            ...a!.definition,
            get connectorId() {
              return registering ? LINES_B : a!.definition.connectorId;
            },
          },
        };
        let registering = true;
        const worker = w.worker({ adapters: [wrong, meter!] });
        registering = false;
        await worker.poll();
        assert.equal(w.services.state.asked.length, asked);
        assert.deepEqual(
          [(await w.feed(c.id, feed)).why, (await w.feed(c.id, feed)).detail],
          ['contract', 'unreadable'],
        );
      },
    );

    await t.test(
      'M4: another account or currency, more digits or a wrong form: nothing of the page is kept',
      async () => {
        const c = await books(w, 'M4');
        c.service.put(move('x', 3, 1_000, 'Ten'));
        const feed = await c.connect();
        const turn = async (
          change: (answer: Record<string, unknown>) => object,
        ) => {
          w.services.state.turns.push({
            change: (answer) => change(answer) as Record<string, unknown>,
          });
          await w.pass(feed);
          const { why, detail } = await w.feed(c.id, feed);
          assert.deepEqual(await c.stand(), []);
          assert.deepEqual(await c.rows(), []);
          return `${String(why)} ${detail ?? ''}`.trim();
        };
        const row = (more: object) => (answer: Record<string, unknown>) => ({
          ...answer,
          rows: [{ ...(answer.rows as object[])[0], ...more }],
        });
        assert.equal(
          await turn((a) => ({ ...a, currency: 'JPY' })),
          'otherCurrency JPY',
        );
        assert.equal(
          await turn((a) => ({ ...a, account: 'ANOTHER' })),
          'otherAccount',
        );
        assert.equal(await turn(row({ amount: '10.005' })), 'contract amount');
        assert.equal(await turn(row({ day: '2026-02-30' })), 'contract rows');
        assert.equal(await turn(row({ link: 'https://x' })), 'contract rows');
        assert.equal(
          await turn(row({ words: `your key is ${KEY}` })),
          'contract keyInAnswer',
        );
        assert.equal(
          await turn((a) => ({
            ...a,
            rows: [
              ...(a.rows as object[]),
              { ...(a.rows as object[])[0], amount: '11.00' },
            ],
          })),
          'contract numbers',
        );
        assert.ok(!w.logs.join('').includes(KEY));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 1);
        assert.equal((await w.feed(c.id, feed)).stands, 'works');
      },
    );

    await t.test(
      'M5: days, balance, changes and what went are told after the last page only',
      async () => {
        const c = await books(w, 'M5');
        c.service.pageSize = 2;
        c.service.put(
          move('p1', 9, 100, 'One'),
          move('p2', 8, 200, 'Two'),
          move('p3', 7, 300, 'Three'),
          move('p4', 6, 400, 'Four'),
        );
        const feed = await c.connect();
        w.services.state.turns.push({ change: (a) => a }, { silent: true });
        await w.pass();
        assert.deepEqual(await c.stand(), []);
        assert.deepEqual(await c.rows(), ['One: waits new', 'Two: waits new']);
        const asked = w.services.state.asked.length;
        await w.pass(feed);
        // It goes on at the page that did not come.
        assert.equal(w.services.state.asked[asked]!.query.after, '2');
        assert.equal((await c.stand()).length, 4);
        assert.deepEqual(
          [
            (await w.feed(c.id, feed)).missing,
            (await w.feed(c.id, feed)).lacks,
          ],
          // One balance has nothing beside it yet.
          ['0', null],
        );
        assert.equal((await w.feed(c.id, feed)).not_shown, '0');
      },
    );

    await t.test(
      'M6: without a transport nothing is asked, whatever the switch of the demo says',
      async () => {
        const c = await books(w, 'M6');
        const feed = await c.connect();
        const was = process.env.NORTH_STAR_CONNECTOR_DEMO;
        process.env.NORTH_STAR_CONNECTOR_DEMO = '1';
        try {
          const asked = w.services.state.asked.length;
          await w.pass(feed, { transport: undefined });
          assert.equal(w.services.state.asked.length, asked);
          const told = await w.feed(c.id, feed);
          assert.deepEqual([told.stands, told.why], ['first', null]);
        } finally {
          if (was === undefined) delete process.env.NORTH_STAR_CONNECTOR_DEMO;
          else process.env.NORTH_STAR_CONNECTOR_DEMO = was;
        }
        // And an adapter that could do more than read is not taken at all.
        const { definition, ask } = standInAdapter('stand-in-writes');
        assert.throws(() =>
          w.worker({
            adapters: [
              {
                ask,
                definition: {
                  ...definition,
                  operations: {
                    rows: { ...definition.operations.rows!, method: 'POST' },
                  },
                },
              },
            ],
          }),
        );
      },
    );

    await t.test(
      'M7 and M8: a key that is left, and one account inside one customer only',
      async () => {
        const c = await books(w, 'M8');
        const feed = await c.connect();
        const d = await books(w, 'M8');
        await assert.rejects(d.connect(), /outside\.accountThereTaken/u);
        const e = await books(w, 'M8-other');
        await assert.rejects(
          w.connect(c.id, {
            accountId: c.at,
            accountThere: 'M8-other',
            fromDay: dayOf(3),
          }),
          /outside\.accountHereTaken/u,
        );
        void e;
        assert.equal(
          (
            await w.pool.query(
              'SELECT FROM platform.connections WHERE connection_id = $1 AND account_ref IS NULL',
              [feed],
            )
          ).rowCount,
          1,
        );
        await w.press(w.owner, 'SELECT platform.outside_end($1,$2)', [
          c.id,
          feed,
        ]);
        assert.equal((await w.feed(c.id, feed)).key_left, 'yes');
        await w.press(w.owner, 'SELECT platform.outside_key_gone($1,$2)', [
          c.id,
          feed,
        ]);
        assert.equal((await w.feed(c.id, feed)).key_left, 'no');
        // Ended there, the account is free for the other company.
        await d.connect();
      },
    );

    await t.test(
      'more than twenty changes in a day, over all askings, wait for a person',
      async () => {
        const c = await books(w, 'L-20');
        const all = Array.from({ length: 30 }, (_, n) =>
          move(`l-${String(n)}`, 5, 1_000 + n, `Line ${String(n)}`),
        );
        c.service.put(...all);
        const feed = await c.connect();
        await w.pass();
        c.service.takeBack(...all.slice(0, 15).map(({ number }) => number));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 15);
        c.service.takeBack(...all.slice(15, 21).map(({ number }) => number));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 15);
        assert.equal(
          (await c.rows()).filter((one) => one.endsWith('waits many')).length,
          6,
        );
        // The next day has its own twenty; what waited waits on.
        await w.earlier(feed, '25 hours');
        c.service.takeBack('l-25');
        await w.pass(feed);
        assert.equal((await c.stand()).length, 14);
      },
    );

    await t.test(
      'pending rows are no lines; settled then pending again goes; a new number for the same movement finds its line',
      async () => {
        const c = await books(w, 'P-1');
        c.service.put(
          move('p', 2, -900, 'Card hold', { state: 'pending' }),
          move('n', 2, 0, 'Nothing'),
          move('s', 3, -400, 'Shop'),
        );
        const feed = await c.connect();
        await w.pass();
        assert.deepEqual(await c.stand(), [`${dayOf(3)} -4.00 Shop`]);
        // The hold never comes; the settled one has another number.
        c.service.takeBack('p');
        c.service.put(move('p-2', 1, -950, 'Card shop'));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 2);
        const ids = async () =>
          (
            await w.pool.query<{ line_id: string }>(
              'SELECT line_id FROM platform.bank_lines WHERE company_id = $1 AND live ORDER BY line_id',
              [c.id],
            )
          ).rows.map(({ line_id }) => line_id);
        const before = await ids();
        c.service.takeBack('s');
        c.service.put(move('s-2', 3, -400, 'Shop'));
        await w.pass(feed);
        assert.deepEqual(await ids(), before);
        c.service.put(move('s-2', 3, -400, 'Shop', { state: 'pending' }));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 1);
        c.service.put(move('s-2', 3, -400, 'Shop'));
        await w.pass(feed);
        assert.equal((await c.stand()).length, 2);
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'a balance that does not fit is asked once more from the first day on, then said; no line is made for it',
      async () => {
        const c = await books(w, 'B-1');
        c.service.put(move('b1', 30, 500, 'Old'), move('b2', 2, 700, 'New'));
        const feed = await c.connect();
        await w.pass();
        // Added late, on an old day: outside the ten days.
        c.service.put(move('b3', 25, 300, 'Late and old'));
        await w.pass(feed);
        await w.pass();
        assert.equal((await c.stand()).length, 3);
        assert.equal((await w.feed(c.id, feed)).lacks, '0.00');
        c.service.off = 300;
        await w.pass(feed);
        await w.pass();
        const asked = w.services.state.asked.length;
        await w.pass();
        assert.equal(w.services.state.asked.length, asked);
        assert.equal((await w.feed(c.id, feed)).lacks, '3.00');
        assert.equal((await c.stand()).length, 3);
      },
    );

    await t.test(
      'the person who made it: their seat or right goes, and nothing is asked; a refused key waits for a new one',
      async () => {
        const c = await books(w, 'S-1');
        c.service.put(move('s1', 2, 100, 'Seen'));
        const feed = await c.connect();
        const seat = (gone: boolean) =>
          w.pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = ${gone ? 'clock_timestamp()' : 'NULL'}
               FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                 AND m.principal_id = $1 AND g.permission_id = $2`,
            [w.owner, RECONCILE[0]],
          );
        const asked = w.services.state.asked.length;
        await seat(true);
        await w.pass(feed);
        await seat(false);
        assert.equal(w.services.state.asked.length, asked);
        assert.equal((await w.feed(c.id, feed)).why, 'personLeft');
        w.services.state.key = 'another key';
        await w.pass(feed);
        assert.equal((await w.feed(c.id, feed)).why, 'keyRefused');
        const after = w.services.state.asked.length;
        await w.pass();
        assert.equal(w.services.state.asked.length, after);
        await w.press(
          w.owner,
          'SELECT platform.outside_key($1,$2,$3,$4,$5,$6)',
          [c.id, feed, 2, ...w.sealed(c.id, feed, 2, 'another key')],
        );
        await w.pass();
        w.services.state.key = KEY;
        assert.equal((await c.stand()).length, 1);
        assert.deepEqual(
          [
            (await w.feed(c.id, feed)).stands,
            (await w.feed(c.id, feed)).key_left,
          ],
          ['works', 'yes'],
        );
      },
    );

    await t.test(
      'who may what: the seat, the logins, the ticket, another company',
      async () => {
        const c = await books(w, 'R-1');
        const said = {
          accountId: c.at,
          accountThere: 'R-1',
          fromDay: dayOf(5),
        };
        const matcher = await w.person([RECONCILE]);
        await assert.rejects(w.fillIn(c.id, said, matcher), /outside\.denied/u);
        const seatOnly = await w.ownerSeat([]);
        await assert.rejects(
          w.fillIn(c.id, said, seatOnly),
          /outside\.denied/u,
        );
        c.service.put(move('r1', 2, 100, 'Mine'));
        const feed = await c.connect();
        // The rows login has no table, writes no key, and opens no other kind.
        const as = (text: string, values: unknown[] = []) =>
          w.as(
            randomUUID(),
            (client) => client.query(text, values),
            w.rowsPool,
          );
        for (const text of [
          'SELECT * FROM platform.outside_rows',
          'SELECT * FROM platform.bank_lines',
          "SELECT platform.connection_secret_put(NULL,NULL,'key',1,'k','','')",
          'SELECT platform.outside_end(NULL,NULL)',
        ])
          await assert.rejects(as(text), /permission denied/u);
        const other = randomUUID();
        await w.pool.query(
          "INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by) VALUES ($1,$2,$3,$4,'another-kind',1,$5)",
          [...w.ids, c.id, other, w.owner],
        );
        await w.pool.query(
          "INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext) VALUES ($1,$2,$3,$4,'key',1,$5,$6,$7)",
          [...w.ids, c.id, other, ...w.sealed(c.id, other)],
        );
        const read = async (id: string) =>
          (
            await as(
              'SELECT * FROM platform.connection_secret_read($1,$2,$3)',
              [c.id, id, 'key'],
            )
          ).rowCount;
        assert.deepEqual([await read(feed), await read(other)], [1, 0]);
        // One ticket, used once.
        const begin = async () =>
          (await as('SELECT platform.outside_begin($1) AS t', [feed]))
            .rows[0] as { t: { ticket: string } | null };
        const { t: ticket } = await begin();
        assert.equal((await begin()).t, null);
        const answer = () =>
          as('SELECT platform.outside_answer($1,$2)', [
            ticket!.ticket,
            JSON.stringify({
              kind: 'rows',
              account: 'R-1',
              currency: 'CAD',
              rows: [],
              more: false,
            }),
          ]);
        await answer();
        await assert.rejects(answer(), /outside\.ticketOver/u);
        await w.pass(feed);
        assert.equal((await c.stand()).length, 1);
        // Another company has none of it, nor has who may match only there.
        const d = await books(w, 'R-2');
        assert.deepEqual(await w.outside(d.id), []);
        const there = await w.person([RECONCILE], d.id);
        await assert.rejects(w.outside(c.id, there), /outside\.denied/u);
        assert.equal((await w.outside(c.id, matcher)).length, 1);
        // What a living connection brought is not taken back; after its end it is, by name.
        const [came] = await w.rows<{ row_id: string; statement: string }>(
          w.owner,
          c.id,
          'bank_source_statements',
        );
        assert.match(came!.statement, /^By the connection, /u);
        const back = () =>
          c.step('statement', {
            act: 'takeBack',
            importId: came!.row_id,
            reason: 'the wrong account',
          });
        assert.equal((await back()).said, 'bank.importOfConnection');
        await w.press(w.owner, 'SELECT platform.outside_end($1,$2)', [
          c.id,
          feed,
        ]);
        assert.equal((await back()).said, 'done');
        assert.deepEqual(await c.rows(), ['Mine: left']);
        assert.deepEqual(await w.lost(), []);
      },
    );

    await t.test(
      'a stop between the answer and its keeping: the same page again, each line once',
      async () => {
        const c = await books(w, 'K-1');
        c.service.put(move('k1', 2, 100, 'Once'));
        const feed = await c.connect();
        const [ticket] = (
          await w.as(
            randomUUID(),
            (client) =>
              client.query<{ t: { ticket: string } }>(
                'SELECT platform.outside_begin($1) AS t',
                [feed],
              ),
            w.rowsPool,
          )
        ).rows;
        assert.ok(ticket!.t.ticket);
        await w.pass(feed);
        assert.deepEqual(await c.stand(), []);
        await w.earlier(feed, '11 minutes');
        await w.pass(feed);
        assert.equal((await c.stand()).length, 1);
        await assert.rejects(
          w.as(
            randomUUID(),
            (client) =>
              client.query('SELECT platform.outside_answer($1,$2)', [
                ticket!.t.ticket,
                '{"kind":"notReached"}',
              ]),
            w.rowsPool,
          ),
          (error) => code(error) === 'outside.ticketOver',
        );
      },
    );

    await t.test(
      'the second source is no money: readings of a made-up meter',
      async () => {
        const c = await books(w, 'METER-1');
        c.service.currency = null;
        c.service.put(
          move('r-1', 3, 1_204, 'Hall'),
          move('r-2', 2, 1_209, 'Hall'),
        );
        const feed = await w.connect(c.id, {
          service: METER,
          source: ROWS,
          currency: null,
          accountThere: 'METER-1',
          fromDay: dayOf(10),
        });
        await w.pass();
        c.service.put(move('r-2', 2, 1_210, 'Hall'));
        c.service.takeBack('r-1');
        await w.pass(feed);
        assert.deepEqual(
          (await w.outside(c.id)).map(({ quantity, unit, state, stand }) => [
            quantity,
            unit,
            state,
            stand,
          ]),
          [
            ['1204', 'm3', 'gone', 'gone'],
            ['1210', 'm3', 'settled', 'kept'],
          ].sort(),
        );
        assert.deepEqual(await c.stand(), []);
        // A person who may match lines is told nothing of a source that is not the bank's.
        const matcher = await w.person([RECONCILE]);
        assert.deepEqual(await w.outside(c.id, matcher), []);
      },
    );
  });
});
