// postgres-suite: postgres-722 (estimate 60 s)
/**
 * COUNT-BUTTON-1: a button that can never work is not shown. A record that is
 * no line keeps one of a kind, so "Change how many" has no answer there; on
 * the lines of the same record it has. Jobs and jigs are test cases only: no
 * runtime code knows them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINED_JOB_STEPS,
  JIG,
  JIG_KIND,
  JOB,
  JOB_LINE,
} from '../helpers/kind-count-steps.js';
import { N, type Json } from '../helpers/proof-names.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';

const day = (n: number) =>
  `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
const interval = { kind: 'time', start: day(5), end: day(7) };
const COUNT = 'Change how many Jig by kind';
/** Every whole and broken answer a person can type into "How many now". */
const ANSWERS = ['0', '0.5', '1', '2', '3', '100000', '100001', '', 'one'];

test(
  'a button is offered only where an answer can go through',
  { timeout: 600_000 },
  () =>
    withRepairWorld('count-button', LINED_JOB_STEPS, async (w) => {
      const kind = await w.create(JIG_KIND, { name: 'Frame jig' });
      for (const name of ['J-1', 'J-2', 'J-3'])
        await w.press(`${JOB}_jig_kind_add`, {
          recordId: kind,
          expectedRevision: 1,
          arguments: {
            resourceId: await w.create(JIG, { name }),
            reason: 'Ours',
            asNow: true,
          },
        });
      const job = await w.create(JOB, { name: 'Gate' });
      const line = await w.create(
        JOB_LINE,
        { line_number: '1', what: 'Left wing' },
        { parent: job },
      );
      const asks = (type: string, recordId: string) => {
        const booking = async () =>
          (
            await w.pool.query<{ b: string; r: number; n: number }>(
              `SELECT f.booking_id::text AS b,f.revision AS r,f.quantity::int AS n
                 FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
                WHERE o.record_id=$1 AND f.state IN ('hold','confirmed')`,
              [recordId],
            )
          ).rows[0];
        const press = async (verb: string, args: Json) => {
          const now = await booking();
          return said(
            w.press(`${type}_jig_kind_${verb}`, {
              ...(await w.onRecord(type, recordId)),
              arguments: {
                ...(now && { bookingId: now.b, bookingRevision: now.r }),
                ...args,
              },
            }),
          );
        };
        return {
          hold: (quantity: string) =>
            press('hold', { resourceId: kind, quantity, interval }),
          count: (quantity: string) =>
            press('changecount', { quantity, reason: null }),
          many: async () => (await booking())?.n,
          page: () =>
            w.page(`${type}_detail`, {
              record: recordId,
              [`${N}parameter.${type}_get_legal_entity_scope`]: w.company,
            }),
        };
      };
      const onJob = asks(JOB, job);
      const onLine = asks(JOB_LINE, line);

      // The job has lines, and is none: still one only, as before.
      assert.match(await onJob.hold('2'), /booking\.kindNeedsLines/u);
      assert.equal(await onJob.hold('1'), 'done');
      for (const answer of ANSWERS)
        assert.match(
          await onJob.count(answer),
          /booking\.(?:kindNeedsLines|invalidQuantity)/u,
          `“${answer}” on the job`,
        );
      assert.equal(await onJob.many(), 1);

      // Its line asks for as many as it likes, and may think again.
      assert.equal(await onLine.hold('1'), 'done');
      for (const answer of ['2', '1'])
        assert.equal(await onLine.count(answer), 'done');
      assert.equal(await onLine.many(), 1);

      // So the page of the line offers it, and the page of the job does not.
      const offered = (type: string) =>
        (w.authored.surfaces as Json[])
          .filter((s) => s.surfaceId === `${N}surface.${type}_detail`)
          .flatMap((s) => (s.composition as Json).actions as Json[])
          .map((a) => String(a.label));
      assert.ok(offered(JOB_LINE).includes(COUNT));
      const linePage = await onLine.page();
      for (const one of ['Choose the Jig', COUNT])
        assert.ok(linePage.includes(one), linePage);
      const page = await onJob.page();
      for (const still of ['Choose the Jig', 'Cancel Jig by kind'])
        assert.ok(page.includes(still), page);
      assert.ok(!page.includes(COUNT), 'the page of the job offers it');
      assert.ok(!offered(JOB).includes(COUNT));
    }),
);
