import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import { BILLING_GENERATE_CAPABILITY } from '../../canonical-model/src/billing.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../canonical-model/src/billing-evidence.js';
import {
  chargeSetOf,
  chargeDigest,
  coverageEvidence,
  reusableDraft,
  sameFence,
  unknownCoveragePlans,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../canonical-model/src/billing-charge-set.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationExecutor,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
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
} from './open-item-capability-executor.js';
import { withTrustedRequestTransaction } from './request-context.js';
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
 */
const unbound = () =>
  Object.assign(
    new Error('Billing requires a bound plan with drafts and its exact record'),
    { code: 'BILLING_DRAFT_TARGET_INVALID' },
  );
/** A named money refusal, as the document core names its own. */
function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

interface StoredCoverage {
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

function generateExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const plans = billingPlansIn(
    ctx.projection(PROJECTION_FAMILY_IDS.surfaceManifest).payload,
  );
  const storage = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const entityOf = (entityId: string) => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity?.legalEntity) throw unbound();
    return entity;
  };
  const bind = (op: string, read: string, entityId: string) => {
    const plan = plans.find(
      (p) => p.bindings?.drafts?.generateOperationId === op,
    );
    if (!plan?.bindings?.drafts || plan.bindings.quoteQueryId !== read)
      throw unbound();
    const entity = entityOf(entityId);
    return {
      plan,
      b: plan.bindings,
      drafts: plan.bindings.drafts,
      entity,
      scopeColumn: identifier(entity.legalEntity!.column),
    };
  };
  /**
   * BILLING-MANY-1: the other bound plans that bill the same record type
   * (the same evidence query) and draft onto the same invoice type.
   */
  const siblingsOf = (plan: (typeof plans)[number]) =>
    plans.filter(
      (p) =>
        p !== plan &&
        p.id !== plan.id &&
        p.bindings?.drafts?.documentEntityId ===
          plan.bindings?.drafts?.documentEntityId &&
        p.bindings?.evidenceQueryId === plan.bindings?.evidenceQueryId,
    );
  const replays = new WeakSet<object>();
  return {
    capabilityId: BILLING_GENERATE_CAPABILITY,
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
      const { plan, b, drafts, entity } = bind(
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
      // The declared receivable document type, resolved through its compiled
      // issue binding (never by name).
      const issue = parsePinnedOperationCatalog(
        r.view.projections.operation.payload,
      )
        .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
        .find(
          (binding) =>
            isOpenItemIssue(binding) &&
            binding.item.entityId === drafts.documentEntityId,
        );
      const issued = isOpenItemIssue(issue) ? issue : undefined;
      const item = issued?.item;
      const definition =
        r.readBackDefinition.queryId === b.quoteQueryId
          ? r.readBackDefinition
          : undefined;
      if (
        !issued ||
        !item ||
        item.direction !== 'receivable' ||
        item.side !== 'debit' ||
        !item.lines ||
        !definition
      )
        throw unbound();
      const activePlans = new Set(plans.map((p) => p.id));
      const quoteRequest = {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: b.quoteQueryId,
        arguments: r.authorization.readBackArguments,
      } as const;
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
          // Q1: the coverage row exists before it is locked.
          const key = [company, entity.entityId, recordId, plan.id];
          const locked = await client.query<{
            revision: string;
            pins_customer: string | null;
            term_pins: Pins;
          }>('SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)', key);
          const held = locked.rows[0];
          if (!held) throw unbound();
          const stored = (
            await client.query<{ state: StoredCoverage }>(
              'SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state',
              key,
            )
          ).rows[0]!.state;
          // Fix 6: coverage under a plan the active release does not declare
          // would be billed again by a replacement plan.
          const unknown = unknownCoveragePlans(stored.livePlans, activePlans);
          if (unknown.length) refused('billing.coverageUnknown');
          const states = await suppliedLineStates(
            client,
            storage,
            issued,
            tenantScope,
            stored.lines.map((line) => line.lineId),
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
          const quote = await ctx.queryGateway.invoke(r.view, quoteRequest);
          const base = quote.records[0];
          if (
            quote.outcome !== 'exact' ||
            quote.records.length !== 1 ||
            base?.recordId !== recordId ||
            base.revision !== expectedRevision
          )
            refused('billing.sourceChanged');
          const reviewRequest = {
            view: r.view,
            definition,
            arguments: r.authorization.readBackArguments,
            result: quote,
            gateway: ctx.queryGateway,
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
            ctx.pool,
            reviewRequest,
            undefined,
            issuedFrom,
          );
          const current = fenceOf(first);
          if (first.kind !== 'review') throw unbound();
          // BILLING-SUPPLY-SEAM: what each component's line carries now, from
          // the plan by stable ID or from the billed record's STORED field at
          // the reviewed revision (never the request or the quote result).
          const classify = await draftLineClassifications(
            client,
            drafts.lines ?? [],
            entity,
            [
              r.context.tenantId,
              r.context.environmentId,
              recordId,
              company,
              current.revision,
            ],
          );
          const roleDeclared =
            item.posting?.counterRole.lineRoleFieldId !== undefined;
          const coverage: BillingCoverage = {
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
                // component under two roles.
                edited:
                  !line.issued &&
                  (!now ||
                    now.archived ||
                    now.documentArchived ||
                    !now.documentDraft ||
                    now.revision !== line.lineRevision ||
                    (roleDeclared &&
                      now.roleId !==
                        (classify(line.componentId).roleId ?? null)) ||
                    (issued.tax !== undefined &&
                      now.taxCode !==
                        (classify(line.componentId).taxCode ?? null))),
                fence: line.fence,
              };
            }),
          };
          const customerId = first.evidence.customerId;
          const prior = coverageEvidence(
            coverage,
            current,
            first.evidence.anchor,
            customerId,
          );
          const reviewed = await billingServiceReview(
            ctx.pool,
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
          const review = reviewed.review;
          if (review.status === 'pendingReadings')
            refused('billing.pendingReadings');
          const due = review.status === 'due' ? review : undefined;
          // A re-reviewed cycle is already checkpointed (fix 1).
          const closed =
            !!due?.cycle &&
            Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
          const set = chargeSetOf(
            due?.quote.lines ?? [],
            closed,
            coverage,
            current,
          );
          if (set.status === 'refused') refused('billing.negativeDifference');
          const status = set.status;
          let documentId: string | null = null;
          let afterReceipt;
          if (set.status === 'draft') {
            // Fix 4: only a live draft of the same counterparty, currency and
            // company takes the new lines (a draft whose lines are being
            // withdrawn included: the refresh re-drafts onto it).
            const candidates = new Map<
              string,
              {
                documentId: string;
                counterpartyId: string;
                currency: string;
                companyId: string;
              }
            >();
            for (const line of coverage.lines) {
              const now = states.get(line.lineId);
              if (
                line.issued ||
                line.released ||
                !now ||
                !now.documentDraft ||
                now.documentArchived
              )
                continue;
              candidates.set(line.documentId, {
                documentId: line.documentId,
                counterpartyId: now.counterpartyId,
                currency: now.currency,
                companyId: now.company,
              });
            }
            // BILLING-MANY-1: the record's other bindings (each its own plan
            // and coverage, drafting onto the same invoice type) offer their
            // live drafts after this plan's own, so every binding's charges
            // share one invoice. Their coverage is read, never locked or
            // written: the draft header is held and rechecked by the
            // document core before any line is added to it.
            for (const sibling of siblingsOf(plan)) {
              const theirs = (
                await client.query<{ state: StoredCoverage }>(
                  'SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state',
                  [company, entity.entityId, recordId, sibling.id],
                )
              ).rows[0]!.state.lines.filter(
                (line) => !line.issued && !line.released,
              );
              const now = await suppliedLineStates(
                client,
                storage,
                issued,
                tenantScope,
                theirs.map((line) => line.lineId),
              );
              for (const line of theirs) {
                const state = now.get(line.lineId);
                if (
                  !state ||
                  !state.documentDraft ||
                  state.documentArchived ||
                  candidates.has(line.documentId)
                )
                  continue;
                candidates.set(line.documentId, {
                  documentId: line.documentId,
                  counterpartyId: state.counterpartyId,
                  currency: state.currency,
                  companyId: state.company,
                });
              }
            }
            const lines = set.lines.map((line) => ({
              ...line,
              lineId: randomUUID(),
            }));
            const supplied = lines.map((line) => {
              const { roleId, taxCode } = classify(line.componentId);
              // A blank stored code is refused by name, nothing drafted.
              if (taxCode === null) refused('billing.lineTaxCodeMissing');
              return {
                lineId: line.lineId,
                cents: line.cents,
                ...(roleId !== undefined && { roleId }),
                ...(taxCode !== undefined && { taxCode }),
              };
            });
            const written = await writeSuppliedDraft(client, {
              storage,
              issue: issued,
              ...tenantScope,
              company,
              counterpartyId: customerId,
              currency: plan.currency,
              documentId: reusableDraft([...candidates.values()], {
                counterpartyId: customerId,
                currency: plan.currency,
                companyId: company,
              }),
              lines: supplied,
              withdraw: set.withdraw,
            });
            documentId = written.documentId;
            // The sources, after the draft header (the document core's lock
            // order: header, sources, then service-use cursors).
            const sources = [
              {
                entityId: entity.entityId,
                recordId,
                revision: current.revision,
              },
              ...(reviewed.source.parent
                ? [
                    {
                      entityId: reviewed.source.parent.entityId,
                      recordId: reviewed.source.parent.recordId,
                      revision: reviewed.source.parent.revision,
                    },
                  ]
                : []),
            ];
            for (const source of sources) {
              const owner = entityOf(source.entityId);
              const row = await withModuleRuntimeRole(client, () =>
                client.query(
                  `SELECT 1 FROM ${fulfillmentTable(owner)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${identifier(owner.legalEntity!.column)}=$4 AND revision=$5 AND archived_at IS NULL FOR SHARE`,
                  [...scope, source.recordId, company, source.revision],
                ),
              );
              if (row.rowCount !== 1) refused('billing.sourceChanged');
            }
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
            const sameCustomer =
              coverage.pinsCustomerId === null ||
              coverage.pinsCustomerId === customerId;
            const pins = new Map<string, Pins[number]>();
            for (const pin of [
              ...(sameCustomer ? coverage.termPins : []),
              ...(due?.quote.terms ?? []),
            ])
              if (!pins.has(pin.opening)) pins.set(pin.opening, pin);
            const body = {
              chargeSetId: randomUUID(),
              legalEntityId: company,
              serviceEntity: entity.entityId,
              serviceRecord: recordId,
              planId: plan.id,
              planVersion: plan.version,
              planDigest: billingPlanDigest(plan),
              quoteDigest: due
                ? due.quoteDigest
                : chargeDigest({ status: review.status }),
              cycleEnd: closed ? due!.cycle!.end : null,
              documentId,
              supplements: set.supplements,
              expectedRevision: coverage.revision,
              pinsCustomer: customerId,
              termPins: [...pins.values()].sort((a, c) =>
                a.opening < c.opening ? -1 : a.opening > c.opening ? 1 : 0,
              ),
              lines: lines.map((line) => ({
                lineId: line.lineId,
                componentId: line.componentId,
                occurrence: line.occurrence,
                periodStart: line.periodStart,
                periodEnd: line.periodEnd,
                cents: line.cents,
                currency: line.currency,
                taxClassification: line.taxClassification,
                fence: current,
              })),
            };
            afterReceipt = async (
              transaction: Parameters<typeof recordSuppliedLines>[0],
            ) => {
              await recordSuppliedLines(transaction, {
                supplier: BILLING_GENERATE_CAPABILITY,
                operationId: r.definition.operationId,
                requestKey: r.idempotencyKey,
                rows: lines.map((line) => ({
                  legalEntityId: company,
                  itemId: documentId!,
                  lineId: line.lineId,
                  lineRevision: 1,
                  earnedPeriodEnd: line.periodEnd,
                  counterpartyId: customerId,
                  currency: plan.currency,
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
                  useFences: use ? [use] : [],
                })),
                withdrawn: set.withdraw,
              });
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
}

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
