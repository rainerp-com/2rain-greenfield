import {
  fieldsHiddenFromRoles,
  ownRecordsFor,
  roleHiddenFieldIds,
} from '../../runtime/src/role-reads.js';
import { askBeforeAsking } from './part-ask.js';
import { amountsChangedSince } from './approved-amount.js';
import { namesField } from '../../canonical-model/src/item-costs.js';
/**
 * X30-APPROVAL-BLOCK: submit a move or a staged change for approval, decide
 * it, and apply a decided change (rulings X1-X7).
 *
 * Every call runs in a trusted request transaction against the request's
 * pinned release: the compiled approval names the decider, so a caller can
 * never choose who decides. Images are computed from stored rows under the
 * header lock, never supplied (X4). Authority is the effective policy rule of
 * migration 0089, evaluated for the caller BEFORE anything else is said about
 * the record (X3), so a foreign record and a missing one answer alike.
 *
 * Owed (named in the packet record): request and decide as pinned platform
 * operations with a trust receipt and a worklist read model; the HTTP
 * boundary repeating case 4's byte comparison.
 */
import {
  approvedMoveOf,
  type ApprovedMove,
} from '../../runtime/src/approved-move.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import type { LineOver } from '../../canonical-model/src/approval-lines.js';
import { releaseLineStockHoldsOnDecline } from './line-stock-hold.js';
import type pg from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { SurfaceDocumentEditorSchema } from '@north-star/canonical-model';
import { approvalFormOffered } from '../../runtime/src/record-approvals.js';
import { emptiedUnseen } from '../../runtime/src/agreed-prices.js';
import { authorizedDateTimeWorkingCompany } from '../../runtime/src/date-time-working-company.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type {
  ApprovalBlocked,
  ApprovalDeparture,
  ApprovalStepTold,
  RecordApprovalRequest,
  AsksChanged,
  RequestTakenBack,
} from '../../runtime/src/record-approvals.js';
import {
  pinnedRecordReadQuery,
  recordReadState,
  type RecordReadState,
} from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
  CurrentPolicyGateway,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type RegisteredRecordOperationDefinition,
  type RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  loadPinnedStorageTarget,
  MODULE_RUNTIME_READ_ROLE,
  readApprovalAmount,
  moveDateTimeArguments,
  parseMutationInput,
  readBusinessCalendar,
  resolveDateTimeInput,
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import type { BusinessCalendarContext } from './date-time-storage.js';
import {
  askedRounds,
  type CompiledKnown,
  type StepNow,
} from '../../canonical-model/src/approval-steps.js';
import {
  approvalStepsAsked,
  type ApprovalAmountNow,
} from '../../canonical-model/src/approval-amount.js';
import {
  approvalArgumentsDigest,
  approvalCompanyPredicate,
  approvalStepBinding,
  approverArguments,
  stepImage,
  consumeStep,
  type ApprovalStepBinding,
  type MoveApprovalImage,
  deciderNarrowing,
  lockApprovalRecord,
  moveApprovalImage,
  requesterNarrowing,
  rowImage,
  stagedChangeApplication,
} from './move-approval.js';
import {
  approvalLinkedSteps,
  approvedSteps,
  boundSteps,
} from './approval-linked-step.js';
import {
  approvalStepsReadable,
  type ApprovalLinkedStep,
} from '../../runtime/src/approval-linked-step.js';
import { missingBeforeYes } from './asked-before-yes.js';
import { fieldLabel, linkLabel } from './page-labels.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { holdBusinessWriteFence } from './write-fence.js';
import { postsWhatItMakes } from '../../canonical-model/src/linked-step.js';
import type { StepFigures } from '../../runtime/src/step-actions.js';

export type MoveApprovalDecisionOutcome =
  | 'decided'
  | 'notDecidable'
  | 'selfRefused'
  | 'alreadyDecided'
  | 'stale'
  // ONE-DOOR-1: the action's step changes a record this person may not read,
  // or one that could not be read just now.
  | 'linkedReadRequired'
  | 'readUnavailable'
  /** READ-RIGHT-1: nothing in the release reads a record of that type. */
  | 'readUndeclared'
  /** APPROVE-BY-AMOUNT-1: approved, and the next step waits for its approver. */
  | 'nextStep'
  /** An earlier step no longer counts: it is replaced first. */
  | 'earlierStep'
  /** This person already had a part in another step (0300). */
  | 'sameDecider'
  /** The amount being approved may not be read by this person. */
  | 'amountReadRequired'
  /** It is empty or cannot be worked out now. */
  | 'amountMissing'
  /** Reading it failed. */
  | 'amountUnavailable';

/** How this person's own read of the record answers the amount. */
type AmountRead = 'shown' | 'policy' | 'missing' | 'otherForm' | 'unavailable';

const refuse = (code: string, message: string) =>
  new ModuleRuntimeInterpreterError(code, message);
const notFound = () =>
  refuse('MODULE_RECORD_NOT_FOUND', 'module record was not found');
const notDeclared = () =>
  refuse(
    'MODULE_MOVE_APPROVAL_NOT_DECLARED',
    'This action does not need an approval.',
  );

interface ApprovalRow {
  /** APPROVE-BY-AMOUNT-1: absent, the one step of every other approval. */
  step?: number;
  kind: 'move' | 'change';
  recordType: string;
  recordId: string;
  company: string | null;
  transitionId: string | null;
  target: { type: string; id: string; digest: string } | null;
  argumentsDigest: string;
  stagedInput: unknown;
  digest: string;
  requesterResource: string;
}

const alreadyRequested = (kind: 'move' | 'change') =>
  kind === 'move'
    ? refuse(
        'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
        'This version of the record is already waiting for a decision or approved.',
      )
    : refuse(
        'MODULE_CHANGE_APPROVAL_ALREADY_PENDING',
        'A change of this record is already waiting for a decision.',
      );

type Approvable =
  | {
      readonly kind: 'move';
      readonly definition: RegisteredOperationDefinition;
      /** BILL-CONTROL-1: a person's own action, or the act of an engine. */
      readonly move: ApprovedMove;
      readonly approval: ApprovedMove['approval'];
      readonly headerEntityId: string;
    }
  | {
      readonly kind: 'change';
      readonly definition: RegisteredRecordOperationDefinition;
      readonly approval: NonNullable<
        RegisteredRecordOperationDefinition['changeApproval']
      >;
      readonly headerEntityId: string;
    };

function approvable(view: RequestRuntimeView, operationId: string): Approvable {
  const definition: RegisteredOperationDefinition | undefined =
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (operation) =>
        operation.operationId === operationId &&
        operation.lifecycle === 'active',
    );
  const move = approvedMoveOf(definition);
  if (definition && move)
    return {
      kind: 'move',
      definition,
      move,
      approval: move.approval,
      headerEntityId: move.entityId,
    };
  if (
    definition?.effect.kind === 'updateRecordEffect' &&
    'changeApproval' in definition &&
    definition.changeApproval
  )
    return {
      kind: 'change',
      definition: definition as RegisteredRecordOperationDefinition,
      approval: definition.changeApproval,
      headerEntityId: definition.changeApproval.header.entityId,
    };
  throw notDeclared();
}

function sameScope(view: RequestRuntimeView, context: TrustedRequestContext) {
  if (
    view.tenantId !== context.tenantId ||
    view.environmentId !== context.environmentId
  )
    throw notFound();
}

function entityOf(storage: StorageTargetPayloadV1, entityId: string) {
  return storage.entities.find((candidate) => candidate.entityId === entityId);
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

type ReviewedLine = Omit<
  NonNullable<RecordApprovalRequest['reviewedLine']>,
  'references'
> & {
  readonly referenceIds?: Readonly<Record<string, string>>;
};

/** STEPS-2: what one posting step showed the person who asked. */
export interface AskedStepFigures extends StepFigures {
  readonly stepId: string;
  readonly shown: string;
}

type StagedInput = Readonly<Record<string, ImmutableJsonValue>> & {
  readonly approvalStep?: ApprovalStepBinding &
    Readonly<Record<string, ImmutableJsonValue>>;
  readonly stepFigures?: readonly (AskedStepFigures &
    Readonly<Record<string, ImmutableJsonValue>>)[];
  readonly resolvedDateTimes?: Readonly<Record<string, ImmutableJsonValue>>;
  readonly reviewedLine?: ReviewedLine;
};

function approvalEditor(
  view: RequestRuntimeView,
  parentRelationId: string | null,
) {
  if (parentRelationId === null) return;
  const surface = view.projections.surface.payload as {
    surfaces?: readonly { documentEditor?: unknown }[];
  };
  return surface.surfaces
    ?.map(
      (entry) =>
        SurfaceDocumentEditorSchema.safeParse(entry.documentEditor).data,
    )
    .find((entry) => entry?.parentRelationId === parentRelationId);
}

async function reviewedEditorLine(
  client: pg.PoolClient,
  view: RequestRuntimeView,
  entity: StorageTargetPayloadV1['entities'][number],
  parentRelationId: string | null,
  recordId: string,
  company: string | null,
  patch: Readonly<Record<string, ImmutableJsonValue>>,
): Promise<ReviewedLine | undefined> {
  const editor = approvalEditor(view, parentRelationId);
  if (!editor) return;
  const number = entity.columns.find(
    (column) => column.canonicalFieldId === editor.lineNumberFieldId,
  );
  if (!number) return;
  const references = editor.lineFields.flatMap((field) => {
    if (!field.reference?.getQueryId) return [];
    const column = entity.columns.find(
      (column) => column.canonicalFieldId === field.fieldId,
    );
    return column ? [column] : [];
  });
  const values: unknown[] = [recordId];
  const row = await client.query<Record<string, string | null>>(
    `SELECT ${[number, ...references].map((column) => `l.${quoted(column.physicalName)}::text`).join(', ')}
       FROM north_star_module.${quoted(entity.physicalTableName)} l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values, 'l.')}`,
    values,
  );
  const line = row.rows[0];
  const lineNumber = line?.[number.physicalName];
  if (!line || lineNumber == null) return;
  const fieldLabels = Object.fromEntries(
    editor.lineFields
      .filter((field) => Object.hasOwn(patch, field.fieldId))
      .map((field) => [field.fieldId, field.label]),
  );
  const referenceIds = Object.fromEntries(
    references.flatMap((column) => {
      const value = line[column.physicalName];
      return value ? [[column.canonicalFieldId, value]] : [];
    }),
  );
  return { number: lineNumber, fieldLabels, referenceIds };
}

type ApprovalWork<T> = (
  client: pg.PoolClient,
  storage: StorageTargetPayloadV1,
  calendar: BusinessCalendarContext | null,
) => Promise<T>;

type MoveInput = {
  recordId: string;
  expectedRevision: number;
  /** STEPS-2: the figures' digests, for the digest of what is approved. */
  linkedSteps?: readonly { readonly stepId: string; readonly shown: string }[];
  arguments?: Readonly<Record<string, ImmutableJsonValue>>;
};

async function resolvedMoveArgumentsDigest(
  client: pg.PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entity: StorageTargetPayloadV1['entities'][number],
  definition: RegisteredOperationDefinition,
  input: MoveInput,
  calendar: BusinessCalendarContext | null,
  recordCompany: string | null,
  authorizeCompany: (company: ImmutableJsonValue) => Promise<unknown>,
  approvalStep?: ApprovalStepBinding,
): Promise<string> {
  const patch = moveDateTimeArguments(entity, input.arguments);
  const steps = await boundSteps(
    client,
    storage,
    view,
    definition,
    input.recordId,
  );
  if (!Object.keys(patch).length)
    return approvalArgumentsDigest(
      'move',
      input,
      undefined,
      steps,
      approvalStep,
    );
  const company = entity.legalEntity
    ? undefined
    : await authorizedDateTimeWorkingCompany(
        view.projections.operation.payload,
        definition,
        input,
        authorizeCompany,
      );
  const resolved = await resolveDateTimeInput(
    client,
    entity,
    storage,
    definition.effect.kind,
    {
      recordId: input.recordId,
      expectedRevision: input.expectedRevision,
      patch,
      relations: {},
      systemInput: null,
    },
    calendar,
    company ?? null,
    recordCompany,
  );
  return approvalArgumentsDigest(
    'move',
    input,
    resolved.patch,
    steps,
    approvalStep,
  );
}

interface ApprovalReview {
  readonly company: string | null;
  readonly kind: 'move' | 'change';
  readonly operationId: string;
  readonly targetId: string | null;
  readonly input: StagedInput | null;
  readonly status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CONSUMED';
}

export interface StagedChangeInvoker {
  (
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
    idempotencyKey: string,
  ): Promise<unknown>;
}

/**
 * Every approval of a release as the database asks for it: who decides, who may
 * ask, and one binding for each step with its approver. The worklist, a record's
 * history and the rows of a list are asked with these same ones.
 */
export function approvalBindings(view: RequestRuntimeView, entityId?: string) {
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((operation) => {
    const effect = operation.effect;
    // BILL-CONTROL-1: a person's own action, or the act of an engine.
    const by = approvedMoveOf(operation);
    const move = by?.approval;
    const change =
      'changeApproval' in operation ? operation.changeApproval : undefined;
    const approval = move ?? change;
    if (operation.lifecycle !== 'active' || !approval) return [];
    const headerType = change?.header.entityId ?? approval.deciderResourceId;
    if (entityId !== undefined && entityId !== headerType) return [];
    const narrowing = deciderNarrowing(view, approval.deciderPermissionId);
    if (narrowing.deny) return [];
    const requester = requesterNarrowing(view, operation);
    // APPROVE-BY-AMOUNT-1: one binding for each step, with its approver.
    const steps = move?.steps?.length ?? 1;
    return Array.from({ length: steps }, (_, at) => {
      const [approverRole] = approverArguments(approval, at + 1);
      return {
        approver_role: approverRole,
        step: at + 1,
        steps,
        operation: operation.operationId,
        record_type: headerType,
        permission: approval.deciderPermissionId,
        resource: approval.deciderResourceId,
        excluded: narrowing.excluded,
        requester_permission: requester.deny ? null : operation.permissionId,
        requester_resource:
          by?.entityId ??
          (effect.kind === 'registeredCapabilityEffect'
            ? null
            : effect.entity.targetId),
        requester_excluded: requester.excluded,
      };
    });
  });
}

interface WaitingRow {
  readonly company_id: string | null;
  readonly record_id: string;
  readonly record_type: string;
  readonly approval_status: RecordApprovalRequest['status'];
  readonly viewer_basis: string | null;
  readonly lapsed: RecordApprovalRequest['lapsed'] | null;
  readonly only_to_say: boolean | null;
  readonly instead: RecordApprovalRequest['viewerInstead'] | null;
}
/** What the database says this person may do about a request. */
const viewersPart = (row: {
  readonly viewer_basis: string | null;
  readonly instead: RecordApprovalRequest['viewerInstead'] | null;
}): Pick<
  RecordApprovalRequest,
  'viewerDecidedBefore' | 'viewerInstead' | 'viewerMayDecide'
> =>
  !row.viewer_basis || row.viewer_basis === 'selfRefused'
    ? {}
    : row.instead
      ? { viewerDecidedBefore: true, viewerInstead: row.instead }
      : { viewerMayDecide: true };
type ApprovalQueries = Pick<SemanticQueryGateway, 'invoke'> &
  Partial<Pick<SemanticQueryGateway, 'previewEligibility'>>;

type StoredForm = Pick<
  NonNullable<RecordApprovalRequest['amountStep']>,
  'amount' | 'inOrder' | 'over' | 'overCount'
>;

/** The step of a stored request, as whoever reads or decides it hands it on. */
type AskedStep = StoredForm & {
  readonly step: number;
  readonly values?: readonly { readonly key: string }[];
};

/** A step as somebody is told of it who may not see what it goes by: each key
 * by its name, so that a new one is never told by itself. */
const withoutFigures = (
  {
    step,
    of,
    amount,
    currency,
    over,
    inOrder,
  }: NonNullable<RecordApprovalRequest['amountStep']>,
  /** Of another form nothing is told, not even how many lines. */
  otherForm: boolean,
) => ({
  step,
  of,
  ...(amount === undefined ? {} : { amount: null }),
  ...(currency === undefined || otherForm ? {} : { currency }),
  ...(over && !otherForm ? { overCount: over.length } : {}),
  ...(inOrder && { inOrder }),
});

/** Whether a request was asked in the form the approval has now: by steps, by an
 * amount, by its lines. What it holds was read by that form, so the design of
 * today cannot say who may see it. */
const asAskedNow = (
  approval: ApprovedMove['approval'],
  asked: StoredForm,
): boolean =>
  !asked.inOrder === !approval.inOrder &&
  (asked.amount === undefined) === !approval.amount &&
  // Only a request with a line over its limit holds lines.
  (!(asked.over ?? asked.overCount) || !!approval.lines);

/** The step of a stored request, without what only the engine compares. */
const toldStep = ({
  step,
  of,
  amount,
  currency,
  over,
  inOrder,
  because,
  words,
  values,
  unknown,
  only,
}: ApprovalStepBinding): NonNullable<RecordApprovalRequest['amountStep']> => ({
  step,
  of,
  ...(amount === undefined ? {} : { amount }),
  ...(currency === undefined ? {} : { currency }),
  ...(over && { over }),
  ...(inOrder && {
    inOrder,
    ...(because && { because }),
    ...(words !== undefined && { words }),
    ...(values && { values }),
    ...(unknown && { unknown }),
    ...(only && { only }),
  }),
});

interface StepRequestRow {
  readonly step: ApprovalStepBinding;
  readonly status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CONSUMED';
  readonly withdrawn: boolean;
  readonly lapsed: string | null;
  readonly by: string | null;
  readonly at: Date | null;
  readonly reason: string | null;
  readonly deciders: readonly string[] | null;
  readonly nobody: boolean;
}

/** What became of each step, from its request for the record as it is. */
function stepStates(
  steps: readonly StepNow[],
  requests: readonly {
    readonly now: StepRequestRow | undefined;
    readonly before: boolean;
  }[],
): readonly NonNullable<ApprovalStepTold['state']>[] {
  const own = steps.map(({ asked }, at) => {
    if (!asked) return 'notNeeded' as const;
    const { now, before } = requests[at]!;
    switch (now?.status) {
      case 'APPROVED':
        return now.lapsed ? ('lapsed' as const) : ('yes' as const);
      case 'PENDING':
        return 'waits' as const;
      case 'DECLINED':
        return 'sentBack' as const;
      default:
        return before ? ('askAgain' as const) : null;
    }
  });
  const open = steps.find(
    (_, at) => own[at] !== 'yes' && own[at] !== 'notNeeded',
  )?.round;
  return own.map((state, at) =>
    state === null || (state === 'askAgain' && steps[at]!.round !== open)
      ? steps[at]!.round === open
        ? 'toAsk'
        : 'next'
      : state,
  );
}

/** Whoever approved a step that still counts, and asks for the others. */
export const APPROVAL_ASKED_BY_GIVER =
  'You already approved a step of this, so you cannot be the one who asks for the others. Let somebody else ask.';

export class PostgresMoveApprovalService {
  constructor(
    private readonly pool: pg.Pool,
    private readonly queries?: ApprovalQueries,
    private readonly policy?: CurrentPolicyGateway,
    /** READ-SCOPE-1: whether this person may do anything about a record. */
    private readonly mayTouch?: (
      view: RequestRuntimeView,
      entityId: string,
      recordId: string,
    ) => Promise<boolean>,
  ) {}

  /**
   * READ-SCOPE-1: nobody asks for, or proposes, anything on a record that is
   * not theirs, nor names a field that is hidden from them. The first reads as
   * a record that does not exist; the second as any other save of it.
   */
  async #requireSeen(
    view: RequestRuntimeView,
    operationId: string,
    entityId: string,
    input: { readonly recordId: string; readonly companyId?: string | null },
    named: unknown,
  ): Promise<readonly string[]> {
    // The record is looked for in this company alone, by the transaction.
    const companies =
      input.companyId && pinnedRecordReadQuery(view, entityId)?.legalEntityScope
        ? [input.companyId]
        : [];
    if (
      this.policy &&
      namesField(named, roleHiddenFieldIds(view)) &&
      (await fieldsHiddenFromRoles(this.policy, view, named, companies)).some(
        (id) => namesField(named, new Set([id])),
      )
    )
      throw new SemanticOperationPolicyDeniedError(
        operationId,
        view as ConstructorParameters<
          typeof SemanticOperationPolicyDeniedError
        >[1],
      );
    if (this.mayTouch && !(await this.mayTouch(view, entityId, input.recordId)))
      throw notFound();
    return companies;
  }

  readonly #asked = new WeakMap<
    RequestRuntimeView,
    Promise<readonly WaitingRow[]>
  >();
  /** What waits for this person in every company, asked once for a request
   * however many lists and companies it is of. */
  #waiting(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
  ): Promise<readonly WaitingRow[]> {
    const known = this.#asked.get(view);
    if (known) return known;
    const bindings = approvalBindings(view);
    const answer = !bindings.length
      ? Promise.resolve([])
      : this.#begin(
          view,
          context,
          false,
          async (client) =>
            (
              await client.query<WaitingRow>(
                `SELECT company_id::text, record_id::text, record_type, approval_status, viewer_basis, lapsed, only_to_say, instead
                   FROM north_star_internal.move_approval_worklist($1::jsonb, NULL, NULL, $2::uuid, $3::bigint)`,
                [
                  JSON.stringify(bindings),
                  view.release.releaseId,
                  view.pointer.fence,
                ],
              )
            ).rows,
        );
    this.#asked.set(view, answer);
    // A fault is not an answer: the next one asks again.
    answer.catch(() => this.#asked.delete(view));
    return answer;
  }

  /**
   * SOURCES-MORE-1: what waits for this person and is no row of the list over
   * the requests in this company, whose rows are those of `types`. `untold` is
   * on records they may not open, `elsewhere` everything else. One statement,
   * and one question for each type, however many wait.
   */
  async outsideList(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    list: { readonly company: string; readonly types: readonly string[] },
  ): Promise<{ readonly untold: number; readonly elsewhere: number }> {
    const types = new Set(list.types);
    const found = (await this.#waiting(view, context)).filter(
      ({ company_id, record_type }) =>
        company_id !== list.company || !types.has(record_type),
    );
    const reads = new Map<string, Promise<RecordReadState>>();
    const readable = (recordType: string, companyId: string | null) => {
      const key = JSON.stringify([recordType, companyId]);
      const known =
        reads.get(key) ??
        recordReadState(this.queries, view, {
          recordType,
          recordId: null,
          companyId,
        });
      reads.set(key, known);
      return known;
    };
    const owns = new Map<string | null, ReturnType<typeof ownRecordsFor>>();
    const keptToOwn = async (recordType: string, companyId: string | null) => {
      if (!this.policy) return true;
      const own =
        owns.get(companyId) ??
        ownRecordsFor(this.policy, view, companyId ? [companyId] : []);
      owns.set(companyId, own);
      return (await own).has(recordType);
    };
    const said = await Promise.all(
      found.map(async (row) => {
        const one = {
          status: row.approval_status,
          ...(row.lapsed ? { lapsed: row.lapsed } : {}),
          ...viewersPart(row),
        };
        const answers = approvalFormOffered(one);
        if (!answers && !one.viewerMayDecide && !row.only_to_say) return null;
        // Somebody else's record is nothing to them; it is asked for each only
        // where they are kept to their own.
        if (
          this.mayTouch &&
          (await keptToOwn(row.record_type, row.company_id)) &&
          !(await this.mayTouch(view, row.record_type, row.record_id))
        )
          return null;
        if ((await readable(row.record_type, row.company_id)) === 'read')
          return 'elsewhere';
        if (!answers) return null;
        return row.company_id === null || row.company_id === list.company
          ? 'untold'
          : 'elsewhere';
      }),
    );
    return {
      untold: said.filter((one) => one === 'untold').length,
      elsewhere: said.filter((one) => one === 'elsewhere').length,
    };
  }

  /** UPGRADE-REPAIR-1: also where the action asks for no yes any more, which is
   * why it was taken back. Told to whoever asked, and to nobody else. Every
   * record's page asks it, so it reads in the page's own snapshot, and once
   * where a task stands open over its record. */
  async takenBack(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
    storage: Pick<StorageTargetPayloadV1, 'entities'>,
  ): Promise<readonly RequestTakenBack[]> {
    sameScope(view, context);
    const entity = storage.entities.find(
      ({ entityId }) => entityId === record.entityId,
    );
    if (!entity) return [];
    const company = entity.legalEntity ? (record.companyId ?? null) : null;
    const read = async (client: pg.PoolClient) => {
      const { rows } = await client.query<{
        operation_id: string;
        at: Date;
        had_yes: boolean;
        changed: AsksChanged | null;
      }>(
        `SELECT operation_id, taken_back_at AS at, had_a_yes AS had_yes, changed
           FROM north_star_internal.move_approvals_taken_back($1::text, $2::uuid, $3::uuid)`,
        [record.entityId, record.recordId, company],
      );
      // CHANGE-ACT: a field that a role keeps from anybody is named to nobody here.
      const kept = roleHiddenFieldIds(view);
      return rows.map(({ operation_id, at, had_yes, changed }) => {
        const names = (ids: readonly string[]) =>
          ids.flatMap((id) =>
            kept.has(id)
              ? []
              : [fieldLabel(view, id) ?? linkLabel(view, record.entityId, id)],
          );
        return {
          operationId: operation_id,
          at: at.toISOString(),
          hadYes: had_yes,
          ...(changed && {
            changed: {
              asks: names(changed.asks),
              asksNoMore: names(changed.asksNoMore),
              must: names(changed.must),
              mustNoMore: names(changed.mustNoMore),
              ended: changed.ended,
              added: changed.added,
              ...([
                ...changed.asks,
                ...changed.asksNoMore,
                ...changed.must,
                ...changed.mustNoMore,
              ].some((id) => kept.has(id)) && { more: true as const }),
            },
          }),
        };
      });
    };
    return withTrustedRequestRead(
      this.pool,
      context,
      (client, snapshot) =>
        snapshot
          ? snapshot.memo(
              `approvals-taken-back:${record.entityId}:${record.recordId}:${company ?? ''}`,
              () => read(client),
            )
          : withModuleRuntimeRole(client, () => read(client)),
      MODULE_RUNTIME_READ_ROLE,
    );
  }

  async worklist(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    } | null = null,
    /** Requests that somebody else tells: nothing more of them is read. Waited
     * for only once this read holds no connection any more. */
    except: ReadonlySet<string> | Promise<ReadonlySet<string>> = new Set(),
    /** The one request that is asked for: nothing of the others is read. */
    only?: string,
  ): Promise<readonly RecordApprovalRequest[]> {
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const bindings = approvalBindings(view, record?.entityId);
    if (bindings.length === 0) return [];
    const all = await this.#begin(
      view,
      context,
      false,
      async (client, storage) => {
        const entity = record && entityOf(storage, record.entityId);
        const company = entity?.legalEntity
          ? (record?.companyId ??
            (await lockApprovalRecord(client, entity, record!.recordId))
              ?.company)
          : null;
        if (entity?.legalEntity && !company) return [];
        const result = await client.query<{
          approval_id: string;
          approval_kind: 'move' | 'change';
          record_id: string;
          record_type: string;
          company_id: string | null;
          operation_id: string;
          staged_input: StagedInput | null;
          target_id: string | null;
          requested_by: string;
          approval_status: RecordApprovalRequest['status'];
          decided_by: string | null;
          decision_reason: string | null;
          viewer_basis: string | null;
          decided_as: string | null;
          departures: readonly ApprovalDeparture[] | null;
          approver_label: string | null;
          deciders: readonly string[] | null;
          blocked: ApprovalBlocked | null;
          requested_by_name: string | null;
          decided_by_name: string | null;
          lapsed: RecordApprovalRequest['lapsed'] | null;
          only_to_say: boolean | null;
          instead: RecordApprovalRequest['viewerInstead'] | null;
          gave_more: boolean | null;
          decided_at: Date | null;
          withdrawn: boolean;
        }>(
          'SELECT * FROM north_star_internal.move_approval_worklist($1::jsonb, $2::uuid, $3::uuid, $4::uuid, $5::bigint) WHERE $6::text IS NULL OR approval_id::text = $6::text',
          [
            JSON.stringify(bindings),
            record?.recordId ?? null,
            company,
            view.release.releaseId,
            view.pointer.fence,
            only ?? null,
          ],
        );
        const asked = result.rows.filter(
          (row) =>
            // What waits for somebody else is told by the table of the steps.
            !(
              row.approval_status === 'PENDING' &&
              row.viewer_basis === null &&
              row.requested_by !== context.principalId &&
              !row.only_to_say &&
              row.staged_input?.approvalStep?.inOrder
            ),
        );
        const companyIds = [
          ...new Set(
            asked.flatMap((row) => (row.company_id ? [row.company_id] : [])),
          ),
        ];
        const master = storage.entities.find(
          (entity) => entity.legalEntityMaster,
        );
        const companyNames =
          companyIds.length && master?.legalEntityMaster
            ? await client.query<{ id: string; name: string }>(
                `SELECT ${quoted(master.recordIdentity.column)}::text AS id,
                    ${quoted(master.legalEntityMaster.fieldColumns.name)} AS name
               FROM north_star_module.${quoted(master.physicalTableName)}
              WHERE tenant_id = north_star_internal.trusted_tenant_id()
                AND environment_id = north_star_internal.trusted_environment_id()
                AND ${quoted(master.recordIdentity.column)} = ANY($1::uuid[])`,
                [companyIds],
              )
            : null;
        const names = new Map(
          companyNames?.rows.map(({ id, name }) => [id, name]),
        );
        return asked.map((row) => {
          const {
            resolvedDateTimes,
            reviewedLine,
            stepFigures,
            approvalStep,
            ...input
          } = row.staged_input ?? {};
          return {
            approvalId: row.approval_id,
            kind: row.approval_kind,
            recordId: row.record_id,
            recordType: row.record_type,
            companyId: row.company_id,
            companyName: row.company_id
              ? (names.get(row.company_id) ?? null)
              : null,
            operationId: row.operation_id,
            input:
              row.staged_input &&
              ((!stepFigures && !approvalStep) || Object.keys(input).length)
                ? input
                : null,
            ...(stepFigures ? { stepFigures } : {}),
            ...(approvalStep ? { amountStep: toldStep(approvalStep) } : {}),
            ...(row.target_id ? { targetRecordId: row.target_id } : {}),
            ...(resolvedDateTimes ? { resolvedDateTimes } : {}),
            reviewedLine,
            requestedBy: row.requested_by,
            ...(row.requested_by_name
              ? { requestedByName: row.requested_by_name }
              : {}),
            status: row.withdrawn ? 'WITHDRAWN' : row.approval_status,
            ...(row.decided_at
              ? { decidedAt: row.decided_at.toISOString() }
              : {}),
            decidedBy: row.decided_by,
            ...(row.decided_by_name
              ? { decidedByName: row.decided_by_name }
              : {}),
            decisionReason: row.decision_reason,
            ...(row.lapsed ? { lapsed: row.lapsed } : {}),
            onlyToSay: row.only_to_say === true,
            // OWNER-APPROVER-1: what the lists say about who decides.
            ...viewersPart(row),
            ...(row.gave_more ? { gaveMoreSteps: true as const } : {}),
            ...(row.decided_as === 'sole-owner'
              ? { soleOwnerDecision: { departures: row.departures ?? [] } }
              : {}),
            ...(row.deciders
              ? {
                  approver: {
                    label: row.approver_label,
                    deciders: row.deciders,
                    nobody: row.blocked,
                  },
                }
              : {}),
          };
        });
      },
    );
    const elsewhere = await except;
    const found = all.filter(({ approvalId }) => !elsewhere.has(approvalId));
    // READ-SCOPE-1: a request on a record that is not this person's own is no
    // request to them, in the list, in the history and where they decide.
    const mine = new Map<string, boolean>();
    if (this.mayTouch)
      await Promise.all(
        [...new Map(found.map((one) => [one.recordId, one])).values()].map(
          async ({ recordType, recordId }) =>
            mine.set(
              recordId,
              await this.mayTouch!(view, recordType, recordId),
            ),
        ),
      );
    const rows = found.filter(({ recordId }) => mine.get(recordId) !== false);
    // Resolve display labels outside the worklist transaction, as its viewer.
    const queries =
      view.principalId === context.principalId ? this.queries : undefined;
    const changeRelations = new Map(
      operations.flatMap((operation) =>
        'changeApproval' in operation && operation.changeApproval
          ? [
              [
                operation.operationId,
                operation.changeApproval.header.relationId,
              ] as const,
            ]
          : [],
      ),
    );
    const changedSince = await this.#changedSince(view, context, record, rows);
    const requests: RecordApprovalRequest[] = [];
    // LABOUR-COST-1 (owner ruling 5): staged values are the record's own
    // values, so they are shown only to a person who may read that record.
    // The record is read as the viewer, through the query that reads its type
    // (READ-RIGHT-1, record-read-state.ts, shared with workflow approvals);
    // anything but an exact read hides the values.
    const readable = (row: RecordApprovalRequest) =>
      recordReadState(queries, view, {
        recordType: row.recordType,
        recordId: row.recordId,
        companyId: row.companyId,
      });
    for (const { reviewedLine, onlyToSay, ...unchecked } of rows) {
      // BATCH-250A fix (review M2-c): only a policy denial is "may not
      // read"; any other failure hides the values and is said apart.
      const state = await readable(unchecked as RecordApprovalRequest);
      // OWNER-APPROVER-1 (B2): the owner seat is shown a waiting request that
      // nobody can decide only when the owner may read its record.
      if (onlyToSay && state !== 'read') continue;
      const read: Omit<RecordApprovalRequest, 'reviewedLine'> =
        state === 'read'
          ? unchecked
          : {
              ...unchecked,
              valuesHidden: true as const,
              readRefused: state,
            };
      // APPROVE-BY-AMOUNT-1: the amount is told only to whoever may read it.
      const amount = read.amountStep
        ? await this.#amountRead(view, context, read)
        : 'shown';
      const row =
        read.amountStep && amount !== 'shown'
          ? {
              ...read,
              amountStep: withoutFigures(
                read.amountStep,
                amount === 'otherForm',
              ),
              amountHidden: true as const,
              ...(amount === 'policy' ? {} : { amountUnread: amount }),
            }
          : changedSince.has(read.approvalId)
            ? { ...read, amountNow: changedSince.get(read.approvalId)! }
            : read;
      if (!reviewedLine || row.valuesHidden) {
        // ONE-DOOR-1: the step the action also does, as this reader may know it.
        const definition = row.valuesHidden
          ? undefined
          : operations.find(
              ({ operationId }) => operationId === row.operationId,
            );
        const linkedSteps = definition
          ? await this.#linkedSteps(
              view,
              context,
              definition,
              row,
              row.stepFigures,
            )
          : [];
        requests.push(linkedSteps.length ? { ...row, linkedSteps } : row);
        continue;
      }
      // Older proposals may hold a cached label but no reference IDs.
      const { number, fieldLabels, referenceIds } = reviewedLine;
      const editor = approvalEditor(
        view,
        changeRelations.get(row.operationId) ?? null,
      );
      const references = [];
      for (const field of editor?.lineFields ?? []) {
        const id = referenceIds?.[field.fieldId];
        const reference = field.reference;
        if (!id || !reference?.getQueryId || !queries) continue;
        const query = registeredQueryFromPinnedView(view, reference.getQueryId);
        if (
          query?.queryType !== 'get' ||
          (query.legalEntityScope && !row.companyId)
        )
          continue;
        try {
          const result = await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
              recordId: id,
              includeArchived: false,
              ...(query.legalEntityScope
                ? {
                    [query.legalEntityScope.operand.parameterId]: row.companyId,
                  }
                : {}),
            },
          });
          const record = result.records[0];
          if (result.outcome !== 'exact' || record?.recordId !== id) continue;
          const value = reference.labelFieldIds
            .map((fieldId) => record.values[fieldId])
            .filter(
              (label): label is string =>
                typeof label === 'string' && label.length > 0,
            )
            .join(' · ');
          if (value) references.push({ label: field.label, value });
        } catch (error) {
          if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
        }
      }
      requests.push({
        ...row,
        reviewedLine: { number, fieldLabels, references },
      });
    }
    return requests;
  }

  /** APPROVED-AMOUNT-1: of one record's history, the approval it stands on whose
   * amount was changed before that was refused. */
  async #changedSince(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    } | null,
    rows: readonly Pick<
      RecordApprovalRequest,
      'amountStep' | 'approvalId' | 'operationId' | 'status'
    >[],
  ): Promise<ReadonlyMap<string, { readonly amount: string | null }>> {
    const used = rows.filter((one) => one.status === 'CONSUMED');
    if (!record || !used.some((one) => one.amountStep)) return new Map();
    const changed = await this.#begin(
      view,
      context,
      false,
      async (client, storage) => {
        const entity = entityOf(storage, record.entityId);
        return entity
          ? amountsChangedSince(
              client,
              { view, storage },
              entity,
              record.recordId,
              record.companyId,
            )
          : [];
      },
    );
    return new Map(
      changed.flatMap(({ move, now }) => {
        if (!move.effect.approval?.amount) return [];
        const last = used.findLast(
          (one) => one.operationId === move.operationId,
        );
        return last?.amountStep
          ? [[last.approvalId, { amount: now.amount }] as const]
          : [];
      }),
    );
  }

  /**
   * One approval transaction. A writer (`write`: request, propose, decide)
   * holds the admitting generation's business write fence first, before any
   * pinned-catalog read, record lock or approval row (WRITE-FENCE-1 order:
   * identity, pointer, policy epoch, business rows), so a release swap waits
   * for it and an approval is never stored past the generation that admitted
   * it. Reads (review, worklist) take no fence.
   */
  async #begin<T>(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    write: boolean,
    run: ApprovalWork<T>,
    dateTime?: { entityId: string; patch: MoveInput['arguments'] },
  ): Promise<T> {
    sameScope(view, context);
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      if (
        write &&
        !(await holdBusinessWriteFence(client, {
          pointerId: view.pointer.pointerId,
          releaseId: view.release.releaseId,
          fence: view.pointer.fence,
        }))
      )
        throw refuse(
          'MODULE_MOVE_APPROVAL_RELEASE_CHANGED',
          'The application changed while this was being submitted; submit it again.',
        );
      const storage: StorageTargetPayloadV1 = await loadPinnedStorageTarget(
        client,
        { view, context } as never,
        () => undefined,
      );
      const entity = dateTime && entityOf(storage, dateTime.entityId);
      const calendar =
        entity &&
        Object.keys(moveDateTimeArguments(entity, dateTime.patch)).length
          ? await readBusinessCalendar(client)
          : null;
      return withModuleRuntimeRole(client, () =>
        run(client, storage, calendar),
      );
    }).finally(() => {
      // What waited before a write is not told after it.
      if (write) this.#asked.delete(view);
    });
  }

  /** ONE-DOOR-1: the linked steps of an approved move, under the caller's reads. */
  #linkedSteps(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    definition: RegisteredOperationDefinition,
    record: { readonly recordId: string; readonly companyId: string | null },
    figures?: readonly AskedStepFigures[],
  ): Promise<readonly ApprovalLinkedStep[]> {
    return approvalLinkedSteps(
      (run) => this.#begin(view, context, false, run),
      view.principalId === context.principalId ? this.queries : undefined,
      view,
      definition,
      record,
      figures,
    );
  }

  /**
   * APPROVE-BY-AMOUNT-1: whether this person's own read of the record shows the
   * amount its approval goes by: the read of the page, under their rights. Only
   * a refusal by policy, or an amount the read withholds, is "may not see it". A
   * read that fails is this record's own answer: it never stops the other
   * requests of a list, nor a decline.
   */
  async #amountRead(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    target: {
      readonly operationId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
      readonly amountStep?: AskedStep | undefined;
    },
  ): Promise<AmountRead> {
    const found = approvable(view, target.operationId);
    // The form of the stored request decides, not the design of today.
    if (
      found.kind === 'move' &&
      target.amountStep &&
      !asAskedNow(found.approval, target.amountStep)
    )
      return 'otherForm';
    const queries =
      view.principalId === context.principalId ? this.queries : undefined;
    if (found.kind === 'move' && found.approval.inOrder)
      return this.#stepRead(
        view,
        queries,
        found,
        target,
        target.amountStep?.step ?? 1,
        target.amountStep?.values?.map(({ key }) => key),
      );
    const amount = found.kind === 'move' ? found.approval.amount : undefined;
    // BILL-CONTROL-1: the lines that are over, and what they are compared with.
    const lines = found.kind === 'move' ? found.approval.lines : undefined;
    if (lines) {
      const shown = await this.#linesRead(view, queries, lines, target);
      if (shown !== 'shown' || !amount) return shown;
    }
    // An approval that no longer goes by an amount shows none.
    if (!amount) return 'missing';
    return this.#oneAmountRead(
      view,
      queries,
      amount,
      found.headerEntityId,
      target,
    );
  }

  /**
   * APPROVAL-STEPS-1: whether this person may see everything one step goes by:
   * the record, its own fields and totals, and every linked type it reads. Of
   * an empty value they see that it is empty. `keys`: what a stored request
   * read; one that this design no longer knows is shown to nobody.
   */
  async #stepRead(
    view: RequestRuntimeView,
    queries: ApprovalQueries | undefined,
    found: Extract<Approvable, { kind: 'move' }>,
    target: { readonly recordId: string; readonly companyId?: string | null },
    step: number,
    keys: readonly string[] = [],
  ): Promise<AmountRead> {
    const { inOrder, steps = [] } = found.approval;
    const known = new Map(inOrder?.known.map((one) => [one.key, one]));
    const read: CompiledKnown[] = [];
    for (const key of new Set([
      ...(steps[step - 1]?.order?.reads ?? []),
      ...keys,
    ])) {
      const one = known.get(key);
      if (!one) return 'unavailable';
      read.push(one);
    }
    if (!inOrder || !read.length) return 'shown';
    const linked = read.flatMap(({ from }) =>
      from.kind === 'linked' ? [from] : [],
    );
    const plain = await this.#typesRead(
      view,
      queries,
      [{ entityId: found.headerEntityId, queryId: inOrder.queryId }, ...linked],
      linked.map(({ entityId }) => entityId),
      read.flatMap(({ from, currency }) => [
        ...('fieldId' in from ? [from.fieldId] : []),
        ...('relationId' in from ? [from.relationId] : []),
        ...(currency && 'fieldId' in currency ? [currency.fieldId] : []),
      ]),
      target.companyId ?? null,
    );
    if (plain !== 'shown') return plain;
    for (const { from } of read)
      if (from.kind === 'total') {
        const total = await this.#oneAmountRead(
          view,
          queries,
          from.amount,
          found.headerEntityId,
          target,
        );
        if (total !== 'shown' && total !== 'missing') return total;
      }
    return 'shown';
  }

  async #oneAmountRead(
    view: RequestRuntimeView,
    queries: ApprovalQueries | undefined,
    amount: NonNullable<ApprovedMove['approval']['amount']>,
    headerEntityId: string,
    target: { readonly recordId: string; readonly companyId?: string | null },
  ): Promise<AmountRead> {
    if (amount.of) {
      const { entityId, queryId, fieldId } = amount.of;
      return this.#typesRead(
        view,
        queries,
        [
          { entityId: headerEntityId, queryId: amount.queryId },
          { entityId, queryId },
        ],
        [],
        [fieldId, amount.fieldId],
        target.companyId ?? null,
      );
    }
    const query = registeredQueryFromPinnedView(view, amount.queryId);
    if (
      !queries ||
      query?.queryType !== 'get' ||
      (query.legalEntityScope && !target.companyId)
    )
      return 'unavailable';
    try {
      const result = await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: target.recordId,
          includeArchived: true,
          ...(query.legalEntityScope && target.companyId
            ? {
                [query.legalEntityScope.operand.parameterId]: target.companyId,
              }
            : {}),
        },
      });
      const record = result.records[0];
      if (result.outcome !== 'exact' || record?.recordId !== target.recordId)
        return 'unavailable';
      if (
        record.withheldFieldIds?.includes(amount.fieldId) ||
        !Object.hasOwn(record.values, amount.fieldId)
      )
        return 'policy';
      const value = record.values[amount.fieldId];
      return typeof value === 'string' && value !== '' ? 'shown' : 'missing';
    } catch (error) {
      return error instanceof SemanticQueryPolicyDeniedError
        ? 'policy'
        : 'unavailable';
    }
  }

  /** BILL-CONTROL-1: may this person read a record of every one of these types,
   * and see each of these fields, in the record's company? Of the types in
   * `whole` they are not kept to records of their own either. */
  async #typesRead(
    view: RequestRuntimeView,
    queries: ApprovalQueries | undefined,
    types: readonly { readonly entityId: string; readonly queryId: string }[],
    whole: readonly string[],
    fieldIds: readonly string[],
    company: string | null,
  ): Promise<AmountRead> {
    if (!queries?.previewEligibility || !this.policy) return 'unavailable';
    const companies = company ? [company] : [];
    try {
      for (const { queryId } of types)
        if (
          (await queries.previewEligibility(view, queryId, company)) !==
          'eligible'
        )
          return 'policy';
      const own = await ownRecordsFor(this.policy, view, companies);
      if (whole.some((entityId) => own.has(entityId))) return 'policy';
      const hidden = await fieldsWithheldFrom(
        this.policy,
        view,
        fieldIds,
        undefined,
        companies,
      );
      return fieldIds.some((id) => hidden.has(id)) ? 'policy' : 'shown';
    } catch (error) {
      return error instanceof SemanticQueryPolicyDeniedError
        ? 'policy'
        : 'unavailable';
    }
  }

  #linesRead(
    view: RequestRuntimeView,
    queries: ApprovalQueries | undefined,
    lines: NonNullable<ApprovedMove['approval']['lines']>,
    target: { readonly companyId?: string | null },
  ): Promise<AmountRead> {
    // The record itself and its lines are this person's to see, or they were not
    // shown the request. A sum over other records needs those as well.
    const [record, own] = lines.reads;
    return this.#typesRead(
      view,
      queries,
      lines.reads,
      [
        ...lines.reads.slice(2).map(({ entityId }) => entityId),
        ...(lines.checks.some(({ together }) => together)
          ? [record!.entityId, own!.entityId]
          : []),
      ],
      lines.checks.flatMap((check) => [
        check.fieldId,
        check.againstFieldId,
        ...check.through.map(({ relationId }) => relationId),
      ]),
      target.companyId ?? null,
    );
  }

  /**
   * BILL-CONTROL-1: the lines over a limit as the record is now, for whoever may
   * press the action. Undefined where nothing is compared or to anybody else;
   * `rows` is absent for whoever may not read what they are compared with.
   */
  async linesOver(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      readonly operationId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<
    { readonly count: number; readonly rows?: readonly LineOver[] } | undefined
  > {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'move' || !target.approval.lines) return undefined;
    const now = await this.#nowFor(view, context, target, input);
    if (!now?.over) return undefined;
    const company = now.company;
    const shown =
      now.over.length &&
      (await this.#linesRead(
        view,
        view.principalId === context.principalId ? this.queries : undefined,
        target.approval.lines,
        { companyId: company },
      )) === 'shown';
    return { count: now.over.length, ...(shown ? { rows: now.over } : {}) };
  }

  /** What an approval goes by now, for whoever may press the action. */
  async #nowFor(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    target: Extract<Approvable, { kind: 'move' }>,
    input: { readonly recordId: string; readonly companyId?: string | null },
  ): Promise<
    | (ApprovalAmountNow & {
        readonly needed: readonly number[] | null;
        readonly company: string | null;
      })
    | undefined
  > {
    return this.#begin(view, context, false, async (client, storage) => {
      const entity = entityOf(storage, target.headerEntityId);
      const record =
        entity &&
        (await lockApprovalRecord(
          client,
          entity,
          input.recordId,
          input.companyId,
          target.move.stateFieldId,
        ));
      if (
        !record ||
        record.state !== target.move.fromStateId ||
        !(await this.#callerHolds(
          client,
          target.definition.permissionId,
          entity.entityId,
          record.company,
          requesterNarrowing(view, target.definition),
        ))
      )
        return undefined;
      const { now, needed } = await this.#stepsNow(
        client,
        storage,
        view,
        target,
        input.recordId,
        record.company,
      );
      return now ? { ...now, needed, company: record.company } : undefined;
    });
  }

  /** What a stepped approval asks for now, under the record's lock. */
  async #stepsNow(
    client: pg.PoolClient,
    storage: StorageTargetPayloadV1,
    view: RequestRuntimeView,
    target: Approvable,
    recordId: string,
    company: string | null,
  ): Promise<{
    now: ApprovalAmountNow | undefined;
    needed: readonly number[] | null;
  }> {
    if (target.kind !== 'move' || !target.approval.steps?.length)
      return { now: undefined, needed: [1] };
    const now = await readApprovalAmount(
      client,
      storage,
      view,
      target.definition,
      recordId,
      company,
    );
    return { now, needed: approvalStepsAsked(target.approval, now) };
  }

  /**
   * How many approvals the action asks for as the record is now: none, some, or
   * null when its amount cannot be worked out. Undefined for an approval without
   * amounts, and for whoever may not press the action: they are told nothing.
   */
  async stepsNeeded(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      readonly operationId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<number | null | undefined> {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'move' || !target.approval.steps?.length)
      return undefined;
    return this.#begin(view, context, false, async (client, storage) => {
      const entity = entityOf(storage, target.headerEntityId);
      const record =
        entity &&
        (await lockApprovalRecord(
          client,
          entity,
          input.recordId,
          input.companyId,
        ));
      if (
        !record ||
        !(await this.#callerHolds(
          client,
          target.definition.permissionId,
          entity.entityId,
          record.company,
          requesterNarrowing(view, target.definition),
        ))
      )
        return undefined;
      const { needed } = await this.#stepsNow(
        client,
        storage,
        view,
        target,
        input.recordId,
        record.company,
      );
      return needed && needed.length;
    });
  }

  /**
   * APPROVAL-STEPS-1: every step of an action as the record is now: which are
   * asked and why, who said yes, what comes next. Told to who may press it and
   * to whom its requests are told already, and to nobody else. Of a step that
   * goes by something this person may not see they get who approves, and what
   * became of a request once there is one.
   */
  async stepsOf(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      readonly operationId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<readonly ApprovalStepTold[] | undefined> {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'move' || !target.approval.inOrder) return undefined;
    const { approval, move } = target;
    if (
      this.mayTouch &&
      !(await this.mayTouch(view, target.headerEntityId, input.recordId))
    )
      return undefined;
    const found = await this.#begin(
      view,
      context,
      false,
      async (client, storage) => {
        const entity = entityOf(storage, target.headerEntityId);
        const record =
          entity &&
          (await lockApprovalRecord(
            client,
            entity,
            input.recordId,
            input.companyId,
            move.stateFieldId,
          ));
        if (!record || record.archived || record.state !== move.fromStateId)
          return undefined;
        const { rows } = await client.query<StepRequestRow>(
          `SELECT staged_input->'approvalStep' AS step, approval_status AS status, withdrawn, lapsed,
                  decided_by_name AS by, decided_at AS at, decision_reason AS reason, deciders, blocked IS NOT NULL AS nobody
             FROM north_star_internal.move_approval_worklist($1::jsonb, $2::uuid, $3::uuid, $4::uuid, $5::bigint)
            WHERE operation_id = $6 AND staged_input#>'{approvalStep,inOrder}' = 'true'::jsonb`,
          [
            JSON.stringify(approvalBindings(view, entity.entityId)),
            input.recordId,
            record.company,
            view.release.releaseId,
            view.pointer.fence,
            input.operationId,
          ],
        );
        const holds = (
          permissionId: string,
          resourceId: string,
          narrowing: ReturnType<typeof deciderNarrowing>,
        ) =>
          this.#callerHolds(
            client,
            permissionId,
            resourceId,
            record.company,
            narrowing,
          );
        if (
          !rows.length &&
          !(await holds(
            target.definition.permissionId,
            entity.entityId,
            requesterNarrowing(view, target.definition),
          )) &&
          !(await holds(
            approval.deciderPermissionId,
            approval.deciderResourceId,
            deciderNarrowing(view, approval.deciderPermissionId),
          ))
        )
          return undefined;
        const image = await moveApprovalImage(
          client,
          storage,
          entity,
          input.recordId,
          record.company,
        );
        const { now } = await this.#stepsNow(
          client,
          storage,
          view,
          target,
          input.recordId,
          record.company,
        );
        if (!image || !now?.steps) return undefined;
        return {
          company: record.company,
          steps: now.steps,
          requests: now.steps.map(({ step }) => {
            const of = rows.filter((row) => row.step.step === step);
            const covers = stepImage(
              approval,
              now,
              step,
              image,
              entity.entityId,
              input.recordId,
              view,
            );
            return {
              // Oldest first: the newest that is for the record as it is.
              now: of.findLast(
                (row) =>
                  !row.withdrawn && row.step.live?.[String(step)] === covers,
              ),
              before: of.length > 0,
            };
          }),
        };
      },
    );
    if (!found) return undefined;
    const queries =
      view.principalId === context.principalId ? this.queries : undefined;
    const said = stepStates(found.steps, found.requests);
    const reads = await Promise.all(
      found.steps.map(({ step }) =>
        this.#stepRead(
          view,
          queries,
          target,
          { recordId: input.recordId, companyId: found.company },
          step,
        ),
      ),
    );
    /** A hidden step is told only once it was asked and is not left out: that
     * it is not needed would tell what its condition reads. */
    const silent = reads.map(
      (read, at) =>
        read !== 'shown' &&
        (!found.requests[at]!.now || said[at] === 'notNeeded'),
    );
    return found.steps.map((one, at): ApprovalStepTold => {
      const { approver, order } = approval.steps![at]!;
      const request = found.requests[at]!.now;
      const base = {
        step: one.step,
        round: one.round,
        who:
          approver.kind === 'owner' ? null : (order!.who ?? approver.roleKey),
      };
      // Nor does the next one tell it, by being the one to ask for now.
      const state =
        (said[at] === 'toAsk' || said[at] === 'askAgain') &&
        found.steps.some(
          ({ round }, before) => round < one.round && silent[before],
        )
          ? 'next'
          : said[at]!;
      const told = {
        state,
        ...(request?.by ? { by: request.by } : {}),
        ...(request?.at ? { at: request.at.toISOString() } : {}),
        ...(request?.reason ? { reason: request.reason } : {}),
        ...(state === 'waits' && request?.deciders
          ? { deciders: request.deciders }
          : {}),
        ...(state === 'waits' && request?.nobody
          ? { nobody: true as const }
          : {}),
      };
      if (reads[at] !== 'shown')
        return {
          ...base,
          hidden: true,
          ...(silent[at] ? {} : told),
        };
      return {
        ...base,
        ...told,
        because: one.because,
        values: one.values,
        ...(one.words !== undefined && { words: one.words }),
        ...(one.unknown && { unknown: one.unknown }),
        ...(one.only && { only: one.only }),
      };
    });
  }

  /** Whether the approvals of the steps before this one stand, as the press
   * would ask, undone at once. */
  async #earlierStand(
    client: pg.PoolClient,
    view: RequestRuntimeView,
    target: Extract<Approvable, { kind: 'move' }>,
    recordId: string,
    image: MoveApprovalImage,
    imageOf: (step: number) => string,
    digestOf: (step: number) => Promise<string>,
    before: readonly number[],
  ): Promise<boolean> {
    const narrowing = deciderNarrowing(
      view,
      target.approval.deciderPermissionId,
    );
    let stands = !narrowing.deny;
    await client.query('SAVEPOINT earlier_steps');
    for (const step of before)
      stands &&= await consumeStep(
        client,
        target.headerEntityId,
        recordId,
        { ...image, digest: imageOf(step) },
        { view, definition: target.definition },
        target.approval,
        await digestOf(step),
        step,
        narrowing.excluded,
      );
    await client.query('ROLLBACK TO SAVEPOINT earlier_steps');
    return stands;
  }

  /** The caller's own authority, evaluated first (X3). */
  async #callerHolds(
    client: pg.PoolClient,
    permissionId: string,
    resourceId: string,
    company: string | null,
    narrowing: { deny: boolean; excluded: readonly string[] | null },
  ): Promise<boolean> {
    if (narrowing.deny) return false;
    const held = await client.query<{ holds: boolean }>(
      'SELECT north_star_internal.move_approval_caller_holds($1, $2, $3::uuid, $4::text[]) AS holds',
      [permissionId, resourceId, company, narrowing.excluded],
    );
    return held.rows[0]?.holds === true;
  }

  /**
   * Submit one declared move of the record's current revision image, with the
   * arguments the move will be invoked with (X2). Only in the move's from-state
   * (X10: a request is made where the move could run).
   */
  async request(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      recordId: string;
      expectedRevision: number;
      companyId?: string | null;
      arguments?: Readonly<Record<string, ImmutableJsonValue>>;
    },
    /** STEPS-2: from the server's own rehearsal, never from the request. */
    figures?: readonly AskedStepFigures[],
  ): Promise<string> {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'move') throw notDeclared();
    // Without its figures nobody could approve what the list posts.
    if (postsWhatItMakes(approvedSteps(target.definition)) && !figures?.length)
      throw refuse(
        'MODULE_OPERATION_PRECONDITION_REFUSED',
        'An approval of this action covers the figures it posts; they could not be worked out.',
      );
    // STEPS-2 (c): whoever approves an invoice reads its lines, so whoever asks
    // must be able to show them.
    if (figures?.some(({ issued, lines }) => issued && !lines))
      throw refuse(
        'MODULE_OPERATION_PRECONDITION_REFUSED',
        'An approval of this action covers the lines of the invoice it issues; you may not read them, so somebody who may has to ask.',
      );
    const { move } = target;
    // BILL-CONTROL-1: an engine's act asks its own questions when it is pressed;
    // an approval of it covers the record, and no value beside it.
    if (move.byEngine && input.arguments !== undefined)
      throw refuse(
        'MODULE_OPERATION_PRECONDITION_REFUSED',
        'An approval of this action covers the record as it is, and no other value.',
      );
    await this.#requireSeen(
      view,
      input.operationId,
      move.entityId,
      input,
      input.arguments ?? null,
    );
    const run: ApprovalWork<string> = async (client, storage, calendar) => {
      const entity = entityOf(storage, move.entityId);
      if (!entity) throw notFound();
      const record = await lockApprovalRecord(
        client,
        entity,
        input.recordId,
        input.companyId,
        move.stateFieldId,
      );
      // X3: authority first; unknown, foreign and unauthorized read alike.
      if (
        !record ||
        !(await this.#callerHolds(
          client,
          target.definition.permissionId,
          entity.entityId,
          record.company,
          requesterNarrowing(view, target.definition),
        )) ||
        record.archived
      )
        throw notFound();
      if (record.revision !== input.expectedRevision)
        throw refuse(
          'MODULE_REVISION_CONFLICT',
          'module record revision does not match expectedRevision',
        );
      if (record.state !== move.fromStateId)
        throw refuse(
          'MODULE_OPERATION_PRECONDITION_REFUSED',
          'This action cannot run from the record’s current state.',
        );
      const moveInput = {
        recordId: input.recordId,
        expectedRevision: input.expectedRevision,
        ...(input.arguments !== undefined
          ? { arguments: input.arguments }
          : {}),
      };
      // Asked first: it names the box, and the contract does not.
      const missing = await missingBeforeYes(
        client,
        storage,
        {
          entityId: entity.entityId,
          recordId: input.recordId,
          company: record.company,
        },
        target.definition.effect as Parameters<typeof missingBeforeYes>[3],
        input.arguments,
      );
      if (missing)
        throw refuse('MODULE_OPERATION_PRECONDITION_REFUSED', missing);
      if (!move.byEngine)
        parseMutationInput(
          target.definition as RegisteredTransitionOperationDefinition,
          moveInput,
          view.projections.surface.payload,
        );
      const image = await moveApprovalImage(
        client,
        storage,
        entity,
        input.recordId,
        record.company,
      );
      if (!image) throw notFound();
      const { now, needed } = await this.#stepsNow(
        client,
        storage,
        view,
        target,
        input.recordId,
        record.company,
      );
      if (needed === null)
        throw refuse(
          'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN',
          'The amount of this record cannot be worked out, so nobody can approve it yet. Fill in the missing price or amount first.',
        );
      if (needed.length === 0)
        throw refuse(
          'MODULE_MOVE_APPROVAL_NOT_NEEDED',
          'This amount needs no approval: do it directly.',
        );
      const imageOf = (step: number) =>
        stepImage(
          target.approval,
          now,
          step,
          image,
          entity.entityId,
          input.recordId,
          view,
        );
      const live = Object.fromEntries(
        needed.map((step) => [String(step), imageOf(step)]),
      );
      const digestOf = async (step: number) =>
        resolvedMoveArgumentsDigest(
          client,
          view,
          storage,
          entity,
          target.definition,
          { ...moveInput, ...(figures ? { linkedSteps: figures } : {}) },
          calendar,
          record.company,
          async (companyInput) => {
            const { legalEntityId } = companyInput as {
              legalEntityId: string;
            };
            if (
              !(await this.#callerHolds(
                client,
                target.definition.permissionId,
                entity.entityId,
                legalEntityId,
                requesterNarrowing(view, target.definition),
              ))
            )
              throw notFound();
          },
          approvalStepBinding(target.approval, now, step, needed.at(-1)!),
        );
      // APPROVE-BY-AMOUNT-1: the first step nobody approved yet, and those that
      // are asked with it. A yes that stands for this version and amount is not
      // asked for again.
      const rounds = askedRounds(target.approval.steps, needed);
      for (const [at, round] of rounds.entries()) {
        let first: string | null = null;
        for (const step of round) {
          const bound = approvalStepBinding(
            target.approval,
            now,
            step,
            needed.at(-1)!,
            live,
          );
          const staged = {
            ...input.arguments,
            ...(figures?.length ? { stepFigures: figures } : {}),
            ...(bound ? { approvalStep: bound } : {}),
          };
          const id = await this.#insertOnce(client, view, target, {
            kind: 'move',
            recordType: entity.entityId,
            recordId: input.recordId,
            company: image.company,
            transitionId: move.transitionId,
            target: null,
            argumentsDigest: await digestOf(step),
            stagedInput:
              figures?.length || bound ? staged : (input.arguments ?? null),
            digest: imageOf(step),
            requesterResource: entity.entityId,
            step,
          });
          first ??= id;
        }
        if (first) return first;
        if (
          at === rounds.length - 1 ||
          !(await this.#earlierStand(
            client,
            view,
            target,
            input.recordId,
            image,
            imageOf,
            digestOf,
            rounds.slice(0, at + 1).flat(),
          ))
        )
          break;
      }
      throw alreadyRequested('move');
    };
    return this.#begin(view, context, true, run, {
      entityId: move.entityId,
      patch: input.arguments,
    });
  }

  /**
   * X6: stage one change, as the typed input of its declared update
   * operation, bound to the target row's and the header's images. One pending
   * proposal per record (header).
   */
  async proposeChange(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      companyId?: string | null;
      input: {
        readonly recordId: string;
        readonly expectedRevision: number;
        readonly patch: Readonly<Record<string, ImmutableJsonValue>>;
      };
    },
  ): Promise<string> {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'change') throw notDeclared();
    const companies = await this.#requireSeen(
      view,
      input.operationId,
      target.definition.effect.entity.targetId,
      { recordId: input.input.recordId, companyId: input.companyId ?? null },
      input.input,
    );
    // LOOKUP-KEEP-1: nor does a proposal empty what its author may not see.
    const unseen = this.policy
      ? await emptiedUnseen(
          this.policy,
          view,
          input.input,
          async () => companies,
        )
      : new Set<string>();
    const staged = unseen.size
      ? {
          ...input.input,
          patch: Object.fromEntries(
            Object.entries(input.input.patch).filter(([id]) => !unseen.has(id)),
          ),
        }
      : input.input;
    const allowed = new Set(
      (target.definition.inputContract?.fields ?? []).map(
        (field) => field.fieldId,
      ),
    );
    if (
      typeof staged.recordId !== 'string' ||
      !Number.isSafeInteger(staged.expectedRevision) ||
      !staged.patch ||
      typeof staged.patch !== 'object' ||
      Object.keys(staged.patch).length === 0 ||
      Object.keys(staged.patch).some((fieldId) => !allowed.has(fieldId)) ||
      Object.keys(staged).some(
        (key) => !['recordId', 'expectedRevision', 'patch'].includes(key),
      )
    )
      throw refuse(
        'MODULE_CHANGE_APPROVAL_INPUT_INVALID',
        'A proposed change names the record, its revision and the fields it changes.',
      );
    if (
      target.approval.writer &&
      Object.keys(staged.patch).some(
        (id) => !target.approval.writer!.fieldIds.includes(id),
      )
    )
      throw refuse(
        'MODULE_CHANGE_APPROVAL_INPUT_INVALID',
        'Only the amendment operation’s declared fields can be proposed.',
      );
    parseMutationInput(
      target.definition,
      staged,
      view.projections.surface.payload,
    );
    const stagedInput = {
      expectedRevision: staged.expectedRevision,
      patch: staged.patch,
      recordId: staged.recordId,
    };
    return this.#begin(
      view,
      context,
      true,
      async (client, storage, calendar) => {
        const entity = entityOf(
          storage,
          target.definition.effect.entity.targetId,
        );
        const header = entityOf(storage, target.headerEntityId);
        if (!entity || !header) throw notFound();
        // The target row first, then its header (line before header, X4).
        const row = await lockApprovalRecord(
          client,
          entity,
          staged.recordId,
          input.companyId,
        );
        let headerId = staged.recordId;
        if (row && target.approval.header.relationId !== null) {
          const relation = storage.relations.find(
            (candidate) =>
              candidate.relationId === target.approval.header.relationId,
          );
          const values: unknown[] = [staged.recordId];
          const parent = relation
            ? await client.query<{ parent: string | null }>(
                `SELECT "${relation.relationColumn.physicalName}"::text AS parent
                 FROM north_star_module."${entity.physicalTableName}"
                WHERE tenant_id = north_star_internal.trusted_tenant_id()
                  AND environment_id = north_star_internal.trusted_environment_id()
                  AND "${entity.recordIdentity.column}" = $1${approvalCompanyPredicate(entity, row.company, values)}`,
                values,
              )
            : null;
          headerId = parent?.rows[0]?.parent ?? '';
        }
        const record = headerId
          ? await lockApprovalRecord(
              client,
              header,
              headerId,
              row?.company ?? input.companyId,
              target.approval.header.stateFieldId,
            )
          : null;
        if (
          !row ||
          !record ||
          !(await this.#callerHolds(
            client,
            target.definition.permissionId,
            entity.entityId,
            record.company,
            requesterNarrowing(view, target.definition),
          )) ||
          row.archived ||
          record.archived
        )
          throw notFound();
        if (row.revision !== staged.expectedRevision)
          throw refuse(
            'MODULE_REVISION_CONFLICT',
            'module record revision does not match expectedRevision',
          );
        if (
          record.state === null ||
          !target.approval.stateIds.includes(record.state)
        )
          throw refuse(
            'MODULE_CHANGE_APPROVAL_NOT_NEEDED',
            'This change needs no approval now: make it directly.',
          );
        const image = await moveApprovalImage(
          client,
          storage,
          header,
          headerId,
          record.company,
        );
        const targetDigest = await rowImage(
          client,
          entity,
          staged.recordId,
          row.company,
        );
        if (!image || !targetDigest) throw notFound();
        const patch = moveDateTimeArguments(entity, staged.patch);
        const workingCompany =
          Object.keys(patch).length && !entity.legalEntity
            ? await authorizedDateTimeWorkingCompany(
                view.projections.operation.payload,
                target.definition,
                stagedInput,
                async (input) => {
                  const { legalEntityId } = input as { legalEntityId: string };
                  if (
                    !(await this.#callerHolds(
                      client,
                      target.definition.permissionId,
                      entity.entityId,
                      legalEntityId,
                      requesterNarrowing(view, target.definition),
                    ))
                  )
                    throw notFound();
                },
              )
            : undefined;

        const resolvedDateTimes = Object.keys(patch).length
          ? (
              await resolveDateTimeInput(
                client,
                entity,
                storage,
                target.definition.effect.kind,
                { ...stagedInput, patch, relations: {}, systemInput: null },
                calendar,
                workingCompany ?? null,
                row.company,
              )
            ).patch
          : undefined;
        const reviewedLine = await reviewedEditorLine(
          client,
          view,
          entity,
          target.approval.header.relationId,
          staged.recordId,
          row.company,
          staged.patch,
        );
        const id = await this.#insert(client, view, target, {
          kind: 'change',
          recordType: header.entityId,
          recordId: headerId,
          company: record.company,
          transitionId: null,
          target: {
            type: entity.entityId,
            id: staged.recordId,
            digest: targetDigest,
          },
          argumentsDigest: approvalArgumentsDigest(
            'change',
            stagedInput,
            resolvedDateTimes,
          ),
          stagedInput: {
            ...stagedInput,
            ...(resolvedDateTimes ? { resolvedDateTimes } : {}),
            ...(reviewedLine ? { reviewedLine } : {}),
          },
          digest: image.digest,
          requesterResource: entity.entityId,
        });
        return id;
      },
      {
        entityId: target.definition.effect.entity.targetId,
        patch: staged.patch,
      },
    );
  }

  async #insert(
    client: pg.PoolClient,
    view: RequestRuntimeView,
    target: Approvable,
    row: ApprovalRow,
  ): Promise<string> {
    const id = await this.#insertOnce(client, view, target, row);
    if (!id) throw alreadyRequested(row.kind);
    return id;
  }

  /** The request's id, or null when the same one is waiting or approved. */
  async #insertOnce(
    client: pg.PoolClient,
    view: RequestRuntimeView,
    target: Approvable,
    row: ApprovalRow,
  ): Promise<string | null> {
    const narrowing = requesterNarrowing(view, target.definition);
    await askBeforeAsking(client, target.definition.operationId, row.company);
    const created = await client
      .query<{ id: string | null }>(
        `SELECT north_star_internal.move_approval_request(
           $1, $2, $3::uuid, $4::uuid, $5, $6, $7, $8::uuid, $9, $10::jsonb, $11,
           $12::uuid, $13::bigint, $14, $15, $16, $17, $18, $19, $20::text[],
           $21)::text AS id`,
        [
          row.kind,
          row.recordType,
          row.recordId,
          row.company,
          target.definition.operationId,
          row.transitionId,
          row.target?.type ?? null,
          row.target?.id ?? null,
          row.target?.digest ?? null,
          row.stagedInput === null ? null : JSON.stringify(row.stagedInput),
          row.argumentsDigest,
          view.release.releaseId,
          view.pointer.fence,
          target.approval.deciderPermissionId,
          target.approval.deciderResourceId,
          target.approval.requesterMayDecide,
          row.digest,
          target.definition.permissionId,
          row.requesterResource,
          narrowing.excluded,
          ...approverArguments(target.approval, row.step),
        ],
      )
      .catch((error: unknown) => {
        const code = (error as { code?: unknown }).code;
        // No authority in the record's company reads as an unknown record.
        if (code === '42501') throw notFound();
        // APPROVAL-STEPS-1: whoever asks gives none of it.
        if (code === 'NA001')
          throw refuse(
            'MODULE_MOVE_APPROVAL_ASKED_BY_GIVER',
            APPROVAL_ASKED_BY_GIVER,
          );
        if (code === '40001')
          throw refuse(
            'MODULE_MOVE_APPROVAL_RELEASE_CHANGED',
            'The application changed while this was being submitted; submit it again.',
          );
        throw error;
      });
    return created.rows[0]?.id ?? null;
  }

  /**
   * Decide a move (approve or decline), or decline a proposed change. The
   * decider says what they reviewed (the operation and its arguments, X2);
   * the header is locked and its image recomputed, so a record, operation,
   * argument or release that changed since the request is `stale`.
   */
  async decide(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      recordId: string;
      approvalId: string;
      decision: 'APPROVED' | 'DECLINED';
      /** STEPS-2: the stored figures of the request, as the worklist has them. */
      stepFigures?: readonly AskedStepFigures[];
      /** APPROVE-BY-AMOUNT-1: which step the request is, as the worklist has it. */
      amountStep?: AskedStep;
      companyId?: string | null;
      arguments?: Readonly<Record<string, ImmutableJsonValue>>;
      expectedRevision?: number;
      reason?: string;
    },
  ): Promise<MoveApprovalDecisionOutcome> {
    const target = approvable(view, input.operationId);
    if (target.kind === 'change' && input.decision === 'APPROVED')
      throw refuse(
        'MODULE_CHANGE_APPROVAL_APPLY_REQUIRED',
        'A proposed change is approved by applying it.',
      );
    // ONE-DOOR-1: whoever approves an action approves the step it also does,
    // so they must be able to read the linked record. Asked before this
    // transaction; a link changed since then changes the record's image, so
    // the decision below is stale.
    const steps =
      input.decision === 'APPROVED' && approvedSteps(target.definition).length
        ? await this.#linkedSteps(
            view,
            context,
            target.definition,
            {
              recordId: input.recordId,
              companyId: input.companyId ?? null,
            },
            // STEPS-2 (c): the lines and the customer told with the figures
            // are read by the approver too, or it is no approval of them.
            input.stepFigures,
          )
        : [];
    // APPROVE-BY-AMOUNT-1: whoever approves an amount can read it, asked again
    // here whatever the list showed; they may always decline.
    const amountRead =
      input.decision !== 'APPROVED' ||
      target.kind !== 'move' ||
      !target.approval.steps?.length
        ? 'shown'
        : await this.#amountRead(view, context, input);
    const run: ApprovalWork<MoveApprovalDecisionOutcome> = async (
      client,
      storage,
      calendar,
    ) => {
      const entity = entityOf(storage, target.headerEntityId);
      if (!entity) return 'notDecidable';
      const record = await lockApprovalRecord(
        client,
        entity,
        input.recordId,
        input.companyId,
      );
      if (!record) return 'notDecidable';
      const narrowing = deciderNarrowing(
        view,
        target.approval.deciderPermissionId,
      );
      if (narrowing.deny) return 'notDecidable';
      if (!approvalStepsReadable(steps))
        // Authority first (X3): a stranger is told nothing of the step.
        return (await this.#callerHolds(
          client,
          target.approval.deciderPermissionId,
          target.approval.deciderResourceId,
          record.company,
          narrowing,
        ))
          ? steps.some(({ access }) => access === 'policy')
            ? 'linkedReadRequired'
            : steps.some(({ access }) => access === 'undeclared')
              ? 'readUndeclared'
              : 'readUnavailable'
          : 'notDecidable';
      if (amountRead !== 'shown')
        return (await this.#callerHolds(
          client,
          target.approval.deciderPermissionId,
          target.approval.deciderResourceId,
          record.company,
          narrowing,
        ))
          ? {
              policy: 'amountReadRequired' as const,
              missing: 'amountMissing' as const,
              otherForm: 'stale' as const,
              unavailable: 'amountUnavailable' as const,
            }[amountRead]
          : 'notDecidable';
      const step = input.amountStep?.step ?? 1;
      const { now, needed } = await this.#stepsNow(
        client,
        storage,
        view,
        target,
        input.recordId,
        record.company,
      );
      const image = await moveApprovalImage(
        client,
        storage,
        entity,
        input.recordId,
        record.company,
      );
      const reviewedInput = {
        ...(input.arguments !== undefined
          ? { arguments: input.arguments }
          : {}),
        recordId: input.recordId,
        expectedRevision: input.expectedRevision ?? record.revision,
        ...(input.stepFigures ? { linkedSteps: input.stepFigures } : {}),
      };
      // BILL-CONTROL-1: whoever lets a line through that is over says why.
      if (
        input.decision === 'APPROVED' &&
        now?.over?.length &&
        !input.reason?.trim()
      )
        throw refuse(
          'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
          'A line of this record is above what it may be. Say why it goes through; the reason stays in the history.',
        );
      // APPROVAL-STEPS-1: asked because it cannot be told. This person may see
      // what the step goes by, or they were answered above.
      const unknown = now?.steps?.[step - 1]?.unknown;
      if (input.decision === 'APPROVED' && unknown && !input.reason?.trim())
        throw refuse(
          'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
          `This step is asked because it cannot be told: ${unknown.join('; ')}. Say why it goes through; the reason stays in the history.`,
        );
      const imageOf = (at: number) =>
        stepImage(
          target.kind === 'move' ? target.approval : {},
          now,
          at,
          image!,
          entity.entityId,
          input.recordId,
          view,
        );
      const live = Object.fromEntries(
        image ? (needed ?? []).map((at) => [String(at), imageOf(at)]) : [],
      );
      const bindingOf = (at: number) =>
        needed?.includes(at)
          ? approvalStepBinding(target.approval, now, at, needed.at(-1)!, live)
          : undefined;
      const digestOf = (at: number) =>
        resolvedMoveArgumentsDigest(
          client,
          view,
          storage,
          entity,
          target.definition as RegisteredTransitionOperationDefinition,
          reviewedInput,
          calendar,
          record.company,
          // The requester authorized this calendar company. The digest
          // checks that the decider supplied the same resolved input.
          async () => undefined,
          bindingOf(at),
        );
      let argumentsDigest: string | null;
      try {
        argumentsDigest =
          target.kind === 'move' && input.decision === 'APPROVED'
            ? await digestOf(step)
            : approvalArgumentsDigest(
                target.kind,
                reviewedInput,
                undefined,
                approvedSteps(target.definition),
              );
      } catch (error) {
        if (
          error instanceof ModuleRuntimeInterpreterError &&
          error.code === 'MODULE_FIELD_VALUE_INVALID'
        )
          argumentsDigest = null; // The SQL decision still checks authority first.
        else throw error;
      }
      const stepped = target.kind === 'move' && !!target.approval.steps?.length;
      if (stepped) await client.query('SAVEPOINT approval_step_decided');
      const outcome = await client.query<{
        outcome: MoveApprovalDecisionOutcome;
      }>(
        `SELECT north_star_internal.move_approval_decide(
         $1::uuid, $2, $3::uuid, $4::uuid, $5, $6, $7::uuid, $8::bigint, $9, $10, $11,
         $12::text[], $13) AS outcome`,
        [
          input.approvalId,
          entity.entityId,
          input.recordId,
          record.company,
          target.definition.operationId,
          argumentsDigest,
          view.release.releaseId,
          view.pointer.fence,
          input.decision,
          image ? imageOf(step) : null,
          input.reason ?? null,
          narrowing.excluded,
          ...approverArguments(target.approval, step),
        ],
      );
      const decided = outcome.rows[0]!.outcome;
      if (
        stepped &&
        target.kind === 'move' &&
        decided === 'decided' &&
        input.decision === 'APPROVED'
      ) {
        // Said only now, to a person the database let decide this request.
        const refused = async (why: 'earlierStep' | 'sameDecider') => {
          await client.query('ROLLBACK TO SAVEPOINT approval_step_decided');
          return why;
        };
        const stand = (steps: readonly number[]) =>
          this.#earlierStand(
            client,
            view,
            target,
            input.recordId,
            image!,
            imageOf,
            digestOf,
            steps,
          );
        const rounds = askedRounds(target.approval.steps, needed!);
        const mine = rounds.findIndex((round) => round.includes(step));
        if (!(await stand(rounds.slice(0, mine).flat())))
          return refused('earlierStep');
        const [role] = approverArguments(target.approval, step);
        const other = await client.query<{ refused: boolean }>(
          'SELECT north_star_internal.move_approval_caller_refused($1::uuid, $2::text[], $3) AS refused',
          [input.approvalId, narrowing.excluded, role],
        );
        if (other.rows[0]?.refused !== false) return refused('sameDecider');
        // The next round opens when all of this one stand. A replaced step may
        // have every later one approved already.
        for (let at = mine; at < rounds.length; at += 1) {
          if (at > mine) {
            let waits = false;
            for (const next of rounds[at]!) {
              const later = await client.query<{ waits: boolean }>(
                'SELECT north_star_internal.move_approval_next_step($1::uuid, $2::jsonb, $3, $4) AS waits',
                [
                  input.approvalId,
                  JSON.stringify({
                    ...input.arguments,
                    ...(input.stepFigures
                      ? { stepFigures: input.stepFigures }
                      : {}),
                    approvalStep: bindingOf(next),
                  }),
                  await digestOf(next),
                  ...approverArguments(target.approval, next),
                ],
              );
              waits ||= later.rows[0]?.waits === true;
            }
            if (waits) return 'nextStep';
            if (!target.approval.inOrder) return 'decided';
          }
          // Another one of the same round waits still.
          if (target.approval.inOrder && !(await stand(rounds[at]!)))
            return 'nextStep';
        }
        return 'decided';
      }
      // APPROVAL-COMPOSES-1 (ruling c): a declined move releases the stock
      // the record held before the approval, in this same transaction,
      // under the record's row lock taken above. Nobody presses Reject.
      if (
        decided === 'decided' &&
        input.decision === 'DECLINED' &&
        target.kind === 'move' &&
        record.company !== null
      )
        await releaseLineStockHoldsOnDecline(
          client,
          storage,
          view.projections.operation.payload,
          context,
          entity.entityId,
          record.company,
          input.recordId,
          input.operationId,
        );
      return decided;
    };
    return this.#begin(
      view,
      context,
      true,
      run,
      target.kind === 'move'
        ? { entityId: target.headerEntityId, patch: input.arguments }
        : undefined,
    );
  }

  /** The immutable input the current decider may review for this action in this company. */
  async review(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      recordId: string;
      approvalId: string;
      companyId?: string | null;
    },
  ): Promise<ApprovalReview | null> {
    const target = approvable(view, input.operationId);
    return this.#begin(view, context, false, async (client, storage) => {
      const entity = entityOf(storage, target.headerEntityId);
      if (!entity) return null;
      const record = await lockApprovalRecord(
        client,
        entity,
        input.recordId,
        input.companyId,
      );
      if (!record) return null;
      const narrowing = deciderNarrowing(
        view,
        target.approval.deciderPermissionId,
      );
      if (narrowing.deny) return null;
      const read = await client.query<{ staged: ApprovalReview | null }>(
        'SELECT north_star_internal.move_approval_review($1::uuid, $2, $3::uuid, $4::uuid, $5::text[], $6) AS staged',
        [
          input.approvalId,
          entity.entityId,
          input.recordId,
          record.company,
          narrowing.excluded,
          ...approverArguments(target.approval),
        ],
      );
      const review = read.rows[0]?.staged;
      return review?.operationId === input.operationId ? review : null;
    });
  }

  /**
   * X6: approve one proposed change by applying it. The staged operation is
   * read back as stored (never re-supplied), then invoked through the
   * operation gateway as the decider: the generic update writer checks the
   * decision, both images and the input, applies the change through every
   * validation and invariant, consumes the request and writes the trust
   * receipt, all on the write's one transaction. The idempotency key is the
   * request's id, so a replay answers with the same receipt.
   */
  async applyChange(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      recordId: string;
      approvalId: string;
      companyId?: string | null;
      reason?: string;
    },
    invoke: StagedChangeInvoker,
  ): Promise<{
    readonly outcome: MoveApprovalDecisionOutcome;
    readonly result?: unknown;
  }> {
    const target = approvable(view, input.operationId);
    if (target.kind !== 'change') throw notDeclared();
    if (view.principalId !== context.principalId) throw notFound();
    const staged = await this.review(view, context, input);
    if (
      !staged ||
      staged.kind !== 'change' ||
      !staged.targetId ||
      !staged.input
    )
      return { outcome: 'notDecidable' };
    const targetId = staged.targetId;
    const { resolvedDateTimes } = staged.input;
    const stagedInput = Object.fromEntries(
      Object.entries(staged.input).filter(
        ([key]) =>
          key === 'recordId' || key === 'expectedRevision' || key === 'patch',
      ),
    );
    try {
      const result = await stagedChangeApplication.run(
        {
          approvalId: input.approvalId,
          operationId: staged.operationId,
          recordId: targetId,
          company: staged.company,
          reason: input.reason ?? null,
        },
        () => invoke(staged.operationId, stagedInput, input.approvalId),
      );
      return { outcome: 'decided', result };
    } catch (error) {
      if (
        error instanceof ModuleRuntimeInterpreterError &&
        error.code === 'MODULE_FIELD_VALUE_INVALID' &&
        error.subjectId &&
        Object.hasOwn(resolvedDateTimes ?? {}, error.subjectId) &&
        error.details.reason?.startsWith('DATE_TIME_')
      )
        return { outcome: 'stale' };
      const code = (error as { code?: unknown }).code;
      const outcome =
        code === 'MODULE_CHANGE_APPROVAL_STALE'
          ? 'stale'
          : code === 'MODULE_CHANGE_APPROVAL_SELF_REFUSED'
            ? 'selfRefused'
            : code === 'MODULE_CHANGE_APPROVAL_ALREADY_DECIDED'
              ? 'alreadyDecided'
              : code === 'MODULE_CHANGE_APPROVAL_NOT_DECIDABLE'
                ? 'notDecidable'
                : null;
      if (outcome) return { outcome };
      throw error;
    } finally {
      this.#asked.delete(view);
    }
  }
}
