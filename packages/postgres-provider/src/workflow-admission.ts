import {
  workflowTrace,
  type WorkflowTrace,
} from '../../canonical-model/src/workflow-picture.js';
import {
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import type { CompileSuccess } from '@north-star/compiler';
import type { MintedUuid } from '@north-star/platform-runtime';
import {
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';
import { CompanyCodeNoRoom } from './company-code-place.js';
import { readWorkflowBundle, verifyWorkflowBundle } from './workflow-bundle.js';
import { SandboxFailure } from '../../customization/src/sandbox.js';
import { workflowTriggerSource } from './workflow-consumer.js';
import {
  sha256,
  WORKFLOW_ENGINE_BUILD,
  WORKFLOW_HOST_VERSION,
  WORKFLOW_SDK_VERSION,
} from './workflow-execution.js';
import { workflowLabels } from './workflow-labels.js';
import { renderWorkflowReview } from './workflow-review.js';
import {
  compileWorkflowUnattendedOperations,
  recordVerifiedWorkflow,
} from './workflow-verification.js';

/**
 * Verification alone may assume the evidence writer. Ordinary request
 * transactions still require the unprivileged runtime login.
 */
export async function withWorkflowVerifierTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  assertTrustedRequestContext(context);
  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('BEGIN');
    const authority = await client.query<{ verified: boolean }>(
      `SELECT current_user = session_user
          AND pg_has_role(session_user, 'north_star_workflow_verifier', 'MEMBER') AS verified`,
    );
    if (!authority.rows[0]?.verified)
      throw new Error(
        'Workflow verification needs the dedicated verifier authority',
      );
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true),
              set_config('north_star.principal_id', $3, true),
              set_config('north_star.request_id', $4, true)`,
      [
        context.tenantId,
        context.environmentId,
        context.principalId,
        context.requestId,
      ],
    );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollback) {
      failure = new AggregateError(
        [error, rollback],
        'Workflow verifier rollback failed',
      );
      throw failure;
    }
    throw error;
  } finally {
    client.release(failure);
  }
}

export type WorkflowBinding = WorkflowDefinition & {
  readonly sdkDigest: string;
};

export interface WorkflowAdmissionCandidate {
  readonly compiledRelease: CompileSuccess;
  readonly releaseId: MintedUuid;
  readonly evidenceId: MintedUuid;
}

export function workflowAutomationPrincipal(
  tenantId: string,
  environmentId: string,
  workflowId: string,
): string {
  const digest = sha256(
    canonicalize([
      'northstar.workflow-principal/v1',
      tenantId,
      environmentId,
      workflowId,
    ]),
  );
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

/** PROGRAMS-SIGNED-1: the review of a program, as Customize shows it to its author,
 * made again from the candidate itself: whoever signs reads this text. */
function programWords(release: CompileSuccess) {
  if (!release.normalizedDefinitionBytes) return undefined;
  const definition = parseNormalizedApplicationPackageJson(
    release.normalizedDefinitionBytes,
  );
  return (
    binding: WorkflowBinding,
    body: string,
    verified: Awaited<ReturnType<typeof verifyWorkflowBundle>>,
  ): string =>
    renderWorkflowReview(
      binding,
      body,
      verified,
      workflowLabels(definition, [binding]),
      new Set(
        Object.keys(
          compileWorkflowUnattendedOperations(
            {
              release: { contentHash: release.releaseRoot },
              artifacts: release.bundle.artifacts,
            },
            binding.grants,
          ),
        ),
      ),
    ).text;
}

export async function verifyWorkflowDefinitions(
  client: PoolClient,
  context: TrustedRequestContext,
  view: RequestRuntimeView,
  bindings: readonly WorkflowBinding[],
  /** The candidate: what it calls things, for the words a person signs. */
  release?: CompileSuccess,
) {
  const words = release && programWords(release);
  const verified: VerifiedDefinition[] = [];
  for (const binding of bindings) {
    const bundle = await readWorkflowBundle(
      client,
      context,
      binding.bodyDigest,
    );
    let compiled;
    try {
      compiled = await verifyWorkflowBundle(
        view,
        binding.grants,
        bundle,
        undefined,
        binding.trigger,
      );
    } catch (error) {
      // CODE-FLOW-1: one that passed in an earlier release rests from now on: it
      // gets no definition, so nothing can start it, and evidence that says so.
      // One that is new, or that could not be tried at all, is refused as before.
      if (
        error instanceof SandboxFailure ||
        // CODE-ROOM-1: tried by nobody, so it neither passed nor failed.
        error instanceof CompanyCodeNoRoom ||
        !(await verifiedBefore(client, context, binding, view.release))
      )
        throw error;
      verified.push({ binding, rests: true });
      continue;
    }
    if (compiled.executable !== bundle.executable)
      throw new Error('Workflow executable does not match the pinned bundle');
    verified.push({
      binding,
      author: bundle.authoredBy,
      executable: Buffer.from(compiled.executable),
      sdkWords: compiled.sdk.declarations,
      drawn: workflowTrace(compiled),
      review: words?.(binding, bundle.body, compiled) ?? null,
    });
  }
  return verified;
}

/** Whether this very workflow, body and grants, passed for another release. */
async function verifiedBefore(
  client: PoolClient,
  context: TrustedRequestContext,
  { workflowId, bodyDigest, grants }: WorkflowBinding,
  { releaseId }: { readonly releaseId: string },
): Promise<boolean> {
  const { rows } = await client.query<{ found: boolean }>(
    `SELECT EXISTS (SELECT FROM platform.workflow_definitions
       WHERE (tenant_id, environment_id, workflow_id, body_digest) = ($1, $2, $3, $4)
         AND grants = $5::jsonb AND release_id <> $6) AS found`,
    [
      context.tenantId,
      context.environmentId,
      workflowId,
      bodyDigest,
      JSON.stringify(grants),
      releaseId,
    ],
  );
  return rows[0]?.found === true;
}

type VerifiedDefinition =
  | { readonly binding: WorkflowBinding; readonly rests: true }
  | {
      readonly binding: WorkflowBinding;
      readonly author: string;
      readonly executable: Buffer;
      readonly sdkWords: string;
      /** For its picture; null: too large for one. */
      readonly drawn: WorkflowTrace | null;
      /** What it does and its whole text, as whoever approves reads it. */
      readonly review: string | null;
    };

export async function persistWorkflowDefinitions(
  client: PoolClient,
  context: TrustedRequestContext,
  candidate: WorkflowAdmissionCandidate,
  verified: readonly VerifiedDefinition[],
): Promise<void> {
  const scope = [
    context.tenantId,
    context.environmentId,
    candidate.releaseId,
  ] as const;
  const record = async (
    workflow: { id: string; digest: string; grants: WorkflowBinding['grants'] },
    result: Buffer,
    review: string | null = null,
  ) => {
    await client.query('SET LOCAL ROLE north_star_workflow_verifier');
    await recordVerifiedWorkflow(
      client,
      {
        artifacts: candidate.compiledRelease.bundle.artifacts,
        release: {
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          releaseId: candidate.releaseId,
          verificationEvidenceId: candidate.evidenceId,
          contentHash: candidate.compiledRelease.releaseRoot,
        },
      },
      workflow,
      result,
      review,
    );
    await client.query('SET LOCAL ROLE north_star_runtime');
  };
  for (const one of verified) {
    const { binding } = one;
    if ('rests' in one) {
      const bytes = restsEvidenceBytes(binding);
      await record(
        {
          id: binding.workflowId,
          digest: sha256(bytes),
          // It may do nothing while it rests.
          grants: { operations: [], queries: [] },
        },
        bytes,
      );
      continue;
    }
    const { author, executable, sdkWords } = one;
    const sdkDeclarationDigest = sha256(sdkWords);
    const executableDigest = sha256(executable);
    const source = workflowTriggerSource(binding.trigger);
    const principal = workflowAutomationPrincipal(
      context.tenantId,
      context.environmentId,
      binding.workflowId,
    );
    await client.query(
      `INSERT INTO platform.workflow_definitions (
        tenant_id, environment_id, release_id, workflow_id, event_type,
        body_digest, executable, executable_digest, sdk_digest, engine_build,
        host_version, sdk_version, automation_principal_id, authored_by, grants,
        record_type, to_state, from_state, fact_id, field_id, schedule, condition, clock, drawn, mail, sdk_words
      ) SELECT $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text,
               $7::bytea, $8::text, $9::text, $10::text, $11::text, $12::text,
               $13::uuid, $14::uuid, $15::jsonb, $16::text, $17::text, $18::text, $19::text,
               $20::text, $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb, $25::jsonb, $26::text
        WHERE NOT EXISTS (
          SELECT 1 FROM platform.workflow_definitions
           WHERE (tenant_id, environment_id, release_id, workflow_id) = ($1, $2, $3, $4)
        )`,
      [
        ...scope,
        binding.workflowId,
        source.eventType,
        binding.bodyDigest,
        executable,
        executableDigest,
        sdkDeclarationDigest,
        WORKFLOW_ENGINE_BUILD,
        WORKFLOW_HOST_VERSION,
        WORKFLOW_SDK_VERSION,
        principal,
        author,
        JSON.stringify(binding.grants),
        source.recordType,
        source.toState,
        source.fromState,
        source.factId,
        source.fieldId,
        source.schedule && JSON.stringify(source.schedule),
        source.condition ? JSON.stringify(source.condition) : null,
        source.clock ? JSON.stringify(source.clock) : null,
        one.drawn && JSON.stringify(one.drawn),
        source.mail ? JSON.stringify(source.mail) : null,
        sdkWords,
      ],
    );
    // Only the verifier's connection can read the authoritative digest.
    await client.query('SET LOCAL ROLE NONE');
    const { rows } = await client.query<{ digest: string }>(
      `SELECT platform.workflow_definition_digest(d) AS digest
        FROM platform.workflow_definitions AS d
       WHERE (tenant_id, environment_id, release_id, workflow_id) = ($1, $2, $3, $4)
         AND (event_type, body_digest, executable_digest, sdk_digest, engine_build, host_version, sdk_version, automation_principal_id, authored_by, grants) =
             ($5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
         AND record_type IS NOT DISTINCT FROM $15::text
         AND to_state IS NOT DISTINCT FROM $16::text
         AND from_state IS NOT DISTINCT FROM $17::text
         AND fact_id IS NOT DISTINCT FROM $18::text
         AND field_id IS NOT DISTINCT FROM $19::text
         AND schedule IS NOT DISTINCT FROM $20::jsonb
         AND condition IS NOT DISTINCT FROM $21::jsonb
         AND clock IS NOT DISTINCT FROM $22::jsonb
         AND mail IS NOT DISTINCT FROM $23::jsonb`,
      [
        ...scope,
        binding.workflowId,
        source.eventType,
        binding.bodyDigest,
        executableDigest,
        sdkDeclarationDigest,
        WORKFLOW_ENGINE_BUILD,
        WORKFLOW_HOST_VERSION,
        WORKFLOW_SDK_VERSION,
        principal,
        author,
        JSON.stringify(binding.grants),
        source.recordType,
        source.toState,
        source.fromState,
        source.factId,
        source.fieldId,
        source.schedule && JSON.stringify(source.schedule),
        source.condition ? JSON.stringify(source.condition) : null,
        source.clock ? JSON.stringify(source.clock) : null,
        source.mail ? JSON.stringify(source.mail) : null,
      ],
    );
    if (!rows[0])
      throw new Error(
        'The persisted workflow definition disagrees with verified code',
      );
    const bindingDigest = rows[0].digest;
    await record(
      { id: binding.workflowId, digest: bindingDigest, grants: binding.grants },
      workflowEvidenceBytes(binding, executableDigest, sdkDeclarationDigest),
      one.review,
    );
  }
}

/** That it was tried for this release, did not pass, and rests. */
const restsEvidenceBytes = (binding: WorkflowBinding): Buffer =>
  Buffer.from(canonicalize({ kind: 'workflowRests', binding }));

function workflowEvidenceBytes(
  binding: WorkflowBinding,
  executableDigest: string,
  sdkDeclarationDigest: string,
): Buffer {
  return Buffer.from(
    canonicalize({
      kind: 'workflowReplayPassed',
      binding,
      executableDigest,
      sdkDeclarationDigest,
    }),
  );
}

export async function assertWorkflowEvidence(
  client: PoolClient,
  context: TrustedRequestContext,
  evidenceId: MintedUuid,
  releaseRoot: string,
  bindings: readonly WorkflowBinding[],
): Promise<void> {
  const { rows } = await client.query<{
    workflow_id: string;
    event_type: string;
    record_type: string | null;
    to_state: string | null;
    from_state: string | null;
    fact_id: string | null;
    field_id: string | null;
    schedule: unknown;
    condition: unknown;
    clock: unknown;
    mail: unknown;
    /** Null: there is no definition. */
    body_digest: string | null;
    executable_digest: string;
    sdk_digest: string;
    grants: unknown;
    result_bytes: Buffer;
    matches: boolean;
  }>(
    `SELECT e.workflow_id, d.body_digest, d.event_type, d.record_type, d.to_state, d.from_state, d.fact_id, d.field_id, d.schedule, d.condition, d.clock, d.mail, d.executable_digest, d.sdk_digest, d.grants,
       e.result_bytes, e.binding_digest = platform.workflow_definition_digest(d) AS matches
     FROM platform.workflow_verification_evidence e
     LEFT JOIN platform.workflow_definitions d
       ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) =
          (e.tenant_id, e.environment_id, e.verified_release_id, e.workflow_id)
    WHERE (e.tenant_id, e.environment_id, e.verification_evidence_id, e.verified_release_root) = ($1, $2, $3, $4)`,
    [context.tenantId, context.environmentId, evidenceId, releaseRoot],
  );
  const byId = new Map(rows.map((row) => [row.workflow_id, row]));
  if (
    rows.length !== bindings.length ||
    bindings.some((binding) => {
      const row = byId.get(binding.workflowId);
      // CODE-FLOW-1: it rests: it has no definition, and the evidence says so.
      if (row && row.body_digest === null)
        return !row.result_bytes.equals(restsEvidenceBytes(binding));
      return (
        !row?.matches ||
        row.body_digest !== binding.bodyDigest ||
        row.event_type !== workflowTriggerSource(binding.trigger).eventType ||
        row.record_type !== workflowTriggerSource(binding.trigger).recordType ||
        row.to_state !== workflowTriggerSource(binding.trigger).toState ||
        row.from_state !== workflowTriggerSource(binding.trigger).fromState ||
        row.fact_id !== workflowTriggerSource(binding.trigger).factId ||
        row.field_id !== workflowTriggerSource(binding.trigger).fieldId ||
        canonicalize(row.schedule) !==
          canonicalize(workflowTriggerSource(binding.trigger).schedule) ||
        canonicalize(row.condition) !==
          canonicalize(
            workflowTriggerSource(binding.trigger).condition ?? null,
          ) ||
        canonicalize(row.clock) !==
          canonicalize(workflowTriggerSource(binding.trigger).clock ?? null) ||
        canonicalize(row.mail) !==
          canonicalize(workflowTriggerSource(binding.trigger).mail ?? null) ||
        canonicalize(row.grants) !== canonicalize(binding.grants) ||
        !row.result_bytes.equals(
          workflowEvidenceBytes(binding, row.executable_digest, row.sdk_digest),
        )
      );
    })
  )
    throw new Error(
      'Workflow verification evidence is incomplete or does not match the candidate',
    );
}
