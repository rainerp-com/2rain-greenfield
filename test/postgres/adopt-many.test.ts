// postgres-suite: postgres-269 (estimate 80 s)
/**
 * ADOPT-1, slice 2, on PostgreSQL: a thousand older papers under one yes, with one
 * among them that goes bad behind it. A press ends when its time is over, and the
 * page goes on; whatever is in is whole, and papers and account agree at every stop.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  jumping,
  NO_TAX,
  withOlderPapersAct,
} from '../helpers/older-papers-act.js';
import { INVOICE, PAYMENT } from '../helpers/older-papers-world.js';

test(
  'a thousand older papers, stopped and gone on',
  { timeout: 600_000 },
  async (t) => {
    await withOlderPapersAct('adopt-many', async (w) => {
      const party = await w.supplier('Party A');
      const at = await w.company('MANY');
      const invoice = [
        INVOICE,
        await w.paper(at, INVOICE, party, '100'),
      ] as const;
      const payment = [
        PAYMENT,
        await w.paper(at, PAYMENT, party, '40'),
      ] as const;
      await w.use(payment, [invoice[1], '40']);
      const lone = [INVOICE, await w.paper(at, INVOICE, party, '10')] as const;
      await w.copies([invoice, payment], 249);
      const lones = await w.copies([lone], 499);
      await w.begin(at);
      const all = 250 * 60 + 500 * 10;

      await t.test('one yes, many presses, one that went bad', async () => {
        const review = await w.look(at);
        assert.equal(
          review.kind,
          'review',
          JSON.stringify(review).slice(0, 600),
        );
        assert.match(
          review.lines.join('\n'),
          /Coming into the books: 1000 papers, of which these are the first 200/u,
        );
        const key = randomUUID();
        // A clock that jumps ends every press after one piece.
        let now = jumping();
        const press = (carry: Readonly<Record<string, string>> | null) =>
          w.as('manager', async (view) => {
            const seen = await w
              .engineFor(w.everything, now)
              .read(view, w.thing(at), NO_TAX, {
                filled: true,
                search: {},
                requestKey: key,
              });
            assert.ok(
              seen.kind === 'review',
              JSON.stringify(seen).slice(0, 400),
            );
            const done = await seen.run({
              requestKey: key,
              proof: null,
              carry,
              stillAgreed: () => true,
            });
            assert.ok(done.kind === 'done', JSON.stringify(done));
            return done;
          });
        const first = await press(null);
        assert.ok(first.carry, 'the first press did not stop');
        assert.equal(await w.entriesOf(at), 0, 'the yes booked something');
        // Behind the yes one paper changes: it stays out, alone.
        const bad = lones[7]![0]!;
        const table = w.table(`northstar.app:entity.${INVOICE}`);
        await w.pool.query(
          `UPDATE ${table.name} SET revision=revision+1 WHERE record_id=$1`,
          [bad[1]],
        );
        // Each press looks at the clock three times: at its start and before each
        // piece. One minute after the second look it ends.
        let looks = 0;
        now = () =>
          (looks += 1) % 3 === 0
            ? looks * 60_000
            : (looks - (looks % 3)) * 60_000;
        const second = await press(first.carry);
        assert.ok(second.carry, 'the second press did not stop');
        const [papers, entries] = [await w.tie(at), await w.entriesOf(at)];
        assert.ok(
          entries > 0 && entries <= 50,
          `${String(entries)} in one press`,
        );
        assert.equal(papers.papers, papers.account, 'they part at a stop');

        // The rest through the button itself, which goes on by itself.
        let done = await w.say(at, review, {
          key,
          carry: JSON.stringify(second.carry),
        });
        const left: string[] = [];
        for (;;) {
          assert.ok(done.kind === 'done', JSON.stringify(done).slice(0, 600));
          left.push(...(done.left ?? []));
          if (!done.goesOn) break;
          done = await w.say(at, done, { key, carry: done.goesOn });
        }
        assert.equal(left.length, 1, left.join('\n'));
        assert.match(left[0]!, /it changed since you read the list/u);
        assert.match(
          done.says.join(' '),
          /999 papers of 1000 are in the books/u,
        );
        await w.stands(at, (all - 10) * 100, 'a thousand papers less one');
        assert.equal(await w.entriesOf(at), 999);

        const { done: rest } = await w.bringAll(at);
        assert.ok(rest.kind === 'done');
        await w.stands(at, all * 100, 'the last one too');
      });

      await t.test(
        'somebody else booking waits for one piece at most',
        async () => {
          const other = await w.company('PIECE');
          const one = [
            INVOICE,
            await w.paper(other, INVOICE, party, '10'),
          ] as const;
          const more = await w.copies([one], 49);
          await w.begin(other);
          const yes = await w.agree(other, [[one], ...more]);
          const began = performance.now();
          await w.enter(
            other,
            yes,
            Array.from({ length: 50 }, (_, n) => n + 1),
          );
          const took = performance.now() - began;
          t.diagnostic(
            `50 papers in one press: ${String(Math.round(took))} ms`,
          );
          await w.stands(other, 50_000, 'fifty groups in one press');
          // Two hundred and fifty at once is the most the database takes.
          await assert.rejects(
            w.enter(
              other,
              yes,
              Array.from({ length: 51 }, (_, n) => n + 1),
            ),
            /ledger\.invalidOperation/u,
          );
        },
      );
    });
  },
);
