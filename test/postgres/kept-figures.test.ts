// postgres-suite: postgres-314 (estimate 200 s)
/**
 * JOB-RIGHT-1, round 1, on PostgreSQL: what was agreed at 10,000.00 is not
 * changed by an action of a task, by a step of another record or by the
 * assistant either. Work goes on: a task may go from Planned to Done. What the
 * owner names (Approve, Withdraw) may change it.
 *
 * Jobs, sections and tasks are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ERRANDS,
  FIGURES_RULE,
  FIGURES_SETUP,
  JOBS,
  LIBRARY,
  MATERIALS,
  SECTIONS,
  TASKS,
} from '../helpers/kept-figures-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { reads } from '../helpers/proof-make-price.js';
import { field, withProofWorld, type Json } from '../helpers/proof-world.js';

const CHANGES =
  'MODULE_RECORD_KEPT.*This would change a figure the Sections record takes from its lines, which lines count, or what the Jobs takes from it\\. While a Jobs is Agreed or Closed, a Sections record that is Included, Seen or Aside stays as it was agreed\\. Nothing was changed\\. ';
const WITHDRAW = new RegExp(
  `${CHANGES}Use “Withdraw” on the Sections record instead\\.`,
  'su',
);
const QUOTE_AGAIN = new RegExp(
  `${CHANGES}To change it, first use “Back to quote” on the Jobs\\.`,
  'su',
);
const NO_WAY_BACK = new RegExp(
  `${CHANGES}No action of the Jobs leads back from where it is now\\.`,
  'su',
);

test('an agreed figure is kept by its result', { timeout: 900_000 }, (t) =>
  withProofWorld('kept-figures', FIGURES_SETUP, async (w) => {
    const { fill, shown } = reads(w);
    const money = async (type: string, id: string, name: string) =>
      Number((await shown(type, id, name)) ?? 0).toFixed(2);
    const amount = (section: string) => money(SECTIONS, section, 'amount');
    const price = (job: string) => money(JOBS, job, 'price');
    let lines = 0;
    const line = (type: string, parent: string, values: Json) =>
      w.create(
        type,
        { line_number: String((lines += 1)), ...values },
        { parent },
      );
    const press = (type: string, id: string, action: string, args?: Json) =>
      refusal(w.move(type, id, action, args));
    /** Weld 6,000.00 and Paint 4,000.00, included and agreed. */
    const agreed = async (agree = true) => {
      const job = await w.create(JOBS, { name: 'Gate' });
      const shelf = await w.create(LIBRARY, { name: 'Shelf' });
      await line(`${LIBRARY}_lines`, shelf, { task: 'Primer', hours: '3' });
      const north = await w.create(
        SECTIONS,
        { name: 'North', rate: '100', times: '1' },
        { job, library: shelf },
      );
      const weld = await line(TASKS, north, { task: 'Weld', hours: '60' });
      const paint = await line(TASKS, north, { task: 'Paint', hours: '40' });
      const sweep = await line(TASKS, north, { task: 'Sweep', hours: '0' });
      const steel = await line(MATERIALS, north, { task: 'Steel', hours: '7' });
      await w.move(SECTIONS, north, 'include');
      if (agree) await w.move(JOBS, job, 'agree');
      assert.equal(await amount(north), '10000.00');
      assert.equal(await price(job), '10000.00');
      return { job, north, weld, paint, sweep, steel };
    };

    await t.test('without the rule a dropped task lowers it', async () => {
      const { job, weld, paint } = await agreed();
      await w.move(TASKS, paint, 'drop');
      assert.equal(await price(job), '6000.00');
      await w.move(TASKS, weld, 'drop');
      assert.equal(await price(job), '0.00');
    });
    await w.ship([FIGURES_RULE]);

    await t.test(
      'no action of a line changes it, and work goes on',
      async () => {
        const { job, north, weld, paint, sweep, steel } = await agreed();
        const still = async (what: string) => {
          assert.equal(await amount(north), '10000.00', what);
          assert.equal(await price(job), '10000.00', what);
          assert.equal(
            await money(SECTIONS, north, 'materials_needed'),
            '7.00',
            what,
          );
        };
        for (const [what, id, action, type, args] of [
          ['Drop on Paint', paint, 'drop', TASKS],
          ['Drop on Weld', weld, 'drop', TASKS],
          // Worth 0.00: the figure is the same, and one line fewer counts.
          ['Drop on Sweep', sweep, 'drop', TASKS],
          // A total that is only read, never stored.
          ['Skip on Steel', steel, 'skip', MATERIALS],
          [
            'a price written by the action',
            weld,
            'finish_with_an_extra',
            TASKS,
            { [field(`${TASKS}_extra`)]: '500' },
          ],
        ] as [string, string, string, string, Json?][])
          for (const again of ['', ', pressed again']) {
            assert.match(
              await press(type, id, action, args),
              WITHDRAW,
              what + again,
            );
            await still(what + again);
          }
        assert.equal(await w.state(TASKS, paint), 'planned');
        // The assistant's own press of the same action.
        assert.match(
          await refusal(
            w.world.invoke(
              `${TASKS}_action_drop`,
              (await w.onRecord(TASKS, paint)) as never,
              { channel: 'AGENT' },
            ),
          ),
          WITHDRAW,
        );
        await still('the assistant');
        assert.match(
          await refusal(fill(SECTIONS, north, 'library')),
          /MODULE_RECORD_KEPT/u,
        );
        await still('a fill');
        // Work: nothing the section or the job adds up is another one now.
        await w.move(TASKS, paint, 'finish');
        await w.move(TASKS, weld, 'finish');
        await w.move(TASKS, weld, 'not_finished');
        await w.move(TASKS, sweep, 'finish_with_an_extra', {
          [field(`${TASKS}_extra`)]: '0',
        });
        assert.equal(await w.state(TASKS, paint), 'done');
        await still('work');
      },
    );

    await t.test('nor does an action between two kept stages', async () => {
      const { job, north, weld } = await agreed();
      assert.match(await press(SECTIONS, north, 'set_aside'), WITHDRAW);
      const errand = (action: string) =>
        w
          .create(ERRANDS, { name: 'Errand' }, { section: north })
          .then((id) => w.move(ERRANDS, id, action));
      // The same as a step of another record: neither of the two moves.
      await assert.rejects(errand('give_up'), (error: { details?: Json }) => {
        assert.match(
          `MODULE_RECORD_KEPT ${String(error.details?.message)}`,
          WITHDRAW,
        );
        return true;
      });
      assert.equal(await w.state(SECTIONS, north), 'included');
      await errand('check');
      assert.equal(await w.state(SECTIONS, north), 'seen');
      assert.equal(await price(job), '10000.00');
      // Not one of the named actions is possible from here.
      assert.match(await press(TASKS, weld, 'drop'), QUOTE_AGAIN);
      await w.move(JOBS, job, 'close');
      assert.match(await press(TASKS, weld, 'drop'), NO_WAY_BACK);
      assert.match(
        await w.tried(`${SECTIONS}_archive`, await w.onRecord(SECTIONS, north)),
        /stays as it was agreed, with its lines\. Nothing was changed\. No action of the Jobs leads back from where it is now\./u,
      );
      assert.equal(await price(job), '10000.00');
    });

    await t.test('what the owner names may change it', async () => {
      const { job, north, paint } = await agreed();
      const gate = await w.create(SECTIONS, { name: 'Extra' }, { job });
      const task = await line(TASKS, gate, { task: 'Hinge', hours: '5' });
      assert.equal(await amount(gate), '0.00');
      // Approve writes the rate its lines read: 5 hours at 200.00.
      assert.equal(
        await press(SECTIONS, gate, 'approve', {
          [field(`${SECTIONS}_rate`)]: '200',
        }),
        'done',
      );
      assert.equal(await money(TASKS, task, 'amount'), '1000.00');
      assert.equal(await amount(gate), '1000.00');
      assert.equal(await price(job), '11000.00');
      assert.match(await press(TASKS, task, 'drop'), WITHDRAW);
      // Undo: withdrawn, changed, and a quote again changes the rest.
      await w.move(SECTIONS, gate, 'withdraw');
      assert.equal(await price(job), '10000.00');
      await w.move(TASKS, task, 'drop');
      assert.equal(await amount(gate), '0.00');
      await w.move(JOBS, job, 'back_to_quote');
      await w.move(TASKS, paint, 'drop');
      assert.equal(await amount(north), '6000.00');
      await w.move(TASKS, paint, 'take_up_again');
      assert.equal(await price(job), '10000.00');
    });

    await t.test('a drop and an agree at one moment', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { job, north, paint } = await agreed(false);
        const [drop, agree] = [
          await w.onRecord(TASKS, paint),
          await w.onRecord(JOBS, job),
        ];
        const [dropped, agreedNow] = await Promise.all([
          w.tried(`${TASKS}_action_drop`, drop),
          w.tried(`${JOBS}_action_agree`, agree),
        ]);
        assert.equal(
          await price(job),
          dropped === 'succeeded' ? '6000.00' : '10000.00',
        );
        assert.equal(agreedNow, 'succeeded');
        if (dropped !== 'succeeded')
          assert.match(dropped, /MODULE_RECORD_KEPT/u);
        // From now on it stands, whoever was first.
        assert.match(
          await press(MATERIALS, await steelOf(north), 'skip'),
          WITHDRAW,
        );
      }
    });
    async function steelOf(section: string) {
      const [steel] = await reads(w).lines(MATERIALS, section);
      return steel!.recordId;
    }
  }),
);
