// postgres-suite: postgres-864 (estimate 60 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { line } from '../helpers/bank-lines-world.js';
import { withOutsideRows } from '../helpers/outside-rows-world.js';
import type { Movement } from '../helpers/stand-in-rows-service.js';

// BANK-LINK-1, "done when": a stand-in sends 300 lines, changes two, takes one back and is
// away for a day; two servers ask at once; an ended connection stops at once and keeps its
// lines; a line that also came by file stands once. Invented names and figures.

const dayOf = (back: number) =>
  new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
  });

test('lines that come by a connection', { timeout: 600_000 }, async (t) => {
  await withOutsideRows('outside-rows', async (w) => {
    let accounts = 0;
    const fresh = async (from = dayOf(40)) => {
      const { id, account } = await w.company({ '1000': 'cash' });
      const there = `ACC-${String((accounts += 1)).padStart(6, '0')}`;
      const service = w.services.open(there);
      const connect = () =>
        w.connect(id, {
          accountId: account['1000']!,
          accountThere: there,
          fromDay: from,
        });
      return { id, at: account['1000']!, there, service, connect };
    };
    const standing = (id: string) => w.standing(w.owner, id);
    const cents = (all: readonly string[]) =>
      all.reduce(
        (sum, one) => sum + Math.round(Number(one.split(' ')[1]) * 100),
        0,
      );

    await t.test(
      '300 lines, two changed, one taken back, a day without the service: right to the cent',
      async () => {
        const c = await fresh();
        const all = Array.from({ length: 300 }, (_, n): Movement => ({
          number: `n-${String(n)}`,
          day: dayOf(35 - Math.floor(n / 10)),
          value: n % 3 === 0 ? 12_500 + n : -(700 + n),
          words: `Movement ${String(n)}`,
        }));
        c.service.opening = 100_000;
        c.service.pageSize = 130;
        c.service.put(...all);
        const feed = await c.connect();
        await w.pass();
        assert.equal((await standing(c.id)).length, 300);
        assert.equal(w.services.state.asked.length, 3);

        c.service.put(
          { ...all[295]!, value: -99_999 },
          { ...all[296]!, words: 'Movement 296, now with its shop' },
        );
        c.service.takeBack('n-297');
        w.services.state.up = false;
        await w.pass(feed);
        assert.equal((await standing(c.id)).length, 300);
        await w.earlier(feed, '1 day');
        await w.pass(feed);
        assert.deepEqual(
          [(await w.feed(c.id, feed)).stands, (await w.feed(c.id, feed)).why],
          ['broken', 'notReached'],
        );
        w.services.state.up = true;
        await w.pass(feed);
        const stand = await standing(c.id);
        assert.equal(stand.length, 299);
        assert.equal(
          cents(stand),
          c.service.settled().reduce((sum, { value }) => sum + value, 0),
        );
        const told = await w.feed(c.id, feed);
        assert.deepEqual(
          [told.stands, told.missing, told.lacks, told.waits],
          ['works', '0', '0.00', '0'],
        );
        assert.deepEqual(await w.lost(), []);
        assert.deepEqual(w.logs, []);
      },
    );

    await t.test('two servers at once bring each line once', async () => {
      const c = await fresh();
      c.service.put(
        ...Array.from({ length: 60 }, (_, n): Movement => ({
          number: `t-${String(n)}`,
          day: dayOf(3),
          value: -450,
          words: 'Coffee',
        })),
      );
      await c.connect();
      const asked = w.services.state.asked.length;
      await Promise.all(Array.from({ length: 4 }, () => w.pass()));
      assert.equal((await standing(c.id)).length, 60);
      assert.equal(w.services.state.asked.length, asked + 1);
    });

    await t.test(
      'an ended connection stops at once, also an answer on its way, and keeps its lines',
      async () => {
        const c = await fresh();
        c.service.put({
          number: 'e-1',
          day: dayOf(5),
          value: 5_000,
          words: 'Rent in',
        });
        const feed = await c.connect();
        await w.pass();
        c.service.put({
          number: 'e-2',
          day: dayOf(1),
          value: 7_000,
          words: 'Too late',
        });
        w.services.state.before = async () => {
          w.services.state.before = null;
          await w.press(w.owner, 'SELECT platform.outside_end($1,$2)', [
            c.id,
            feed,
          ]);
        };
        await w.pass(feed);
        assert.deepEqual(await standing(c.id), [`${dayOf(5)} 50.00 Rent in`]);
        const asked = w.services.state.asked.length;
        await w.pass(feed);
        assert.equal(w.services.state.asked.length, asked);
        const told = await w.feed(c.id, feed);
        assert.deepEqual([told.stands, told.key_left], ['ended', 'yes']);
      },
    );

    await t.test(
      'a line that also came by file stands once, before and after; what nobody can tell waits',
      async () => {
        const c = await fresh();
        const file = (lines: Parameters<typeof w.came>[0], more = {}) =>
          w.bringIn(
            w.owner,
            c.id,
            w.came(lines, { bankAccountId: c.at, ...more }),
          );
        await file([
          line(dayOf(9), -1_200, 'Fuel'),
          line(dayOf(8), -4_500, 'POS 881'),
          line(dayOf(7), -600, 'Lunch'),
        ]);
        c.service.put(
          { number: 'f-1', day: dayOf(9), value: -1_200, words: 'FUEL' },
          { number: 'f-2', day: dayOf(8), value: -4_500, words: 'Paint shop' },
          { number: 'f-3', day: dayOf(7), value: -600, words: 'Lunch' },
          { number: 'f-4', day: dayOf(7), value: -600, words: 'Lunch' },
        );
        const feed = await c.connect();
        await w.pass();
        // The second lunch is new; the paint may be the POS line, and stands once.
        assert.equal((await standing(c.id)).length, 4);
        const waits = (await w.outside(c.id)).filter(
          ({ stand }) => stand === 'waits',
        );
        assert.deepEqual(
          waits.map(({ words, why, here_amount }) => [words, why, here_amount]),
          [['Paint shop', 'alike', '-45.00']],
        );
        // A file that shows the same days afterwards brings nothing.
        const after = await file([
          line(dayOf(9), -1_200, 'Fuel'),
          line(dayOf(8), -4_500, 'POS 881'),
          line(dayOf(7), -600, 'Lunch'),
          line(dayOf(7), -600, 'Lunch'),
        ]);
        assert.equal(after.said, 'bank.nothingNew');
        await w.pass(feed);
        assert.equal((await standing(c.id)).length, 4);
        // An equal payment that the service shows later is one more.
        c.service.put({
          number: 'f-5',
          day: dayOf(7),
          value: -600,
          words: 'Lunch',
        });
        await w.pass(feed);
        assert.equal((await standing(c.id)).length, 5);
        // So is one that was seen as pending before an equal one settled.
        const hold = {
          number: 'f-6',
          day: dayOf(6),
          value: -950,
          words: 'Card shop',
        };
        c.service.put({ ...hold, state: 'pending' });
        await w.pass(feed);
        c.service.put({ ...hold, number: 'f-7' });
        await w.pass(feed);
        assert.equal((await standing(c.id)).length, 6);
        c.service.put(hold);
        await w.pass(feed);
        assert.equal((await standing(c.id)).length, 7);
        assert.deepEqual(await w.lost(), []);
      },
    );
  });
});
