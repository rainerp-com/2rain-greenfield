// postgres-suite: postgres-678 (estimate 420 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, two people at one job: "Complete" against
 * "Complete", against each bill button, Issue and the undo, on connections of
 * their own, in both orders. Whoever comes second reads a sentence; PostgreSQL
 * ends nobody, and everything is billed once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BILL, JOB } from '../helpers/proof-jobs.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { billing, COSTS } from '../helpers/stage-bills-shop.js';
import { SHOP } from '../helpers/stage-bills-steps.js';

const ROUNDS = 10;
test('two people bill one job', { timeout: 1_200_000 }, (t) =>
  withRepairWorld('stage-bills-people', SHOP, async (world) => {
    const w = await workshop(world);
    const b = billing(w);
    /** What went wrong, in every cause: a lock PostgreSQL gave up is never one. */
    const outcome = async (run: Promise<unknown>) => {
      try {
        await run;
        return 'done';
      } catch (error) {
        const said: string[] = [];
        for (let one = error; one; one = (one as Error).cause)
          said.push(
            `${String((one as { code?: string }).code)} ${String(one)}`,
          );
        assert.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
        return said.join('\n');
      }
    };
    const total = async () =>
      (await b.bills())
        .filter(({ state }) => state !== 'void')
        .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
        .reduce((sum, one) => sum + one, 0)
        .toFixed(2);
    const stage = async (id: string) => {
      const reviewed = await b.review(JOB, id, 'complete');
      return () => b.confirm(JOB, 'complete', reviewed);
    };
    /** Both at once, the first a moment ahead, then the other way round. */
    const both = async (
      name: string,
      agreed: boolean,
      other: (id: string) => Promise<() => Promise<unknown>>,
      wanted: string,
    ) => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const id = await b.pump(`${name} ${String(round)}`);
        await b.cost(id, 'Travel', '32');
        if (agreed) await b.cost(id, 'All', '150', 'agreed_total');
        const runs = [await stage(id), await other(id)];
        if (round % 2) runs.reverse();
        const first = outcome(runs[0]!());
        await new Promise((resolve) => setTimeout(resolve, round * 8));
        const results = await Promise.all([first, outcome(runs[1]!())]);
        assert.ok(results.includes('done'), results.join('\n---\n'));
        // Whoever was refused presses again, and nothing is billed twice.
        const { values } = await w.world.read(JOB, id);
        if (JSON.stringify(values).includes(`state.${JOB}_open`))
          await b.complete(id);
        assert.equal(await total(), wanted, `${name}, round ${String(round)}`);
      }
    };
    const button = (operation: string) => async (id: string) => () =>
      w.button(id, operation);

    await t.test('the same action twice', () =>
      both('Twice', false, stage, '214.00'),
    );
    await t.test('and “Bill costs”', () =>
      both('Costs', false, button(COSTS), '214.00'),
    );
    await t.test('and “Bill time”', () =>
      both('Time', false, button(w.TIME), '214.00'),
    );
    await t.test('and “Bill what was taken”', () =>
      both('Taken', false, button(w.TAKEN), '214.00'),
    );
    await t.test('with an agreed total: 150.00, whoever is first', async () => {
      await both('Total', true, stage, '150.00');
      await both('Total time', true, button(w.TIME), '150.00');
      await both('Total costs', true, button(COSTS), '150.00');
    });
    await t.test('Issue of a draft of the work it covers', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const id = await b.pump(`Issue ${String(round)}`);
        const { draft } = await w.bill(id);
        await b.cost(id, 'All', '150', 'agreed_total');
        const run = await stage(id);
        const results = await Promise.all([
          outcome(run()),
          outcome(w.issue(BILL, draft!)),
        ]);
        assert.ok(results.includes('done'), results.join('\n---\n'));
        // Never both: the 182.00 is not issued beside an agreed total.
        assert.equal(
          (await b.bills()).filter(({ state }) => state === 'issued').length,
          0,
        );
        const { values } = await w.world.read(JOB, id);
        if (JSON.stringify(values).includes(`state.${JOB}_open`))
          await b.complete(id);
        assert.equal(await total(), '150.00');
      }
    });
    await t.test('the undo and a bill button', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const id = await b.pump(`Undo ${String(round)}`);
        await b.cost(id, 'Travel', '32');
        await b.complete(id);
        const reviewed = await b.review(JOB, id, 'undo_complete');
        assert.ok(reviewed.grant, b.words(reviewed));
        const runs = [
          () => b.confirm(JOB, 'undo_complete', reviewed),
          () => w.button(id, COSTS),
        ];
        if (round % 2) runs.reverse();
        await Promise.all(runs.map((run) => outcome(run())));
        const { values } = await w.world.read(JOB, id);
        if (JSON.stringify(values).includes(`state.${JOB}_open`))
          await b.complete(id);
        assert.equal(await total(), '214.00');
      }
    });
  }),
);
