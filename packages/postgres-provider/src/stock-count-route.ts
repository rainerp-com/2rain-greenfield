import { stockInBooks } from './record-merge-carry.js';
import { randomUUID } from 'node:crypto';

import { absentColumns } from './absent-row.js';
import { recordCreations } from './record-creation-occurrences.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import type { PoolClient } from 'pg';
import type { ImmutableJsonValue } from '@north-star/runtime/request-runtime-view';

import {
  evaluateRegisteredOperationPrecondition,
  type RegisteredCapabilityOperationExecutionRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  InventoryPostingError,
  type InventoryStockCountPostingCommandV2,
} from './inventory-posting-service.js';
import {
  movedSinceEntered,
  movedSinceError,
  type StockMoves,
} from './moved-since-count.js';
import { loadInventoryPostingConfiguration } from './migrations.js';
import { itemFollowed } from './item-followed.js';
import { keptAfterArchive } from './kept-records.js';
import {
  assertNoActiveDependents,
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { exactText } from './exact-quantity.js';
import { VERSIONED_ID } from '../../canonical-model/src/record-id.js';

/**
 * STOCK-COUNTS: the stock count's route on the posting capability. A count
 * is started (its lines filled from posted stock at its location), counted
 * (the counter enters what was found, in the document editor), reviewed (the
 * server freezes the evidence the posting kernel will check) and posted (the
 * kernel). Start and Review are accepted mutations with their own trust
 * evidence; Post is the kernel's `postStockCount`.
 *
 * Nothing here is the rule. The kernel decides what posts -- its expected is
 * the ledger at the count's location as of the count's instant, read again
 * under the stock locks -- so a count reviewed before a posting it does not
 * know about is refused at Post, and is reviewed again.
 */
type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];
type StorageColumnTarget = StorageEntityTarget['columns'][number];

export type StockCountCommand =
  'start' | 'review' | 'post' | 'reopen' | 'cancel';
/** The lines that leave, and the action that removes a line by itself: what is
 * written down of each is what that action writes. */
export interface LinesTakenOut {
  readonly lines: readonly string[];
  readonly archiveOperationId: string;
  readonly storage: StorageTargetPayloadV1;
}
/** Each command's states before and after; Post is the kernel's own. */
const TRANSITIONS: Readonly<
  Record<
    Exclude<StockCountCommand, 'post'>,
    readonly [from: readonly CountState[], to: CountState]
  >
> = {
  start: [['draft'], 'counting'],
  review: [['counting'], 'reviewed'],
  reopen: [['reviewed'], 'counting'],
  cancel: [['draft', 'counting', 'reviewed'], 'cancelled'],
};
const EVENT_SCHEMA = 'northstar.inventory-stock-count-event/v1';
type CountState = 'cancelled' | 'counting' | 'draft' | 'posted' | 'reviewed';

export interface StockCountBinding {
  readonly storage: StorageTargetPayloadV1;
  readonly count: StorageEntityTarget;
  readonly countFields: Readonly<{
    countedAt: string;
    kind: string;
    locationId: string;
    reasonCode: string;
    reasonNarrative: string;
    state: string;
  }>;
  readonly kinds: Readonly<
    Record<'correction' | 'initial' | 'reversal', string>
  >;
  readonly legalEntityColumn: string;
  readonly line: StorageEntityTarget;
  readonly lineFields: Readonly<{
    counted: string;
    expected: string;
    itemId: string;
    lineNumber: string;
    physical: string;
    reversal: string;
    unitId: string;
    variance: string;
  }>;
  /** LOT-SERIAL-2: the number's columns; null before the tracking member. */
  readonly tracking: Readonly<{ line: string; movement: string }> | null;
  readonly lineSessionColumn: string;
  readonly movement: StorageEntityTarget;
  readonly movementFields: Readonly<{
    effectiveAt: string;
    itemId: string;
    locationId: string;
    quantity: string;
    sourceId: string;
    sourceLine: string;
    sourceType: string;
    unitId: string;
  }>;
  readonly states: Readonly<Record<CountState, string>>;
  /** Count types whose Start lists no product: the counter adds each. */
  readonly startsEmpty: ReadonlySet<string>;
  readonly countTypeFieldId: string;
  /** The type of a count of what was there when the books started. */
  readonly openingType: string;
  readonly supersedesColumn: string;
}

export interface HydratedStockCount {
  readonly countedAt: string;
  readonly currentRevision: number;
  readonly kind: 'correction' | 'initial' | 'reversal';
  readonly legalEntityId: string;
  readonly lines: readonly Readonly<{
    countedQuantity: string;
    expectedQuantity: string;
    itemId: string;
    lineNumber: string;
    physicalQuantity: string | null;
    reversalOfMovementId: string | null;
    revision: number;
    stockCountLineId: string;
    trackingNumber: string | null;
    unitId: string;
    varianceQuantity: string;
  }>[];
  readonly locationId: string;
  readonly reasonCode: string | null;
  readonly reasonNarrative: string | null;
  readonly recordId: string;
  readonly state: string;
  readonly supersedesStockCountId: string | null;
  readonly values: Readonly<Record<string, ImmutableJsonValue>>;
}
type CountLine = HydratedStockCount['lines'][number];
const idOf = (line: CountLine) => line.stockCountLineId;

/** The count's storage, resolved once from the compiled target. */
export function stockCountBinding(
  storage: StorageTargetPayloadV1,
): StockCountBinding | null {
  const entity = (suffix: string) =>
    storage.entities.filter((candidate) =>
      candidate.entityId.endsWith(`:entity.${suffix}`),
    );
  const [count] = entity('stock_count');
  const [line] = entity('stock_count_line');
  const [movement] = entity('inventory_movement');
  if (!count || !line || !movement) return null;
  // A release from before the count route (an earlier entry of the lineage,
  // replayed or served) has no route to bind: its counts are records only.
  const has = (target: StorageEntityTarget, suffix: string) =>
    target.columns.some((column) =>
      column.canonicalFieldId.endsWith(`:field.${suffix}`),
    );
  if (
    !has(line, 'stock_count_line_physical_quantity') ||
    !has(count, 'stock_count_count_type') ||
    !has(count, 'stock_count_counting_mode')
  )
    return null;
  if (
    !count.legalEntity ||
    !line.legalEntity ||
    !movement.legalEntity ||
    count.legalEntity.column !== line.legalEntity.column ||
    count.legalEntity.column !== movement.legalEntity.column
  ) {
    throw inputError('stock count storage lacks one legal-entity ownership');
  }
  const relationColumn = (source: string, target: string) => {
    const relations = storage.relations.filter(
      (relation) =>
        relation.sourceEntityId === source &&
        relation.targetEntityId === target &&
        relation.relationColumn.origin !== 'field',
    );
    if (relations.length !== 1) {
      throw inputError('stock count storage lacks a unique relation');
    }
    return safeIdentifier(relations[0]!.relationColumn.physicalName);
  };
  const state = requiredColumn(count.columns, 'stock_count_state');
  const kind = requiredColumn(count.columns, 'stock_count_kind');
  return Object.freeze({
    storage,
    count,
    countFields: Object.freeze({
      countedAt: physicalField(count, 'stock_count_counted_at'),
      kind: safeIdentifier(kind.physicalName),
      locationId: physicalField(count, 'stock_count_location_id'),
      reasonCode: physicalField(count, 'stock_count_reason_code'),
      reasonNarrative: physicalField(count, 'stock_count_reason_narrative'),
      state: safeIdentifier(state.physicalName),
    }),
    kinds: Object.freeze({
      correction: requiredOption(kind, 'stock_count_kind_correction'),
      initial: requiredOption(kind, 'stock_count_kind_initial'),
      reversal: requiredOption(kind, 'stock_count_kind_reversal'),
    }),
    legalEntityColumn: safeIdentifier(count.legalEntity.column),
    line,
    lineFields: Object.freeze({
      counted: physicalField(line, 'stock_count_line_counted_quantity'),
      expected: physicalField(line, 'stock_count_line_expected_quantity'),
      itemId: physicalField(line, 'stock_count_line_item_id'),
      lineNumber: physicalField(line, 'stock_count_line_line_number'),
      physical: physicalField(line, 'stock_count_line_physical_quantity'),
      reversal: physicalField(line, 'stock_count_line_reversal_of_movement_id'),
      unitId: physicalField(line, 'stock_count_line_unit_id'),
      variance: physicalField(line, 'stock_count_line_variance_quantity'),
    }),
    tracking:
      has(line, 'stock_count_line_tracking_number') &&
      has(movement, 'inventory_movement_tracking_number')
        ? Object.freeze({
            line: physicalField(line, 'stock_count_line_tracking_number'),
            movement: physicalField(
              movement,
              'inventory_movement_tracking_number',
            ),
          })
        : null,
    lineSessionColumn: relationColumn(line.entityId, count.entityId),
    movement,
    movementFields: Object.freeze({
      effectiveAt: physicalField(movement, 'inventory_movement_effective_at'),
      itemId: physicalField(movement, 'inventory_movement_item_id'),
      locationId: physicalField(movement, 'inventory_movement_location_id'),
      quantity: physicalField(movement, 'inventory_movement_quantity_delta'),
      sourceId: physicalField(movement, 'inventory_movement_source_id'),
      sourceLine: physicalField(movement, 'inventory_movement_source_line'),
      sourceType: physicalField(movement, 'inventory_movement_source_type'),
      unitId: physicalField(movement, 'inventory_movement_unit_id'),
    }),
    states: Object.freeze({
      cancelled: requiredOption(state, 'stock_count_state_cancelled'),
      counting: requiredOption(state, 'stock_count_state_counting'),
      draft: requiredOption(state, 'stock_count_state_draft'),
      posted: requiredOption(state, 'stock_count_state_posted'),
      reviewed: requiredOption(state, 'stock_count_state_reviewed'),
    }),
    startsEmpty: new Set(
      ['correction', 'opening'].map((type) =>
        requiredOption(
          requiredColumn(count.columns, 'stock_count_count_type'),
          `stock_count_count_type_${type}`,
        ),
      ),
    ),
    countTypeFieldId: requiredColumn(count.columns, 'stock_count_count_type')
      .canonicalFieldId,
    openingType: requiredOption(
      requiredColumn(count.columns, 'stock_count_count_type'),
      'stock_count_count_type_opening',
    ),
    supersedesColumn: relationColumn(count.entityId, count.entityId),
  });
}

/** The count and its live lines, read as a proposal for the command. */
export async function hydrateStockCount(
  context: PostgresCapabilityOperationExecutorContext,
  binding: StockCountBinding,
  requestContext: RegisteredCapabilityOperationExecutionRequest['context'],
  recordId: string,
): Promise<HydratedStockCount> {
  return withTrustedRequestTransaction(context.pool, requestContext, (client) =>
    withModuleRuntimeRole(client, () =>
      readStockCount(client, binding, requestContext, recordId, false),
    ),
  );
}

/**
 * The kernel command for a reviewed count: the stored evidence as it is, the
 * count itself as its source, its counted instant as the posting's.
 */
export function stockCountPostingCommand(
  request: RegisteredCapabilityOperationExecutionRequest,
  input: { readonly expectedRevision: number; readonly recordId: string },
  count: HydratedStockCount,
): InventoryStockCountPostingCommandV2 {
  return Object.freeze({
    authorization: Object.freeze({
      decision: 'ALLOW' as const,
      evaluatorVersion: request.policyEvaluatorVersion,
      policyVersion: request.policyVersion,
    }),
    channel: request.channel,
    effectiveAt: count.countedAt,
    idempotencyKey: request.idempotencyKey,
    kind: count.kind,
    legalEntityId: count.legalEntityId,
    lines: Object.freeze(
      count.lines.map((line) =>
        Object.freeze({
          countedQuantity: line.countedQuantity,
          expectedQuantity: line.expectedQuantity,
          itemId: line.itemId,
          reversalOfMovementId: line.reversalOfMovementId,
          sourceLine: line.lineNumber,
          stockCountLineId: line.stockCountLineId,
          ...(line.trackingNumber === null
            ? {}
            : { trackingNumber: line.trackingNumber }),
          unitId: line.unitId,
          varianceQuantity: line.varianceQuantity,
        }),
      ),
    ),
    locationId: count.locationId,
    reason: Object.freeze({
      code: count.reasonCode ?? '',
      narrative: count.reasonNarrative,
    }),
    sourceId: input.recordId,
    sourceRevision: input.expectedRevision,
    sourceType: 'stockCount' as const,
    stockCountId: input.recordId,
    stockDimensionSetVersion: 'v1' as const,
    supersedesStockCountId: count.supersedesStockCountId,
  });
}

/**
 * Start counting (draft -> counting): a line for every product the ledger
 * holds above zero at the count's location now, or -- for a correction -- for
 * every product the corrected count named, each not counted yet; a quick
 * correction or an opening count lists nothing. Expected, counted and
 * variance start at zero for Review to replace.
 *
 * Review (counting -> reviewed): the counted instant is now; each line's
 * expected is the ledger at the location as of it, its counted quantity the
 * physical count entered and its variance their difference. A reversal's
 * lines are derived instead, each the exact inverse of a movement the count
 * it reverses posted.
 *
 * Return to counting (reviewed -> counting, never a reversal) keeps physical
 * entries and clears the figures derived at Review. Cancel count (draft,
 * counting or reviewed -> cancelled) ends a count without changing its lines.
 *
 * COUNT-ORDER-2: Return to counting that names lines takes only those out. The
 * count stays reviewed, at the moment it was counted, so what was sold since
 * from the others need not be counted again.
 *
 * Each runs as an idempotent accepted mutation: a key with a receipt replays
 * it whatever the count's revision is now, and only a new execution is held
 * to the shown revision, the reversal rule and the declared precondition,
 * under the count's row lock.
 */
export async function executeStockCountChange(
  context: PostgresCapabilityOperationExecutorContext,
  binding: StockCountBinding,
  moves: StockMoves,
  request: RegisteredCapabilityOperationExecutionRequest,
  command: Exclude<StockCountCommand, 'post'>,
  input: {
    readonly expectedRevision: number;
    readonly recordId: string;
    readonly takeOut?: LinesTakenOut;
  },
  authorizedLegalEntityId: string,
): Promise<{
  readonly changeDocumentId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
}> {
  const now = canonicalInstant(context.currentInstant());
  return new PostgresTrustService(
    context.pool,
  ).executeIdempotentAcceptedMutation(
    request.context,
    await context.actorIssuer.issue(request.context),
    {
      actionId: request.definition.operationId,
      idempotencyKey: request.idempotencyKey,
      inputDigest: request.inputDigest,
      releaseContentHash: request.view.release.contentHash,
      releaseId: request.view.release.releaseId,
      pointerId: request.view.pointer.pointerId,
      fence: request.view.pointer.fence,
    },
    async (client) => {
      // Read before the module role is assumed: the configuration is the
      // platform's, the count the module's.
      const configuration =
        command === 'review'
          ? await loadInventoryPostingConfiguration(client, {
              environmentId: request.context.environmentId,
              legalEntityId: authorizedLegalEntityId,
              tenantId: request.context.tenantId,
            })
          : null;
      // OWNER-COUNT-1, COUNT-ORDER-2: when each line's physical count was last
      // entered, read from the change history before the module role is
      // assumed. The count and its lines are locked first and stay locked, so
      // no entry changes between this read and the review.
      const books =
        command === 'review' &&
        (await withModuleRuntimeRole(client, () =>
          stockInBooks(client, authorizedLegalEntityId),
        ));
      const entered =
        command === 'review'
          ? await readPhysicalEntries(
              client,
              binding,
              request.context,
              await withModuleRuntimeRole(client, () =>
                readStockCount(
                  client,
                  binding,
                  request.context,
                  input.recordId,
                  true,
                ),
              ),
            )
          : null;
      return withModuleRuntimeRole(client, async () => {
        const count = await readStockCount(
          client,
          binding,
          request.context,
          input.recordId,
          true,
        );
        if (count.legalEntityId !== authorizedLegalEntityId) {
          throw inputError('the count scope changed after authorization');
        }
        // A new execution: the key has no receipt (the trust service replays
        // one before this runs), so the count must still be as it was shown,
        // and the operation's declared precondition must hold on it now.
        if (count.currentRevision !== input.expectedRevision) {
          throw conflict('the count changed since it was shown');
        }
        // A reversal's lines are derived from the count it reverses, never
        // counted, so it is not returned to counting: a reviewed reversal is
        // posted or cancelled (review round 1, ruling SC-6). The route says so
        // itself, ahead of the declared precondition that says the same, so a
        // release whose Return to counting lacks that term still refuses.
        if (command === 'reopen' && count.kind === 'reversal') {
          throw inputError(
            'a reversal is not counted, so it is not returned to counting; post or cancel it',
          );
        }
        const precondition = evaluateRegisteredOperationPrecondition(
          request.definition.precondition,
          count.values,
        );
        if (precondition.outcome !== 'holds') {
          throw inputError(
            precondition.outcome === 'unsupported'
              ? 'the count precondition is not executable'
              : 'the count precondition does not hold',
          );
        }
        const { takeOut } = input;
        const [states, after] = TRANSITIONS[command];
        const to = takeOut ? 'reviewed' : after;
        const from = states.find(
          (state) => count.state === binding.states[state],
        );
        if (!from) {
          throw conflict('the count changed since it was shown');
        }
        let lineCount = 0;
        let left: readonly CountLine[] = [];
        if (takeOut) {
          left = await takeLinesOut(client, binding, request, count, takeOut);
          lineCount = left.length;
        } else if (command === 'start') {
          lineCount = await startCount(client, binding, request, count, now);
        } else if (command === 'review') {
          const role = count.kind === 'initial' ? 'count' : 'correction';
          const narrative = count.reasonNarrative?.trim() ?? '';
          if (
            !count.reasonCode?.trim() ||
            (configuration!.reasonRequirements[role] === 'codeAndNarrative' &&
              narrative.length === 0)
          ) {
            throw new InventoryPostingError(
              'INVENTORY_COUNT_REASON_REQUIRED',
              `a ${role} requires ${configuration!.reasonRequirements[role]} before it is reviewed`,
              books
                ? {
                    sentence:
                      configuration!.reasonRequirements[role] ===
                      'codeAndNarrative'
                        ? 'Say why this count is made: press Edit, choose a Reason, write a short Narrative and save. Then review it again.'
                        : 'Say why this count is made: press Edit, choose a Reason and save. Then review it again.',
                  }
                : {},
            );
          }
          lineCount =
            count.kind === 'reversal'
              ? await deriveReversalLines(client, binding, request, count)
              : await reviewCountedLines(
                  client,
                  {
                    ...binding,
                    storage: context.projection(
                      PROJECTION_FAMILY_IDS.storageTarget,
                    ).payload as StorageTargetPayloadV1,
                  },
                  request,
                  count,
                  now,
                  moves,
                  entered!,
                  books,
                );
        } else if (command === 'reopen') {
          for (const line of count.lines) {
            await updateLine(client, binding, request, count, line, {
              counted: '0',
              expected: '0',
              variance: '0',
            });
          }
          lineCount = count.lines.length;
        }
        const updated = await client.query<{ revision: number }>(
          `UPDATE ${table(binding.count)}
              SET ${quoted(binding.countFields.state)} = $5,
                  ${command === 'review' ? `${quoted(binding.countFields.countedAt)} = $7::timestamptz,` : ''}
                  ${quoted(binding.count.optimisticRevision.column)} = ${quoted(binding.count.optimisticRevision.column)} + 1
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${quoted(binding.legalEntityColumn)} = $3
              AND ${quoted(binding.count.recordIdentity.column)} = $4
              AND ${quoted(binding.count.optimisticRevision.column)} = $6
              AND ${quoted(binding.count.archive.archivedAtColumn)} IS NULL
          RETURNING ${quoted(binding.count.optimisticRevision.column)}::integer AS revision`,
          [
            request.context.tenantId,
            request.context.environmentId,
            count.legalEntityId,
            input.recordId,
            binding.states[to],
            input.expectedRevision,
            ...(command === 'review' ? [now] : []),
          ],
        );
        if (
          updated.rowCount !== 1 ||
          updated.rows[0]!.revision !== input.expectedRevision + 1
        ) {
          throw conflict('the count changed while it was being updated');
        }
        const metadata = {
          lines: { classification: 'INTERNAL' as const, value: lineCount },
          operationId: {
            classification: 'INTERNAL' as const,
            value: request.definition.operationId,
          },
        };
        const common = {
          actionId: request.definition.operationId,
          causationId: null,
          channel: request.channel,
          correlationId: randomUUID(),
          metadata,
          releaseContentHash: request.view.release.contentHash,
          releaseId: request.view.release.releaseId,
          policy: {
            decision: 'ALLOW' as const,
            evaluatorVersion: request.policyEvaluatorVersion,
            policyVersion: request.policyVersion,
            relevantInputs: metadata,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
          },
        };
        const mutationResult = {
          legalEntityId: count.legalEntityId,
          recordId: input.recordId,
        };
        if (takeOut) {
          // Each line that left has the history of any line that was removed.
          const [command, ...furtherCommands] = left.map((line) => ({
            ...common,
            invocationId: randomUUID(),
            change: {
              changeDocumentId: randomUUID(),
              recordId: idOf(line),
              recordType: binding.line.entityId,
              revision: line.revision + 1,
              changes: [
                {
                  classification: 'INTERNAL' as const,
                  fieldId: 'archiveStatus',
                  oldState: { state: 'VALUE' as const, value: false },
                  newState: { state: 'VALUE' as const, value: true },
                },
              ],
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: EVENT_SCHEMA,
              eventType: takeOut.archiveOperationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}:${idOf(line)}`,
            },
          }));
          return { mutationResult, command: command!, furtherCommands };
        }
        return {
          mutationResult,
          command: {
            ...common,
            invocationId: randomUUID(),
            change: {
              changeDocumentId: randomUUID(),
              recordId: input.recordId,
              recordType: binding.count.entityId,
              revision: input.expectedRevision + 1,
              changes: [
                {
                  classification: 'INTERNAL' as const,
                  fieldId: auditFieldId(
                    canonicalFieldId(binding.count, 'stock_count_state'),
                  ),
                  oldState: {
                    state: 'VALUE' as const,
                    value: binding.states[from],
                  },
                  newState: {
                    state: 'VALUE' as const,
                    value: binding.states[to],
                  },
                },
                ...(command === 'review'
                  ? [
                      {
                        classification: 'INTERNAL' as const,
                        fieldId: auditFieldId(
                          canonicalFieldId(
                            binding.count,
                            'stock_count_counted_at',
                          ),
                        ),
                        oldState: {
                          state: 'VALUE' as const,
                          value: count.countedAt,
                        },
                        newState: { state: 'VALUE' as const, value: now },
                      },
                    ]
                  : []),
              ],
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: EVENT_SCHEMA,
              eventType: request.definition.operationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}`,
            },
          },
        };
      });
    },
  );
}

/**
 * The lines leave as any line that is removed, and nothing of the others is
 * written. The count's own revision moves, so a Post that was read before with
 * these lines in it is refused.
 */
async function takeLinesOut(
  client: PoolClient,
  binding: StockCountBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: {
    readonly recordId: string;
    readonly legalEntityId: string;
    readonly lines: readonly CountLine[];
  },
  { lines, storage }: LinesTakenOut,
): Promise<readonly CountLine[]> {
  const asked = new Set(lines);
  const left = count.lines.filter((line) => asked.has(idOf(line)));
  if (left.length !== asked.size)
    throw inputError('a line to take out is not on this count');
  if (left.length === count.lines.length) {
    const words =
      'These are all the lines of this count. Put it away with Cancel count instead. Nothing was changed.';
    throw inputError(words, words);
  }
  const stays = keptAfterArchive(request.view.projections.operation.payload);
  const revision = quoted(binding.line.optimisticRevision.column);
  const archived = quoted(binding.line.archive.archivedAtColumn);
  for (const line of left) {
    await client.query(
      'SELECT north_star_internal.require_record_archivable($1,$2,$3)',
      [binding.line.entityId, idOf(line), count.legalEntityId],
    );
    await assertNoActiveDependents(
      client,
      storage,
      binding.line,
      idOf(line),
      stays,
    );
  }
  const { rowCount } = await client.query(
    `UPDATE ${table(binding.line)}
        SET ${archived} = clock_timestamp(), ${revision} = ${revision} + 1
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntityColumn)} = $3
        AND ${quoted(binding.lineSessionColumn)} = $4
        AND ${quoted(binding.line.recordIdentity.column)} = ANY($5::uuid[])
        AND ${archived} IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      count.legalEntityId,
      count.recordId,
      left.map(idOf),
    ],
  );
  if (rowCount !== left.length)
    throw conflict('a count line changed while it was taken out');
  return left;
}

async function startCount(
  client: PoolClient,
  binding: StockCountBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
  now: string,
): Promise<number> {
  if (count.kind === 'reversal') {
    throw inputError(
      'a reversal is not counted: its lines come from the count it reverses',
    );
  }
  const type = count.values[binding.countTypeFieldId];
  if (
    count.kind === 'initial' &&
    typeof type === 'string' &&
    binding.startsEmpty.has(type)
  )
    return 0;
  const m = binding.movementFields;
  const numbers = {
    line: binding.tracking ? quoted(binding.tracking.line) : 'NULL::text',
    movement: binding.tracking
      ? quoted(binding.tracking.movement)
      : 'NULL::text',
  };
  type Product = {
    itemId: string;
    trackingNumber: string | null;
    unitId: string;
  };
  const products =
    count.kind === 'initial'
      ? await client.query<Product>(
          `SELECT ${quoted(m.itemId)}::text AS "itemId", ${quoted(m.unitId)} AS "unitId",
                  ${numbers.movement} AS "trackingNumber"
             FROM ${table(binding.movement)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${quoted(binding.legalEntityColumn)} = $3
              AND ${quoted(m.locationId)} = $4
              AND ${quoted(m.effectiveAt)} <= $5::timestamptz
              AND ${quoted(binding.movement.archive.archivedAtColumn)} IS NULL
            GROUP BY ${quoted(m.itemId)}, ${quoted(m.unitId)}, ${numbers.movement}
           HAVING sum(${quoted(m.quantity)}) > 0
            ORDER BY ${quoted(m.itemId)}, ${numbers.movement}`,
          [
            request.context.tenantId,
            request.context.environmentId,
            count.legalEntityId,
            count.locationId,
            now,
          ],
        )
      : await client.query<Product>(
          `SELECT ${quoted(binding.lineFields.itemId)}::text AS "itemId",
                  ${numbers.line} AS "trackingNumber",
                  ${quoted(binding.lineFields.unitId)} AS "unitId"
             FROM ${table(binding.line)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${quoted(binding.legalEntityColumn)} = $3
              AND ${quoted(binding.lineSessionColumn)} = $4
              AND ${quoted(binding.line.archive.archivedAtColumn)} IS NULL
            ORDER BY ${quoted(binding.lineFields.lineNumber)},
                     ${quoted(binding.line.recordIdentity.column)}`,
          [
            request.context.tenantId,
            request.context.environmentId,
            count.legalEntityId,
            count.supersedesStockCountId ??
              invalid('a correction names the count it corrects'),
          ],
        );
  // LOT-SERIAL-2: one line for each lot or serial of a tracked product.
  const counted = new Set(count.lines.map(stockKey));
  let lineNumber = Math.max(
    0,
    ...count.lines.map((line) => Number(line.lineNumber)),
  );
  let added = 0;
  for (const product of products.rows) {
    const itemId = String(product.itemId).toLowerCase();
    const key = stockKey({ itemId, trackingNumber: product.trackingNumber });
    if (counted.has(key)) continue;
    counted.add(key);
    lineNumber += 1;
    await insertLine(client, binding, request, count, {
      counted: '0',
      expected: '0',
      itemId,
      lineNumber: String(lineNumber),
      physical: null,
      reversal: null,
      trackingNumber: product.trackingNumber,
      unitId: String(product.unitId),
      variance: '0',
    });
    added += 1;
  }
  return added;
}

async function reviewCountedLines(
  client: PoolClient,
  binding: StockCountBinding & { readonly storage: StorageTargetPayloadV1 },
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
  now: string,
  moves: StockMoves,
  entered: ReadonlyMap<string, string>,
  books: boolean,
): Promise<number> {
  // COUNT-BOOKS-1: in the books a refusal says what to do. Elsewhere the page
  // says what it always said.
  const plain = (sentence: string) => (books ? sentence : undefined);
  if (count.lines.length === 0) {
    throw inputError(
      'add at least one product before the count is reviewed',
      plain(
        'Nothing is counted yet. Press Edit, add at least one product with its physical count and save. Then review it again.',
      ),
    );
  }
  const uncounted = count.lines.filter(
    (line) => line.physicalQuantity === null,
  );
  if (uncounted.length > 0) {
    throw inputError(
      `${String(uncounted.length)} line(s) are not counted yet: line ${uncounted.map((line) => line.lineNumber).join(', ')}`,
      plain(
        `Not counted yet: ${lineWords(uncounted)}. Press Edit and enter the physical count, 0 when none is there. Then review it again.`,
      ),
    );
  }
  const items = new Set<string>();
  for (const line of count.lines) {
    if (items.has(stockKey(line))) {
      throw inputError(
        line.trackingNumber === null
          ? `line ${line.lineNumber} counts a product another line already counts`
          : `line ${line.lineNumber} counts number ${line.trackingNumber}, which another line already counts`,
        plain(
          `Line ${line.lineNumber} counts ${line.trackingNumber === null ? 'a product' : `number ${line.trackingNumber}`}${line.trackingNumber === null ? '' : ','} that another line already counts. Press Edit, remove one of the two lines and enter the whole quantity on the other. Then review it again.`,
        ),
      );
    }
    items.add(stockKey(line));
    if (line.physicalQuantity!.startsWith('-')) {
      throw inputError(
        `line ${line.lineNumber}: a physical count is never negative`,
        plain(
          `Line ${line.lineNumber}: a physical count is never below zero. Press Edit and enter what is there, 0 when none is.`,
        ),
      );
    }
  }
  await assertNothingMovedSinceCounted(
    client,
    moves,
    request,
    count,
    now,
    entered,
  );
  const m = binding.movementFields;
  const number = binding.tracking
    ? quoted(binding.tracking.movement)
    : 'NULL::text';
  const ledger = await client.query<{
    itemId: string;
    quantity: string;
    trackingNumber: string | null;
  }>(
    `SELECT ${quoted(m.itemId)}::text AS "itemId", ${number} AS "trackingNumber",
            COALESCE(sum(${quoted(m.quantity)}), 0)::text AS quantity
       FROM ${table(binding.movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntityColumn)} = $3
        AND ${quoted(m.locationId)} = $4
        AND ${quoted(m.itemId)} = ANY($5::uuid[])
        AND ${quoted(m.effectiveAt)} <= $6::timestamptz
        AND ${quoted(binding.movement.archive.archivedAtColumn)} IS NULL
      GROUP BY ${quoted(m.itemId)}, ${number}`,
    [
      request.context.tenantId,
      request.context.environmentId,
      count.legalEntityId,
      count.locationId,
      [...new Set(count.lines.map((line) => line.itemId))],
      now,
    ],
  );
  const posted = new Map(
    ledger.rows.map((row) => [
      stockKey({
        itemId: String(row.itemId).toLowerCase(),
        trackingNumber: row.trackingNumber,
      }),
      scaled(String(row.quantity)),
    ]),
  );
  const numbered = new Set(
    ledger.rows
      .filter((row) => row.trackingNumber !== null)
      .map((row) => String(row.itemId).toLowerCase()),
  );
  // PARTS-2: by the answer of today, never by numbers of a time that is over.
  const followed = await itemFollowed(
    client,
    binding.storage,
    count.legalEntityId,
    count.lines.map((line) => line.itemId),
  );
  const asksNumber = (itemId: string) => {
    const { mode, since } = followed(itemId);
    return mode !== 'none' && (since !== null || numbered.has(itemId));
  };
  for (const line of count.lines) {
    if (line.trackingNumber === null && asksNumber(line.itemId))
      throw new InventoryPostingError(
        'INVENTORY_TRACKING_NUMBER_REQUIRED',
        `line ${line.lineNumber} counts a product followed by lot or serial number; count each number on a line of its own`,
      );
    const expected = posted.get(stockKey(line)) ?? 0n;
    if (expected < 0n) {
      throw inputError(
        `line ${line.lineNumber}: posted stock of this product is below zero here, so it cannot be counted`,
      );
    }
    const countedQuantity = scaled(line.physicalQuantity!);
    await updateLine(client, binding, request, count, line, {
      counted: decimal(countedQuantity),
      expected: decimal(expected),
      variance: decimal(countedQuantity - expected),
    });
  }
  return count.lines.length;
}

/** "line 1" or "lines 1, 3", as the count's own page numbers them. */
const lineWords = (lines: readonly { readonly lineNumber: string }[]) =>
  (lines.length === 1 ? 'line ' : 'lines ') +
  lines.map((line) => line.lineNumber).join(', ');

/**
 * OWNER-COUNT-1: the transaction that last entered each line's physical
 * count, from the line's change history (the runtime login reads its own
 * tenant's under row security; the module role reads none of it).
 */
async function readPhysicalEntries(
  client: PoolClient,
  binding: StockCountBinding,
  context: RegisteredCapabilityOperationExecutionRequest['context'],
  count: HydratedStockCount,
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await client.query<{ line: string; xid: string }>(
    `SELECT DISTINCT ON (d.record_id) d.record_id AS line, d.writer_xid::text AS xid
       FROM platform.trust_business_change_documents d
      WHERE d.tenant_id = $1 AND d.environment_id = $2
        AND d.record_type = $3 AND d.record_id = ANY($4::text[])
        AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c
                     WHERE c->>'fieldId' = $5)
      ORDER BY d.record_id, d.revision DESC`,
    [
      context.tenantId,
      context.environmentId,
      binding.line.entityId,
      count.lines.map(idOf),
      auditFieldId(
        canonicalFieldId(binding.line, 'stock_count_line_physical_quantity'),
      ),
    ],
  );
  return new Map(rows.map((row) => [row.line.toLowerCase(), row.xid]));
}

/**
 * OWNER-COUNT-1: a physical count speaks for the moment it was entered. When
 * stock of the product moved at this location since, its book no longer means
 * what the counter saw: one missing of 7, then one shipped, reads "6 expected,
 * 6 counted" and the loss disappears. So Review refuses and names the lines to
 * count again; entering a line again answers it. COUNT-ORDER-2: in every
 * company, for Review gives an old figure the moment of today.
 */
async function assertNothingMovedSinceCounted(
  client: PoolClient,
  moves: StockMoves,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
  now: string,
  entered: ReadonlyMap<string, string>,
): Promise<void> {
  const found = await movedSinceEntered(
    client,
    moves,
    {
      tenantId: request.context.tenantId,
      environmentId: request.context.environmentId,
      company: count.legalEntityId,
      locationId: count.locationId,
    },
    count.lines.map((line) => ({
      line: line.lineNumber,
      itemId: line.itemId,
      trackingNumber: line.trackingNumber,
      enteredBy: entered.get(idOf(line)) ?? null,
    })),
    now,
  );
  if (found.length) throw movedSinceError(found, { lines: count.lines.length });
}

/**
 * A reversal's lines: one for each movement the count it reverses posted,
 * each its exact inverse at the same location, so each passes the kernel's
 * per-line compensation check. That the set is complete -- every movement,
 * once -- is this derivation's doing; the kernel checks each line against
 * the movement it names, not the set against the reversed count. Runs only
 * on a reversal with no lines yet: a reviewed reversal is never returned to
 * counting (SC-6), so it is never derived twice.
 */
async function deriveReversalLines(
  client: PoolClient,
  binding: StockCountBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
): Promise<number> {
  if (count.lines.length > 0) {
    throw inputError(
      'a reversal derives its lines from the count it reverses; it has its own',
    );
  }
  const reversed =
    count.supersedesStockCountId ??
    invalid('a reversal names the count it reverses');
  const original = await readStockCount(
    client,
    binding,
    request.context,
    reversed,
    false,
  );
  if (
    original.state !== binding.states.posted ||
    original.locationId !== count.locationId ||
    original.legalEntityId !== count.legalEntityId
  ) {
    throw inputError(
      'a reversal reverses one posted count at the same location',
    );
  }
  const m = binding.movementFields;
  const movements = await client.query<{
    movementId: string;
    quantity: string;
    sourceLine: string;
  }>(
    `SELECT ${quoted(binding.movement.recordIdentity.column)}::text AS "movementId",
            ${quoted(m.quantity)}::text AS quantity,
            ${quoted(m.sourceLine)} AS "sourceLine"
       FROM ${table(binding.movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntityColumn)} = $3
        AND ${quoted(m.sourceType)} = 'stockCount'
        AND ${quoted(m.sourceId)} = $4
        AND ${quoted(binding.movement.archive.archivedAtColumn)} IS NULL`,
    [
      request.context.tenantId,
      request.context.environmentId,
      count.legalEntityId,
      reversed,
    ],
  );
  const bySourceLine = new Map(
    movements.rows.map((row) => [String(row.sourceLine), row]),
  );
  if (movements.rows.length !== original.lines.length) {
    throw inputError('the reversed count does not read back as it posted');
  }
  for (const line of original.lines) {
    const movement = bySourceLine.get(line.lineNumber);
    if (!movement) {
      throw inputError('the reversed count does not read back as it posted');
    }
    await insertLine(client, binding, request, count, {
      // Back from what was counted to what was expected.
      counted: line.expectedQuantity,
      expected: line.countedQuantity,
      itemId: line.itemId,
      lineNumber: line.lineNumber,
      physical: line.expectedQuantity,
      reversal: String(movement.movementId).toLowerCase(),
      trackingNumber: line.trackingNumber,
      unitId: line.unitId,
      variance: decimal(-scaled(String(movement.quantity))),
    });
  }
  return original.lines.length;
}

async function readStockCount(
  client: PoolClient,
  binding: StockCountBinding,
  requestContext: RegisteredCapabilityOperationExecutionRequest['context'],
  recordId: string,
  lock: boolean,
): Promise<HydratedStockCount> {
  const count = binding.count;
  const f = binding.countFields;
  const header = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(count.recordIdentity.column)}::text AS "recordId",
            ${quoted(count.optimisticRevision.column)}::integer AS revision,
            ${quoted(binding.legalEntityColumn)}::text AS "legalEntityId",
            ${quoted(f.state)} AS state,
            ${quoted(f.kind)} AS kind,
            ${quoted(f.locationId)}::text AS "locationId",
            to_char(${quoted(f.countedAt)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "countedAt",
            ${quoted(f.reasonCode)} AS "reasonCode",
            ${quoted(f.reasonNarrative)} AS "reasonNarrative",
            ${quoted(binding.supersedesColumn)}::text AS "supersedesStockCountId",
            ${count.columns.map((column, index) => `${quoted(column.physicalName)} AS ${quoted(`field_${String(index)}`)}`).join(',\n            ')}
       FROM ${table(count)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(count.recordIdentity.column)} = $3
        AND ${quoted(count.archive.archivedAtColumn)} IS NULL
      ${lock ? 'FOR NO KEY UPDATE' : ''}`,
    [requestContext.tenantId, requestContext.environmentId, recordId],
  );
  const row = header.rows[0];
  if (!row || header.rows.length !== 1) {
    throw inputError('the stock count is missing or archived');
  }
  const values: Record<string, ImmutableJsonValue> = {};
  count.columns.forEach((column, index) => {
    values[column.canonicalFieldId] = immutableDatabaseValue(
      row[`field_${String(index)}`],
    );
  });
  const kind =
    row.kind === binding.kinds.initial
      ? ('initial' as const)
      : row.kind === binding.kinds.correction
        ? ('correction' as const)
        : row.kind === binding.kinds.reversal
          ? ('reversal' as const)
          : invalid('the stock count kind is not supported');
  const l = binding.lineFields;
  const lines = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.line.recordIdentity.column)}::text AS "stockCountLineId",
            ${quoted(binding.line.optimisticRevision.column)}::integer AS revision,
            ${quoted(l.lineNumber)}::text AS "lineNumber",
            ${quoted(l.itemId)}::text AS "itemId",
            ${quoted(l.unitId)} AS "unitId",
            ${quoted(l.expected)}::text AS "expectedQuantity",
            ${quoted(l.counted)}::text AS "countedQuantity",
            ${quoted(l.variance)}::text AS "varianceQuantity",
            ${quoted(l.physical)}::text AS "physicalQuantity",
            ${quoted(l.reversal)}::text AS "reversalOfMovementId",
            ${binding.tracking ? quoted(binding.tracking.line) : 'NULL::text'} AS "trackingNumber"
       FROM ${table(binding.line)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntityColumn)} = $3
        AND ${quoted(binding.lineSessionColumn)} = $4
        AND ${quoted(binding.line.archive.archivedAtColumn)} IS NULL
      ORDER BY ${quoted(l.lineNumber)}, ${quoted(binding.line.recordIdentity.column)}
      ${lock ? 'FOR NO KEY UPDATE' : ''}`,
    [
      requestContext.tenantId,
      requestContext.environmentId,
      String(row.legalEntityId),
      recordId,
    ],
  );
  const revision = Number(row.revision);
  if (!Number.isSafeInteger(revision) || revision <= 0) {
    throw inputError('the stock count revision is invalid');
  }
  return Object.freeze({
    countedAt: requiredText(row.countedAt, 'countedAt'),
    currentRevision: revision,
    kind,
    legalEntityId: requiredUuid(row.legalEntityId, 'legalEntityId'),
    lines: Object.freeze(
      lines.rows.map((line) =>
        Object.freeze({
          countedQuantity: canonicalDecimal(line.countedQuantity),
          expectedQuantity: canonicalDecimal(line.expectedQuantity),
          itemId: requiredUuid(line.itemId, 'line.itemId'),
          lineNumber: requiredText(line.lineNumber, 'line.lineNumber'),
          physicalQuantity:
            line.physicalQuantity === null
              ? null
              : canonicalDecimal(line.physicalQuantity),
          reversalOfMovementId:
            line.reversalOfMovementId === null
              ? null
              : requiredUuid(line.reversalOfMovementId, 'line.reversal'),
          revision: Number(line.revision),
          stockCountLineId: requiredUuid(
            line.stockCountLineId,
            'line.stockCountLineId',
          ),
          trackingNumber:
            line.trackingNumber === null ||
            String(line.trackingNumber).trim() === ''
              ? null
              : String(line.trackingNumber),
          unitId: requiredText(line.unitId, 'line.unitId'),
          varianceQuantity: canonicalDecimal(line.varianceQuantity),
        }),
      ),
    ),
    locationId: requiredUuid(row.locationId, 'locationId'),
    reasonCode: nullableText(row.reasonCode),
    reasonNarrative: nullableText(row.reasonNarrative),
    recordId: requiredUuid(row.recordId, 'recordId'),
    state: requiredText(row.state, 'state'),
    supersedesStockCountId:
      row.supersedesStockCountId === null
        ? null
        : requiredUuid(row.supersedesStockCountId, 'supersedesStockCountId'),
    values: Object.freeze(values),
  });
}

/** PARTS-1: what a line of a count is held to. */
const lineAbsent = (
  binding: {
    readonly storage: StorageTargetPayloadV1;
    readonly line: StorageEntityTarget;
  },
  request: RegisteredCapabilityOperationExecutionRequest,
) =>
  absentColumns(
    binding.storage,
    request.view.projections.operation.payload,
    binding.line.entityId,
  );

async function insertLine(
  client: PoolClient,
  binding: StockCountBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
  line: {
    readonly counted: string;
    readonly expected: string;
    readonly itemId: string;
    readonly lineNumber: string;
    readonly physical: string | null;
    readonly reversal: string | null;
    readonly trackingNumber: string | null;
    readonly unitId: string;
    readonly variance: string;
  },
): Promise<void> {
  const l = binding.lineFields;
  const columns = [
    'tenant_id',
    'environment_id',
    binding.legalEntityColumn,
    binding.line.recordIdentity.column,
    binding.line.optimisticRevision.column,
    l.lineNumber,
    l.itemId,
    l.unitId,
    l.expected,
    l.counted,
    l.variance,
    l.physical,
    l.reversal,
    binding.lineSessionColumn,
    ...(binding.tracking ? [binding.tracking.line] : []),
  ];
  const recordId = randomUUID();
  const values = [
    request.context.tenantId,
    request.context.environmentId,
    count.legalEntityId,
    recordId,
    1,
    Number(line.lineNumber),
    line.itemId,
    line.unitId,
    line.expected,
    line.counted,
    line.variance,
    line.physical,
    line.reversal,
    count.recordId,
    ...(binding.tracking ? [line.trackingNumber] : []),
  ];
  // PARTS-1: a line of a count holds what its company has, and nothing else.
  const held = Object.entries(
    lineAbsent(binding, request).row(
      Object.fromEntries(
        columns.map((column, at) => [column, values[at]] as const),
      ),
    ),
  );
  const inserted = await client.query(
    `INSERT INTO ${table(binding.line)} (${held.map(([column]) => quoted(column)).join(', ')})
     VALUES (${held.map((_, index) => `$${String(index + 1)}`).join(', ')})`,
    held.map(([, value]) => value),
  );
  if (inserted.rowCount !== 1) {
    throw inputError('a count line was not written');
  }
  await recordCreations(client, binding.line, count.legalEntityId, [recordId]);
}

/** LOT-SERIAL-2: the stock a line counts: its product and, if any, number. */
function stockKey(line: {
  readonly itemId: string;
  readonly trackingNumber: string | null;
}): string {
  return `${line.itemId}\u001f${line.trackingNumber === null ? '' : canonicalStockTrackingNumber(line.trackingNumber)}`;
}

async function updateLine(
  client: PoolClient,
  binding: StockCountBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  count: HydratedStockCount,
  line: CountLine,
  figures: {
    readonly counted: string;
    readonly expected: string;
    readonly variance: string;
  },
): Promise<void> {
  const l = binding.lineFields;
  const revision = quoted(binding.line.optimisticRevision.column);
  const written = lineAbsent(binding, request).edit([
    [quoted(l.expected), figures.expected],
    [quoted(l.counted), figures.counted],
    [quoted(l.variance), figures.variance],
  ]);
  const updated = await client.query(
    `UPDATE ${table(binding.line)}
        SET ${written.map(([column], at) => `${column} = $${String(at + 6)}, `).join('')}${revision} = ${revision} + 1
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntityColumn)} = $3
        AND ${quoted(binding.line.recordIdentity.column)} = $4
        AND ${revision} = $5`,
    [
      request.context.tenantId,
      request.context.environmentId,
      count.legalEntityId,
      idOf(line),
      line.revision,
      ...written.map(([, value]) => value),
    ],
  );
  if (updated.rowCount !== 1) {
    throw conflict(
      `count line ${line.lineNumber} changed while updating its review figures`,
    );
  }
}

function canonicalInstant(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) {
    throw inputError('the request clock is not an instant');
  }
  return parsed.toISOString();
}

function scaled(value: string): bigint {
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/u.exec(value);
  if (!match) throw inputError('a quantity must be a decimal');
  const fraction = (match[3] ?? '').padEnd(18, '0');
  if (fraction.length > 18) throw inputError('a quantity has too many digits');
  const magnitude = BigInt(`${match[2]!}${fraction}`);
  return match[1] === '-' ? -magnitude : magnitude;
}

const decimal = exactText;

function canonicalDecimal(value: unknown): string {
  return decimal(scaled(requiredText(value, 'quantity')));
}

function requiredOption(column: StorageColumnTarget, suffix: string): string {
  const option = column.fieldContract.enumOptionIds.find((value) =>
    value.endsWith(`:option.${suffix}`),
  );
  if (!option) throw inputError(`stock count storage lacks ${suffix}`);
  return option;
}

function requiredColumn(
  columns: readonly StorageColumnTarget[],
  suffix: string,
): StorageColumnTarget {
  const matches = columns.filter((column) =>
    column.canonicalFieldId.endsWith(`:field.${suffix}`),
  );
  if (matches.length !== 1) {
    throw inputError(`stock count storage lacks exactly one ${suffix} field`);
  }
  return matches[0]!;
}

function physicalField(entity: StorageEntityTarget, suffix: string): string {
  return safeIdentifier(requiredColumn(entity.columns, suffix).physicalName);
}

function canonicalFieldId(entity: StorageEntityTarget, suffix: string): string {
  return requiredColumn(entity.columns, suffix).canonicalFieldId;
}

function immutableDatabaseValue(value: unknown): ImmutableJsonValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (value instanceof Date) return value.toISOString();
  throw inputError('stock count storage returned a non-canonical value');
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function requiredText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw inputError(`${name} must be nonempty text`);
  }
  return value;
}

function requiredUuid(value: unknown, name: string): string {
  const text = requiredText(value, name).toLowerCase();
  if (!VERSIONED_ID.test(text)) {
    throw inputError(`${name} must be a UUID`);
  }
  return text;
}

function table(entity: StorageEntityTarget): string {
  return `north_star_module.${quoted(entity.physicalTableName)}`;
}

function quoted(value: string): string {
  return `"${safeIdentifier(value)}"`;
}

function safeIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value)) {
    throw inputError('compiled storage contains an unsafe identifier');
  }
  return value;
}

function invalid(message: string): never {
  throw inputError(message);
}

/** Somebody else changed it since it was shown. */
const conflict = (message: string) =>
  new InventoryPostingError('INVENTORY_TRANSACTION_STATE_CONFLICT', message);

/** `sentence`: what the page says instead of the code (plain-refusals.ts). */
function inputError(message: string, sentence?: string): InventoryPostingError {
  return new InventoryPostingError(
    'INVENTORY_POSTING_INPUT_INVALID',
    message,
    sentence ? { sentence } : {},
  );
}
