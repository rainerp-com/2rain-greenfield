import {
  attestImportDecision,
  requireImportReview,
  submittedImportTerms,
} from './record-import-decision.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  ReleasedRecordImportSchema,
  type ReleasedRecordImport,
} from '../../canonical-model/src/schemas.js';
import {
  RecordImportRefusal,
  type ImportReviewTerms,
  type ImportTaskState,
  type RecordImportGateway,
} from '../../runtime/src/record-import.js';
import {
  assertRequestRuntimeView,
  authorizeCurrentPolicy,
  issueLegalEntityReadScope,
  LegalEntityReadScopePolicyDeniedError,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type TrustedSemanticOperationInvocation,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import type { DocumentScanner } from './document-content.js';
import {
  CSV_LIMITS,
  readImportCsv,
  RecordImportInputError,
} from './record-import-csv.js';
import {
  bindImportColumns,
  suggestImportMapping,
} from './record-import-mapping.js';
import {
  evaluateScalarRecordRows,
  importRecordReader,
  type RehearsalRow,
} from './record-import-rehearsal.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  commitRecordWrites,
  rehearseRecordWrites,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const missing = () => new RecordImportRefusal('import.notFound');
const changed = () => new RecordImportRefusal('import.reviewChanged');
type View = RequestRuntimeView;
interface Target {
  id: string;
  company: string;
  scope: LegalEntityReadScope;
  declaration: ReleasedRecordImport;
  provisional: readonly (readonly string[])[];
  readBackQueryId: string;
}
interface Job {
  job_id: string;
  revision: number;
  first_row: number;
  record_ids: string[];
  artifact_sha256: string;
  original_bytes: Buffer;
  mapping: (string | null)[] | null;
  latest_attempt: string | null;
  attempt_mode: string | null;
  receipt_terms: ImportReviewTerms | null;
  outcome: string | null;
  findings: RehearsalRow[] | null;
  review_terms: ImportReviewTerms | null;
  receipt_id: string | null;
  row_links: { row: number; recordId: string }[] | null;
}
const row = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export class PostgresRecordImportGateway implements RecordImportGateway {
  constructor(
    private readonly pool: Pool,
    private readonly scannerPool: Pool,
    private readonly approvalPool: Pool,
    private readonly scanner: DocumentScanner,
    private readonly operations: SemanticOperationGateway,
    private readonly queries: SemanticQueryGateway,
    private readonly mediation: SemanticOperationMediationAuthority,
    private readonly policy: CurrentPolicyGateway,
  ) {}

  private async target(
    view: View,
    id: string,
    company: string,
    action: string,
  ): Promise<Target> {
    assertRequestRuntimeView(view);
    if (!uuid.test(company)) throw missing();
    const surfaces = row(view.projections.surface.payload).surfaces;
    const surface =
      Array.isArray(surfaces) &&
      surfaces
        .map(row)
        .find(
          (s) =>
            s.surfaceId === id &&
            s.archetype === 'task' &&
            s.lifecycle === 'active',
        );
    if (!surface) throw missing();
    const parsed = ReleasedRecordImportSchema.safeParse(surface.recordImport);
    if (!parsed.success) throw missing();
    const catalog =
      action === 'result' ? view.projections.query : view.projections.operation;
    const registrations = row(catalog.payload).recordImportCapabilities;
    const registration =
      Array.isArray(registrations) &&
      registrations
        .map(row)
        .find(
          (r) =>
            r.declarationId === id &&
            r.action === action &&
            r.capabilityId ===
              'northstar.runtime:capability.record_import_' + action,
        );
    if (
      !registration ||
      typeof registration.permissionId !== 'string' ||
      (
        await authorizeCurrentPolicy(
          this.policy,
          view,
          registration.permissionId,
          { legalEntityId: company },
        )
      ).decision !== 'ALLOW'
    )
      throw missing();
    const create = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((o) => o.operationId === parsed.data.operationId);
    if (
      create?.effect.kind !== 'createRecordEffect' ||
      create.lifecycle !== 'active' ||
      !create.importProvisional ||
      typeof surface.dataSourceQueryId !== 'string'
    )
      throw missing();
    const owner = parsed.data.ownership === 'entityOwned' ? company : null;
    if (
      (await this.queries.previewEligibility(
        view,
        surface.dataSourceQueryId,
        owner,
      )) !== 'eligible' ||
      (await this.queries.previewEligibility(
        view,
        create.readBackQueryId,
        owner,
      )) !== 'eligible' ||
      (await this.operations.previewTaskEligibility(
        view,
        [create.operationId],
        owner,
      )) !== 'eligible'
    )
      throw missing();
    try {
      const scope = await issueLegalEntityReadScope(this.policy, view, [
        company,
      ]);
      return {
        id,
        company,
        scope,
        readBackQueryId: create.readBackQueryId,
        declaration: parsed.data,
        provisional: create.importProvisional,
      };
    } catch (error) {
      if (error instanceof LegalEntityReadScopePolicyDeniedError)
        throw missing();
      throw error;
    }
  }

  private async lockScope(client: PoolClient, view: View, target: Target) {
    await client.query(
      "SELECT set_config('north_star.import_company',$1,true),set_config('lock_timeout','1s',true)",
      [target.company],
    );
    const active = await client.query(
      'SELECT 1 FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2 AND pointer_id=$3 AND release_id=$4 AND fence=$5 FOR SHARE',
      [
        view.tenantId,
        view.environmentId,
        view.pointer.pointerId,
        view.release.releaseId,
        view.pointer.fence,
      ],
    );
    if (!active.rowCount) throw changed();
    const epoch = await client.query<{ version: string }>(
      'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
      [view.tenantId, view.environmentId],
    );
    if (
      currentPolicyVersionOf(epoch.rows[0]?.version) !==
        target.scope.policyVersion ||
      target.scope.policyVersion !== view.entryPolicyVersion
    )
      throw changed();
  }
  private scoped<T>(
    view: View,
    target: Target,
    work: (client: PoolClient) => Promise<T>,
  ) {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (c) => {
        await this.lockScope(c, view, target);
        return work(c);
      },
    );
  }
  private async job(c: PoolClient, view: View, target: Target, id: string) {
    if (!uuid.test(id)) throw missing();
    const result = await c.query<Job>(
      `SELECT j.job_id,j.revision,j.first_row,j.record_ids,j.mapping,j.latest_attempt,
      f.original_bytes,f.artifact_sha256,a.outcome,a.mode AS attempt_mode,a.findings,a.review_terms,r.receipt_id,r.row_links,r.terms AS receipt_terms
      FROM platform.record_import_jobs j JOIN platform.record_import_artifacts f USING(tenant_id,environment_id,company_id,principal_id,artifact_id)
      LEFT JOIN platform.record_import_attempts a ON (a.tenant_id,a.environment_id,a.attempt_id)=(j.tenant_id,j.environment_id,j.latest_attempt)
      LEFT JOIN platform.record_import_receipts r ON (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,j.job_id)
      WHERE j.tenant_id=$1 AND j.environment_id=$2 AND j.company_id=$3 AND j.principal_id=$4 AND j.declaration_id=$5 AND j.job_id=$6
        AND j.release_id=$7 AND j.release_root=$8 AND j.activation_fence=$9`,
      [
        view.tenantId,
        view.environmentId,
        target.company,
        view.principalId,
        target.id,
        id,
        view.release.releaseId,
        view.release.contentHash,
        view.pointer.fence,
      ],
    );
    if (!result.rows[0]) throw missing();
    return result.rows[0];
  }

  async read(
    view: View,
    id: string,
    company: string,
    jobId: string | null,
    editMapping = false,
  ): Promise<ImportTaskState> {
    const target = await this.target(view, id, company, 'result');
    if (jobId === null) return { stage: 'file' };
    const job = await this.scoped(view, target, (c) =>
      this.job(c, view, target, jobId),
    );
    if (job.receipt_id) {
      const get = importRecordReader(
        this.queries,
        view,
        target.scope,
        target.readBackQueryId,
        target.declaration.ownership === 'entityOwned',
      );
      const records = [];
      for (const { row, recordId } of job.row_links ?? []) {
        const current = await get(recordId);
        if (
          current.outcome === 'exact' &&
          current.records[0]?.recordId === recordId
        )
          records.push({ row, recordId });
      }
      return { stage: 'committed', receiptId: job.receipt_id, records };
    }
    if (job.findings && !editMapping)
      return {
        stage: 'review',
        jobId,
        revision: job.revision,
        rows: job.findings,
        terms: job.review_terms,
      };
    const csv = await readImportCsv([job.original_bytes]);
    if (csv.sha256 !== job.artifact_sha256) throw changed();
    const choices =
      job.mapping ??
      suggestImportMapping(csv.headers, target.declaration.fields);
    return {
      stage: 'map',
      jobId,
      revision: job.revision,
      columns: csv.headers.map((header, i) => ({
        header,
        sample: csv.rows[0]![i]!,
        ...(choices[i] === undefined ? {} : { choice: choices[i] }),
      })),
    };
  }
  async submit(
    view: View,
    id: string,
    company: string,
    form: Readonly<Record<string, string>>,
    invocation: TrustedSemanticOperationInvocation,
  ) {
    this.mediation.assertInvocation(view, invocation);
    if (invocation.channel !== 'UI')
      throw new RecordImportRefusal('import.humanDecisionRequired');
    const target = await this.target(
      view,
      id,
      company,
      form.importAction ?? '',
    );
    try {
      if (form.importAction === 'upload')
        return await this.upload(view, target, form.artifact);
      if (form.importAction === 'rehearse')
        return await this.rehearse(view, target, form);
      if (form.importAction === 'confirm')
        return await this.confirm(
          view,
          target,
          invocation,
          submittedImportTerms(form),
        );
      throw new RecordImportRefusal('import.targetUnavailable');
    } catch (error) {
      if (error instanceof RecordImportInputError)
        throw new RecordImportRefusal(error.code);
      throw error;
    }
  }
  private async upload(view: View, target: Target, body: string | undefined) {
    if (!body || body.length > 4 * Math.ceil(CSV_LIMITS.bytes / 3))
      throw new RecordImportRefusal('import.fileTooLarge');
    const bytes = Buffer.from(body, 'base64');
    if (bytes.toString('base64') !== body)
      throw new RecordImportRefusal('import.invalidArtifact');
    const csv = await readImportCsv([bytes]);
    const artifact = randomUUID(),
      jobId = randomUUID();
    // Reserve quota and the exact digest before scanner work. The scanner can
    // only attach bytes to this committed job, under its own login.
    try {
      await this.scoped(view, target, (c) =>
        c.query(
          `INSERT INTO platform.record_import_jobs
      (tenant_id,environment_id,company_id,principal_id,artifact_id,job_id,declaration_id,release_id,release_root,activation_fence,record_ids,shared,artifact_sha256)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            view.tenantId,
            view.environmentId,
            target.company,
            view.principalId,
            artifact,
            jobId,
            target.id,
            view.release.releaseId,
            view.release.contentHash,
            view.pointer.fence,
            csv.rows.map(() => randomUUID()),
            target.declaration.ownership === 'tenantShared',
            csv.sha256,
          ],
        ),
      );
    } catch (error) {
      if (
        row(error).code === 'P0001' &&
        row(error).message === 'import.rateLimited'
      )
        throw new RecordImportRefusal('import.rateLimited');
      throw error;
    }
    const signal = AbortSignal.timeout(30000);
    const verdict = await this.scanner.scan({
      bytes: Uint8Array.from(csv.bytes),
      digest: csv.sha256,
      contentType: 'text/csv',
      signal,
    });
    signal.throwIfAborted();
    if (!verdict.clean || verdict.digest !== csv.sha256)
      throw new RecordImportRefusal('import.scanRefused');
    await this.scannerPool.query(
      'SELECT platform.store_scanned_record_import($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        view.tenantId,
        view.environmentId,
        target.company,
        view.principalId,
        artifact,
        csv.sha256,
        csv.bytes,
        this.scanner.policyVersion,
      ],
    );
    return { jobId };
  }

  private async lockedJob(
    c: PoolClient,
    view: View,
    target: Target,
    jobId: string,
    attempt: string | null,
  ) {
    await this.lockScope(c, view, target);
    const fence = await c.query<{ ok: boolean }>(
      'SELECT platform.lock_record_import_job($1,$2) AS ok',
      [jobId, attempt],
    );
    if (!fence.rows[0]?.ok) throw attempt === null ? missing() : changed();
    return this.job(c, view, target, jobId);
  }

  private async approve(
    view: View,
    target: Target,
    invocation: TrustedSemanticOperationInvocation,
    terms: ImportReviewTerms,
  ) {
    return this.scoped(view, target, async (c) => {
      const job = await this.lockedJob(c, view, target, terms.jobId, null);
      if (job.receipt_id) {
        requireImportReview(terms, job.receipt_terms);
        return { committed: true as const };
      }
      requireImportReview(terms, job.review_terms);
      if (job.attempt_mode === 'commit' && job.outcome === 'running')
        return { committed: false as const, attempt: job.latest_attempt! };
      if (job.attempt_mode !== 'rehearsal' || job.outcome !== 'reviewed')
        throw changed();
      const attempt = await attestImportDecision(
        this.approvalPool,
        this.mediation,
        view,
        invocation,
        target.company,
        job.latest_attempt!,
        terms,
      );
      const claim = await c.query<{ status: string }>(
        "SELECT platform.claim_record_import_attempt($1,$2,$3,'commit',$4) AS status",
        [job.job_id, job.revision, attempt, JSON.stringify(job.mapping)],
      );
      if (claim.rows[0]?.status !== 'running') throw changed();
      await c.query(
        'UPDATE platform.record_import_attempts SET review_terms=$2,findings=$3 WHERE attempt_id=$1',
        [attempt, JSON.stringify(terms), JSON.stringify(job.findings)],
      );
      return { committed: false as const, attempt };
    });
  }

  private async confirm(
    view: View,
    target: Target,
    invocation: TrustedSemanticOperationInvocation,
    terms: ImportReviewTerms,
  ) {
    const approval = await this.approve(view, target, invocation, terms);
    const jobId = terms.jobId;
    if (approval.committed) return { jobId };
    const attempt = approval.attempt;
    try {
      await boundedImportAttempt((onEvaluated) =>
        commitRecordWrites(
          this.pool,
          trustedContextForRequestRuntimeView(view),
          attempt,
          async (c) => {
            const result = await this.reviewedWrites(
              c,
              view,
              target,
              terms,
              attempt,
              onEvaluated,
            );
            if (!result) return;
            await c.query(
              'SELECT platform.finish_record_import($1,$2,$3,$4,$5)',
              [
                jobId,
                attempt,
                attempt,
                JSON.stringify(result.commitInput),
                JSON.stringify(result.links),
              ],
            );
          },
        ),
      );
    } catch (error) {
      // COMMIT may have succeeded before the connection disappeared. Serialize
      // recovery with that writer before recording failure or attempting again.
      const authorized = await this.target(
        view,
        target.id,
        target.company,
        'confirm',
      );
      const recovered = await this.scoped(view, authorized, async (c) => {
        const job = await this.lockedJob(c, view, authorized, jobId, attempt);
        if (job.receipt_id) {
          requireImportReview(terms, job.receipt_terms);
          return true;
        }
        const refusal = publicImportFailure(error);
        await recordImportFailure(c, attempt, refusal);
        return false;
      });
      if (!recovered) throw publicImportFailure(error);
    }
    return { jobId };
  }

  private async reviewedWrites(
    c: PoolClient,
    view: View,
    target: Target,
    terms: ImportReviewTerms,
    attempt: string,
    onEvaluated: (row: number) => void,
  ) {
    const job = await this.lockedJob(c, view, target, terms.jobId, attempt);
    if (job.receipt_id) {
      requireImportReview(terms, job.receipt_terms);
      return null;
    }
    if (job.attempt_mode !== 'commit' || job.outcome !== 'running')
      throw changed();
    requireImportReview(terms, job.review_terms);
    const result = await this.evaluate(
      c,
      'commit',
      view,
      target,
      job,
      attempt,
      onEvaluated,
    );
    if (!result.commitInput) {
      const refusals = result.rows.filter((r) => r.outcome === 'refused');
      throw new RecordImportRefusal(
        refusals[0]?.code ?? 'import.jobRefused',
        undefined,
        undefined,
        undefined,
        refusals,
      );
    }
    requireImportReview(terms, result.commitInput);
    return result;
  }

  private async rehearse(
    view: View,
    target: Target,
    form: Readonly<Record<string, string>>,
  ) {
    const jobId = form.jobId ?? '',
      attempt = randomUUID();
    const status = await this.scoped(view, target, async (c) => {
      const job = await this.job(c, view, target, jobId);
      if (job.receipt_id || String(job.revision) !== form.revision)
        throw changed();
      const csv = await readImportCsv([job.original_bytes]);
      const choices = csv.headers.map((_, i) =>
        form['column-' + (i + 1)] === 'ignore'
          ? null
          : (form['column-' + (i + 1)] ?? ''),
      );
      bindImportColumns(csv.headers, target.declaration.fields, choices);
      return (
        await c.query<{ status: string }>(
          "SELECT platform.claim_record_import_attempt($1,$2,$3,'rehearsal',$4) AS status",
          [jobId, job.revision, attempt, JSON.stringify(choices)],
        )
      ).rows[0]!.status;
    });
    if (status !== 'running') throw new RecordImportRefusal(status);
    try {
      const result = await boundedImportAttempt((onEvaluated) =>
        rehearseRecordWrites(
          this.pool,
          trustedContextForRequestRuntimeView(view),
          attempt,
          async (c) => {
            const job = await this.lockedJob(c, view, target, jobId, attempt);
            return this.evaluate(
              c,
              'rehearsal',
              view,
              target,
              job,
              attempt,
              onEvaluated,
            );
          },
        ),
      );
      await this.scoped(view, target, async (c) => {
        await this.lockedJob(c, view, target, jobId, attempt);
        await c.query(
          'UPDATE platform.record_import_attempts SET findings=$2,review_terms=$3,outcome=$4 WHERE attempt_id=$1',
          [
            attempt,
            JSON.stringify(result.rows),
            result.commitInput ? JSON.stringify(result.commitInput) : null,
            result.commitInput ? 'reviewed' : 'refused',
          ],
        );
      });
    } catch (error) {
      // A deferred SQL refusal is job-wide. Persist a safe code only, after
      // the business transaction and its locks have been released.
      const refusal = publicImportFailure(error);
      await this.scoped(view, target, (c) =>
        recordImportFailure(c, attempt, refusal),
      );
      throw refusal;
    }
    return { jobId };
  }
  private async evaluate(
    c: PoolClient,
    mode: 'rehearsal' | 'commit',
    view: View,
    target: Target,
    job: Job,
    attemptId: string,
    onEvaluated: (row: number) => void,
  ) {
    if (!job.mapping) throw changed();
    const result = await evaluateScalarRecordRows(
      c,
      mode,
      this.operations,
      this.queries,
      this.mediation,
      this.policy,
      view,
      target.scope,
      {
        jobId: job.job_id,
        revision: job.revision,
        attemptId,
        onEvaluated,
        operationId: target.declaration.operationId,
        fields: target.declaration.fields,
        choices: job.mapping,
        artifact: job.original_bytes,
        recordIds: job.record_ids,
        firstRow: job.first_row,
        provisional: target.provisional,
      },
    );
    if (
      result.commitInput &&
      result.commitInput.artifactSha256 !== job.artifact_sha256
    )
      throw changed();
    return result;
  }
}

function publicImportFailure(error: unknown) {
  if (error instanceof RecordImportRefusal) return error;
  const failure = row(error);
  if (
    failure.code === 'P0001' &&
    failure.message === 'import.alreadyCommitted' &&
    typeof failure.detail === 'string' &&
    uuid.test(failure.detail)
  )
    return new RecordImportRefusal('import.alreadyCommitted', failure.detail);
  if (failure.code === 'P0001' && failure.message === 'import.reviewChanged')
    return changed();
  return new RecordImportRefusal('import.jobRefused', undefined, error);
}

async function recordImportFailure(
  client: PoolClient,
  attempt: string,
  refusal: RecordImportRefusal,
) {
  const timedOut = refusal.code === 'import.timeout';
  await client.query(
    "UPDATE platform.record_import_attempts SET outcome=$3,findings=$2,review_terms=NULL WHERE attempt_id=$1 AND outcome='running'",
    [
      attempt,
      JSON.stringify(
        refusal.findings ?? [
          {
            row: 0,
            outcome: timedOut ? 'incomplete' : 'refused',
            code: refusal.code,
            message: timedOut
              ? 'Last evaluated row ' +
                String(refusal.lastEvaluatedRow ?? 0) +
                '. No records were saved.'
              : 'No records were saved.',
          },
        ],
      ),
      timedOut ? 'incomplete' : 'refused',
    ],
  );
}

async function boundedImportAttempt<T>(
  run: (onEvaluated: (row: number) => void) => Promise<T>,
) {
  const parent = requestDeadline.getStore();
  const end = performance.now() + 5000;
  let lastRow = 0;
  const timeout = () =>
    new RecordImportRefusal('import.timeout', undefined, undefined, lastRow);
  const remaining = () => {
    const ms = Math.min(
      Math.ceil(end - performance.now()),
      parent?.() ?? Infinity,
    );
    if (ms <= 0) throw timeout();
    return ms;
  };
  return requestDeadline.run(remaining, async () => {
    for (let attempt = 0; ; attempt++) {
      lastRow = 0;
      try {
        return await run((row) => {
          lastRow = row;
        });
      } catch (error) {
        const failure = row(error);
        const state =
          row(failure.providerMetadata).sqlstate ??
          failure.sqlState ??
          failure.code;
        if (state === '57014' || performance.now() >= end) throw timeout();
        if (attempt || (state !== '40001' && state !== '40P01')) throw error;
        remaining();
      }
    }
  });
}
