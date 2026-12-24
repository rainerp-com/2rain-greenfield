// postgres-suite: postgres-314 (estimate 200 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: Jobs priced by their Sections, set up by the
 * drafts of Customize, saved, approved and made live. What was agreed stays at
 * 10,000.00 through every path, two people at once and the same press twice;
 * a kind of work ends without its old lines; and both are as they were in the
 * release before and after a rollback.
 *
 * Jobs and sections are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  JOBS,
  KINDS,
  KEPT_RULES,
  KEPT_SETUP,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { field, N, withProofWorld, type Json } from '../helpers/proof-world.js';

const LINES = `${SECTIONS}_lines`;
const KEEPS =
  /MODULE_RECORD_KEPT.*While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./su;
const JOINS =
  /MODULE_RECORD_KEPT.*While a Jobs is Agreed or Closed, no Sections record joins it or leaves it\. Nothing was changed\./su;

test('what was agreed stays', { timeout: 900_000 }, (t) =>
  withProofWorld('kept-records', KEPT_SETUP, async (w) => {
    const price = async (job: string) => {
      const { values } = await w.world.read(JOBS, job);
      const key = Object.keys(values).find((one) => one.endsWith('_price'))!;
      return Number(values[key] ?? 0).toFixed(2);
    };
    const job = (name = 'Gate') => w.create(JOBS, { name });
    const section = (values: Json, links: Record<string, string> = {}) =>
      w.create(SECTIONS, { name: 'Section', ...values }, links);
    const line = (parent: string, task: string, kind?: string) =>
      w.create(
        LINES,
        { line_number: String(1 + Math.floor(Math.random() * 9e5)), task },
        { parent, ...(kind && { kind }) },
      );
    const archive = async (type: string, id: string) =>
      w.tried(`${type}_archive`, await w.onRecord(type, id));
    const restore = (type: string, id: string, revision: number) =>
      w.tried(`${type}_restore`, { recordId: id, expectedRevision: revision });
    /** The table that holds a record; its name is a digest. */
    const tableOf = async (id: string) => {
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
    const agreed = async (lined = true) => {
      const id = await job();
      const north = await section({ amount: '10000' }, { job: id });
      const task = lined ? await line(north, 'Weld') : '';
      await w.move(SECTIONS, north, 'include');
      await w.move(JOBS, id, 'agree');
      assert.equal(await price(id), '10000.00');
      return { id, north, task };
    };

    await t.test(
      'before the owner adds the rule the program does what it did',
      async () => {
        const { id, north } = await agreed(false);
        assert.equal(await archive(SECTIONS, north), 'succeeded');
        assert.equal(await price(id), '0.00');
      },
    );
    // Two changes, each live by itself, so that the last can be rolled back.
    for (const rule of KEPT_RULES) await w.ship([rule]);

    await t.test('10,000.00 stays through every path', async () => {
      const { id, north, task } = await agreed();
      // Taken off, then included again while it is still a quote.
      const early = await w.create(JOBS, { name: 'Early' });
      const gone = await section({ amount: '400' }, { job: early });
      await w.move(SECTIONS, gone, 'include');
      const goneAt = await w.revision(SECTIONS, gone);
      assert.equal(await archive(SECTIONS, gone), 'succeeded');
      await w.move(JOBS, early, 'agree');
      const waiting = await job('Waiting');
      const later = await section({ amount: '50' }, { job: waiting });
      await w.move(JOBS, waiting, 'agree');
      const taskAt = await w.revision(LINES, task);
      const paths: [string, () => Promise<string>, RegExp][] = [
        ['archive', () => archive(SECTIONS, north), KEEPS],
        [
          'edit',
          () => refusal(w.edit(SECTIONS, north, { amount: '9000' })),
          KEEPS,
        ],
        [
          'its own way out',
          () => refusal(w.move(SECTIONS, north, 'leave_out')),
          KEEPS,
        ],
        ['a new line', () => refusal(line(north, 'Paint')), KEEPS],
        [
          'a line edited',
          () => refusal(w.edit(LINES, task, { task: 'Cut' })),
          KEEPS,
        ],
        ['a line taken off', () => archive(LINES, task), KEEPS],
        [
          'a removed one brought back',
          () => restore(SECTIONS, gone, goneAt + 1),
          KEEPS,
        ],
        [
          'a new section',
          () => refusal(section({ amount: '1' }, { job: id })),
          JOINS,
        ],
        [
          'one included in it',
          () => refusal(w.move(SECTIONS, later, 'include')),
          JOINS,
        ],
      ];
      for (const [what, run, says] of paths) {
        assert.match(await run(), says, what);
        // Pressed again: the same answer, and still nothing.
        assert.match(await run(), says, `${what}, again`);
      }
      assert.equal(await price(id), '10000.00');
      assert.equal(await price(early), '0.00');
      assert.equal(await price(waiting), '0.00');
      assert.equal(await w.revision(LINES, task), taskAt);
      // A section that is not agreed itself is still worked on.
      await w.edit(SECTIONS, later, { amount: '60' });
      // Undo: a quote again, and everything can be changed.
      await w.move(JOBS, id, 'back_to_quote');
      assert.equal(await archive(LINES, task), 'succeeded');
      assert.equal(await restore(LINES, task, taskAt + 1), 'succeeded');
      await w.edit(SECTIONS, north, { amount: '9000' });
      assert.equal(await price(id), '9000.00');
    });

    await t.test('two people at once, and one press twice', async () => {
      const id = await job();
      const north = await section({ amount: '10000' }, { job: id });
      await w.move(SECTIONS, north, 'include');
      const table = await tableOf(id);
      const task = await line(north, 'Weld');
      const other = await w.pool.connect();
      try {
        // Somebody is agreeing the job and has not finished.
        await other.query('BEGIN');
        await other.query(
          `SELECT 1 FROM north_star_module."${table}" WHERE record_id = $1 FOR UPDATE`,
          [id],
        );
        assert.match(
          await archive(LINES, task),
          /Somebody is working on this Jobs at the moment\. Nothing was changed\. Try again\./u,
        );
      } finally {
        await other.query('ROLLBACK');
        other.release();
      }
      assert.equal(await archive(LINES, task), 'succeeded');
      assert.equal(await price(id), '10000.00');
      // Really at once: whoever is first, an agreed 10,000.00 never shrinks.
      for (let round = 0; round < 6; round += 1) {
        const one = await job(`Round ${String(round)}`);
        const part = await section({ amount: '10000' }, { job: one });
        await w.move(SECTIONS, part, 'include');
        const [agree, off] = [
          await w.onRecord(JOBS, one),
          await w.onRecord(SECTIONS, part),
        ];
        const [took] = await Promise.all([
          w.tried(`${SECTIONS}_archive`, off),
          w.tried(`${JOBS}_action_agree`, agree),
        ]);
        assert.equal(
          await price(one),
          took === 'succeeded' ? '0.00' : '10000.00',
        );
        if ((await w.state(JOBS, one)) === 'agreed' && took !== 'succeeded')
          assert.match(await archive(SECTIONS, part), KEEPS);
      }
      const input = (await w.onRecord(SECTIONS, north)) as never;
      const key = randomUUID();
      for (let press = 0; press < 2; press += 1)
        assert.equal(
          (
            await w.world.invoke(`${SECTIONS}_archive`, input, {
              idempotencyKey: key,
            })
          ).outcome,
          'succeeded',
        );
      assert.equal(await price(id), '0.00');
    });

    await t.test("another company's job is not told apart", async () => {
      const company = randomUUID();
      await w.press('legal_entity_create', {
        recordId: company,
        values: {
          [field('legal_entity_code')]: 'KR-B',
          [field('legal_entity_name')]: 'Company B',
          [field('legal_entity_is_default')]: false,
          [field('legal_entity_status')]:
            `${N}option.legal_entity_status_active`,
        },
      });
      const theirs = randomUUID();
      await w.press(`${JOBS}_create`, {
        recordId: theirs,
        legalEntityId: company,
        values: { [field(`${JOBS}_name`)]: 'Theirs' },
        relations: {},
      });
      await w.press(`${JOBS}_action_agree`, {
        recordId: theirs,
        expectedRevision: 1,
      });
      const [agreedThere, unknown] = await Promise.all(
        [theirs, randomUUID()].map((id) =>
          refusal(section({ amount: '1' }, { job: id })),
        ),
      );
      assert.equal(agreedThere, unknown);
      assert.doesNotMatch(agreedThere!, /MODULE_RECORD_KEPT/u);
    });

    await t.test('a kind of work ends, and its old lines keep it', async () => {
      const id = await job();
      const part = await section({ amount: '1' }, { job: id });
      const bench = await w.create(KINDS, { name: 'Bench' });
      const old = await line(part, 'Weld', bench);
      const benchAt = await w.revision(KINDS, bench);
      assert.equal(await archive(KINDS, bench), 'succeeded');
      assert.match(await w.page(SECTIONS, part), /Weld.*Bench/u);
      await w.edit(LINES, old, { task: 'Weld twice' });
      const oldAt = await w.revision(LINES, old);
      assert.equal(await archive(LINES, old), 'succeeded');
      assert.equal(await restore(LINES, old, oldAt + 1), 'succeeded');
      assert.match(
        await refusal(line(part, 'New', bench)),
        /MODULE_RELATION_VIOLATION/u,
      );
      // Back to the release before: old lines stay, and no other kind ends.
      await w.service.rollback();
      const site = await w.create(KINDS, { name: 'Site' });
      await line(part, 'Fit', site);
      assert.match(await archive(KINDS, site), /MODULE_ARCHIVE_RESTRICTED/u);
      assert.match(await w.page(SECTIONS, part), /Weld twice.*Bench/u);
      await w.edit(LINES, old, { task: 'Weld again' });
      assert.equal(await restore(KINDS, bench, benchAt + 1), 'succeeded');
      await line(part, 'New', bench);
      // The rule of the release before the last still holds.
      const { north } = await agreed(false);
      assert.match(await archive(SECTIONS, north), KEEPS);
    });
  }),
);
