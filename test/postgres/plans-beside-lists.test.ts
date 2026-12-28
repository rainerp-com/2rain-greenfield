// postgres-suite: postgres-757 (estimate 150 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: once a company has a list of the plans its
 * automations wait with, the page of before leaves out exactly those the list
 * gives this person, asked of the list. Every other one stays on the page. The
 * claims are a company's own type; the orders are one that we brought.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import pg from 'pg';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { AUTOMATIONS_SOURCE } from '../../packages/canonical-model/src/index.js';
import { RecordCreatedTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { ApprovalPlan } from '../../packages/runtime/src/workflow-plans.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  withAmounts,
  type AmountWorld,
  type Run,
} from '../helpers/approve-by-amount-world.js';
import { jobApprovals, ownJobs, shop } from '../helpers/role-reads-fixture.js';
import { readSourceView } from '../helpers/source-lists.js';

const PLANS = `${NS}:surface.custom_automations_that_wait_list`;
const CREATE = `${NS}:operation.custom_claim_create`;
const AGREE = `${NS}:operation.custom_claim_action_agree`;
const ORDER = `${NS}:operation.purchase_order_update`;
const trigger = RecordCreatedTriggerSchema.parse({
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId: `${NS}:entity.custom_claim`,
});
/** An automation that may ask for these. Its body never runs here. */
const automation = (operations: readonly string[], bodyDigest: string) => ({
  kind: 'saveWorkflow',
  workflow: {
    schemaVersion: 'v6',
    workflowId: 'evening-round',
    trigger,
    bodyDigest,
    grants: { queries: [], operations: [...operations].sort() },
  },
});

/** The automation and the ready list over its plans, as Customize makes them. */
async function goLive(c: AmountWorld) {
  const { user: _, ...connection } = c.pool.options;
  const runtime = new pg.Pool({
    ...connection,
    max: 2,
    user: 'north_star_runtime',
  });
  try {
    const operator = await c.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => Promise.resolve(trustedContextForRequestRuntimeView(view)),
    );
    const { grants } = automation([CREATE, AGREE, ORDER], '').workflow;
    const sdk = generateWorkflowSdk(
      await new PostgresWorkflowGateway(
        runtime,
        INVENTORY_WRITE_INVARIANTS,
      ).loadView(operator),
      grants,
      undefined,
      undefined,
      trigger,
    );
    const body = 'void 0;';
    const bodyDigest = await withTrustedRequestTransaction(
      runtime,
      operator,
      (client) =>
        storeWorkflowBundle(client, operator, {
          body,
          executable: compileWorkflowBody(body, sdk).executable,
          authoredBy: operator.principalId,
          fixtures: [
            {
              event: {
                type: 'recordCreated',
                eventId: randomUUID(),
                recordTypeId: trigger.recordTypeId,
                recordId: randomUUID(),
                legalEntityId: COMPANY,
              },
              effects: [],
            } as never,
          ],
        }),
    );
    const drafted = await c.service.draft(
      automation(grants.operations, bodyDigest) as never,
      'conversationalAi',
    );
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await c.service.approve(drafted.patchId, drafted.workflowReviewDigest);
    await c.service.activate(drafted.patchId);
    const ready = (await c.service.targets()).lists.find(
      ({ surfaceId }) => surfaceId === AUTOMATIONS_SOURCE,
    )?.ofSource?.ready?.[0];
    assert.ok(ready, 'Customize offers no list of waiting plans');
    await c.publish([...ready.patches]);
  } finally {
    await runtime.end();
  }
}

test('nobody kept to their own records has an automation beside them today', () => {
  // The list would tell them of no plan to make a record of theirs. The page
  // asks the list, so it holds as soon as a design may have both.
  const job = `${NS}:operation.custom_jobs_create`;
  assert.match(
    String(
      shop(...jobApprovals, ownJobs, automation([job], 'a'.repeat(64))).said,
    ),
    /an automatic step would still show, or use, those of others/u,
  );
});

test(
  'each plan of an automation is on the list or on the page',
  { timeout: 900_000 },
  async () => {
    await withAmounts('plans-beside-lists', false, async (c) => {
      await goLive(c);
      const { runtime } = c.app;
      const claim = await c.claim('100');
      const plan = (operationId: string, recordId: string): ApprovalPlan => ({
        runId: randomUUID(),
        cursor: 1,
        fence: '1',
        digest: 'b'.repeat(64),
        companyId: COMPANY,
        operationId,
        summary: 'A plan',
        input: { recordId } as never,
      });
      const agree = plan(AGREE, claim.recordId);
      const make = plan(CREATE, randomUUID());
      const order = plan(ORDER, (await c.order('1', '10')).recordId);
      // What the workflow engine tells: the same plans to the list as to the
      // page. Everything after it, on both sides, is the real thing.
      await c.pool.query(
        `CREATE TABLE public.told_plans (run uuid, operation text, record uuid);
         GRANT SELECT ON public.told_plans TO PUBLIC;
         CREATE OR REPLACE FUNCTION north_star_internal.workflow_approval_rows(p_company uuid)
         RETURNS TABLE (run_id uuid,cursor integer,workflow_id text,operation_id text,record_id uuid,since timestamptz,version text)
         LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
           SELECT run, 1, 'evening-round', operation, record, now(), '1:1:' || repeat('b', 64)
             FROM public.told_plans WHERE p_company = '${COMPANY}' $$`,
      );
      /** Where each plan stands for this person, by the page's own server. */
      const where = async (
        who: Run,
        told: readonly ApprovalPlan[],
        toTheList: readonly ApprovalPlan[] = told,
      ) => {
        await c.pool.query('DELETE FROM public.told_plans');
        for (const { runId, operationId, input } of toTheList)
          await c.pool.query(
            'INSERT INTO public.told_plans VALUES ($1, $2, $3)',
            [runId, operationId, (input as { recordId: string }).recordId],
          );
        const { rows } = await who((view) =>
          readSourceView(
            runtime.queryGateway,
            view,
            PLANS,
            'Waiting for a yes',
            COMPANY,
          ),
        );
        const server = createSurfaceRuntimeServer(
          { run: (_request: unknown, work: never) => who(work) } as never,
          runtime as never,
          undefined,
          undefined,
          {
            workflowApprovals: {
              worklist: () =>
                Promise.resolve({ approvals: told, suspended: [] }),
              decide: () => Promise.resolve(false),
              remedy: () => Promise.resolve(null),
            },
          },
        );
        await new Promise<void>((resolve) =>
          server.listen(0, '127.0.0.1', () => resolve()),
        );
        try {
          const { port } = server.address() as AddressInfo;
          const page = await fetch(
            `http://127.0.0.1:${String(port)}/?approvals`,
          );
          assert.equal(page.status, 200);
          const html = await page.text();
          return told.map(({ runId }) =>
            [
              rows.some(({ rowId }) => rowId === runId) && 'list',
              html.includes(runId) && 'page',
            ].filter(Boolean),
          );
        } finally {
          await new Promise((resolve) => server.close(resolve));
        }
      };
      const manager: Run = (work) =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          work,
        );
      const { lea } = c.people;
      assert.deepEqual(
        await where(manager, [agree, make, order]),
        [['list'], ['list'], ['list']],
        'what the list tells is on the page too',
      );
      assert.deepEqual(
        await where(manager, [agree, make], [agree]),
        [['list'], ['page']],
        'a plan that the list does not give is on neither',
      );
      // She may open claims, and has no list of orders.
      assert.deepEqual(
        await where(lea, [agree, order]),
        [['list'], ['page']],
        'a plan on a type whose list is not hers is on neither',
      );
      assert.deepEqual(
        await where(lea, [make, order, agree], [order, agree]),
        [['page'], ['page'], ['list']],
        'one of the two is on neither',
      );
    });
  },
);
