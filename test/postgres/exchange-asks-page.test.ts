// postgres-suite: postgres-597 (estimate 220 s)
/**
 * EXCHANGE-ASKS-1, the pages: what a person reads before the yes of a Hand
 * over that nobody signed for and of an exchange, and one yes for all of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { HIRE } from '../helpers/exchange-asks-steps.js';
import { TASK, withAsks } from '../helpers/exchange-asks-world.js';
import { preparedId } from '../helpers/hire-correct-world.js';
import { N } from '../helpers/proof-names.js';
import { words } from '../helpers/proof-world.js';

const input = (name: string) => `${N}input.${HIRE}_pump_exchange_${name}`;

test(
  'the pages of an exchange that asks',
  { timeout: 1_200_000 },
  async (t) => {
    await withAsks('exchange-asks-page', async (w, a) => {
      const { s1, s2, big } = a.pumps;
      const hire = await a.agreed(s1);
      const page = a.page(hire.id);
      await t.test(
        'Hand over says that nobody signed, once, and refuses nothing',
        async () => {
          await page.post('pump_start');
          const review = await page.post('pump_start', {
            taskStage: 'prepare',
          });
          const said = [...review.matchAll(/data-task-unsigned>([^<]*)</gu)];
          assert.deepEqual(
            said.map((one) => one[1]),
            ['“Customer signature” is not signed. You can still confirm.'],
            words(review),
          );
          const done = await page.post('pump_start', {
            taskStage: 'confirm',
            preparedId: preparedId(review),
          });
          assert.match(done, /data-task-result/u, words(done));
          assert.equal(await a.pieces(), '2/1');
        },
      );
      const asked = async (other: string, reason: string) => {
        const task = a.page(hire.id);
        await w.clock(Date.now());
        await task.post(TASK);
        const review = await task.post(TASK, {
          taskStage: 'prepare',
          [input('other')]: other,
          [input('reason')]: reason,
        });
        return { task, review };
      };
      await t.test(
        'a Large, and an empty reason, are refused before the yes, by name',
        async () => {
          const { review } = await asked(big, 'Broken');
          assert.match(
            review,
            /data-task-review-refusal><p>L-1 is “Large” and S-1 is “Small”\. Only one with the same Size can take its place/u,
            words(review),
          );
          const empty = await asked(s2, '');
          assert.doesNotMatch(empty.review, /name="preparedId"/u);
          assert.match(empty.review, /Reason/u);
          assert.equal(await a.pieces(), '2/1');
        },
      );
      const yes = async (other: string, reason: string) => {
        const { task, review } = await asked(other, reason);
        assert.match(review, /name="preparedId"/u, words(review));
        const done = await task.post(TASK, {
          taskStage: 'confirm',
          preparedId: preparedId(review),
        });
        assert.match(done, /data-task-result/u, words(done));
        return { review: words(review), done: words(done) };
      };
      await t.test(
        'read before the yes: the Swap, both trips and the stock; afterwards the reason stands on the page',
        async () => {
          const { review, done } = await yes(s2, 'The seal leaks');
          assert.match(review, /written down as one Swap record/u);
          assert.match(review, /This also changes records that follow/u);
          assert.match(review, /Trip \(Out\) for .* is planned/u);
          assert.match(review, /Trip \(Back\) for .* is planned/u);
          assert.match(review, /Comes back to stock: 1 EA/u);
          assert.match(done, /Trip \(Out\)/u);
          const [swap] = await a.swaps(hire.id);
          assert.equal(swap!.trips.length, 2);
          assert.match(
            words(await a.page(hire.id).actions()),
            /S-2 took the place of S-1\. Reason: The seal leaks/u,
          );
        },
      );
      await t.test(
        'the undo is read first too: which Swap is called off, how, and the way out',
        async () => {
          const [check] = await a.checks(hire.id);
          await w.move('custom_checks', check!.recordId, 'in_order');
          const { review } = await yes(s1, 'The wrong one');
          assert.match(
            review,
            /puts back what the last exchange changed, so its Swap “[^”]+” is called off \(Take back\) and no new one is written\. If that exchange was carried out, finish the Swap/u,
          );
          assert.match(review, /Trip \(Back\) .* is called off/u);
          const all = await a.swaps(hire.id);
          assert.deepEqual(
            all.map(({ state }) => state),
            ['taken_back'],
          );
        },
      );
    });
  },
);
