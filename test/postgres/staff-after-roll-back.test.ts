// postgres-suite: postgres-190 (estimate 240 s)
// ROLLBACK-DRIFT-1, on the staff path: the owner adds a field, it is approved
// and goes live, the operator rolls it back (`customize rollback`, the same
// service call), and the owner adds another field. It goes live. So does a
// field of a second company on the same shared table. A staff database refuses
// `customize rollback` today: it takes the release writes away from the
// runtime login (0207) and binds every approval to a staff decision (0055). So
// this test puts the store in its other mode for the roll back only.
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  firstCompany,
  installSecondCompany,
  secondCompany,
  type StaffCompany,
  type StaffCompanyIds,
} from '../helpers/staff-second-company.js';

const textField = (label: string) => ({
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { type: 'text', label },
  screens: 'record',
});

async function goesLive(
  company: StaffCompany,
  label: string,
  refused: string,
): Promise<void> {
  const patch = await company.send(textField(label));
  assert.deepEqual(await company.pass(), ['PREPARED'], refused);
  await company.approve(patch);
  assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED'], refused);
}

test('after the operator rolls a field back, the owner adds another one and it goes live', async () => {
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
      await goesLive(a, 'Gate code', 'the first field');
      await f.pool.query(
        `GRANT INSERT ON platform.release_approvals,
           platform.release_activation_attempts,
           platform.release_activation_phase_receipts,
           platform.release_activation_history,
           platform.release_activation_swap_receipts,
           platform.release_activation_attempt_outcomes,
           platform.release_activation_outbox,
           platform.release_activation_verification_receipts,
           platform.release_activation_reconciliation_starts,
           platform.release_activation_reconciliation_alarms,
           platform.release_activation_preparations,
           platform.transition_preparation_receipts TO north_star_runtime;
         GRANT UPDATE ON platform.active_release_pointers TO north_star_runtime;
         UPDATE north_star_internal.staff_store_mode SET mode = 'demo'`,
      );
      const operator = await openCustomizeService({
        databaseUrl: f.review!.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
      });
      try {
        assert.equal((await operator.service.rollback()).status, 'rolledBack');
      } finally {
        await operator.close();
        await f.pool.query(
          `UPDATE north_star_internal.staff_store_mode SET mode = 'pilot';
           SELECT north_star_internal.staff_configure_store_writers('pilot')`,
        );
      }
      await goesLive(
        b,
        'Bay note',
        "another company's rolled back field refused this company's field",
      );
      await goesLive(
        a,
        'Door note',
        'a rolled back field refused the next field',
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
