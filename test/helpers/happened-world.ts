/**
 * HAPPENED-1: one company whose jobs take parts from stock and whose people
 * clock on them, with a Follow up record type an automation can make. Built
 * with the change kinds an owner uses; the words are of the tests only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { existsSync } from 'node:fs';

import { chromium } from '@playwright/test';
import type { Pool } from 'pg';

import type { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { base, ent, fld, op, rel } from './line-stock-fixture.js';
import { prepareLineStockWorld } from './line-stock-world.js';
import { ownerClicks } from './owner-clicks.js';
import { timeClockChain } from './time-clock-fixture.js';

export const JOB = ent('repair_order');
export const FOLLOW_UP = ent('follow_up');
export const FOLLOW_UP_NAME = fld('follow_up_name');
const FOLLOW_UP_JOB = rel('follow_up_job');

/** What an automation makes, from the event alone. */
export interface Automation {
  readonly workflowId: string;
  readonly trigger: unknown;
  readonly name: string;
  /** The event's own key that becomes the follow-up's record ID. */
  readonly key: 'recordId' | 'subjectId' | 'eventId';
  /** Link the follow-up to the job the event names. */
  readonly job?: true;
}

/** The record type an automation of this desk makes, and what it links to. */
export interface MadeType {
  readonly entity: string;
  readonly name: string;
  readonly link: string;
  /** The type the link leads to; the trigger is a record of it. */
  readonly source: string;
}
const FOLLOW_UPS: MadeType = {
  entity: FOLLOW_UP,
  name: FOLLOW_UP_NAME,
  link: FOLLOW_UP_JOB,
  source: JOB,
};

const typesPatches = [
  {
    kind: 'addRecordType',
    label: 'Follow up',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'addLink',
    entity: FOLLOW_UP,
    label: 'Job',
    target: JOB,
    required: false,
  },
] as unknown as CustomizationPatch[];

let clockRelease: ReturnType<typeof nextPlatformRelease> | undefined;
/** The clock's types and the Follow up type in one installed release. */
export function happenedClockRelease() {
  if (clockRelease) return clockRelease;
  const from = base();
  const applied = applyCustomizationPatches(from, [
    ...timeClockChain(from),
    ...typesPatches,
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  authored.package = from.package;
  return (clockRelease = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  ));
}

/** A company whose jobs take parts from stock, and Follow ups. */
export async function happenedStockWorld(
  connection: Parameters<typeof prepareLineStockWorld>[0],
  pool: Pool,
  slug: string,
) {
  const w = await prepareLineStockWorld(connection, pool, slug);
  await w.ship({ kind: 'changeSet', patches: typesPatches });
  const desk = await automationDesk(
    pool,
    w.world.databaseUrl,
    w.app.runtime.identity,
    w.opened.service,
  );
  return {
    w,
    desk,
    async close() {
      await desk.close();
      await w.close();
    },
  };
}

type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];

/** Makes automations live, runs the worker and reads what it did. */
export async function automationDesk(
  pool: Pool,
  databaseUrl: string,
  { tenantId, environmentId }: { tenantId: string; environmentId: string },
  service: Service,
  /** The Customize check rehearses in companies of its own: left out. */
  companies: readonly string[] = [COMPANY],
  type: MadeType = FOLLOW_UPS,
) {
  const local = (entity: string) => entity.split(':entity.')[1]!;
  const create = op(`${local(type.entity).replace(/^custom_/u, '')}_create`);
  const worker = rolePool(databaseUrl, 'north_star_workflow_worker', 2);
  const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
  const scope = { tenant_id: tenantId, environment_id: environmentId };
  const approver = (
    await pool.query<{ approving_human_id: string }>(
      'SELECT approving_human_id FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND approving_human_id IS NOT NULL LIMIT 1',
      [tenantId, environmentId],
    )
  ).rows[0]!.approving_human_id;
  const operator = await trustedContext({
    tenantId,
    environmentId,
    principalId: approver,
  });
  const bindings = [
    ...['create', 'read'].map((action) => ({
      action,
      permissionId: `northstar.app:permission.${local(type.entity)}_${action}`,
      resourceId: type.entity,
    })),
    {
      action: 'read',
      permissionId: `northstar.app:permission.${local(type.source)}_read`,
      resourceId: type.source,
    },
  ];
  // The approver's rights are captured when an automation goes live.
  await provisionLocalDemoAuthorization(
    pool,
    operator,
    bindings,
    'happened-approver',
  );
  const gateways = new PostgresWorkflowGateway(
    runtimePool,
    INVENTORY_WRITE_INVARIANTS,
  );

  /** Saved, verified, approved and made live as any automation is. Returns
   * what the approver read. */
  const automate = async (made: Automation) => {
    const grants = { queries: [], operations: [create] };
    const { trigger } = WorkflowDefinitionSchema.parse({
      schemaVersion: 'v6',
      workflowId: made.workflowId,
      trigger: made.trigger,
      bodyDigest: 'a'.repeat(64),
      grants,
    });
    assert.ok(typeof trigger !== 'string');
    await provisionLocalDemoAuthorization(
      pool,
      {
        tenantId,
        environmentId,
        principalId: workflowAutomationPrincipal(
          tenantId,
          environmentId,
          made.workflowId,
        ),
      },
      bindings,
      `happened-${made.workflowId}`,
    );
    const sdk = generateWorkflowSdk(
      await gateways.loadView(operator),
      grants,
      undefined,
      undefined,
      trigger,
    );
    const body = `sdk.operation(${JSON.stringify(create)}, { recordId: event.${made.key}, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(type.name)}: ${JSON.stringify(made.name)} }, relations: {${made.job ? ` ${JSON.stringify(type.link)}: event.recordId ` : ''}} });`;
    const event = {
      eventId: randomUUID(),
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      ...(trigger.kind === 'engineFactChanged'
        ? {
            type: 'engineFactChanged' as const,
            factId: trigger.factId,
            recordTypeId: trigger.recordTypeId,
            subjectId: randomUUID(),
            fromValueId: trigger.fromValueId!,
            toValueId: trigger.toValueId,
          }
        : trigger.kind === 'recordTransitioned'
          ? {
              type: 'recordTransitioned' as const,
              recordTypeId: trigger.recordTypeId,
              fromStateId: trigger.fromStateId!,
              toStateId: trigger.toStateId,
            }
          : trigger.kind === 'recordCreated'
            ? {
                type: 'recordCreated' as const,
                recordTypeId: trigger.recordTypeId,
              }
            : assert.fail('not an event of this packet')),
    };
    const recordId = (event as Record<string, unknown>)[made.key] as string;
    const bodyDigest = await withTrustedRequestTransaction(
      runtimePool,
      operator,
      (client) =>
        storeWorkflowBundle(client, operator, {
          body,
          executable: compileWorkflowBody(body, sdk).executable,
          authoredBy: operator.principalId,
          fixtures: [
            {
              event,
              effects: [
                {
                  call: {
                    kind: 'operation',
                    id: create,
                    input: {
                      recordId,
                      legalEntityId: COMPANY,
                      values: { [type.name]: made.name },
                      relations: made.job
                        ? { [type.link]: event.recordId }
                        : {},
                    },
                  },
                  result: {
                    outcome: 'succeeded',
                    readBack: { recordId, revision: 1, values: {} },
                  },
                },
              ],
            } as never,
          ],
        }),
    );
    const draft = await service.draft(
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6',
          workflowId: made.workflowId,
          trigger,
          bodyDigest,
          grants,
        },
      } as never,
      'conversationalAi',
    );
    assert.ok(draft.status === 'drafted', JSON.stringify(draft));
    await service.approve(draft.patchId, draft.workflowReviewDigest);
    const live = await service.activate(draft.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));
    return JSON.stringify(draft);
  };

  const consumer = new PostgresWorkflowConsumer(worker);
  const execution = new PostgresWorkflowExecution(
    worker,
    runtimePool,
    gateways,
  );
  /** One poll of the worker, and every started run to its end. */
  const work = async () => {
    const claimed = await consumer.claim(scope);
    for (let round = 0; round < 6; round += 1) {
      const { rows } = await pool.query<{ run_id: string }>(
        "SELECT run_id FROM platform.workflow_runs WHERE tenant_id=$1 AND status='RUNNABLE'",
        [tenantId],
      );
      if (!rows.length) break;
      for (const { run_id } of rows) await execution.step(scope, run_id);
    }
    return claimed;
  };
  /** The runs of one trigger record: automation, status, company. */
  const runs = async (recordId: string) =>
    (
      await pool.query<{
        workflow_id: string;
        status: string;
        company: string;
      }>(
        `SELECT i.workflow_id, r.status, i.legal_entity_id AS company
           FROM platform.workflow_instances i
           JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
          WHERE i.tenant_id=$1 AND i.trigger_record_id=$2 ORDER BY 1`,
        [tenantId, recordId],
      )
    ).rows.map((r) => [r.workflow_id, r.status, r.company]);
  /** What the clock said about one record: value reached, entry, company, writer. */
  const facts = async (recordId: string) =>
    (
      await pool.query<{
        to_state: string;
        subject_id: string;
        subject_revision: number;
        company_id: string;
        own_receipt: boolean;
      }>(
        `SELECT o.to_state, o.subject_id, o.subject_revision, o.company_id,
                EXISTS (SELECT FROM platform.time_entry_revisions v
                         WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision,v.invocation_id)
                             = (o.tenant_id,o.environment_id,o.subject_id,o.subject_revision,o.invocation_id)) AS own_receipt
           FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.record_id=$2 AND o.kind='engineFact'
          ORDER BY o.subject_id, o.subject_revision`,
        [tenantId, recordId],
      )
    ).rows.map((r) => [
      r.to_state,
      r.subject_id,
      r.subject_revision,
      r.company_id,
      r.own_receipt,
    ]);
  /** What the runs of one trigger record wrote down beside their steps. */
  const said = async (recordId: string) =>
    (
      await pool.query<{ reason: string }>(
        `SELECT convert_from(j.canonical_bytes, 'UTF8')::jsonb->>'reason' AS reason
           FROM platform.workflow_instances i
           JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
           JOIN platform.workflow_journal j USING (tenant_id,environment_id,run_id)
          WHERE i.tenant_id=$1 AND i.trigger_record_id=$2 AND j.kind='CONTROL'
          ORDER BY 1`,
        [tenantId, recordId],
      )
    ).rows.map((r) => r.reason);
  /** The follow-ups made since the desk opened: record, company. */
  const followUps = async () =>
    (
      await pool.query<{ record_id: string; company_id: string }>(
        `SELECT o.record_id, o.company_id FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.kind='created' AND o.record_type=$2
            AND o.company_id=ANY($3::uuid[]) ORDER BY 1`,
        [tenantId, type.entity, companies],
      )
    ).rows.map((r) => [r.record_id, r.company_id]);

  return {
    /** For a test that drives the worker, or its rights, itself. */
    parts: {
      bindings,
      consumer,
      create,
      execution,
      gateways,
      operator,
      scope,
      worker,
      runtimePool,
    },
    automate,
    work,
    runs,
    facts,
    said,
    followUps,
    async close() {
      await worker.end();
      await runtimePool.end();
    },
  };
}

/** A real Chromium on the running application, as the demo manager. */
export async function clicksOn(baseUrl: string) {
  const browser = await chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );
  const context = await browser.newContext();
  await context.addCookies([
    { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
  ]);
  const page = await context.newPage();
  const o = ownerClicks(page, new URL(baseUrl).origin);
  await o.watch();
  return { o, page, close: () => browser.close() };
}

/** How many records the list on screen says it found. */
export const listed = async (o: ReturnType<typeof ownerClicks>) =>
  Number(/(\d+) matching records?/u.exec(await o.text())?.[1]);
