// postgres-suite: postgres-874 (estimate 120 s)
/**
 * ACCRUE-1 on PostgreSQL: a running company adds "Expected and not here" in
 * Customize, sees what is missing, and takes it off again. Before and after there
 * is no list, no button and no question; what it said and drafted stays, and
 * counts again when the same name is added again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { NO_BILL_YET_SOURCE } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { applied } from '../helpers/books-ask-design.js';
import {
  BILLS,
  noBillYetWorld,
  lastDayIn,
  sixBills,
} from '../helpers/no-bill-yet-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';
import { readyList } from '../helpers/source-lists.js';

test(
  'a company adds it in Customize and takes it off again, and without it nothing is expected',
  { timeout: 900_000 },
  async () => {
    await withResultMarks(
      'no-bill-yet-customize',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const company = await w.company();
        await sixBills(w).six(company);
        const customize = await openCustomizeService({
          databaseUrl: w.databaseUrl,
          tenantSlug: 'no-bill-yet-customize',
          compiledApplication: w.compiled!,
        });
        const { service } = customize;
        const publish = async (change: unknown) => {
          const drafted = await service.draft(change, 'visualBuilder');
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          const live = await service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        try {
          await assert.rejects(x.list(company), /there is no such list/u);
          const ruled = applied(w.authored as never, [BILLS]);
          const list = readyList(NO_BILL_YET_SOURCE)(ruled as never) as {
            patches?: readonly unknown[];
          };
          const both = {
            kind: 'changeSet',
            patches: [BILLS, ...(list.patches ?? [list])],
          };
          await publish(both);
          const owed = async () =>
            (await x.told(company)).filter((row) =>
              row.includes(lastDayIn(-1)),
            );
          assert.match((await owed()).join(), /Not here \| 410\.00$/u);
          const { rowId } = await x.rowAt(company, 'missing');
          const done = await x
            .press(company, rowId, 'draftNoBillYet')
            .done({ account: '2300' });
          assert.equal(done.kind, 'done', JSON.stringify(done));
          assert.match((await owed()).join(), /Drafted \| 410\.00$/u);
          assert.equal((await service.rollback()).status, 'rolledBack');
          await assert.rejects(x.list(company), /there is no such list/u);
          const { rows } = await w.pool.query<{ n: string }>(
            'SELECT count(*)::text AS n FROM platform.no_bill_yet_takes WHERE company_id=$1',
            [company],
          );
          assert.equal(rows[0]!.n, '1');
          await publish(both);
          assert.match((await owed()).join(), /Drafted \| 410\.00$/u);
        } finally {
          await customize.close();
        }
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
    );
  },
);
