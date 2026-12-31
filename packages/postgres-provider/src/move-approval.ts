/**
 * X30-APPROVAL-BLOCK: the revision image a decision is bound to, the consume
 * step of the generic transition writer, and the apply step of the generic
 * update writer for a staged change (design note
 * docs/design-notes/X30-APPROVAL-BLOCK.md; rulings X1-X7).
 *
 * The image (X7) is the stored header row, every row of each line table it
 * owns (parent-scoped children) and its attachment versions, as PostgreSQL's
 * own jsonb text, in a fixed order. Every column counts, the revision, the
 * archive mark and the company included, so any write to the record, a line
 * or its attachments changes the digest. Linked records (a supplier's terms)
 * are NOT in it: owed before the first tenant.
 *
 * Lock protocol (X4, ADR-0094's global order: existing line -> company ->
 * header -> new lines; no writer takes a header and then an existing line):
 * request, decide and move hold the HEADER row FOR UPDATE (the move's own
 * company read and prior read take it) and never lock an existing line row.
 * The image is read under that lock. Every line writer takes the header FOR
 * SHARE (or stronger) before it writes and holds it to commit (the generic
 * writer's parent guards, a create's relation target read, a line move's
 * header-state read; an attachment's record read), and FOR SHARE conflicts
 * with FOR UPDATE, so the line set is fixed while the image is read: no
 * stale image, and no lock cycle. A staged change locks its own target row
 * (the prior read), then the header FOR UPDATE: line before header.
 */
import { FIGURES_SEEN } from '../../canonical-model/src/credit-limit.js';
import { RULE_WORTH_SEEN } from '../../canonical-model/src/currency-words.js';
import { WORDS_READ } from '../../canonical-model/src/words-agreed.js';
import {
  postsItsRecord,
  postsWhatItMakes,
} from '../../canonical-model/src/linked-step.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';
import {
  approvalStepsAsked,
  type ApprovalAmountNow,
  type CompiledApprovalStep,
} from '../../canonical-model/src/approval-amount.js';
import type { LineOver } from '../../canonical-model/src/approval-lines.js';
import type {
  CoveredValue,
  StepNow,
} from '../../canonical-model/src/approval-steps.js';
import { approvedMoveOf } from '../../runtime/src/approved-move.js';
import type { CompiledApprover } from '../../canonical-model/src/move-approval.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type {
  RegisteredOperationDefinition,
  RegisteredRecordOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { operationRoleNarrowing } from './current-policy.js';
import { boundSteps } from './approval-linked-step.js';
import type { StepDoes } from '../../canonical-model/src/record-hold.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import type { LinkedStepPreview } from '../../runtime/src/semantic-operation-gateway.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

export const MOVE_APPROVAL_IMAGE_VERSION = 'northstar.move-approval-image/v2';
const ARGUMENTS_VERSION = 'northstar.move-approval-arguments/v1';

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** Scope a record lookup to its verified owner when it has one. */
export function approvalCompanyPredicate(
  entity: StorageEntity,
  company: string | null | undefined,
  values: unknown[],
  alias = '',
): string {
  if (!entity.legalEntity || company == null) return '';
  return ` AND ${alias}${quoted(entity.legalEntity.column)} = $${values.push(company)}::uuid`;
}

export interface LockedApprovalRecord {
  /** The record's stored company; null for a shared record type. */
  readonly company: string | null;
  readonly revision: number;
  readonly archived: boolean;
  /** The stored lifecycle state, when asked for. */
  readonly state: string | null;
}

/** The record (header) row FOR UPDATE, with what the approval needs of it. */
export async function lockApprovalRecord(
  client: PoolClient,
  entity: StorageEntity,
  recordId: string,
  company?: string | null,
  stateFieldId: string | null = null,
): Promise<LockedApprovalRecord | null> {
  const state = stateFieldId
    ? entity.columns.find((column) => column.canonicalFieldId === stateFieldId)
    : undefined;
  if (stateFieldId && !state)
    throw new Error('an approval names a state field its record type lacks');
  const values: unknown[] = [recordId];
  const result = await client.query<{
    company: string | null;
    revision: string;
    archived: boolean;
    state: string | null;
  }>(
    `SELECT ${entity.legalEntity ? `r.${quoted(entity.legalEntity.column)}::text` : 'NULL::text'} AS company,
            r.${quoted(entity.optimisticRevision.column)}::text AS revision,
            r.${quoted(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
            ${state ? `r.${quoted(state.physicalName)}::text` : 'NULL::text'} AS state
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values, 'r.')}
      LIMIT 2 FOR UPDATE`,
    values,
  );
  const row = result.rows[0];
  if (!row || result.rows.length !== 1) return null;
  return {
    company: row.company,
    revision: Number(row.revision),
    archived: row.archived,
    state: row.state,
  };
}

export interface MoveApprovalImage {
  readonly digest: string;
  /** The record's stored company; null for a shared record type. */
  readonly company: string | null;
}

/**
 * The header's image. The caller holds the header row FOR UPDATE; the line
 * rows are read without a lock under it (X4).
 */
export async function moveApprovalImage(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  recordId: string,
  company: string | null,
): Promise<MoveApprovalImage | null> {
  const headerValues: unknown[] = [recordId];
  const header = await client.query<{ image: string; company: unknown }>(
    `SELECT to_jsonb(r)::text AS image,
            ${entity.legalEntity ? `r.${quoted(entity.legalEntity.column)}::text` : 'NULL::text'} AS company
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, headerValues, 'r.')}`,
    headerValues,
  );
  const row = header.rows[0];
  if (!row) return null;
  const parts: unknown[] = [
    MOVE_APPROVAL_IMAGE_VERSION,
    entity.entityId,
    recordId,
    row.image,
  ];
  const lineRelations = storage.relations
    .filter(
      (relation) =>
        relation.ownership === 'parentScopedChild' &&
        relation.targetEntityId === entity.entityId &&
        relation.sourceEntityId !== entity.entityId,
    )
    .sort((a, b) => (a.relationId < b.relationId ? -1 : 1));
  for (const relation of lineRelations) {
    const source = storage.entities.find(
      (candidate) => candidate.entityId === relation.sourceEntityId,
    );
    if (!source) throw new Error('a line relation names no stored entity');
    const lineValues: unknown[] = [recordId];
    const lines = await client.query<{ image: string }>(
      `SELECT to_jsonb(l)::text AS image
         FROM north_star_module.${quoted(source.physicalTableName)} AS l
        WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
          AND l.environment_id = north_star_internal.trusted_environment_id()
          AND l.${quoted(relation.relationColumn.physicalName)} = $1${approvalCompanyPredicate(source, company, lineValues, 'l.')}
        ORDER BY l.${quoted(source.recordIdentity.column)}`,
      lineValues,
    );
    parts.push(
      relation.relationId,
      lines.rows.map((line) => line.image),
    );
  }
  // X7: the record's attachment versions (a new file version re-images it).
  const attachments = await client.query<{ image: string }>(
    'SELECT north_star_internal.move_approval_attachments($1, $2::uuid, $3::uuid) AS image',
    [entity.entityId, recordId, company],
  );
  parts.push('attachments', attachments.rows[0]?.image ?? '[]');
  return {
    digest: sha256(JSON.stringify(parts)),
    company: typeof row.company === 'string' ? row.company : null,
  };
}

/** One row's own image: the target of a staged change. */
export async function rowImage(
  client: PoolClient,
  entity: StorageEntity,
  recordId: string,
  company: string | null,
): Promise<string | null> {
  const values: unknown[] = [recordId];
  const result = await client.query<{ image: string }>(
    `SELECT to_jsonb(r)::text AS image
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values, 'r.')}`,
    values,
  );
  const image = result.rows[0]?.image;
  return image === undefined
    ? null
    : sha256(
        JSON.stringify([
          MOVE_APPROVAL_IMAGE_VERSION,
          entity.entityId,
          recordId,
          image,
        ]),
      );
}

/**
 * BOOKING-EDGES-1: a step that takes a bookable record or lets it go is bound
 * with what it does and the record it is about now, which an exchange changes
 * without a change of the record that is approved. Every other step keeps its
 * bytes (`approval-linked-step.ts`).
 */
export type BoundStep = CompiledLinkedStep & {
  readonly does?: Exclude<StepDoes, 'other'>;
  readonly about?: string | null;
};

/** STEPS-2: the digest of each posting step's figures, as the review that is
 * approved, or confirmed, showed them. */
function approvedFigures(
  input: unknown,
  steps: readonly CompiledLinkedStep[],
): Readonly<Record<string, string | null>> {
  const told = (input as { linkedSteps?: unknown } | null)?.linkedSteps;
  const reviewed = (Array.isArray(told) ? told : []) as readonly {
    readonly stepId?: unknown;
    readonly shown?: unknown;
  }[];
  return Object.fromEntries(
    steps.filter(postsItsRecord).map(({ stepId }) => {
      const shown = reviewed.find((step) => step.stepId === stepId)?.shown;
      return [stepId, typeof shown === 'string' ? shown : null] as const;
    }),
  );
}

/**
 * X2: what a decision is bound to besides the record: the operation and the
 * reviewed arguments. A move's arguments are its input without the record id
 * and revision (the image binds those); a staged change's are its whole input,
 * the target's expected revision included.
 */
export function approvalArgumentsDigest(
  kind: 'move' | 'change',
  input: unknown,
  resolvedDateTimes?: Readonly<Record<string, unknown>>,
  /**
   * ONE-DOOR-1 (b): the compiled steps the move also does. They are part of
   * what is approved; a move without one keeps its bytes. The reviewed
   * `linkedSteps` input is the presser's own review (the linked record's
   * revision and outcome), checked by the step itself, so it is not bound.
   */
  steps: readonly BoundStep[] = [],
  /** APPROVE-BY-AMOUNT-1: which step of an approval by amount this is, and the
   * amount it is for; every other approval keeps its bytes. */
  approvalStep?: ApprovalStepBinding,
): string {
  const value =
    input && typeof input === 'object' && !Array.isArray(input)
      ? Object.fromEntries(
          Object.entries(input as Record<string, unknown>).filter(
            ([key]) =>
              kind === 'change' ||
              (key !== 'recordId' &&
                key !== 'expectedRevision' &&
                // OUTSIDE-1-A4: what the presser agrees to is theirs, and is
                // judged against the design by the press itself.
                key !== WORDS_READ &&
                // And what its page said it books at home, and by how much it
                // goes over a credit limit: the press asks whether that still
                // holds, and does nothing else.
                key !== RULE_WORTH_SEEN &&
                key !== FIGURES_SEEN &&
                !(steps.length && key === 'linkedSteps')),
          ),
        )
      : {};
  // The operation is bound by its own column, not through this digest, so
  // each binding term is decided by one predicate.
  return sha256(
    canonicalize({
      arguments: value,
      ...(resolvedDateTimes && Object.keys(resolvedDateTimes).length
        ? { resolvedDateTimes }
        : {}),
      ...(steps.length ? { linkedSteps: steps } : {}),
      // STEPS-2: the figures of what a list posts are part of what is approved.
      ...(postsWhatItMakes(steps)
        ? { stepFigures: approvedFigures(input, steps) }
        : {}),
      ...(approvalStep
        ? {
            approvalStep: {
              step: approvalStep.step,
              ...(approvalStep.amount === undefined
                ? {}
                : {
                    amount: approvalStep.amount,
                    currency: approvalStep.currency,
                  }),
              // BILL-CONTROL-1: a yes lets through these lines at these figures.
              ...(approvalStep.over ? { over: approvalStep.over } : {}),
            },
          }
        : {}),
      kind,
      version: ARGUMENTS_VERSION,
    } as never),
  );
}

/**
 * OWNER-APPROVER-1: the approver the pinned release names, as the SQL
 * argument (its staff role key; null when none is named). Always read from
 * the caller's own pinned catalog, never from a stored request.
 */
export function approverArguments(
  approval:
    | {
        readonly approver?: CompiledApprover;
        readonly steps?: readonly CompiledApprovalStep[];
      }
    | undefined,
  /** APPROVE-BY-AMOUNT-1: the step; a design with fewer now keeps its last. */
  step = 1,
): readonly [string | null] {
  if (approval?.steps?.length) {
    const { approver } =
      approval.steps[Math.min(step, approval.steps.length) - 1]!;
    return [approver.kind === 'owner' ? OWNER_APPROVER : approver.roleKey];
  }
  return [approval?.approver?.roleKey ?? null];
}

/** The owner's seat as an approver, to the database; no staff role's key. */
export const OWNER_APPROVER = '@owner';

/** APPROVE-BY-AMOUNT-1: what one step's request is bound to, and shows. */
export interface ApprovalStepBinding {
  readonly step: number;
  /** The last step this amount asks for. */
  readonly of: number;
  /** Absent: the approval goes by no amount. */
  readonly amount?: string;
  readonly currency?: string | null;
  /** BILL-CONTROL-1: the lines over their limit, where one is. */
  readonly over?: readonly LineOver[];
  /** APPROVAL-STEPS-1: a step asked by a condition; the SQL of `approval_steps` reads it. */
  readonly inOrder?: true;
  /** One person may give several steps. */
  readonly several?: true;
  /** What each asked step covers now, by its number: any other request of the
   * record is withdrawn. */
  readonly live?: Readonly<Record<string, string>>;
  /** What the condition read, for what is held after the action. */
  readonly goes?: readonly CoveredValue[];
  readonly because?: StepNow['because'];
  readonly words?: string;
  readonly values?: StepNow['values'];
  readonly unknown?: readonly string[];
  readonly only?: true;
}

const STEP_IMAGE_VERSION = 'northstar.approval-step-image/v1';
/**
 * APPROVAL-STEPS-1: what a yes to one step covers: the whole record, with what
 * the step's condition read of other records; or, where the company says that
 * the yes stays, only what it read. Every older approval: the record.
 */
export function stepImage(
  approval: { readonly inOrder?: unknown },
  now: ApprovalAmountNow | undefined,
  step: number,
  image: MoveApprovalImage,
  entityId: string,
  recordId: string,
  /** The design it is asked under: another one asks again. */
  { release, pointer }: Pick<RequestRuntimeView, 'pointer' | 'release'>,
): string {
  const at = approval.inOrder ? now?.steps?.[step - 1] : undefined;
  return at
    ? sha256(
        JSON.stringify([
          STEP_IMAGE_VERSION,
          entityId,
          recordId,
          release.releaseId,
          pointer.fence,
          step,
          at.goes,
          at.only ? null : image.digest,
        ]),
      )
    : image.digest;
}

/** The binding of one step, or nothing for an approval without steps. */
export function approvalStepBinding(
  approval: {
    readonly deciderPermissionId: string;
    readonly amount?: unknown;
    readonly steps?: readonly CompiledApprovalStep[];
    readonly inOrder?: { readonly severalByOne?: true | undefined };
  },
  now: ApprovalAmountNow | undefined,
  step: number,
  of: number,
  /** APPROVAL-STEPS-1: what every asked step covers now. */
  live: Readonly<Record<string, string>> = {},
): ApprovalStepBinding | undefined {
  if (approval.inOrder) {
    const at = now?.steps?.[step - 1];
    return at?.asked
      ? {
          step,
          of,
          inOrder: true,
          ...(approval.inOrder.severalByOne && { several: true as const }),
          live,
          goes: at.goes,
          because: at.because,
          values: at.values,
          ...(at.words !== undefined && { words: at.words }),
          ...(at.unknown && { unknown: at.unknown }),
          ...(at.only && { only: at.only }),
        }
      : undefined;
  }
  return approval.steps?.length &&
    now &&
    (now.amount !== null || !approval.amount)
    ? {
        step,
        of,
        ...(approval.amount
          ? { amount: now.amount!, currency: now.currency }
          : {}),
        ...(now.over?.length ? { over: now.over } : {}),
      }
    : undefined;
}

const MOVES_WITHOUT_STEP = 'north_star.approval_amount_below';
const belowKey = (recordType: string, recordId: string, transition: string) =>
  `${recordType}|${recordId}|${transition};`;

/**
 * Whether this transaction found, under the record's lock, that this very move
 * needs nobody's approval at the amount the record adds up to. The single state
 * writer asks it where it asks for a consumed decision.
 */
export async function movesBelowLimits(
  client: PoolClient,
  recordType: string,
  recordId: string,
  transition: string,
): Promise<boolean> {
  const { rows } = await client.query<{ said: string | null }>(
    'SELECT current_setting($1, true) AS said',
    [MOVES_WITHOUT_STEP],
  );
  return (rows[0]?.said ?? '').includes(
    belowKey(recordType, recordId, transition),
  );
}

/** The decider permission's narrowing in the pinned catalog (X3). */
export function deciderNarrowing(
  view: RequestRuntimeView,
  permissionId: string,
): { readonly deny: boolean; readonly excluded: readonly string[] | null } {
  return operationRoleNarrowing(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    permissionId,
    null,
  );
}

/** The requested operation's own permission's narrowing (X3). */
export function requesterNarrowing(
  view: RequestRuntimeView,
  operation: RegisteredOperationDefinition,
): { readonly deny: boolean; readonly excluded: readonly string[] | null } {
  return operationRoleNarrowing(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    operation.permissionId,
    operation.operationId,
  );
}

/**
 * The move's own transaction consumes one APPROVED decision for exactly this
 * record, company, operation, arguments, release, fence and current image,
 * whose decider still holds the grant in the record's company. False when
 * there is none. The caller holds the header row FOR UPDATE.
 */
export async function consumeMoveApproval(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  request: {
    readonly view: RequestRuntimeView;
    readonly definition: RegisteredOperationDefinition;
    readonly input: unknown;
    readonly resolvedDateTimes?: Readonly<Record<string, unknown>>;
    /**
     * APPROVE-BY-AMOUNT-1: what the record adds up to, read under its lock.
     * `asksEverybody`: release verification, which only sees that the move is
     * refused without a decision.
     */
    readonly amountNow?: () => Promise<ApprovalAmountNow>;
    readonly asksEverybody?: boolean;
  },
  recordId: string,
  company?: string | null,
): Promise<boolean> {
  const move = approvedMoveOf(request.definition);
  if (!move) return true;
  const { approval, transitionId } = move;
  const narrowing = deciderNarrowing(
    request.view,
    approval.deciderPermissionId,
  );
  if (narrowing.deny) return false;
  // Re-take the header lock the move's reads hold (a no-op when held).
  const locked = await lockApprovalRecord(client, entity, recordId, company);
  if (!locked) return false;
  const image = await moveApprovalImage(
    client,
    storage,
    entity,
    recordId,
    locked.company,
  );
  if (!image) return false;
  const now = approval.steps?.length ? await request.amountNow?.() : undefined;
  const asked = request.asksEverybody
    ? (approval.steps ?? [undefined]).map((_, at) => at + 1)
    : approvalStepsAsked(approval, now);
  // An amount nobody can work out is no small amount.
  if (asked === null) return false;
  if (asked.length === 0) {
    await client.query(
      "SELECT set_config($1, coalesce(current_setting($1, true), '') || $2, true)",
      [MOVES_WITHOUT_STEP, belowKey(entity.entityId, recordId, transitionId)],
    );
    return true;
  }
  const bound = await boundSteps(
    client,
    storage,
    request.view,
    request.definition,
    recordId,
  );
  // All the steps or none: a refusal gives back what an earlier one used.
  if (asked.length > 1) await client.query('SAVEPOINT approval_steps');
  for (const step of asked)
    if (
      !(await consumeStep(
        client,
        entity.entityId,
        recordId,
        {
          ...image,
          digest: stepImage(
            approval,
            now,
            step,
            image,
            entity.entityId,
            recordId,
            request.view,
          ),
        },
        request,
        approval,
        approvalArgumentsDigest(
          'move',
          request.input,
          request.resolvedDateTimes,
          bound,
          approvalStepBinding(approval, now, step, asked.at(-1)!),
        ),
        step,
        narrowing.excluded,
      ))
    ) {
      if (asked.length > 1)
        await client.query('ROLLBACK TO SAVEPOINT approval_steps');
      return false;
    }
  // Closed again: what the move writes next is its transaction's own, which the
  // books ask of a document they post.
  if (asked.length > 1) await client.query('RELEASE SAVEPOINT approval_steps');
  return true;
}

/** One approved request, exactly as it was asked for, used by this move. */
export async function consumeStep(
  client: PoolClient,
  entityId: string,
  recordId: string,
  image: MoveApprovalImage,
  request: {
    readonly view: RequestRuntimeView;
    readonly definition: RegisteredOperationDefinition;
  },
  approval: Parameters<typeof approverArguments>[0],
  argumentsDigest: string,
  step: number,
  excluded: readonly string[] | null,
): Promise<boolean> {
  const result = await client.query<{ consumed: boolean }>(
    'SELECT north_star_internal.move_approval_consume($1, $2::uuid, $3::uuid, $4, $5, $6, $7::uuid, $8::bigint, $9, $10::text[], $11) AS consumed',
    [
      entityId,
      recordId,
      image.company,
      request.definition.operationId,
      approvedMoveOf(request.definition)!.transitionId,
      argumentsDigest,
      request.view.release.releaseId,
      request.view.pointer.fence,
      image.digest,
      excluded,
      ...approverArguments(approval, step),
    ],
  );
  return result.rows[0]?.consumed === true;
}

/**
 * X6: set by the approval service while the decider applies one staged
 * change through the operation gateway; read only by the generic update
 * writer for exactly that operation and target record.
 */
export interface StagedChangeApplication {
  readonly approvalId: string;
  readonly operationId: string;
  readonly recordId: string;
  readonly reason: string | null;
  readonly company: string | null;
}
export const stagedChangeApplication =
  new AsyncLocalStorage<StagedChangeApplication>();

export type ChangeApprovalGate =
  | { readonly outcome: 'direct' }
  | { readonly outcome: 'applied' }
  | { readonly outcome: 'required' }
  | {
      readonly outcome:
        'notDecidable' | 'selfRefused' | 'alreadyDecided' | 'stale';
    };

/**
 * The generic update writer's gate for an operation that declares a change
 * approval. The caller holds the target row FOR UPDATE (its prior read) and
 * has checked its revision. In a header state the approval names, the change
 * runs only as the application of one pending staged change: the target and
 * header images and the reviewed input must still be the staged ones, and
 * the request is consumed here, in the write's own transaction, so a failed
 * validation later in the write leaves the request pending and the row as it
 * was. Outside those states the change is direct.
 */
export async function gateChangeApproval(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  request: {
    readonly view: RequestRuntimeView;
    readonly definition: RegisteredRecordOperationDefinition;
    readonly input: unknown;
    readonly resolvedDateTimes?: Readonly<Record<string, unknown>>;
  },
  recordId: string,
  company: string | null,
): Promise<ChangeApprovalGate> {
  const approval = request.definition.changeApproval;
  if (!approval) return { outcome: 'direct' };
  const header = storage.entities.find(
    (candidate) => candidate.entityId === approval.header.entityId,
  );
  if (!header) return { outcome: 'required' };
  let headerId = recordId;
  if (approval.header.relationId !== null) {
    const relation = storage.relations.find(
      (candidate) =>
        candidate.relationId === approval.header.relationId &&
        candidate.sourceEntityId === entity.entityId &&
        candidate.ownership === 'parentScopedChild',
    );
    if (!relation) return { outcome: 'required' };
    const values: unknown[] = [recordId];
    const parent = await client.query<{ parent: string | null }>(
      `SELECT ${quoted(relation.relationColumn.physicalName)}::text AS parent
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values)}`,
      values,
    );
    const parentId = parent.rows[0]?.parent;
    if (!parentId) return { outcome: 'required' };
    headerId = parentId;
  }
  // Line before header (X4): the target row is held; now the header.
  const locked = await lockApprovalRecord(
    client,
    header,
    headerId,
    company,
    approval.header.stateFieldId,
  );
  if (!locked) return { outcome: 'required' };
  const staged = stagedChangeApplication.getStore();
  const applying =
    staged?.operationId === request.definition.operationId &&
    staged.recordId === recordId &&
    staged.company === locked.company;
  if (locked.state === null || !approval.stateIds.includes(locked.state))
    // Outside the gated states a change is direct; a staged one no longer
    // applies (its header moved on), so applying it is stale.
    return applying ? { outcome: 'stale' } : { outcome: 'direct' };
  if (!applying) return { outcome: 'required' };
  const narrowing = deciderNarrowing(
    request.view,
    approval.deciderPermissionId,
  );
  if (narrowing.deny) return { outcome: 'notDecidable' };
  const image = await moveApprovalImage(
    client,
    storage,
    header,
    headerId,
    locked.company,
  );
  const target = await rowImage(client, entity, recordId, company);
  const result = await client.query<{ outcome: string }>(
    'SELECT north_star_internal.move_approval_apply_change($1::uuid, $2, $3::uuid, $4::uuid, $5, $6, $7::uuid, $8, $9::uuid, $10::bigint, $11, $12, $13, $14::text[], $15) AS outcome',
    [
      staged.approvalId,
      header.entityId,
      headerId,
      locked.company,
      request.definition.operationId,
      entity.entityId,
      recordId,
      approvalArgumentsDigest(
        'change',
        request.input,
        request.resolvedDateTimes,
      ),
      request.view.release.releaseId,
      request.view.pointer.fence,
      image?.digest ?? null,
      target,
      staged.reason,
      narrowing.excluded,
      ...approverArguments(approval),
    ],
  );
  const outcome = result.rows[0]?.outcome;
  if (outcome === 'decided') return { outcome: 'applied' };
  if (
    outcome === 'notDecidable' ||
    outcome === 'selfRefused' ||
    outcome === 'alreadyDecided' ||
    outcome === 'stale'
  )
    return { outcome };
  throw new Error('a change approval returned no outcome');
}

/**
 * ONE-DOOR-1 (b): the review of a move that needs an approval itself. With
 * none that covers the record and its step as they are, the review says so and
 * carries no reviewed steps, so no token is made; the confirm asks again.
 */
export function withOwnApproval(
  review: LinkedStepPreview,
  stands: boolean,
): LinkedStepPreview {
  // An approval would not help: the step cannot be done as it is approved.
  if (stands || review.moveLines?.some((l) => l.outcome === 'notAsApproved'))
    return review;
  const { linkedSteps, ...told } = review;
  void linkedSteps;
  return { ...told, needsApproval: true };
}
