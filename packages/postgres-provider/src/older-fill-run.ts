/**
 * CHANGE-FILL-2/3. A closed run for one person and one company. No queue,
 * background continuation or jobs a person can find on a page. By default
 * everything except business receipts lives on this server. Only an explicit
 * confirmation with a private ticket store can be resumed on another one.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { stillMissingText } from './module-runtime-interpreter.js';
import {
  countOlderFill,
  hiddenForFill,
  NoFillPerson,
  personFilling,
  requireFillPerson,
  type FillEntity,
  type FillQueries,
  type OlderFill,
  type OlderFillPreview,
} from './older-fill.js';
import { readersOfOlderFill } from './older-fill-readers.js';
import {
  approveFill,
  fillInput,
  isStoredFillRefusal,
  markFill,
  openFill,
  takeFill,
  type FillApproval,
  type FillPosition,
  type FillStorage,
} from './older-fill-store.js';
import {
  commitRecordWrites,
  recordWriterRequestKey,
  withRecordWriterChildRequest,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  holdBusinessWriteFence,
  isBusinessWriteFenceRefusal,
} from './write-fence.js';

const unavailable = Object.freeze({ status: 'unavailable' } as const);
type No = typeof unavailable;
export interface OlderFillReview {
  readonly status: 'reviewed';
  readonly question: OlderFill;
  readonly counts: Extract<OlderFillPreview, { status: 'counted' }>;
  readonly readers: readonly string[];
}
export interface OlderFillJob {
  readonly status: 'started';
}
export interface OlderFillProgress {
  readonly status: 'working' | 'done';
  readonly applied: number;
  readonly skipped: number;
}

type Row = { readonly recordId: string; readonly revision: number };
interface Review {
  readonly scope: string;
  readonly epoch: string;
  readonly seen: OlderFillReview;
  readonly entity: FillEntity;
  job?: OlderFillJob;
  confirming?: Promise<OlderFillJob>;
}
interface Run {
  readonly review: Review;
  readonly id: string;
  readonly rows: readonly Row[];
  readonly stored?: FillStorage;
  readonly total: number;
  busy: boolean;
  applied: number;
  skipped: number;
}
const scopeOf = (view: RequestRuntimeView) =>
  JSON.stringify([
    view.tenantId,
    view.environmentId,
    view.principalId,
    view.pointer.pointerId,
    view.pointer.fence,
    view.release.releaseId,
    view.release.contentHash,
  ]);

// A refusal after invocation must unwind the child's ordinary save too.
class StopFill extends Error {}

export class OlderFillRuns {
  readonly #reviews = new WeakMap<OlderFillReview, Review>();
  readonly #jobs = new WeakMap<OlderFillJob, Run>();
  constructor(
    private readonly pool: Pool,
    private readonly queries: FillQueries,
    private readonly operations: Pick<
      SemanticOperationGateway,
      'previewEligibility' | 'invoke'
    >,
    private readonly mediation: Pick<
      SemanticOperationMediationAuthority,
      'issueInvocation'
    >,
    private readonly snapshot: <T>(work: () => Promise<T>) => Promise<T>,
    private readonly plain: (
      operation: RegisteredOperationDefinition,
    ) => boolean,
    private readonly approval?: FillApproval,
  ) {}

  #scan(view: RequestRuntimeView, question: OlderFill, gather: boolean) {
    return this.snapshot(async () => {
      // Only IDs and their revisions survive a page, and only at start.
      // A retried snapshot starts with an empty set.
      const rows: Row[] = [];
      let design: unknown;
      const selected: { entity?: FillEntity; readers?: readonly string[] } = {};
      const counts = await countOlderFill(
        this.pool,
        view,
        question,
        this.queries,
        this.operations,
        this.plain,
        {
          inspect: (verified) => {
            design = verified;
          },
          checked: (entity) => {
            const readers = readersOfOlderFill(
              design,
              entity,
              question.fieldId,
              question.operationId,
              question.queryId,
            );
            if (!readers) return false;
            selected.readers = readers;
            selected.entity = entity;
            return true;
          },
          eligible: (recordId, revision) => {
            if (gather) rows.push({ recordId, revision });
          },
        },
      );
      const { entity, readers } = selected;
      return counts.status === 'counted' && entity && readers
        ? { counts, entity, readers, rows, design }
        : null;
    });
  }

  async review(
    view: RequestRuntimeView,
    ask: OlderFill,
  ): Promise<OlderFillReview | No> {
    const { company, fieldId, queryId, operationId, value } = ask;
    const question = Object.freeze({
      company,
      fieldId,
      queryId,
      operationId,
      value,
    });
    const scan = await this.#scan(view, question, false).catch(
      (error: unknown) => {
        if (error instanceof NoFillPerson) return null;
        throw error;
      },
    );
    if (!scan || scan.counts.eligible === 0) return unavailable;
    const seen: OlderFillReview = Object.freeze({
      status: 'reviewed',
      question,
      counts: Object.freeze(scan.counts),
      readers: Object.freeze(scan.readers),
    });
    this.#reviews.set(seen, {
      scope: scopeOf(view),
      epoch: view.entryPolicyVersion,
      seen,
      entity: scan.entity,
    });
    return seen;
  }

  async #allowed(view: RequestRuntimeView, review: Review) {
    const { question } = review.seen;
    const hidden = await hiddenForFill(
      view,
      question,
      this.queries,
      this.operations,
    );
    return (
      hidden !== null &&
      !hidden.has(question.fieldId) &&
      !review.entity.columns.some(
        (column) =>
          column.fieldContract.fieldKind === 'enumFieldType' &&
          hidden.has(column.canonicalFieldId),
      ) &&
      !review.entity.derivedStateFields.some((one) => hidden.has(one.fieldId))
    );
  }

  // Take the same two locks as a file import. A fresh authority check
  // cannot be carried past a later change of release or policy.
  async #hold(client: PoolClient, view: RequestRuntimeView, company: string) {
    if (
      !(await holdBusinessWriteFence(client, {
        ...view.pointer,
        releaseId: view.release.releaseId,
      }))
    )
      return false;
    const epoch = await client.query<{ version: string }>(
      'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
      [view.tenantId, view.environmentId],
    );
    if (
      currentPolicyVersionOf(epoch.rows[0]?.version) !== view.entryPolicyVersion
    )
      return false;
    await requireFillPerson(client, company);
    return true;
  }

  #retire(review: Review): No {
    if (review.job) this.#jobs.delete(review.job);
    this.#reviews.delete(review.seen);
    return unavailable;
  }

  async start(
    view: RequestRuntimeView,
    seen: OlderFillReview,
  ): Promise<OlderFillJob | No> {
    const review = this.#reviews.get(seen);
    if (
      !review ||
      review.confirming ||
      review.scope !== scopeOf(view) ||
      !personFilling(view)
    )
      return unavailable;
    // Someone else cannot cancel this person's work. Once the actual
    // person loses access, a later grant requires another review.
    try {
      if (!(await this.#allowed(view, review))) return this.#retire(review);
      const fresh = review.job
        ? null
        : await this.#scan(view, seen.question, true);
      if (!review.job && (!fresh || fresh.counts.review !== seen.counts.review))
        return this.#retire(review);
      if (
        !(await withTrustedRequestTransaction(
          this.pool,
          trustedContextForRequestRuntimeView(view),
          (client) => this.#hold(client, view, seen.question.company),
        ))
      )
        return this.#retire(review);
      if (!this.#reviews.has(seen) || review.confirming) return unavailable;
      // A racing start can have finished during either read. Assignment is
      // synchronous. No second job can be made for this server-held review.
      if (review.job) return review.job;
      if (!fresh || fresh.rows.length !== seen.counts.eligible)
        return unavailable;
      const job: OlderFillJob = Object.freeze({ status: 'started' });
      this.#jobs.set(job, {
        review,
        id: randomUUID(),
        rows: fresh.rows,
        total: fresh.rows.length,
        busy: false,
        applied: 0,
        skipped: 0,
      });
      review.job = job;
      return job;
    } catch (error) {
      if (
        error instanceof NoFillPerson ||
        error instanceof SemanticOperationPolicyDeniedError
      )
        return this.#retire(review);
      throw error;
    }
  }

  #restore(
    review: Review,
    stored: FillStorage,
    position: FillPosition,
  ): OlderFillJob {
    const job: OlderFillJob = Object.freeze({ status: 'started' });
    this.#jobs.set(job, {
      review,
      stored,
      id: stored.id,
      rows: [],
      busy: false,
      ...position,
    });
    review.job = job;
    return job;
  }

  // Unlike the process-only start, confirmation needs a private host
  // capable of keeping an opaque ticket through a lost COMMIT reply.
  async confirm(
    view: RequestRuntimeView,
    seen: OlderFillReview,
    keep: (ticket: Buffer) => Promise<void>,
  ): Promise<OlderFillJob | No> {
    const review = this.#reviews.get(seen);
    const issuer = this.approval;
    if (
      !issuer ||
      !review ||
      !personFilling(view) ||
      review.scope !== scopeOf(view)
    )
      return unavailable;
    try {
      const currentRights = await this.#allowed(view, review);
      if (review.epoch !== view.entryPolicyVersion || !currentRights)
        throw new StopFill();
      const transaction = <T>(work: (client: PoolClient) => Promise<T>) =>
        withTrustedRequestTransaction(
          this.pool,
          trustedContextForRequestRuntimeView(view),
          async (client) => {
            if (
              !(await this.#hold(client, view, seen.question.company)) ||
              !this.#reviews.has(seen)
            )
              throw new StopFill();
            return work(client);
          },
        );
      if (review.confirming) {
        const job = await review.confirming;
        const stored = this.#jobs.get(job)?.stored;
        if (!stored) throw new StopFill();
        await transaction((client) => takeFill(client, stored, 0));
        return job;
      }
      if (review.job) return unavailable;
      // Assign before the first await in this caller. A competing explicit
      // confirmation rechecks the same job. It cannot issue a second grant.
      review.confirming = (async () => {
        const scan = await this.#scan(view, seen.question, true);
        if (
          !scan ||
          scan.counts.review !== seen.counts.review ||
          scan.rows.length !== seen.counts.eligible ||
          !this.#reviews.has(seen) ||
          review.job
        )
          throw new StopFill();
        const approved = await approveFill(
          issuer,
          view,
          seen.question,
          scan.entity.entityId,
          scan.readers,
          scan.rows,
          scan.design,
          seen.counts.review,
          keep,
        );
        await transaction((client) => approved.start(client));
        if (!this.#reviews.has(seen)) throw new StopFill();
        return this.#restore(review, approved.store, {
          total: scan.rows.length,
          applied: 0,
          skipped: 0,
        });
      })();
      return await review.confirming;
    } catch (error) {
      this.#retire(review);
      if (
        error instanceof StopFill ||
        error instanceof NoFillPerson ||
        isStoredFillRefusal(error) ||
        error instanceof SemanticOperationPolicyDeniedError ||
        isBusinessWriteFenceRefusal(error)
      )
        return unavailable;
      throw error;
    }
  }

  // A restart presents the original ticket and exact question. The fresh
  // read proves this person may still see the whole list and answer. No
  // scanned row can be substituted for a changed or missing approved one.
  async resume(
    view: RequestRuntimeView,
    ask: OlderFill,
    ticket: Buffer,
  ): Promise<OlderFillJob | No> {
    if (!this.approval || !personFilling(view)) return unavailable;
    const saved = Buffer.from(ticket);
    const { company, queryId, fieldId, operationId, value } = ask;
    const question = Object.freeze({
      company,
      queryId,
      fieldId,
      operationId,
      value,
    });
    try {
      const scan = await this.#scan(view, question, true);
      if (!scan) return unavailable;
      const stored = openFill(
        view,
        question,
        scan.entity.entityId,
        scan.readers,
        scan.rows,
        saved,
      );
      const { position } = await withTrustedRequestTransaction(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          if (!(await this.#hold(client, view, company))) throw new StopFill();
          return takeFill(client, stored, 0);
        },
      );
      if (!position) return unavailable;
      return this.#restore(
        {
          scope: scopeOf(view),
          epoch: view.entryPolicyVersion,
          entity: scan.entity,
          seen: {
            status: 'reviewed',
            question,
            readers: scan.readers,
            counts: scan.counts,
          },
        },
        stored,
        position,
      );
    } catch (error) {
      if (
        error instanceof StopFill ||
        error instanceof NoFillPerson ||
        isStoredFillRefusal(error) ||
        error instanceof SemanticOperationPolicyDeniedError ||
        isBusinessWriteFenceRefusal(error)
      )
        return unavailable;
      throw error;
    }
  }

  async next(
    view: RequestRuntimeView,
    job: OlderFillJob,
  ): Promise<OlderFillProgress | No> {
    const run = this.#jobs.get(job);
    if (
      !run ||
      run.busy ||
      run.review.scope !== scopeOf(view) ||
      !personFilling(view)
    )
      return unavailable;
    run.busy = true;
    try {
      if (!(await this.#allowed(view, run.review))) throw new StopFill();
      const at = run.applied + run.skipped;
      const stored = run.stored;
      if (stored && run.review.epoch !== view.entryPolicyVersion)
        throw new StopFill();
      const saved = await commitRecordWrites(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        randomUUID(),
        async (client) => {
          if (
            !(await this.#hold(
              client,
              view,
              run.review.seen.question.company,
            )) ||
            !this.#jobs.has(job)
          )
            throw new StopFill();
          const taken = stored
            ? await takeFill(client, stored, at === run.total ? 0 : at + 1)
            : undefined;
          if (taken?.position) return taken.position;
          const row = taken?.row ?? run.rows[at];
          if (!row) {
            if (stored) throw new StopFill();
            return false;
          }
          const { recordId, revision } = row;
          const { entity, seen } = run.review;
          const { operationId, company, fieldId, value } = seen.question;
          if (
            !(await stillMissingText(
              client,
              entity,
              company,
              fieldId,
              recordId,
              revision,
            ))
          ) {
            if (stored) throw new StopFill();
            return false;
          }
          const result = await withRecordWriterChildRequest(
            view,
            (child) =>
              this.operations.invoke(
                child as never,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: fillInput(row, seen.question),
                  idempotencyKey: recordWriterRequestKey(
                    'commit',
                    run.id,
                    1,
                    at + 1,
                    1,
                  ),
                  confirmationGrant: null,
                },
                this.mediation.issueInvocation(child as never, 'UI', company),
              ),
            'each',
            { company, operationId, recordId },
          );
          if (
            result.outcome !== 'succeeded' ||
            !result.trust ||
            result.readBack?.recordId !== recordId ||
            result.readBack.entityId !== entity.entityId ||
            result.readBack.revision !== revision + 1 ||
            result.readBack.values[fieldId] !== value
          )
            throw new StopFill();
          if (stored)
            return markFill(client, stored, at + 1, result.trust.invocationId);
          return true;
        },
      );
      if (typeof saved === 'object') {
        run.applied = saved.applied;
        run.skipped = saved.skipped;
      } else if (run.rows[at]) {
        if (saved) run.applied++;
        else run.skipped++;
      }
      return {
        status: run.applied + run.skipped === run.total ? 'done' : 'working',
        applied: run.applied,
        skipped: run.skipped,
      };
    } catch (error) {
      this.#retire(run.review);
      if (
        error instanceof NoFillPerson ||
        error instanceof StopFill ||
        isStoredFillRefusal(error) ||
        error instanceof SemanticOperationPolicyDeniedError ||
        isBusinessWriteFenceRefusal(error)
      )
        return unavailable;
      throw error;
    } finally {
      run.busy = false;
    }
  }
}
