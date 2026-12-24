// postgres-suite: postgres-334 (estimate 200 s)
/**
 * JOB-RIGHT-1, round 1, on PostgreSQL: what was agreed at 10,000.00 is not
 * changed by an action of a task, by a step of another record or by the
 * assistant either, nor by the same id in another company. Work goes on: a task may go from Planned to Done. What the
 * owner names (Approve, Withdraw) may change it.
 *
 * Jobs, sections and tasks are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';

import {
  ERRANDS,
  FIGURES_RULE,
  FIGURES_SETUP,
  JOBS,
  LIBRARY,
  MATERIALS,
  OUTSIDE,
  SECTIONS,
  TASKS,
} from '../helpers/kept-figures-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { reads } from '../helpers/proof-make-price.js';
import {
  field,
  N,
  relation,
  withProofWorld,
  type Json,
} from '../helpers/proof-world.js';

const changes = (figures: string, then: string) =>
  new RegExp(
    `MODULE_RECORD_KEPT.*This would change ${figures}\\. While a Jobs is Agreed or Closed, a Sections record that is Included, Seen or Aside stays as it was agreed\\. Nothing was changed\\. ${then}`,
    'su',
  );
const PRICE = '“Price” and “Tasks to do and done”';
const WITHDRAW = 'Use “Withdraw” on the Sections record instead\\.';
const QUOTE_AGAIN = 'To change it, first use “Back to quote” on the Jobs\\.';
const NO_WAY_BACK = 'No action of the Jobs leads back from where it is now\\.';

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
      const crane = await line(OUTSIDE, north, { task: 'Crane', cost: '900' });
      await w.move(SECTIONS, north, 'include');
      if (agree) await w.move(JOBS, job, 'agree');
      assert.equal(await amount(north), '10000.00');
      assert.equal(await price(job), '10000.00');
      return { job, north, weld, paint, sweep, steel, crane };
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
        const { job, north, weld, paint, sweep, steel, crane } = await agreed();
        const still = async (what: string) => {
          assert.equal(await amount(north), '10000.00', what);
          assert.equal(await price(job), '10000.00', what);
          assert.equal(
            await money(SECTIONS, north, 'outside_cost'),
            '900.00',
            what,
          );
        };
        for (const [what, figures, id, action, type, args] of [
          ['Drop on Paint', PRICE, paint, 'drop', TASKS],
          ['Drop on Weld', PRICE, weld, 'drop', TASKS],
          // Worth 0.00: the figure is the same, and one line fewer counts.
          ['Drop on Sweep', '“Tasks to do and done”', sweep, 'drop', TASKS],
          // Money of the section that the job does not take.
          ['Skip on Crane', '“Outside cost”', crane, 'skip', OUTSIDE],
          [
            'a price written by the action',
            PRICE,
            weld,
            'finish_with_an_extra',
            TASKS,
            { [field(`${TASKS}_extra`)]: '500' },
          ],
        ] as [string, string, string, string, string, Json?][])
          for (const again of ['', ', pressed again']) {
            assert.match(
              await press(type, id, action, args),
              changes(figures, WITHDRAW),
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
          changes(PRICE, WITHDRAW),
        );
        await still('the assistant');
        assert.match(
          await refusal(fill(SECTIONS, north, 'library')),
          /MODULE_RECORD_KEPT/u,
        );
        await still('a fill');
        // Work goes on: the hours done rise from 0 to 40, and nobody agreed on
        // them; nor on a quantity that is not needed after all.
        assert.equal(await money(SECTIONS, north, 'hours_done'), '0.00');
        await w.move(TASKS, paint, 'finish');
        assert.equal(await money(SECTIONS, north, 'hours_done'), '40.00');
        await still('a finished task');
        await w.move(MATERIALS, steel, 'skip');
        assert.equal(await money(SECTIONS, north, 'materials_needed'), '0.00');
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
      assert.match(
        await press(SECTIONS, north, 'set_aside'),
        changes('“Price”', WITHDRAW),
      );
      const errand = (action: string) =>
        w
          .create(ERRANDS, { name: 'Errand' }, { section: north })
          .then((id) => w.move(ERRANDS, id, action));
      // The same as a step of another record: neither of the two moves.
      await assert.rejects(errand('give_up'), (error: { details?: Json }) => {
        assert.match(
          `MODULE_RECORD_KEPT ${String(error.details?.message)}`,
          changes('“Price”', WITHDRAW),
        );
        return true;
      });
      assert.equal(await w.state(SECTIONS, north), 'included');
      await errand('check');
      assert.equal(await w.state(SECTIONS, north), 'seen');
      assert.equal(await price(job), '10000.00');
      // Not one of the named actions is possible from here.
      assert.match(
        await press(TASKS, weld, 'drop'),
        changes(PRICE, QUOTE_AGAIN),
      );
      await w.move(JOBS, job, 'close');
      assert.match(
        await press(TASKS, weld, 'drop'),
        changes(PRICE, NO_WAY_BACK),
      );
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
      assert.match(await press(TASKS, task, 'drop'), changes(PRICE, WITHDRAW));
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
        const { job, paint, crane } = await agreed(false);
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
          await press(OUTSIDE, crane, 'skip'),
          changes('“Outside cost”', WITHDRAW),
        );
      }
    });

    await t.test('one id in two companies', async () => {
      /** An archive or an action of a record as it was when it was made. */
      const now = (operation: string, recordId: string) =>
        w
          .tried(operation, { recordId, expectedRevision: 1 })
          .then((said) => (said === 'succeeded' ? 'done' : said));
      const table = async (id: string) => {
        const { rows } = await w.pool.query<{ name: string }>(
          `SELECT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
        );
        for (const { name } of rows)
          if (
            (
              await w.pool.query(
                `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
                [id],
              )
            ).rowCount
          )
            return name;
        throw new Error('no table holds this record');
      };
      // The key begins with the company: one that sorts before, one after.
      for (const other of [
        '00000000-0000-4000-8000-0000000000b1',
        'ffffffff-ffff-4fff-bfff-ffffffffffb2',
      ]) {
        await w.press('legal_entity_create', {
          recordId: other,
          values: {
            [field('legal_entity_code')]: `KF-${other.slice(-2)}`,
            [field('legal_entity_name')]: `Company ${other.slice(-2)}`,
            [field('legal_entity_is_default')]: false,
            [field('legal_entity_status')]:
              `${N}option.legal_entity_status_active`,
          },
        });
        const { job, north, weld, paint } = await agreed();
        const there = async (
          type: string,
          recordId: string,
          values: Json,
          links: Record<string, string> = {},
        ) => {
          await w.press(`${type}_create`, {
            recordId,
            legalEntityId: other,
            values: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [
                field(`${type}_${k}`),
                v,
              ]),
            ),
            relations: Object.fromEntries(
              Object.entries(links).map(([k, v]) => [
                relation(`${type}_${k}`),
                v,
              ]),
            ),
          });
          return recordId;
        };
        // There a job that is a quote and a new section have the same ids.
        await there(JOBS, job, { name: 'Gate' });
        await there(SECTIONS, north, { name: 'North', rate: '1' }, { job });
        const theirs = await there(
          TASKS,
          randomUUID(),
          { line_number: '1', task: 'Weld', hours: '5' },
          { parent: north },
        );
        const [jobs, sections] = [await table(job), await table(north)];
        const row = async () =>
          (
            await w.pool.query<{ row: string }>(
              `SELECT to_jsonb(r)::text AS row FROM north_star_module."${sections}" r
                WHERE record_id = $1 AND legal_entity_id = $2`,
              [north, other],
            )
          ).rows[0]!.row;
        const before = await row();
        const holder = await w.pool.connect();
        try {
          // Somebody holds the other company's two rows: nobody waits here.
          await holder.query('BEGIN');
          for (const [name, id] of [
            [jobs, job],
            [sections, north],
          ])
            await holder.query(
              `SELECT 1 FROM north_star_module."${name!}"
                WHERE record_id = $1 AND legal_entity_id = $2 FOR UPDATE`,
              [id, other],
            );
          for (const [operation, id, says] of [
            [`${TASKS}_action_drop`, weld, changes(PRICE, WITHDRAW)],
            [`${TASKS}_action_drop`, paint, changes(PRICE, WITHDRAW)],
            [`${TASKS}_archive`, paint, /MODULE_RECORD_KEPT.*with its lines/su],
          ] as const)
            assert.match(
              await Promise.race([
                now(operation, id),
                setTimeout(20_000, 'it waited for the other company', {
                  ref: false,
                }),
              ]),
              says,
            );
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
        }
        assert.equal(await row(), before);
        // The program takes no archive of an id that two companies hold.
        assert.notEqual(await now(`${SECTIONS}_archive`, north), 'done');
        assert.equal(await price(job), '10000.00');
        // There nothing was agreed, and its own work is free.
        assert.equal(await now(`${TASKS}_action_drop`, theirs), 'done');
        assert.equal(await price(job), '10000.00');
      }
    });
  }),
);
