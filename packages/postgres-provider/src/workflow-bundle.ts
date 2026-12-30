import { RemovedWorkflowAction } from './workflow-sdk-version.js';
import { canonicalize } from '@north-star/canonical-model';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import type { PoolClient } from 'pg';
import {
  WorkflowBodyBundleSchema,
  WorkflowVerificationResultSchema,
  type WorkflowBodyBundle,
} from '../../customization/src/workflow-draft.js';
import {
  runSandboxRequest,
  type SandboxRunnerOptions,
} from '../../customization/src/sandbox.js';
import type { WorkflowVerificationRequest } from './workflow-draft-worker.js';
import { sha256 } from './workflow-execution.js';
import { MAXIMUM_WORKFLOW_SOURCE_BYTES } from './workflow-isolate.js';
import type { WorkflowReads } from './workflow-engine-reads.js';
import { generateWorkflowSdk, type WorkflowGrants } from './workflow-sdk.js';
import {
  flowEndProblem,
  flowPast,
  flowResultProblem,
} from '../../canonical-model/src/workflow-flow.js';
import { paperToldProblem } from '../../canonical-model/src/paper-fill.js';
import type { WorkflowTrigger } from '../../canonical-model/src/schemas.js';
import { fixtureEventMatchesTrigger } from '../../canonical-model/src/workflow-trigger-events.js';

export async function storeWorkflowBundle(
  client: PoolClient,
  context: TrustedRequestContext,
  bundle: WorkflowBodyBundle,
): Promise<string> {
  const bytes = Buffer.from(canonicalize(bundle));
  if (bytes.length > MAXIMUM_WORKFLOW_SOURCE_BYTES)
    throw new Error('Workflow source and fixtures exceed the bundle limit');
  const digest = sha256(bytes);
  const scope = [context.tenantId, context.environmentId, digest] as const;
  // PostgreSQL rejects ON CONFLICT on tables with immutable UPDATE rules.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `workflow-bundle:${scope.join(':')}`,
  ]);
  await client.query(
    `INSERT INTO platform.workflow_body_blobs (tenant_id, environment_id, body_digest, bundle)
      SELECT $1::uuid, $2::uuid, $3::text, $4::bytea WHERE NOT EXISTS (
        SELECT 1 FROM platform.workflow_body_blobs
         WHERE (tenant_id, environment_id, body_digest) = ($1, $2, $3)
      )`,
    [...scope, bytes],
  );
  return digest;
}

/** The stored body of a workflow is missing, damaged or of a changed format. */
export class WorkflowBundleUnreadable extends Error {}

export async function readWorkflowBundle(
  client: PoolClient,
  context: TrustedRequestContext,
  digest: string,
): Promise<WorkflowBodyBundle> {
  const { rows } = await client.query<{ bundle: Buffer }>(
    `SELECT bundle FROM platform.workflow_body_blobs
      WHERE tenant_id = $1 AND environment_id = $2 AND body_digest = $3`,
    [context.tenantId, context.environmentId, digest],
  );
  const bytes = rows[0]?.bundle;
  if (!bytes || sha256(bytes) !== digest)
    throw new WorkflowBundleUnreadable(
      'Workflow bundle is missing or does not match its digest',
    );
  let bundle: WorkflowBodyBundle;
  try {
    bundle = WorkflowBodyBundleSchema.parse(JSON.parse(bytes.toString()));
  } catch (cause) {
    throw new WorkflowBundleUnreadable('Workflow bundle no longer parses', {
      cause,
    });
  }
  if (canonicalize(bundle) !== bytes.toString())
    throw new WorkflowBundleUnreadable(
      'Workflow bundle bytes are not canonical',
    );
  return bundle;
}

export async function verifyWorkflowBundle(
  view: RequestRuntimeView,
  grants: WorkflowGrants,
  bundle: Pick<WorkflowBodyBundle, 'body' | 'fixtures'>,
  options: SandboxRunnerOptions = {},
  trigger: WorkflowTrigger = 'goodsReceiptPosted',
  known?: WorkflowReads,
) {
  const sdk = generateWorkflowSdk(
    view,
    grants,
    undefined,
    undefined,
    trigger,
    known,
  );
  if (
    bundle.fixtures.some(
      ({ event }) => !fixtureEventMatchesTrigger(event, trigger),
    )
  )
    throw new Error('Workflow fixture event does not match its trigger');
  for (const { effects } of bundle.fixtures)
    for (const [cursor, { call, result }] of effects.entries()) {
      const problem =
        (call as { readonly kind?: unknown }).kind === 'readPaper'
          ? paperToldProblem(result)
          : null;
      if (problem)
        throw new Error(
          `Workflow example, call ${String(cursor + 1)}: ${problem}`,
        );
    }
  if (grants.proposes)
    for (const { effects } of bundle.fixtures) {
      effects.forEach(({ call, result }, cursor) => {
        const problem = flowResultProblem(
          sdk.admitCall(call),
          result,
          cursor,
          flowPast(effects.slice(0, cursor)),
        );
        if (problem)
          throw new Error(
            `Workflow example, call ${String(cursor + 1)}: ${problem}`,
          );
      });
      const left = flowEndProblem(flowPast(effects));
      if (left) throw new Error(`Workflow example: ${left}`);
    }
  const request: WorkflowVerificationRequest = {
    body: bundle.body,
    declarations: sdk.declarations,
    release: sdk.release,
    fixtures: bundle.fixtures.map(({ event, effects }) => ({
      event,
      effects: effects.map(({ call, result }) => ({
        call: sdk.admitCall(call),
        result,
      })),
    })),
  };
  const result = await runSandboxRequest(
    'verifyWorkflowDraft',
    request,
    options,
    { heapLimitMegabytes: 512, wallClockLimitMilliseconds: 30_000 },
    (response) => {
      if (
        typeof response !== 'string' ||
        Buffer.byteLength(response) > 1024 * 1024
      )
        throw new Error('Invalid workflow verification response');
      return WorkflowVerificationResultSchema.parse(JSON.parse(response));
    },
  );
  if (result.status === 'refused') {
    if (result.removedAction) throw new RemovedWorkflowAction();
    throw new Error(result.message);
  }
  if (
    result.coverage.length !== request.fixtures.length ||
    result.journals.length !== request.fixtures.length ||
    request.fixtures.some(({ effects }, i) => {
      const journal = result.journals[i]!;
      const coverage = result.coverage[i]!;
      return (
        journal.length !== effects.length ||
        coverage.length !== effects.length ||
        effects.some(
          ({ call, result: mock }, n) =>
            journal[n]?.request !== canonicalize(call) ||
            journal[n]?.result !== canonicalize(mock) ||
            result.sites[coverage[n]!] === undefined,
        )
      );
    })
  )
    throw new Error(
      'Workflow verification returned an incomplete or mismatched fixture journal',
    );
  return { sdk, ...result };
}

/** Check the effective retained body, including unexercised branches, before an upgrade is staged. */
export async function verifyRetainedWorkflow(
  view: RequestRuntimeView,
  workflow: {
    workflowId: string;
    grants: WorkflowGrants;
    trigger?: WorkflowTrigger;
  },
  bundle: WorkflowBodyBundle,
) {
  try {
    await verifyWorkflowBundle(
      view,
      workflow.grants,
      bundle,
      undefined,
      workflow.trigger,
    );
    return null;
  } catch (error) {
    return error instanceof RemovedWorkflowAction
      ? {
          code: 'REMOVED_ACTION' as const,
          subject: workflow.workflowId,
          expected: 'waitForEvent',
          observed: null,
        }
      : {
          code: 'WORKFLOW_FIXTURE_FAILED' as const,
          subject: workflow.workflowId,
          expected: 'passing fixtures',
          observed: error instanceof Error ? error.message : String(error),
        };
  }
}
