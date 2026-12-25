// postgres-suite: postgres-106 (estimate 478 s)
// STORAGE-ON-1 (BATCH-250C review N1), on the staff path: two companies of one
// deployment, each with its own owner, drafting service and staff worker, on
// the same shared tables.
//  A. company A's choice field waits for a decision nobody takes; company B
//     sends its own choice field: it is prepared, approved and goes live
//     (measured before the fix: STORAGE_REFUSED, "give the field another
//     label", which does not help);
//  B. company B's number field is approved before A's next choice field is
//     prepared; its go-live succeeds (measured before the fix: "missing
//     managed constraint", counted as a refusal and given up);
//  4. a table somebody holds makes a review wait, never refuses it;
//  C. A's waiting reviews are still good: the last one goes live too.
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  firstCompany,
  installSecondCompany,
  secondCompany,
  type StaffCompanyIds,
} from '../helpers/staff-second-company.js';

const field = (entity: string, definition: Record<string, unknown>) => ({
  kind: 'addField',
  entity: `northstar.app:entity.${entity}`,
  field: definition,
  screens: 'record',
});
const choice = (label: string, options: readonly string[]) => ({
  type: 'choice',
  label,
  options,
});

test("one company's undecided storage review stops no other company of the deployment", async () => {
  let ids: StaffCompanyIds | undefined;
  await withStaffBrowser(
    async (f) => {
      const { port } = new URL(f.review!.databaseUrl('postgres'));
      const a = await firstCompany(f);
      const b = await secondCompany(f, ids!, {
        host: '127.0.0.1',
        port: Number(port),
        database: 'postgres',
      });

      // A. Company A's choice field is prepared; nobody decides.
      const dock = await a.send(
        field('location', choice('Dock state', ['Open', 'Shut'])),
      );
      assert.deepEqual(await a.pass(), ['PREPARED']);
      const bay = await b.send(
        field('location', choice('Bay state', ['Free', 'Taken'])),
      );
      // Step 4: somebody holds the shared table (a long read or an open save).
      // The review waits for the next pass and spends no attempt.
      const holder = await f.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          `LOCK TABLE north_star_module."${f.locationTable}" IN ACCESS SHARE MODE`,
        );
        assert.deepEqual(
          await b.pass(),
          ['RETRY'],
          'a table somebody holds refused the review instead of waiting',
        );
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
      assert.deepEqual(
        (
          await f.pool.query(
            `SELECT status, attempts FROM platform.staff_customize_review_requests
              WHERE patch_id = $1`,
            [bay],
          )
        ).rows,
        [{ status: 'REQUESTED', attempts: 0 }],
        'a table somebody holds spent an attempt',
      );
      assert.deepEqual(
        await b.pass(),
        ['PREPARED'],
        "another company's undecided review refused this company's change",
      );
      await b.approve(bay);
      assert.deepEqual(
        await b.activations(),
        ['SWAPPED_VERIFIED'],
        "another company's undecided review stopped this company's go-live",
      );

      // C. A's review, decided after B went live, still goes live.
      await a.approve(dock);
      assert.deepEqual(
        await a.activations(),
        ['SWAPPED_VERIFIED'],
        'a review that waited while another company went live is lost',
      );

      // B. B's number field is approved, then A's next choice is prepared.
      const weight = await b.send(
        field('location', { type: 'number', label: 'Dock weight' }),
      );
      assert.deepEqual(await b.pass(), ['PREPARED']);
      await b.approve(weight);
      await a.send(field('location', choice('Lane state', ['Clear', 'Busy'])));
      assert.deepEqual(await a.pass(), ['PREPARED']);
      assert.deepEqual(
        await b.activations(),
        ['SWAPPED_VERIFIED'],
        "a review another company sent later stopped this company's approved go-live",
      );
    },
    {
      drafts: true,
      afterInstall: async (installed) => {
        ids = await installSecondCompany(installed);
      },
    },
  );
});
