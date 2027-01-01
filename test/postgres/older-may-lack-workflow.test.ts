// postgres-suite: postgres-124 (estimate 145 s)
/**
 * CHANGE-MUST: a workflow of the company's own that was written before a box
 * became a must makes no record without it: it rests, and says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { probeAfterYes } from '../helpers/workflow-flow-walls.js';

const NS = 'northstar.app';
const entity = (type: string) => `${NS}:entity.custom_${type}`;

test(
  'a workflow that was written before the must',
  { timeout: 1_200_000 },
  () =>
    withEphemeralPostgres(
      'older-workflow',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'older-workflow', [
          'quillon',
          'probe',
        ]);
        try {
          await desk.automate(probeAfterYes());
          const asked = async (name: string) => {
            const { recordId } = await desk.world.create('custom_quillon', {
              name,
            });
            await desk.work();
            const { rows } = await desk.approver((answers, view) =>
              answers.open(view, { record: recordId }),
            );
            return { rows, runs: await desk.runs(recordId) };
          };
          const before = await asked('Before');
          assert.equal(
            before.rows.length,
            1,
            'the workflow does not run at all',
          );
          const drafted = await desk.service.draft(
            {
              kind: 'addField',
              entity: entity('probe'),
              field: {
                label: 'Colour',
                type: 'text',
                required: true,
                olderRecords: 'newOnly',
              },
            },
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          assert.match(
            drafted.renderedDiff,
            /“Colour” has to be filled in on every new “Probe”\. Records that are there already may have nothing in it/u,
          );
          await desk.service.approve(
            drafted.patchId,
            drafted.workflowReviewDigest,
          );
          const live = await desk.service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
          const after = await asked('After');
          assert.equal(after.rows.length, 0);
          const card = (await desk.service.workflows()).find(
            ({ workflowId }) => workflowId === 'probe-after-yes',
          );
          assert.match(JSON.stringify(card), /examples no longer pass/u);
          const { rows } = await pool.query(
            `SELECT 1 FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_type=$2 AND revision=1
              AND changes::text LIKE '%First probe%'`,
            [desk.tenantId, entity('probe')],
          );
          assert.equal(rows.length, 0, 'a probe was made without its colour');
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
