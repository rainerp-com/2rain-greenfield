/**
 * PROGRAMS-SIGNED-1: a company's own programs in a store with the real sign-in:
 * its owner, a second approver, the staff ERP, the process that runs programs
 * (`staff programs`) and rooms that are not this process. Two made-up trades that
 * no code names (`workflow-flow-world.ts`).
 *
 * The opening is made here as a migration would make it, and nowhere else: the
 * one word (`programs-word.ts`), and `saveWorkflow` off the closed list, in the
 * database and in the application.
 */
import assert from 'node:assert/strict';
import type { Pool } from 'pg';

import { openStaffPrograms } from '../../apps/api/src/staff-programs.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  staffRequestEntry,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { STAFF_KINDS_NEVER_OPENED } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { openPrograms } from './programs-word.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { signedInOwnerOf } from './staff-engine-part.js';
import { ownerSession } from './staff-preview-client.js';
import { entity, type FlowMade } from './workflow-flow-world.js';

/** `kind` leaves the closed list of the application, as its line would. */
export function offTheClosedList(kind: string): () => void {
  const real = Array.prototype.includes;
  Array.prototype.includes = function (this: unknown[], ...asked: unknown[]) {
    return this === (STAFF_KINDS_NEVER_OPENED as unknown) && asked[0] === kind
      ? false
      : real.apply(this, asked as [unknown]);
  };
  return () => {
    Array.prototype.includes = real;
  };
}

/** All that the opening does, in one test database. */
export async function openAll(pool: Pool, scope: readonly string[]) {
  await openPrograms(pool);
  const { rows } = await pool.query<{ said: string }>(
    `SELECT pg_get_functiondef('north_star_internal.staff_kind_never_opened(text)'::regprocedure) AS said`,
  );
  const said = rows[0]!.said.replace(`'saveWorkflow',`, '');
  assert.notEqual(said, rows[0]!.said);
  await pool.query(said);
  await pool.query(
    `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,ruling)
       VALUES($1,$2,'saveWorkflow',true,'test ruling')`,
    [...scope],
  );
}

export async function programsWalk(f: BrowserStaffFixture) {
  const review = f.review!;
  const { tenantId, environmentId } = f.realm;
  const scope = [tenantId, environmentId];
  const who = await signedInOwnerOf(f);
  /** A request of a person who is signed in now, as the ERP takes it. */
  const requestOf = async (handle: string) =>
    staffRequestEntry(review.runtime, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })).enter({});
  const ownerNow = async () => requestOf(await ownerSession(f));
  const gateway = new PostgresWorkflowGateway(
    review.runtime,
    INVENTORY_WRITE_INVARIANTS,
  );
  let now = new Date();
  const lines: string[] = [];
  /** The process that runs programs, as `staff programs` starts it. */
  const programs = () =>
    openStaffPrograms({
      realm: f.realm,
      workerDatabaseUrl: review.databaseUrl('north_star_workflow_worker'),
      runtimeDatabaseUrl: review.databaseUrl('north_star_runtime'),
      report: (line) => lines.push(line),
      businessClock: () => now,
      looksEvery: 200,
    });
  /** The words of a workflow and its examples, kept as its author writes them. */
  const written = async (made: FlowMade) => {
    const owner = await ownerNow();
    const sdk = generateWorkflowSdk(
      await gateway.loadView(owner),
      made.grants,
      undefined,
      undefined,
      made.trigger as never,
    );
    const bodyDigest = await withTrustedRequestTransaction(
      review.runtime,
      owner,
      (client) =>
        storeWorkflowBundle(client, owner, {
          body: made.body,
          executable: compileWorkflowBody(made.body, sdk).executable,
          authoredBy: owner.principalId,
          fixtures: made.fixtures as never,
        }),
    );
    return {
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId: made.workflowId,
        trigger: made.trigger,
        bodyDigest,
        grants: made.grants,
      },
    };
  };
  /** NOT IN THE PRODUCT (the record, "Before it opens"): nobody can give the
   * robot of a workflow a right. */
  const robotMay = async (
    workflowId: string,
    rights: readonly (readonly [type: string, action: string])[],
  ) =>
    provisionLocalDemoAuthorization(
      f.pool,
      {
        tenantId,
        environmentId,
        principalId: workflowAutomationPrincipal(
          tenantId,
          environmentId,
          workflowId,
        ),
      },
      rights.map(([type, action]) => ({
        action,
        permissionId: `northstar.app:permission.custom_${type}_${action}`,
        resourceId: entity(type),
      })) as never,
      `flow-${workflowId}`,
    );
  return {
    f,
    who,
    ownerNow,
    scope,
    lines,
    programs,
    written,
    robotMay,
    /** Drafted for the signed-in owner by their assistant's channel. */
    draft: async (change: unknown) =>
      review.draftByAi(change, await ownerNow()),
    later: (milliseconds: number) => {
      now = new Date(now.getTime() + milliseconds);
    },
    run: async (workflowId: string) =>
      (
        await f.pool.query<{ status: string; reason: string | null }>(
          `SELECT status, reason FROM platform.workflow_runs WHERE workflow_id=$1 ORDER BY created_at DESC`,
          [workflowId],
        )
      ).rows,
  };
}
export type ProgramsWalk = Awaited<ReturnType<typeof programsWalk>>;
