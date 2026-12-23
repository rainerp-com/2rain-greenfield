import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  BILLING_GENERATE_CAPABILITY,
  hasBillingPriceReached,
} from '../../canonical-model/src/billing.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../canonical-model/src/billing-evidence.js';
import {
  chargeSetOf,
  chargeDigest,
  coverageEvidence,
  type BillingCoverageLine,
  liveCoverage,
  otherFormLines,
  reusableDraft,
  sameFence,
  unaccountedLines,
  unknownCoveragePlans,
  usablePins,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../canonical-model/src/billing-charge-set.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  parsePinnedOperationCatalog,
  type OperationReview,
  type RegisteredCapabilityOperationExecutor,
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { billingPageFacts } from './billing-page-facts.js';
import {
  billingPlanDigest,
  billingPlansIn,
  billingServiceReview,
} from './billing-quote.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  withModuleRuntimeRole,
  auditFieldId,
} from './module-runtime-interpreter.js';
import {
  recordSuppliedLines,
  suppliedLineStates,
  writeSuppliedDraft,
  type OpenItemIssueBinding,
} from './open-item-capability-executor.js';
import {
  withinHeldStaffSession,
  withTrustedRequestTransaction,
} from './request-context.js';
import { planPriceUnits } from '../../customization/src/booked-record-draft.js';
import {
  nextDueWords,
  overBilledWords,
  timeChargeWords,
  type RatedTime,
} from '../../customization/src/rate-price-words.js';
import { serviceUseFence } from './service-use-fence.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { holdBusinessWriteFence } from './write-fence.js';

/**
 * BILLING-1 s3b: Generate charges. One transaction: the service's coverage
 * row is created if absent and locked FOR UPDATE (only Generate reads
 * coverage, under this lock), the quote is reviewed against it, the draft
 * lines are written through the document core's supply API (header lock
 * first), the billed record and its parent are held FOR SHARE at the
 * reviewed revisions and a service-use cursor is compared through its
 * registered fence, then the core's supplied rows and Billing's charge set
 * are recorded after the receipt. Design note docs/design-notes/BILLING-1-s3b.md.
 *
 * BILLING-MANY-1 fix round 1: a record type has ONE Generate, which drafts
 * every plan bound to it (its bindings) in this one transaction, in plan-ID
 * order, all or nothing, onto one invoice. Every plan's coverage row is
 * locked, in that order, before anything is read, so two people pressing at
 * once queue and the second finds the first's draft. When one binding cannot
 * be drafted nothing is, and the refusal names its rate plan and why.
 */
const unbound = () =>
  Object.assign(
    new Error('Billing requires a bound plan with drafts and its exact record'),
    { code: 'BILLING_DRAFT_TARGET_INVALID' },
  );
/** A named money refusal, as the document core names its own. */
const refusal = (reason: string) =>
  Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
function refused(reason: string): never {
  throw refusal(reason);
}

/** Live charges of this record under plans that no longer bill its type. */
const coverageUnknown = (planIds: readonly string[]) =>
  new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Live coverage under a plan not bound to the record type',
    `Nothing was drafted. This record was already billed under rate plan ${planIds.map((id) => `“${id}”`).join(' and ')}, which no longer bills this kind of record, so billing it again could charge the same thing twice. Void the invoice that carries those charges (issue it first if it is still a draft), then generate charges again.`,
  );

/** Live charges of a component the plan's present version does not have. */
const versionUnknown = (planId: string) =>
  new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Live coverage under a component the bound plan version does not have',
    `Nothing was drafted. This record was already billed under an earlier version of rate plan “${planId}”, for a charge its present version does not have, so billing it again could charge the same thing twice. Void the invoice that carries those charges (issue it first if it is still a draft), then generate charges again.`,
  );

/** Issued time of a rule made again under its own name in the other form. */
const formUnknown = (planId: string) =>
  new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Issued time under another form of the rule',
    `Nothing was drafted. The time of this record was billed under an earlier form of this rule (“${planId}”), which priced it another way, so generating it now would price the same time again. Void that invoice, then generate the charges again, or bill the rest by hand.`,
  );

/** Why a binding cannot be drafted, for the refusals named only by a key. */
export const REASONS: Readonly<Record<string, string>> = {
  'billing.sourceChanged':
    'the record changed while its charges were worked out; open it again and retry',
  'billing.pendingReadings': 'a meter reading it bills by is missing',
  'billing.negativeDifference':
    'it has already issued more than the record now owes; that needs a credit',
  'billing.lineTaxCodeMissing': 'the tax code its charges need is blank',
  'billing.customerChanged':
    'its issued charges were sent to another customer; void them first',
  'A billed date-time was captured in another zone than the plan':
    'one of its dates was entered in another time zone than the plan',
  'billing.invalidServicePeriod':
    'its end is not after its start, or its start moved past days already charged',
  'billing.checkpointRequiresCutoverEvidence':
    'its dates no longer line up with the periods already charged',
  'No published rate table': 'no price is published for it yet',
  'Missing effective rate table':
    'no published price applies on the date it needs one',
  'Ambiguous rate table selection':
    'more than one published price applies to it equally',
  'Billing requires one identifiable actual engagement in its subject: none has use':
    'no hand-over is recorded for this record yet, so its time cannot be worked out',
  'Billing source identity, currency or interval disagrees':
    'the record’s customer, currency, dates or quantity do not fit the plan',
  'Billing requires readings for every meter cycle':
    'a meter reading it bills by is missing',
  'Billing meter reading decreased':
    'a meter reading is lower than the one before it',
};
/** The coded refusals a binding's own review raises. */
const REVIEW_CODES: ReadonlySet<unknown> = new Set([
  'SEMANTIC_OPERATION_INPUT_INVALID',
  'BILLING_SOURCE_ZONE_MISMATCH',
]);

/** Why a binding cannot be billed, in words, or null when the error is not a
 * billing answer about this binding (a failure stays a failure). */
export function bindingRefusal(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const code = (error as { code?: unknown }).code;
  // About the whole record, in words of its own (`stoppedSentence`).
  if (isChargeStopped(error)) return null;
  if (error instanceof SemanticQueryPolicyDeniedError)
    return 'you do not have permission to read its quote';
  if (error instanceof BillingReviewRefusal)
    return error.code === 'billing.coverageUnknown'
      ? null
      : (error.sentence ?? REASONS[error.code] ?? UNWORDED);
  const worded = Object.hasOwn(REASONS, error.message)
    ? REASONS[error.message]!
    : null;
  return REVIEW_CODES.has(code)
    ? (worded ?? UNWORDED)
    : code === undefined
      ? worded
      : null;
}
const UNWORDED = 'they could not be worked out from this record';

/**
 * The refusal of a whole Generate by one of several bindings, naming its rate
 * plan. Only an error known to be a billing answer is worded: a billing
 * refusal, a denied quote, or a domain error `REASONS` names. A refusal about
 * the whole record and everything else pass unchanged, so a failure stays a
 * system error (fix round 2, N4: a lost connection or a pool timeout carries
 * no code either). The domain's own text is kept as the cause.
 */
export function bindingRefused(error: unknown, planId: string): unknown {
  const why = bindingRefusal(error);
  if (why === null) return error;
  return Object.assign(
    new Error(
      `Nothing was drafted. The charges under rate plan “${planId}” cannot be drafted: ${why.replace(/\.$/u, '')}.`,
      { cause: error },
    ),
    { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
  );
}

export interface StoredCoverage {
  readonly livePlans: readonly string[];
  readonly sets: readonly {
    readonly chargeSetId: string;
    readonly cycleEnd: string | null;
  }[];
  readonly lines: readonly {
    readonly lineId: string;
    readonly chargeSetId: string;
    readonly documentId: string;
    readonly lineRevision: number;
    readonly componentId: string;
    readonly occurrence: string;
    readonly periodStart: string;
    readonly periodEnd: string;
    readonly cents: string;
    readonly fence: BillingSourceFence;
    readonly issued: boolean;
    readonly released: boolean;
  }[];
}

type Pins = NonNullable<BillingQuoteEvidence['termPins']>;
/** A binding's coverage row, as its lock returns it. */
export interface CoverageRow {
  readonly revision: string;
  readonly pins_customer: string | null;
  readonly term_pins: Pins;
}
type DraftLines = NonNullable<
  NonNullable<
    NonNullable<ReturnType<typeof billingPlansIn>[number]['bindings']>['drafts']
  >['lines']
>;
type BilledEntity = StorageTargetPayloadV1['entities'][number];

/**
 * BILLING-SUPPLY-SEAM: each component's line role and tax code as the plan
 * declares them. A literal is the plan's own; a `{fieldId}` code is the
 * billed record's STORED value, read with the source fence's predicate
 * (tenant, environment, record, its stored company, the reviewed revision,
 * not archived) without the lock: the source FOR SHARE after the draft
 * header proves it unchanged (design read amendment 4). No row refuses
 * billing.sourceChanged; a blank value is `null` (refused where supplied).
 */
async function draftLineClassifications(
  client: PoolClient,
  declared: DraftLines,
  entity: BilledEntity,
  at: readonly [string, string, string, string, number],
): Promise<
  (componentId: string) => {
    readonly roleId?: string | undefined;
    readonly taxCode?: string | null | undefined;
  }
> {
  const fields = [
    ...new Set(
      declared.flatMap((entry) =>
        entry.taxCode && 'fieldId' in entry.taxCode
          ? [entry.taxCode.fieldId]
          : [],
      ),
    ),
  ];
  const stored = new Map<string, string | null>();
  if (fields.length) {
    const columns = fields.map((fieldId) => {
      const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
      if (!column) throw unbound();
      return `${identifier(column.physicalName)}::text`;
    });
    const row = await withModuleRuntimeRole(client, () =>
      client.query<{ values: (string | null)[] }>(
        `SELECT ARRAY[${columns.join(',')}] AS values FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
            AND ${identifier(entity.legalEntity!.column)}=$4 AND revision=$5 AND archived_at IS NULL`,
        [...at],
      ),
    );
    const values = row.rows[0]?.values;
    if (row.rowCount !== 1 || !values) refused('billing.sourceChanged');
    fields.forEach((fieldId, k) => {
      const value = values[k] ?? null;
      stored.set(fieldId, value === '' ? null : value);
    });
  }
  return (componentId) => {
    const entry = declared.find((e) => e.componentId === componentId);
    const code = entry?.taxCode;
    return {
      roleId: entry?.roleId,
      taxCode:
        code === undefined
          ? undefined
          : 'code' in code
            ? code.code
            : (stored.get(code.fieldId) ?? null),
    };
  };
}
const iso = (value: string | null) =>
  value === null ? null : new Date(value).toISOString();

type ChargeView = Parameters<SemanticQueryGateway['invoke']>[0];
function billedEntity(storage: StorageTargetPayloadV1, entityId: string) {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity?.legalEntity) throw unbound();
  return entity;
}

type ChargePlan = ReturnType<typeof billingPlansIn>[number];
type ChargeBindings = NonNullable<ChargePlan['bindings']>;
/** The plans one Generate drafts together. Named, so the package's
 * declarations never infer a type through another package's own path. */
export interface ChargeGroup {
  readonly group: readonly {
    readonly plan: ChargePlan;
    readonly b: ChargeBindings;
    readonly drafts: NonNullable<ChargeBindings['drafts']>;
  }[];
  readonly documentEntityId: string;
  readonly currency: ChargePlan['currency'];
  readonly entity: BilledEntity;
  readonly scopeColumn: string;
}

/**
 * The plans the operation drafts, in the one fixed order they are locked
 * and drafted in (plan ID ascending, by code unit). The compiler holds them
 * to one record type, customer, currency and document type; the operation
 * reads back the quote of one of them.
 */
export function chargeGroup(
  plans: readonly ReturnType<typeof billingPlansIn>[number][],
  storage: StorageTargetPayloadV1,
  op: string,
  read: string,
  entityId: string,
): ChargeGroup {
  const group = plans
    .flatMap((plan) =>
      plan.bindings?.drafts?.generateOperationId === op
        ? [{ plan, b: plan.bindings, drafts: plan.bindings.drafts }]
        : [],
    )
    .sort((x, y) =>
      x.plan.id < y.plan.id ? -1 : x.plan.id > y.plan.id ? 1 : 0,
    );
  const first = group[0];
  if (
    !first ||
    !group.some(({ b }) => b.quoteQueryId === read) ||
    group.some(
      ({ plan, b, drafts }, k) =>
        b.evidenceQueryId !== first.b.evidenceQueryId ||
        drafts.documentEntityId !== first.drafts.documentEntityId ||
        plan.currency !== first.plan.currency ||
        (k > 0 && plan.id === group[k - 1]!.plan.id),
    )
  )
    throw unbound();
  const entity = billedEntity(storage, entityId);
  return {
    group,
    documentEntityId: first.drafts.documentEntityId,
    currency: first.plan.currency,
    entity,
    scopeColumn: identifier(entity.legalEntity!.column),
  };
}

/** The declared receivable document type, resolved through its compiled
 * issue binding (never by name). */
export function receivableIssue(
  view: ChargeView,
  documentEntityId: string,
): OpenItemIssueBinding {
  const issue = parsePinnedOperationCatalog(view.projections.operation.payload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) && binding.item.entityId === documentEntityId,
    );
  const issued = isOpenItemIssue(issue) ? issue : undefined;
  const item = issued?.item;
  if (
    !issued ||
    !item ||
    item.direction !== 'receivable' ||
    item.side !== 'debit' ||
    !item.lines
  )
    throw unbound();
  return issued;
}

/** Each binding's own quote, under the caller's own grants. */
export function quoteBindings(
  view: ChargeView,
  group: ReturnType<typeof chargeGroup>['group'],
  recordId: string,
  company: string,
  known?: RegisteredQueryDefinition,
) {
  return group.map((member) => {
    const definition =
      member.b.quoteQueryId === known?.queryId
        ? known
        : registeredSemanticQueryFromPinnedView(view, member.b.quoteQueryId);
    const companyScope = definition?.legalEntityScope;
    if (
      definition?.queryType !== 'get' ||
      companyScope?.cardinality !== 'exactlyOne'
    )
      throw unbound();
    return {
      ...member,
      definition,
      arguments: {
        recordId,
        [companyScope.operand.parameterId]: company,
      },
    };
  });
}

/** What one record's charge review reads with, whoever asks for it. */
export interface ChargeReviewReads {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly view: ChargeView;
  readonly storage: StorageTargetPayloadV1;
  readonly issued: OpenItemIssueBinding;
  readonly entity: BilledEntity;
  readonly company: string;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly tenantScope: {
    readonly tenantId: string;
    readonly environmentId: string;
  };
  readonly draftedPlans: ReadonlySet<string>;
  /** Runs a read: Generate on its own transaction, the charge so far on the
   * page's read snapshot (never held while the quote is read). */
  readonly onClient: <T>(run: (client: PoolClient) => Promise<T>) => Promise<T>;
  /** Asked before the charges are worked out; a page of many records may
   * refuse here once its time is used up. */
  readonly admit?: () => Promise<void>;
}

/**
 * Whether a record as it stands now may be charged at all: the first sentence
 * of these stops the review of its charges, so Generate, its preview, the
 * charge so far, "Ready to bill" and its press all get the same answer. No
 * rule of today says so; a design whose stages do adds its own here.
 */
const CHARGE_STOPS: readonly ((
  o: ChargeReviewReads,
) => Promise<string | null>)[] = [];
const stoppedCharges = new WeakMap<object, string>();
/** Why a record as it stands now is not charged at all, in the stop's own
 * sentence; null for any other error. */
export const stoppedSentence = (error: unknown): string | null =>
  (typeof error === 'object' && error && stoppedCharges.get(error)) || null;
export const isChargeStopped = (error: unknown): boolean =>
  stoppedSentence(error) !== null;
export async function refuseStoppedCharge(
  o: ChargeReviewReads,
  stops = CHARGE_STOPS,
): Promise<void> {
  for (const stop of stops) {
    const sentence = await stop(o);
    if (sentence === null) continue;
    const error = refusal(`Nothing was drafted. ${sentence}`);
    stoppedCharges.set(error, sentence);
    throw error;
  }
}

/**
 * One binding's charges against its own coverage; writes nothing. Generate
 * drafts exactly what this returns, and RUNNING-CHARGE-2 shows it: there is
 * one review and no second formula.
 */
export async function reviewChargeBinding(
  o: ChargeReviewReads,
  {
    plan,
    b,
    drafts,
    definition,
    arguments: quoteArguments,
  }: ReturnType<typeof quoteBindings>[number],
  held: CoverageRow,
  stored: StoredCoverage,
) {
  const {
    queryGateway,
    view,
    storage,
    issued,
    entity,
    company,
    recordId,
    expectedRevision,
    tenantScope,
    draftedPlans,
  } = o;
  const item = issued.item;
  await refuseStoppedCharge(o);
  // Fix 6: coverage under a plan this Generate does not draft would
  // be billed again by the plan that replaced it.
  const unknown = unknownCoveragePlans(stored.livePlans, draftedPlans);
  if (unknown.length) throw coverageUnknown(unknown);
  // RATE-START-1 B3: before any price is looked up, so the refusal is this one
  // and not a price that is missing under the earlier form.
  const otherForm = otherFormLines(stored.lines, plan);
  if (otherForm.some((line) => line.issued)) throw formUnknown(plan.id);
  const redraft = new Set(otherForm.map((line) => line.lineId));
  const states = await o.onClient((client) =>
    suppliedLineStates(
      client,
      storage,
      issued,
      tenantScope,
      stored.lines.map((line) => line.lineId),
    ),
  );
  // The quote under the caller's grants; then the review, first to
  // read the current fence, then against the coverage it implies.
  // Fix round 2 R3: the start the issued charges were worked out
  // from (the earliest period start of an issued line not released),
  // so either review's refusal names it as the way out (the quote
  // read finds it itself).
  const issuedStarts = stored.lines
    .filter((line) => line.issued && !line.released)
    .map((line) => Date.parse(line.periodStart));
  const issuedFrom = issuedStarts.length
    ? new Date(Math.min(...issuedStarts)).toISOString()
    : undefined;
  // The quote read names the issued start itself (fix round 3).
  const quote = await queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: b.quoteQueryId,
    arguments: quoteArguments,
  });
  const base = quote.records[0];
  if (
    quote.outcome !== 'exact' ||
    quote.records.length !== 1 ||
    base?.recordId !== recordId ||
    base.revision !== expectedRevision
  )
    refused('billing.sourceChanged');
  const reviewRequest = {
    view: view,
    definition,
    arguments: quoteArguments,
    result: quote,
    gateway: queryGateway,
  };
  const fenceOf = (
    x: Awaited<ReturnType<typeof billingServiceReview>>,
  ): BillingSourceFence => {
    if (x.kind !== 'review') throw unbound();
    return {
      recordId: x.source.recordId,
      revision: x.source.revision,
      cursor: x.use?.cursor ?? String(x.source.revision),
      ...(x.source.parent && {
        parent: {
          recordId: x.source.parent.recordId,
          revision: x.source.parent.revision,
        },
      }),
    };
  };
  const first = await billingServiceReview(
    o.pool,
    reviewRequest,
    undefined,
    issuedFrom,
  );
  const current = fenceOf(first);
  if (first.kind !== 'review') throw unbound();
  // BILLING-SUPPLY-SEAM: what each component's line carries now, from
  // the plan by stable ID or from the billed record's STORED field at
  // the reviewed revision (never the request or the quote result).
  const classify = await o.onClient((client) =>
    draftLineClassifications(client, drafts.lines ?? [], entity, [
      tenantScope.tenantId,
      tenantScope.environmentId,
      recordId,
      company,
      current.revision,
    ]),
  );
  const roleDeclared = item.posting?.counterRole.lineRoleFieldId !== undefined;
  const kept: BillingCoverage = {
    revision: Number(held.revision),
    termPins: held.term_pins,
    pinsCustomerId: held.pins_customer,
    chargeSets: stored.sets.map((set) => ({
      chargeSetId: set.chargeSetId,
      cycleEnd: iso(set.cycleEnd),
    })),
    lines: stored.lines.map((line) => {
      const now = states.get(line.lineId);
      return {
        lineId: line.lineId,
        documentId: line.documentId,
        chargeSetId: line.chargeSetId,
        componentId: line.componentId,
        occurrence: line.occurrence,
        periodStart: iso(line.periodStart)!,
        periodEnd: iso(line.periodEnd)!,
        cents: line.cents,
        issued: line.issued,
        released: line.released,
        // A draft line edited or archived by hand, or on a draft that
        // was archived or left draft: no longer what was supplied. Its
        // stored role or tax code differing from what the current plan
        // supplies is stale too (design read amendment 2a): the next
        // Generate re-drafts it, so one draft never carries a
        // component under two roles. So is one of the rule's earlier form.
        edited:
          !line.issued &&
          (redraft.has(line.lineId) ||
            !now ||
            now.archived ||
            now.documentArchived ||
            !now.documentDraft ||
            now.revision !== line.lineRevision ||
            (roleDeclared &&
              now.roleId !== (classify(line.componentId).roleId ?? null)) ||
            (issued.tax !== undefined &&
              now.taxCode !== (classify(line.componentId).taxCode ?? null))),
        fence: line.fence,
      };
    }),
  };
  const coverage: BillingCoverage = {
    ...kept,
    termPins: usablePins(kept, current, first.evidence.tables),
  };
  // Before any "nothing due": BATCH-251L B1.
  if (unaccountedLines(liveCoverage(coverage, current).live, plan).length)
    throw versionUnknown(plan.id);
  const customerId = first.evidence.customerId;
  const storedIds = new Set(stored.lines.map((line) => line.lineId));
  /** The charge set of the next Generate, against the coverage it finds.
   * `together`: the periods before it are drafted with it, on one invoice. */
  const against = async (coverage: BillingCoverage, together = false) => {
    const prior = coverageEvidence(
      coverage,
      current,
      first.evidence.anchor,
      customerId,
    );
    const reviewed = await billingServiceReview(
      o.pool,
      reviewRequest,
      prior,
      issuedFrom,
    );
    if (
      reviewed.kind !== 'review' ||
      !sameFence(fenceOf(reviewed), current) ||
      reviewed.evidence.customerId !== customerId
    )
      refused('billing.sourceChanged');
    const outcome = reviewed.review;
    if (outcome.status === 'pendingReadings')
      refused('billing.pendingReadings');
    const due = outcome.status === 'due' ? outcome : undefined;
    // Too much is billed so far: it is said, and nothing more is billed here.
    const overBilled = 'overBilled' in outcome ? outcome.overBilled : undefined;
    // A re-reviewed cycle is already checkpointed (fix 1).
    const closed =
      !overBilled &&
      !!due?.cycle &&
      Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
    const set = chargeSetOf(
      due?.quote.lines ?? [],
      closed,
      coverage,
      current,
      overBilled !== undefined,
    );
    if (set.status === 'refused') refused('billing.negativeDifference');
    return {
      plan,
      coverage,
      storedLines: stored.lines,
      states,
      current,
      classify,
      customerId,
      reviewed,
      due,
      closed,
      set,
      reasons: due
        ? chargeReasons(
            plan,
            due.quote,
            together
              ? []
              : liveCoverage(coverage, current).live.filter(
                  (line) => !storedIds.has(line.lineId),
                ),
          )
        : new Map<string, string>(),
      reviewStatus: outcome.status,
      next: 'next' in outcome ? outcome.next : undefined,
      overBilled: overBilled && overBilledWords(overBilled),
    };
  };
  await o.admit?.();
  return { ...(await against(coverage)), against };
}
/**
 * RATE-CARD-1: which rates each time charge used and why, by component and
 * occurrence, from the reviewed quote itself; empty for a rule of one price.
 * `planned` are lines of bills only worked out so far (the charge so far).
 */
function chargeReasons(
  plan: ChargePlan,
  quote: {
    readonly lines: readonly {
      readonly componentId: string;
      readonly occurrence: string;
      readonly allocatedCents: string;
      readonly differenceCents: string;
    }[];
    readonly timeWindows?: readonly (RatedTime & {
      readonly componentId: string;
      readonly occurrence: string;
    })[];
  },
  planned: readonly BillingCoverageLine[],
): ReadonlyMap<string, string> {
  const reasons = new Map<string, string>();
  if ((planPriceUnits(plan)?.length ?? 0) < 2) return reasons;
  const windows = quote.timeWindows ?? [];
  for (const line of quote.lines) {
    const words = timeChargeWords(
      plan,
      windows.filter(
        (w) =>
          w.componentId === line.componentId &&
          w.occurrence === line.occurrence,
      ),
      {
        before: line.allocatedCents,
        now: line.differenceCents,
        planned: String(
          planned
            .filter(
              (p) =>
                p.componentId === line.componentId &&
                p.occurrence === line.occurrence,
            )
            .reduce((total, p) => total + BigInt(p.cents), 0n),
        ),
      },
    );
    if (words) reasons.set(reasonKey(line), words);
  }
  return reasons;
}
const earlier = (a: string, b: string) =>
  Date.parse(a) < Date.parse(b) ? a : b;
const reasonKey = (line: {
  readonly componentId: string;
  readonly occurrence: string;
}) => JSON.stringify([line.componentId, line.occurrence]);

/** The fence a drafted line keeps: time of a continuous window also keeps the
 * opening of the prices it was charged at. */
function lineFence(
  {
    plan,
    due,
    current: read,
  }: Pick<ReviewedBinding, 'plan' | 'due' | 'current'>,
  componentId: string,
): BillingSourceFence {
  const pricedAt =
    plan.components.find((c) => c.id === componentId)?.kind === 'time'
      ? due?.quote.pricedAt
      : undefined;
  const current: BillingSourceFence =
    pricedAt && hasBillingPriceReached(plan)
      ? { ...read, reached: true }
      : read;
  return pricedAt ? { ...current, pricedAt } : current;
}

type ReviewedBinding = Omit<
  Awaited<ReturnType<typeof reviewChargeBinding>>,
  'against'
>;

/** Every pin a review used, beside those kept for the same customer. */
function mergedPins({
  coverage,
  customerId,
  due,
}: Pick<ReviewedBinding, 'coverage' | 'customerId' | 'due'>): Pins {
  const sameCustomer =
    coverage.pinsCustomerId === null || coverage.pinsCustomerId === customerId;
  const pins = new Map<string, Pins[number]>();
  for (const pin of [
    ...(sameCustomer ? coverage.termPins : []),
    ...(due?.quote.terms ?? []),
  ])
    if (!pins.has(pin.opening)) pins.set(pin.opening, pin);
  return [...pins.values()].sort((a, c) =>
    a.opening < c.opening ? -1 : a.opening > c.opening ? 1 : 0,
  );
}

/**
 * RUNNING-CHARGE-2: the coverage a Generate that drafted `review` would leave
 * behind, as the next one would find it: its lines live, its stale lines
 * released, its closed cycle checkpointed and its pins kept. Null when that
 * Generate would write nothing, so nothing more is due. Never stored.
 */
export function coverageAfter(review: ReviewedBinding): BillingCoverage | null {
  const { coverage, set, closed, due, customerId } = review;
  if (set.status !== 'draft') return null;
  const chargeSetId = `next:${String(coverage.chargeSets.length)}`;
  const withdrawn = new Set(set.withdraw);
  return {
    revision: coverage.revision + 1,
    termPins: mergedPins(review),
    pinsCustomerId: customerId,
    chargeSets: [
      ...coverage.chargeSets,
      { chargeSetId, cycleEnd: closed ? due!.cycle!.end : null },
    ],
    lines: [
      ...coverage.lines.map((line) =>
        withdrawn.has(line.lineId) ? { ...line, released: true } : line,
      ),
      ...set.lines.map((line, k) => ({
        lineId: `${chargeSetId}:${String(k)}`,
        documentId: chargeSetId,
        chargeSetId,
        componentId: line.componentId,
        occurrence: line.occurrence,
        periodStart: line.periodStart,
        periodEnd: line.periodEnd,
        cents: line.cents,
        issued: false,
        released: false,
        fence: lineFence(review, line.componentId),
      })),
    ],
  };
}

/**
 * One Generate drafts one closed period, so a record two periods behind takes
 * two. This follows them all: each next review runs against the coverage the
 * one before would leave, until one would write nothing. A plan billed from
 * one period's meter readings stops at that period: the next one's readings
 * do not exist yet. `onePeriod` admits each next review.
 */
export async function untilNothingIsDue(
  review: Awaited<ReturnType<typeof reviewChargeBinding>>,
  onePeriod: () => Promise<void>,
  together = false,
): Promise<{
  readonly periods: readonly DraftedPeriod[];
  readonly next: ReviewedBinding['next'];
}> {
  const periods: DraftedPeriod[] = [];
  let next: ReviewedBinding = review;
  for (;;) {
    const coverage = coverageAfter(next);
    if (next.set.status === 'draft') periods.push({ ...next, set: next.set });
    if (
      !coverage ||
      review.plan.bindings?.arrearsSource?.kind === 'periodMeter'
    )
      return { periods, next: next.next };
    await onePeriod();
    next = await review.against(coverage, together);
  }
}
export type DraftedPeriod = Omit<ReviewedBinding, 'set'> & {
  readonly set: Extract<ReviewedBinding['set'], { readonly status: 'draft' }>;
};

/**
 * BILL-AT-CAP-1: Generate pressed for a record picked on a list. Then one
 * transaction drafts everything due, not one period; and it refuses a held
 * record (unless it is billed again on purpose), a draft a person changed,
 * and an amount other than the one the person saw. All of it is asked under
 * the record's own coverage lock, so no other press comes between.
 */
export interface ListPress {
  readonly again: boolean;
  /** As the list showed it, "1000.00". */
  readonly amount: string;
}
const listPress = new AsyncLocalStorage<ListPress>();
/** The most unbilled periods one press for a record drafts together. */
export const MOST_PERIODS = 60;

/** Runs one record's Generate as a press on a list; a refusal comes back in
 * words, so the other records go on. */
export async function pressedOnList<T>(
  press: ListPress,
  generate: () => Promise<T>,
): Promise<{ readonly done: T } | { readonly refused: string }> {
  try {
    return { done: await listPress.run(press, generate) };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    const message = error instanceof Error ? error.message : '';
    const why = Object.hasOwn(REASONS, message)
      ? bindingRefusal(error)
      : code === 'SEMANTIC_OPERATION_INPUT_INVALID' && / /u.test(message)
        ? message
            .replace(/^billing\.[A-Za-z]+: /u, '')
            .replace(/^Nothing was drafted\. /u, '')
        : null;
    return {
      refused:
        why === null
          ? 'This could not be finished. Open the record and look at its invoices before you try again.'
          : `${why.charAt(0).toUpperCase()}${why.slice(1).replace(/\.$/u, '')}.`,
    };
  }
}

function generateExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const plans = billingPlansIn(
    ctx.projection(PROJECTION_FAMILY_IDS.surfaceManifest).payload,
  );
  const storage = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const entityOf = (entityId: string) => billedEntity(storage, entityId);
  const bind = (op: string, read: string, entityId: string) =>
    chargeGroup(plans, storage, op, read, entityId);
  const replays = new WeakSet<object>();
  /** RENTAL-FORMS-1: requests that stop once their charges are worked out. */
  const previews = new WeakSet<object>();
  const executor: RegisteredCapabilityOperationExecutor = {
    capabilityId: BILLING_GENERATE_CAPABILITY,
    /**
     * What this Generate would draft now: the same request, run up to the
     * line before its first business write and rolled back whole (its
     * coverage rows and request key included), so the amounts a person reads
     * are the engine's own, worked out against what is already charged.
     */
    async previewTaskStep(request) {
      const { view, context, definition, readBackDefinition } = request;
      // PRICE-FORMS-2: asked after the preview, which waits for the coverage
      // lock an earlier try may still hold, so that try is over by then.
      const committed = async () =>
        request.retryOf !== undefined &&
        (await withTrustedRequestTransaction(
          ctx.pool,
          context,
          async (client) =>
            (
              await client.query(
                `SELECT FROM platform.semantic_operation_receipts r
                  WHERE (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key,r.principal_id)=($1,$2,$3,$4,$5)`,
                [
                  context.tenantId,
                  context.environmentId,
                  definition.operationId,
                  request.retryOf,
                  context.principalId,
                ],
              )
            ).rowCount !== 0,
        ));
      const run = {
        view,
        context,
        definition,
        readBackDefinition,
        idempotencyKey: randomUUID(),
        input: {
          recordId: request.recordId,
          expectedRevision: request.expectedRevision,
        },
        inputDigest: chargeDigest([request.recordId, request.expectedRevision]),
        mayPrepareInCompany: async () => true,
      };
      const authorization = await executor.prepareAuthorization(run);
      if (authorization.legalEntityReadScopeIds[0] !== request.company)
        throw unbound();
      const previewed = {
        ...run,
        authorization,
        channel: 'UI' as const,
        policyVersion: '',
        policyEvaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
      };
      previews.add(previewed);
      try {
        await executor.execute(previewed);
      } catch (error) {
        if (await committed()) return null;
        if (error instanceof ChargesPreviewed)
          return { kind: 'preview', ...error.shown };
        const planId = bind(
          definition.operationId,
          readBackDefinition.queryId,
          readBackDefinition.sourceEntityId,
        ).group[0]!.plan.id;
        // One of several bindings is named already; a single one is named
        // here, so the person reads a sentence and never a code.
        const worded = Object.hasOwn(REASONS, (error as Error).message)
          ? bindingRefused(error, planId)
          : error;
        if (
          worded instanceof Error &&
          (worded as { code?: unknown }).code ===
            'SEMANTIC_OPERATION_INPUT_INVALID'
        )
          return { kind: 'refused', message: worded.message };
        throw error;
      }
      throw unbound();
    },
    async prepareAuthorization(r) {
      const i = r.input,
        q = r.readBackDefinition;
      if (
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        !Number.isSafeInteger(i.expectedRevision) ||
        Object.keys(i).length !== 2 ||
        q.queryType !== 'get' ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        throw unbound();
      const { entity, scopeColumn } = bind(
        r.definition.operationId,
        q.queryId,
        q.sourceEntityId,
      );
      // The company is the billed record's STORED company, never an input.
      const scope = await withTrustedRequestTransaction(
        ctx.pool,
        r.context,
        async (client) => {
          const receipt = await client.query<{ company: string }>(
            `
          SELECT i.metadata->'companyId'->>'value' AS company FROM platform.semantic_operation_receipts r
          JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
          WHERE (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key,r.principal_id,r.input_digest)=($1,$2,$3,$4,$5,$6)`,
            [
              r.context.tenantId,
              r.context.environmentId,
              r.definition.operationId,
              r.idempotencyKey,
              r.context.principalId,
              r.inputDigest,
            ],
          );
          if (receipt.rows[0])
            return { company: receipt.rows[0].company, replay: true };
          const result = await withModuleRuntimeRole(client, () =>
            client.query<{ company: string }>(
              `SELECT ${scopeColumn} AS company FROM ${fulfillmentTable(entity)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
              [r.context.tenantId, r.context.environmentId, i.recordId],
            ),
          );
          return { company: result.rows[0]?.company, replay: false };
        },
      );
      if (!scope.company) throw unbound();
      const authorization = {
        decisionInput: { legalEntityId: scope.company },
        legalEntityReadScopeIds: [scope.company],
        readBackArguments: {
          recordId: i.recordId,
          [q.legalEntityScope.operand.parameterId]: scope.company,
        },
      };
      if (scope.replay) replays.add(authorization);
      return authorization;
    },
    async execute(r) {
      const { group, documentEntityId, currency, entity } = bind(
        r.definition.operationId,
        r.readBackDefinition.queryId,
        r.readBackDefinition.sourceEntityId,
      );
      const company = r.authorization.legalEntityReadScopeIds[0],
        i = r.input;
      if (
        !company ||
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        typeof i.expectedRevision !== 'number'
      )
        throw unbound();
      const recordId = i.recordId,
        expectedRevision = i.expectedRevision;
      const issued = receivableIssue(r.view, documentEntityId);
      // Fix round 2 (B1) and its review's N4: known coverage is at most that
      // of a plan THIS Generate drafts. Never one merely declared (a binding
      // rolled back leaves its plan declared and its charges issued), nor one
      // bound for quotes only. Drafting the plan ID is not enough by itself:
      // a review that finds nothing due compares no old charge, so each
      // binding also refuses live lines its version cannot account for
      // (`unaccountedLines` in `reviewChargeBinding`, BATCH-251L B1).
      const draftedPlans = new Set(group.map((g) => g.plan.id));
      const quoteRequest = {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: r.readBackDefinition.queryId,
        arguments: r.authorization.readBackArguments,
      } as const;
      const bindings = quoteBindings(
        r.view,
        group,
        recordId,
        company,
        r.readBackDefinition,
      );
      const tenantScope = {
        tenantId: r.context.tenantId,
        environmentId: r.context.environmentId,
      };
      const mutation = new PostgresTrustService(
        ctx.pool,
      ).executeIdempotentAcceptedMutation(
        r.context,
        await ctx.actorIssuer.issue(r.context),
        {
          actionId: r.definition.operationId,
          idempotencyKey: r.idempotencyKey,
          inputDigest: r.inputDigest,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          pointerId: r.view.pointer.pointerId,
          fence: r.view.pointer.fence,
        },
        async (client) => {
          const scope = [r.context.tenantId, r.context.environmentId];
          // WRITE-FENCE-1: the trust service holds this generation already;
          // re-taken through the one fence (pilot-safe), never a raw lock.
          if (
            !(await holdBusinessWriteFence(client, {
              ...r.view.pointer,
              releaseId: r.view.release.releaseId,
            }))
          )
            throw unbound();
          const coverageKey = (planId: string) => [
            company,
            entity.entityId,
            recordId,
            planId,
          ];
          const lockCoverage = async () => {
            const rows: CoverageRow[] = [];
            for (const { plan } of bindings) {
              const row = await client.query<CoverageRow>(
                'SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)',
                coverageKey(plan.id),
              );
              if (!row.rows[0]) throw unbound();
              rows.push(row.rows[0]);
            }
            return rows;
          };
          const readCoverage = async () => {
            const states: StoredCoverage[] = [];
            for (const { plan } of bindings)
              states.push(
                (
                  await client.query<{ state: StoredCoverage }>(
                    'SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state',
                    coverageKey(plan.id),
                  )
                ).rows[0]!.state,
              );
            return states;
          };
          // Q1: the coverage row exists before it is locked. Every binding's
          // row is locked before anything is read, in the group's one order:
          // two presses queue here and never wait on each other in a circle.
          const held = await lockCoverage();
          const stored = await readCoverage();
          // One binding keeps its own refusal; of several, it is named.
          const named = (error: unknown, planId: string) =>
            bindings.length > 1 ? bindingRefused(error, planId) : error;
          const reads: ChargeReviewReads = {
            pool: ctx.pool,
            queryGateway: ctx.queryGateway,
            view: r.view,
            storage,
            issued,
            entity,
            company,
            recordId,
            expectedRevision,
            tenantScope,
            draftedPlans,
            onClient: (run) => run(client),
          };
          const charges: Awaited<ReturnType<typeof reviewChargeBinding>>[] = [];
          for (const [k, binding] of bindings.entries())
            try {
              // The quote is read on its own connection while this one holds
              // the signed-in person's session.
              charges.push(
                await withinHeldStaffSession(r.context, () =>
                  reviewChargeBinding(reads, binding, held[k]!, stored[k]!),
                ),
              );
            } catch (error) {
              throw named(error, binding.plan.id);
            }
          const { customerId, current } = charges[0]!;
          if (
            charges.some(
              (c) =>
                c.customerId !== customerId ||
                c.current.revision !== current.revision,
            )
          )
            refused('billing.sourceChanged');
          if (previews.has(r)) throw new ChargesPreviewed(charges);
          const press = listPress.getStore();
          const drafting: DraftedPeriod[] = [];
          if (press) {
            const fact = (
              await billingPageFacts(
                client,
                storage,
                issued,
                tenantScope,
                {
                  company,
                  entityId: entity.entityId,
                  records: [recordId],
                  zone: charges[0]!.plan.bindings!.agreedInterval!.zone,
                },
                true,
              )
            ).get(recordId);
            if (!fact) throw unbound();
            if (fact.hold && !press.again) refused(fact.hold);
            if (fact.touched) refused(fact.touched);
            let left = MOST_PERIODS;
            for (const charge of charges)
              drafting.push(
                ...(
                  await withinHeldStaffSession(r.context, () =>
                    untilNothingIsDue(
                      charge,
                      () =>
                        left-- > 0
                          ? Promise.resolve()
                          : refused(
                              `More than ${String(MOST_PERIODS)} billing periods are not billed yet. Generate its charges on the record first.`,
                            ),
                      true,
                    ),
                  )
                ).periods,
              );
            const amount = centsText(
              drafting.reduce(
                (sum, { set }) =>
                  set.lines.reduce((s, line) => s + BigInt(line.cents), sum),
                0n,
              ),
            );
            if (amount !== press.amount)
              refused(
                `The amount is ${currency} ${amount} now, not ${currency} ${press.amount}. Look at it again.`,
              );
          } else
            for (const c of charges)
              if (c.set.status === 'draft') drafting.push({ ...c, set: c.set });
          const status = drafting.length ? 'draft' : 'nothingDue';
          let documentId: string | null = null;
          let afterReceipt;
          if (drafting.length) {
            // Fix 4: only a live draft of the same counterparty, currency and
            // company takes the new lines (a draft whose lines are being
            // withdrawn included: the refresh re-drafts onto it). Every
            // binding's drafts are offered, so all their charges share one.
            const candidates = new Map<
              string,
              {
                documentId: string;
                counterpartyId: string;
                currency: string;
                companyId: string;
              }
            >();
            for (const { coverage, states } of charges)
              for (const line of coverage.lines) {
                const now = states.get(line.lineId);
                if (
                  line.issued ||
                  line.released ||
                  !now ||
                  !now.documentDraft ||
                  now.documentArchived ||
                  candidates.has(line.documentId)
                )
                  continue;
                candidates.set(line.documentId, {
                  documentId: line.documentId,
                  counterpartyId: now.counterpartyId,
                  currency: now.currency,
                  companyId: now.company,
                });
              }
            const supplies = drafting.map((c) => ({
              ...c,
              lines: c.set.lines.map((line) => ({
                ...line,
                lineId: randomUUID(),
              })),
              sources: [
                {
                  entityId: entity.entityId,
                  recordId,
                  revision: c.current.revision,
                },
                ...(c.reviewed.source.parent
                  ? [
                      {
                        entityId: c.reviewed.source.parent.entityId,
                        recordId: c.reviewed.source.parent.recordId,
                        revision: c.reviewed.source.parent.revision,
                      },
                    ]
                  : []),
              ],
            }));
            // One supply writes the same fields on every line; a charge whose
            // rule names none leaves them blank.
            const wordsFields = [
              ...new Set(
                drafting.flatMap(
                  ({ plan }) => plan.bindings?.drafts?.wordsFieldId ?? [],
                ),
              ),
            ];
            const supplied = supplies.flatMap(
              ({ plan, classify, lines, reasons }) =>
                lines.map((line) => {
                  const { roleId, taxCode } = classify(line.componentId);
                  // A blank stored code is refused by name, nothing drafted.
                  if (taxCode === null)
                    throw named(refusal('billing.lineTaxCodeMissing'), plan.id);
                  return {
                    lineId: line.lineId,
                    cents: line.cents,
                    ...(roleId !== undefined && { roleId }),
                    ...(taxCode !== undefined && { taxCode }),
                    ...(wordsFields.length && {
                      cells: wordsFields.map((fieldId) => ({
                        fieldId,
                        value:
                          plan.bindings?.drafts?.wordsFieldId === fieldId
                            ? (reasons.get(reasonKey(line)) ?? null)
                            : null,
                      })),
                    }),
                  };
                }),
            );
            const withdraw = supplies.flatMap(({ set }) => set.withdraw);
            const written = await writeSuppliedDraft(client, {
              storage,
              issue: issued,
              ...tenantScope,
              company,
              counterpartyId: customerId,
              currency,
              documentId: reusableDraft([...candidates.values()], {
                counterpartyId: customerId,
                currency,
                companyId: company,
              }),
              lines: supplied,
              withdraw,
            });
            documentId = written.documentId;
            // The sources, after the draft header (the document core's lock
            // order: header, sources, then service-use cursors).
            for (const source of supplies.flatMap(({ sources }) => sources)) {
              const owner = entityOf(source.entityId);
              const row = await withModuleRuntimeRole(client, () =>
                client.query(
                  `SELECT 1 FROM ${fulfillmentTable(owner)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${identifier(owner.legalEntity!.column)}=$4 AND revision=$5 AND archived_at IS NULL FOR SHARE`,
                  [...scope, source.recordId, company, source.revision],
                ),
              );
              if (row.rowCount !== 1) refused('billing.sourceChanged');
            }
            for (const { reviewed } of supplies) {
              const use = reviewed.use;
              if (use) {
                const fence = serviceUseFence(use.binding);
                if (!fence) throw unbound();
                try {
                  await fence(
                    client,
                    r.view.release.releaseId,
                    r.view.pointer.fence,
                    [
                      {
                        queryId: use.queryId,
                        entityId: use.entityId,
                        recordId: use.recordId,
                        cursor: use.cursor,
                      },
                    ],
                  );
                } catch {
                  refused('billing.sourceChanged');
                }
              }
            }
            const bodies = supplies.map(
              ({
                plan,
                coverage,
                current,
                due,
                closed,
                set,
                lines,
                reviewStatus,
              }) => {
                return {
                  chargeSetId: randomUUID(),
                  legalEntityId: company,
                  serviceEntity: entity.entityId,
                  serviceRecord: recordId,
                  planId: plan.id,
                  planVersion: plan.version,
                  planDigest: billingPlanDigest(plan),
                  quoteDigest: due
                    ? due.quoteDigest
                    : chargeDigest({ status: reviewStatus }),
                  cycleEnd: closed ? due!.cycle!.end : null,
                  // A binding that drafted no line names no document.
                  documentId: lines.length ? documentId : null,
                  supplements: set.supplements,
                  expectedRevision: coverage.revision,
                  pinsCustomer: customerId,
                  termPins: mergedPins({ coverage, customerId, due }),
                  lines: lines.map((line) => ({
                    lineId: line.lineId,
                    componentId: line.componentId,
                    occurrence: line.occurrence,
                    periodStart: line.periodStart,
                    periodEnd: line.periodEnd,
                    cents: line.cents,
                    currency: line.currency,
                    taxClassification: line.taxClassification,
                    fence: lineFence({ plan, due, current }, line.componentId),
                  })),
                };
              },
            );
            afterReceipt = async (
              transaction: Parameters<typeof recordSuppliedLines>[0],
            ) => {
              await recordSuppliedLines(transaction, {
                supplier: BILLING_GENERATE_CAPABILITY,
                operationId: r.definition.operationId,
                requestKey: r.idempotencyKey,
                rows: supplies.flatMap(({ plan, lines, sources, reviewed }) =>
                  lines.map((line) => ({
                    legalEntityId: company,
                    itemId: documentId!,
                    lineId: line.lineId,
                    lineRevision: 1,
                    // BILL-AT-CAP-1: a period billed once its price is
                    // reached is earned already: its whole amount is what the
                    // time until the review costs by itself.
                    earnedPeriodEnd:
                      reviewed.evidence.owed === undefined
                        ? line.periodEnd
                        : earlier(line.periodEnd, reviewed.evidence.asOf),
                    counterpartyId: customerId,
                    currency,
                    // The idempotence key: one live draft line per charge.
                    supplyKey: JSON.stringify([
                      entity.entityId,
                      recordId,
                      plan.id,
                      line.componentId,
                      line.occurrence,
                      line.periodEnd,
                    ]),
                    sources,
                    useFences: reviewed.use ? [reviewed.use] : [],
                  })),
                ),
                withdrawn: withdraw,
              });
              for (const body of bodies)
                await transaction.query(
                  'SELECT platform.billing_record_charge_set($1,$2,$3::jsonb)',
                  [
                    r.definition.operationId,
                    r.idempotencyKey,
                    JSON.stringify(body),
                  ],
                );
            };
          }
          const metadata = {
            companyId: { classification: 'INTERNAL' as const, value: company },
            chargeStatus: {
              classification: 'INTERNAL' as const,
              value: status,
            },
            ...(documentId && {
              documentId: {
                classification: 'INTERNAL' as const,
                value: documentId,
              },
            }),
          };
          return {
            mutationResult: { recordId, status, documentId },
            ...(afterReceipt && { afterReceipt }),
            command: {
              actionId: r.definition.operationId,
              causationId: null,
              channel: r.channel,
              correlationId: randomUUID(),
              invocationId: randomUUID(),
              metadata,
              releaseContentHash: r.view.release.contentHash,
              releaseId: r.view.release.releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: r.policyEvaluatorVersion,
                policyVersion: r.policyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
              },
              change: {
                changeDocumentId: randomUUID(),
                recordId,
                recordType: entity.entityId,
                revision: current.revision,
                changes: [
                  {
                    classification: 'INTERNAL' as const,
                    fieldId: auditFieldId('billing_charge_status'),
                    oldState: { state: 'ABSENT' as const },
                    newState: { state: 'VALUE' as const, value: status },
                  },
                ],
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.billing-charge-event/v1',
                eventType: 'northstar.billing:event.charges_generated',
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey:
                  r.definition.operationId +
                  ':' +
                  r.context.principalId +
                  ':' +
                  r.idempotencyKey,
              },
            },
          };
        },
      );
      const trust = await mutation.catch((error: unknown) => {
        if (error instanceof BillingReviewRefusal)
          refused(error.sentence ? error.message : error.code);
        throw error;
      });
      let readBack = null;
      try {
        const current = await ctx.queryGateway.invoke(r.view, quoteRequest);
        if (current.outcome === 'exact')
          readBack =
            current.records.find((row) => row.recordId === recordId) ?? null;
      } catch (error) {
        if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
      }
      return {
        kind: 'semanticOperationResult',
        schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
        operationId: r.definition.operationId,
        outcome: 'succeeded',
        readBack,
        trust: {
          changeDocumentId: trust.changeDocumentId,
          domainEventId: trust.domainEventId,
          invocationId: trust.invocationId,
          outboxId: trust.outboxId,
        },
        unsupportedReason: null,
      };
    },
  };
  return executor;
}

/**
 * RENTAL-FORMS-1: ends a preview before anything is written; the transaction
 * it is thrown in rolls back. It carries the charges as a person reads them.
 */
class ChargesPreviewed extends Error {
  readonly shown: Pick<OperationReview, 'summary' | 'columns' | 'rows'>;
  constructor(
    charges: readonly {
      readonly plan: ReturnType<typeof billingPlansIn>[number];
      readonly set:
        | { readonly status: 'nothingDue' }
        | {
            readonly status: 'draft';
            readonly lines: readonly {
              readonly componentId: string;
              readonly occurrence: string;
              readonly periodStart: string;
              readonly periodEnd: string;
              readonly cents: string;
              readonly currency: string;
            }[];
            readonly withdraw: readonly string[];
          };
      readonly reasons: ReadonlyMap<string, string>;
      readonly next: Parameters<typeof nextDueWords>[1] | undefined;
      readonly overBilled: string | undefined;
      readonly storedLines: StoredCoverage['lines'];
      readonly states: Awaited<ReturnType<typeof suppliedLineStates>>;
    }[],
  ) {
    super('charges previewed');
    let total = 0n;
    let taken = 0n;
    let byHand = false;
    const explained = charges.some((c) => c.reasons.size > 0);
    // The draft lines confirming takes off: those it withdraws that are still
    // on a live draft (a line archived by hand is off it already).
    const withdrawn = charges.flatMap(({ plan, set, storedLines, states }) =>
      set.status === 'draft'
        ? storedLines.flatMap((line) => {
            const now = states.get(line.lineId);
            if (
              !set.withdraw.includes(line.lineId) ||
              !now ||
              now.archived ||
              now.documentArchived
            )
              return [];
            taken += BigInt(line.cents);
            byHand ||= now.revision !== line.lineRevision;
            const zone = plan.bindings!.agreedInterval!.zone;
            return [
              [
                plan.id,
                wallTime(line.periodStart, zone),
                wallTime(line.periodEnd, zone),
                `${plan.currency} ${centsText(BigInt(line.cents))}`,
                'Taken off',
                ...(explained ? [''] : []),
              ],
            ];
          })
        : [],
    );
    const rows = charges.flatMap(({ plan, set, reasons }) =>
      set.status === 'draft'
        ? set.lines.map((line) => {
            total += BigInt(line.cents);
            const zone = plan.bindings!.agreedInterval!.zone;
            return [
              plan.id,
              wallTime(line.periodStart, zone),
              wallTime(line.periodEnd, zone),
              `${line.currency} ${centsText(BigInt(line.cents))}`,
              ...(withdrawn.length ? ['Added'] : []),
              ...(explained ? [reasons.get(reasonKey(line)) ?? ''] : []),
            ];
          })
        : [],
    );
    const currency = charges[0]!.plan.currency;
    const off = `${currency} ${centsText(taken)} already on a draft invoice`;
    this.shown = {
      summary:
        (rows.length
          ? `These charges are drafted onto one invoice. Total ${currency} ${centsText(total)}.${withdrawn.length ? ` They replace ${off}.` : ''}`
          : withdrawn.length
            ? `Nothing new to charge. ${off} is taken off it, because it is not due now.`
            : 'Nothing new to charge. Everything due so far is already on an invoice, or nothing is due yet.') +
        (byHand
          ? ' A line taken off was changed by hand; the amount shown is the one first drafted.'
          : '') +
        charges
          .map(
            ({ plan, next, overBilled }) =>
              (overBilled ? ` ${overBilled}` : '') +
              (next ? ` ${nextDueWords(plan, next)}` : ''),
          )
          .join(''),
      columns:
        rows.length || withdrawn.length
          ? [
              'Price rule',
              'From',
              'To',
              'Amount',
              ...(withdrawn.length ? ['On the draft'] : []),
              ...(explained ? ['Rates used and why'] : []),
            ]
          : [],
      rows: [...rows, ...withdrawn],
    };
  }
}
const centsText = (cents: bigint) => {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
/** An instant as the wall clock of the plan's zone reads it. */
const wallTime = (instant: string, zone: string) => {
  const at = Date.parse(instant);
  return new Date(at + zoneOffsetSeconds(zone, at) * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
};

/** R1: registered at product assembly (apps/api), never by import. */
export const BILLING_GENERATE_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: BILLING_GENERATE_CAPABILITY,
    verificationRefusal: {
      code: 'BILLING_DRAFT_TARGET_INVALID',
      reason: 'Billing requires a bound plan with drafts and its exact record',
    },
    create: generateExecutor,
  });
