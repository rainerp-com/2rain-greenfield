import { canonicalizeAndHash } from '@north-star/canonical-model';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';
import {
  LINES_TAKEN_OUT,
  parseLinesTakenOut,
} from '../../canonical-model/src/stock-difference.js';
import { reviewsStockTransfer } from '../../canonical-model/src/stock-accounting.js';
import { approvalRequired, unavailable } from './document-stock.js';
import {
  legacyStockApproval,
  type LegacyStockApproval,
} from './stock-accounting-approval.js';
import {
  companyKeepsStockInBooks,
  differenceApproval,
  differenceRefusal,
  firstStockWords,
  previewDifference,
  stockOpeningAt,
  placeNames,
  productNames,
  stockHolders,
  type DifferenceDocument,
} from './stock-difference.js';
import {
  previewTransfer,
  transferApproval,
  transferRefusal,
  type BookedTransfer,
} from './stock-transfer-books.js';
import { DocumentStockExecutor } from './document-stock-executor.js';
import { legacyInventoryRoute } from '../../canonical-model/src/inventory-document-posting.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import type { ImmutableJsonValue } from '@north-star/runtime/request-runtime-view';

import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
  type IssueReviewRequest,
  type OperationReview,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization,
  type RegisteredCapabilityOperationAuthorizationRequest,
  type RegisteredCapabilityOperationExecutionRequest,
  type RegisteredCapabilityOperationExecutor,
  type RegisteredCapabilityOperationDefinition,
  type SemanticOperationResultEnvelope,
  type StepWayOut,
  type TaskStepPreview,
  type TaskStepPreviewRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
  INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
  InventoryPostingError,
  PostgresInventoryPostingService,
  postedCountsOf,
  stockMovesOf,
  translateInventoryPostingError,
  type InventoryAdjustmentPostingCommandV1,
  type InventoryTransferPostingCommandV1,
} from './inventory-posting-service.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  deadlockRetryNotice,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  overtakenError,
  overtakenRefusal,
  type OvertakenCount,
} from './count-overtaken.js';
import {
  countedLaterWords,
  othersKeep,
  WAY_OUT,
  type LinesWayOut,
} from './later-count.js';
import { movedSinceRefusal } from './moved-since-words.js';
import { stockInBooks } from './record-merge-carry.js';
import {
  givingWayWords,
  leavingOf,
  servingWords,
} from './giving-way-review.js';
import {
  executeStockCountChange,
  hydrateStockCount,
  stockCountBinding,
  stockCountPostingCommand,
  type HydratedStockCount,
  type LinesTakenOut,
  type StockCountBinding,
  type StockCountCommand,
} from './stock-count-route.js';

const identifierPattern = /^[a-z][a-z0-9_]{0,62}$/u;
const INVENTORY_POSTING_VERIFICATION_REFUSAL = Object.freeze({
  code: 'INVENTORY_POSTING_INPUT_INVALID',
  reason:
    'INVENTORY_POSTING_INPUT_INVALID: only adjustment and transfer drafts are admitted by this route',
});
/**
 * A stock document posts as its own natural source: the editor stores this
 * pair at first save and the posting command carries the same, so the
 * kernel's draft match and its natural idempotency key both name the document.
 */
const DOCUMENT_SOURCE_TYPE = 'inventoryTransaction';
/** Opening stock is an adjustment with this reason (owner ruling R3). */
const OPENING_REASON = 'OPENING';
type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];
type StorageColumnTarget = StorageEntityTarget['columns'][number];

interface InventoryDraftBinding {
  readonly balance: Readonly<{
    entity: StorageEntityTarget;
    itemId: string;
    legalEntityColumn: string;
    locationId: string;
    postedQuantity: string;
  }>;
  readonly legalEntityColumn: string;
  readonly line: StorageEntityTarget;
  readonly lineFields: Readonly<{
    fromLocationId: string;
    itemId: string;
    lineNumber: string;
    quantity: string;
    toLocationId: string;
    /** LOT-SERIAL-1: absent on a release from before the tracking member. */
    trackingNumber: string | null;
    unitId: string;
  }>;
  readonly lineTransactionColumn: string;
  readonly transaction: StorageEntityTarget;
}

interface HydratedAdjustmentDraft {
  readonly currentRevision: number;
  /** The stored type: the two this route posts. */
  readonly kind: 'adjustment' | 'transfer';
  readonly legalEntityId: string;
  readonly lines: readonly Readonly<{
    readonly fromLocationId: string | null;
    readonly itemId: string;
    readonly lineNumber: string;
    readonly quantity: string;
    readonly toLocationId: string | null;
    /** LOT-SERIAL-1: the stored line's lot or serial, when it has one. */
    readonly trackingNumber: string | null;
    readonly transactionLineId: string;
    readonly unitId: string;
  }>[];
  readonly values: Readonly<Record<string, ImmutableJsonValue>>;
}

interface PreparedInventoryPosting {
  readonly definition: RegisteredCapabilityOperationAuthorizationRequest['definition'];
  /** STOCK-COUNTS: a count's command and the count it acts on. */
  readonly count?: {
    readonly command: StockCountCommand;
    readonly hydrated: HydratedStockCount;
  };
  readonly draft: HydratedAdjustmentDraft | null;
  readonly input: {
    readonly expectedRevision: number;
    readonly recordId: string;
    /** COUNT-ORDER-2: the lines that Return to counting only takes out. */
    readonly takeOut?: LinesTakenOut;
  };
  readonly inputDigest: string;
  readonly readBackDefinition: RegisteredCapabilityOperationAuthorizationRequest['readBackDefinition'];
  readonly view: RegisteredCapabilityOperationAuthorizationRequest['view'];
}

class InventoryPostingCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = INVENTORY_POSTING_CAPABILITY_ID;
  readonly #binding: InventoryDraftBinding;
  readonly #count: StockCountBinding | null;
  readonly #posting: PostgresInventoryPostingService;
  readonly #prepared = new WeakMap<object, PreparedInventoryPosting>();

  constructor(
    private readonly context: PostgresCapabilityOperationExecutorContext,
    private readonly storage: StorageTargetPayloadV1,
    storageContentHash: string,
  ) {
    this.#binding = inventoryDraftBinding(storage);
    this.#count = stockCountBinding(storage);
    this.#posting = new PostgresInventoryPostingService(
      context.pool,
      Object.freeze({
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
        releaseContentHash: context.releaseContentHash,
        releaseId: context.releaseId,
        releaseOperations: context.projection(
          PROJECTION_FAMILY_IDS.operationCatalog,
        ).payload,
        storageTarget: storage,
        operationCatalog: context.projection(
          PROJECTION_FAMILY_IDS.operationCatalog,
        ).payload,
        surfaceManifest: context.projection(
          PROJECTION_FAMILY_IDS.surfaceManifest,
        ).payload,
        storageTargetContentHash: storageContentHash,
      }),
      Object.freeze({ currentInstant: context.currentInstant }),
    );
  }

  async prepareIssueReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    const draft = await this.#readDraft(
      request,
      request.recordId,
      request.company,
    );
    assertDocumentSource(draft, request.recordId);
    assertDocumentLines(draft);
    // COUNT-BOOKS-1: a release that reviews its transfers reviews an adjustment
    // the same way; in the books that review is what the adjustment books.
    const books =
      draft.kind === 'adjustment'
        ? await this.#previewed(
            request,
            this.#adjusted(draft, request.recordId),
          )
        : null;
    const figures = books?.kind === 'preview' ? books : null;
    const later = await this.#countedLater(request.view, draft);
    return {
      input: {
        ...figures?.carries,
        recordId: request.recordId,
        expectedRevision: draft.currentRevision,
        arguments: {
          company: draft.legalEntityId,
          lineSetDigest: canonicalizeAndHash(
            draft.kind === 'transfer'
              ? transferLines(draft)
              : adjustmentLines(draft),
          ).contentHash,
        },
      },
      summary:
        (draft.kind === 'transfer' ? 'Transfer stock' : 'Adjust stock') +
        (later && '.' + later),
      columns: ['Line', 'Item', 'From', 'To', 'Quantity', 'Unit'],
      rows: draft.lines.map((l) => [
        l.lineNumber,
        l.itemId,
        l.fromLocationId ?? '',
        l.toLocationId ?? '',
        l.quantity,
        l.unitId,
      ]),
      // Refused: the review says why, and Post refuses it again.
      ...(books?.kind === 'refused' && {
        summary: books.asks
          ? 'Something on this document was found and has no known cost, and this review has no place to type one. Enter the product on a stock count instead: its Post asks what one costs. Nothing was posted and stock did not change.'
          : books.message,
      }),
      ...(figures && {
        summary: figures.summary + later,
        columns: figures.columns,
        rows: figures.rows,
      }),
    };
  }

  #previewed(
    request: Omit<TaskStepPreviewRequest, 'recordId' | 'expectedRevision'>,
    document: DifferenceDocument,
  ) {
    return previewDifference(
      this.context,
      request,
      document,
      productNames(this.context, request.view, document.entityId),
      stockHolders(this.context, request.view, document.company),
      translateInventoryPostingError,
    );
  }

  async #readDraft(
    request:
      | RegisteredCapabilityOperationAuthorizationRequest
      | IssueReviewRequest
      | Omit<TaskStepPreviewRequest, 'recordId' | 'expectedRevision'>,
    record: string,
    company: string,
  ) {
    const scope = request.readBackDefinition.legalEntityScope;
    if (!scope || scope.cardinality !== 'exactlyOne') return unavailable();
    if (
      'mayPrepareInCompany' in request &&
      !(await request.mayPrepareInCompany(company))
    )
      return unavailable();
    try {
      const read = await this.context.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: { recordId: record, [scope.operand.parameterId]: company },
      });
      if (
        read.outcome !== 'exact' ||
        !read.records.some((row) => row.recordId === record)
      )
        return unavailable();
    } catch (error) {
      if (
        error instanceof SemanticQueryPolicyDeniedError ||
        (error instanceof ModuleRuntimeInterpreterError &&
          error.code === 'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND')
      )
        return unavailable();
      throw error;
    }
    return hydrateInventoryDraft(
      this.context,
      this.#binding,
      request.context,
      record,
      company,
    );
  }

  async prepareAuthorization(
    request: RegisteredCapabilityOperationAuthorizationRequest,
  ): Promise<RegisteredCapabilityOperationAuthorization> {
    const route = postingRoute(request, this.#binding, this.#count);
    if (route !== 'document') return this.#prepareCount(request, route);
    const input = postingInput(request.input);
    let company: string;
    if (reviewsStockTransfer(request.definition)) {
      const args = isRecord(request.input) && request.input.arguments;
      if (
        !isRecord(args) ||
        typeof args.company !== 'string' ||
        typeof args.lineSetDigest !== 'string'
      )
        return approvalRequired();
      company = requiredUuid(args.company, 'company');
    } else {
      // Older contracts only carry a record id. Discover just its scope before policy.
      const b = this.#binding;
      const header = await withTrustedRequestTransaction(
        this.context.pool,
        request.context,
        (client) =>
          withModuleRuntimeRole(client, () =>
            client.query<{ company: string }>(
              `SELECT ${quoted(b.legalEntityColumn)} AS company FROM ${table(b.transaction)}
           WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(b.transaction.recordIdentity.column)}=$3
             AND ${quoted(b.transaction.archive.archivedAtColumn)} IS NULL`,
              [
                request.context.tenantId,
                request.context.environmentId,
                input.recordId,
              ],
            ),
          ),
      );
      company = header.rows[0]?.company ?? unavailable();
    }
    const draft = await this.#readDraft(request, input.recordId, company);
    const replay = draft.currentRevision === input.expectedRevision + 1;
    if (!replay && draft.currentRevision !== input.expectedRevision) {
      throw inputError('the rendered command revision is no longer current');
    }
    if (!replay) {
      const precondition = evaluateRegisteredOperationPrecondition(
        request.definition.precondition,
        draft.values,
      );
      if (precondition.outcome !== 'holds') {
        throw inputError(
          precondition.outcome === 'unsupported'
            ? 'the posting precondition is not executable'
            : 'the posting precondition does not hold',
        );
      }
    }
    // What the document asks of the kernel is judged here, so a refusal names
    // the document's own mistake before policy and trust work begin.
    assertDocumentSource(draft, input.recordId);
    assertDocumentLines(draft);
    // Advisory: another posting may still land between this read and the
    // kernel's stock lock (owner ruling R3). A replay of a posted opening is
    // not judged again -- it would see its own stock.
    if (!replay && isOpening(draft))
      await assertOpeningIntoEmptyStock(
        this.context,
        this.#binding,
        request.context,
        draft,
      );
    const scope = request.readBackDefinition.legalEntityScope;
    if (!scope || scope.cardinality !== 'exactlyOne') {
      throw inputError('the posting read-back lacks exact legal-entity scope');
    }
    const authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: draft.legalEntityId }),
      legalEntityReadScopeIds: Object.freeze([draft.legalEntityId]),
      readBackArguments: Object.freeze({
        [scope.operand.parameterId]: draft.legalEntityId,
        recordId: input.recordId,
      }),
    });
    this.#prepared.set(
      authorization,
      Object.freeze({
        definition: request.definition,
        draft,
        input,
        inputDigest: request.inputDigest,
        readBackDefinition: request.readBackDefinition,
        view: request.view,
      }),
    );
    return authorization;
  }

  /**
   * STOCK-COUNTS: a count's command is authorized on the count as stored: its
   * legal entity is the read-back scope. Whether the command is a replay is
   * the receipt's to decide, never the count's revision: a command that
   * committed and is retried under its key replays after any later
   * transition (review round 1). So preparation refuses only a revision the
   * count never had; the current revision, state and precondition are judged
   * where a new execution runs -- under the count's row lock in the route,
   * and by the kernel for Post, which finds the receipt first and then
   * requires the reviewed count at exactly the shown revision.
   *
   * One exception, for Post's refusal only: a Post at the count's current
   * revision cannot have committed (a committed Post moved the count one
   * revision on), so it is a new execution, and its declared precondition is
   * judged here, before policy and trust work, as it was before round 1.
   */
  async #prepareCount(
    request: RegisteredCapabilityOperationAuthorizationRequest,
    command: StockCountCommand,
  ): Promise<RegisteredCapabilityOperationAuthorization> {
    const takeOut = this.#takenOut(request, command === 'reopen');
    const input = {
      ...postingInput(request.input),
      ...(takeOut && { takeOut: takeOut.lines }),
    };
    const hydrated = await hydrateStockCount(
      this.context,
      this.#count!,
      request.context,
      input.recordId,
    );
    if (input.expectedRevision > hydrated.currentRevision) {
      throw inputError('the rendered command revision is no longer current');
    }
    if (
      command === 'post' &&
      input.expectedRevision === hydrated.currentRevision
    ) {
      const precondition = evaluateRegisteredOperationPrecondition(
        request.definition.precondition,
        hydrated.values,
      );
      if (precondition.outcome !== 'holds') {
        throw inputError(
          precondition.outcome === 'unsupported'
            ? 'the count precondition is not executable'
            : 'the count precondition does not hold',
        );
      }
    }
    const scope = request.readBackDefinition.legalEntityScope;
    if (!scope || scope.cardinality !== 'exactlyOne') {
      throw inputError('the count read-back lacks exact legal-entity scope');
    }
    const authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: hydrated.legalEntityId }),
      legalEntityReadScopeIds: Object.freeze([hydrated.legalEntityId]),
      readBackArguments: Object.freeze({
        [scope.operand.parameterId]: hydrated.legalEntityId,
        recordId: input.recordId,
      }),
      ...(takeOut && { alsoNeeds: takeOut.needs }),
    });
    this.#prepared.set(
      authorization,
      Object.freeze({
        count: Object.freeze({ command, hydrated }),
        definition: request.definition,
        draft: null,
        input,
        inputDigest: request.inputDigest,
        readBackDefinition: request.readBackDefinition,
        view: request.view,
      }),
    );
    return authorization;
  }

  /** COUNT-ORDER-2: the lines this press takes out, and what else a person
   * needs for it: a line was always removed by who may return the count to
   * counting, remove a line and review it again. */
  #takenOut(
    request: Pick<
      RegisteredCapabilityOperationAuthorizationRequest,
      'input' | 'view'
    >,
    reopens: boolean,
  ): { readonly lines: LinesTakenOut; readonly needs: string[] } | null {
    const asked = isRecord(request.input)
      ? request.input[LINES_TAKEN_OUT]
      : undefined;
    if (asked === undefined) return null;
    const lines = parseLinesTakenOut(asked);
    const by = this.#removing(request.view);
    if (!reopens || !lines || !by)
      throw inputError('the lines to take out are not stated');
    return {
      lines: { lines, archiveOperationId: by.archive, storage: this.storage },
      needs: [by.archive, by.review],
    };
  }

  /** The actions of this release that take a line out; null without one. */
  #removing(view: TaskStepPreviewRequest['view']) {
    const { count, line } = this.#count!;
    const active = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).filter((operation) => operation.lifecycle === 'active');
    const command = (name: 'reopen' | 'review') =>
      active.find(
        (operation) =>
          operation.effect.kind === 'registeredCapabilityEffect' &&
          legacyInventoryRoute(
            operation as Parameters<typeof legacyInventoryRoute>[0],
            count.entityId,
            () => true,
          ) === name,
      )?.operationId;
    const archive = active.find(
      ({ effect }) =>
        effect.kind === 'archiveRecordEffect' &&
        effect.entity.targetId === line.entityId,
    )?.operationId;
    const [reopen, review] = [command('reopen'), command('review')];
    return archive && reopen && review ? { archive, reopen, review } : null;
  }

  /** The lines a refusal names, as a button: the others can then be posted. */
  #waysOut(
    request: TaskStepPreviewRequest,
    document: DifferenceDocument,
    refused: InventoryPostingError,
  ): { readonly ways?: readonly StepWayOut[] } {
    const stated = refused.details[WAY_OUT];
    const by = stated ? this.#removing(request.view) : null;
    if (!stated || !by) return {};
    const { lines, named } = JSON.parse(stated) as LinesWayOut;
    const out = document.lines.filter((line) => lines.includes(line.number));
    const left = document.lines.length - out.length;
    if (out.length !== lines.length || left === 0) return {};
    return {
      ways: [
        {
          label: `Take out ${named}`,
          operationId: by.reopen,
          input: {
            recordId: request.recordId,
            expectedRevision: request.expectedRevision,
            [LINES_TAKEN_OUT]: out.map(({ id }) => id),
          },
          needs: [by.archive, by.review],
          done: `Taken out of this count: ${named}. ${othersKeep(left)} Nothing is posted yet.`,
        },
      ],
    };
  }

  async execute(
    request: RegisteredCapabilityOperationExecutionRequest,
  ): Promise<SemanticOperationResultEnvelope> {
    const route = postingRoute(request, this.#binding, this.#count);
    const prepared = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    if (
      !prepared ||
      prepared.definition !== request.definition ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition ||
      prepared.view !== request.view
    ) {
      throw inputError(
        'the posting authorization is not bound to this execution',
      );
    }
    if (route !== 'document') return this.#executeCount(request, prepared);
    const { input } = prepared;
    const draft = prepared.draft;
    if (!draft || prepared.count) {
      throw inputError(
        'the posting authorization is not bound to this execution',
      );
    }
    // One route, two kernel commands: the stored type decides which (ADR-0027
    // amendment 2026-09-30). The kernel keeps every transfer rule.
    const command =
      draft.kind === 'transfer'
        ? ({
            kind: 'transfer',
            command: transferCommand(request, input, draft),
          } as const)
        : ({
            kind: 'adjustment',
            command: adjustmentCommand(request, input, draft),
          } as const);
    const actor = await this.context.actorIssuer.issue(request.context);
    // COUNT-BOOKS-1: scrap, damage or something found, in the books.
    const difference =
      command.kind === 'adjustment' ? this.#adjusted(draft) : null;
    const post = async () =>
      command.kind === 'transfer'
        ? this.#posting.postTransfer(
            request.context,
            actor,
            command.command,
            request.view.pointer,
            await transferApproval(
              this.context,
              request,
              this.#transferred(draft),
            ),
          )
        : this.#posting.postAdjustment(
            request.context,
            actor,
            command.command,
            request.view.pointer,
            await this.#approval(request, difference!),
          );
    // MOVE-IN-BOOKS-1: a transfer in the books says why its day is closed.
    const posted = await (difference
      ? post().catch(this.#refusedDifference(request, difference))
      : post().catch(async (error: unknown) => {
          throw !request.definition.stockBinding &&
            (await companyKeepsStockInBooks(
              this.context,
              request,
              draft.legalEntityId,
            ).catch(() => false))
            ? transferRefusal(error)
            : error;
        }));
    let readBack;
    try {
      readBack = await this.context.queryGateway.invoke(request.view, {
        arguments: request.authorization.readBackArguments,
        queryId: request.readBackDefinition.queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      });
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) {
        return postingResult(request, posted, null);
      }
      throw error;
    }
    const record = readBack.records.find(
      (candidate) => candidate.recordId === input.recordId,
    );
    if (readBack.outcome !== 'exact' || !record) {
      throw inputError('the posted transaction did not read back exactly');
    }
    return postingResult(request, posted, record);
  }

  /** The yes: for the books where this company keeps its stock there, else
   * whatever the release itself declares, as before. */
  async #approval(
    request: RegisteredCapabilityOperationExecutionRequest,
    document: DifferenceDocument,
  ): Promise<LegacyStockApproval> {
    const declared = legacyStockApproval(this.context, request);
    const difference = await differenceApproval(
      this.context,
      request,
      document,
    );
    return difference
      ? { ...difference, lineSetDigest: declared?.lineSetDigest }
      : declared;
  }

  async #counted(
    request: Pick<TaskStepPreviewRequest, 'context'>,
    count: HydratedStockCount,
  ): Promise<DifferenceDocument> {
    const type = count.values[this.#count!.countTypeFieldId];
    const openingAt =
      count.kind === 'reversal' ||
      (count.kind === 'initial' && type === this.#count!.openingType)
        ? await stockOpeningAt(
            this.context,
            request,
            count.legalEntityId,
            count.kind === 'reversal' ? count.supersedesStockCountId : null,
          )
        : null;
    return {
      ...(openingAt && { openingAt }),
      company: count.legalEntityId,
      effect: count.kind === 'initial' ? 'count' : 'correction',
      entityId: this.#count!.count.entityId,
      recordId: count.recordId,
      effectiveAt: null,
      countedAt: count.countedAt,
      reversal: count.kind === 'reversal',
      opening: false,
      lines: count.lines.map((line) => ({
        id: line.stockCountLineId,
        number: line.lineNumber,
        itemId: line.itemId,
        locationId: count.locationId,
        unitId: line.unitId,
        quantity: line.varianceQuantity,
        trackingNumber: line.trackingNumber,
      })),
    };
  }

  #transferred(draft: HydratedAdjustmentDraft): BookedTransfer {
    return {
      company: draft.legalEntityId,
      entityId: this.#binding.transaction.entityId,
      effectiveAt: momentOf(draft),
      lines: transferLines(draft),
    };
  }

  #adjusted(
    draft: HydratedAdjustmentDraft,
    recordId?: string,
  ): DifferenceDocument {
    return {
      ...(recordId !== undefined && { recordId }),
      company: draft.legalEntityId,
      effect: 'adjustment',
      entityId: this.#binding.transaction.entityId,
      effectiveAt: momentOf(draft),
      reversal: false,
      opening: isOpening(draft),
      lines: adjustmentLines(draft).map((line) => ({
        id: line.transactionLineId,
        number: line.sourceLine,
        itemId: line.itemId,
        locationId: line.locationId,
        unitId: line.unitId,
        quantity: line.quantityDelta,
        trackingNumber:
          'trackingNumber' in line ? (line.trackingNumber ?? null) : null,
      })),
    };
  }

  /** COUNT-BOOKS-1: in the books, a refusal says what to do. Elsewhere every
   * refusal stays what it was. */
  #refusedDifference(
    request: RegisteredCapabilityOperationExecutionRequest,
    document: DifferenceDocument,
  ) {
    return async (error: unknown): Promise<never> => {
      throw (await companyKeepsStockInBooks(
        this.context,
        request,
        document.company,
      ).catch(() => false))
        ? await differenceRefusal(
            error,
            document,
            productNames(this.context, request.view, document.entityId),
            stockHolders(this.context, request.view, document.company),
          )
        : error;
    };
  }

  /** COUNT-ORDER-1, COUNT-ORDER-2: what Post itself would refuse because of
   * what happened since this count was made, in its words, before the yes. */
  async #overtaken(
    request: Pick<TaskStepPreviewRequest, 'context' | 'view'>,
    document: DifferenceDocument,
    hydrated: HydratedStockCount,
  ): Promise<InventoryPostingError | null> {
    const expected = new Map(
      hydrated.lines.map((line) => [
        line.stockCountLineId,
        line.expectedQuantity,
      ]),
    );
    const count: Omit<OvertakenCount, 'bookedAt'> = {
      company: document.company,
      locationId: hydrated.locationId,
      countedAt: hydrated.countedAt,
      takesBack: document.reversal ? hydrated.supersedesStockCountId : null,
      lines: document.lines.map((line) => ({
        line: line.number,
        itemId: line.itemId,
        trackingNumber: line.trackingNumber,
        expected: expected.get(line.id) ?? '0',
        difference: line.quantity,
      })),
    };
    // Booked at the press, or where opening stock stands.
    const now = this.context.currentInstant();
    const bookedAt =
      document.openingAt ??
      (now > hydrated.countedAt ? now : hydrated.countedAt);
    const error = await withTrustedRequestTransaction(
      this.context.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () =>
          overtakenError(
            client,
            {
              counts: postedCountsOf(this.storage),
              moves: stockMovesOf(this.storage),
            },
            request.context,
            {
              ...count,
              bookedAt: (await stockInBooks(client, count.company))
                ? bookedAt
                : null,
            },
          ),
        ),
    );
    return error && this.#overtakenWords(error, request.view, count.company);
  }

  /** The later count, or what moved, by name to a person who may read it. */
  async #overtakenWords(
    error: unknown,
    view: TaskStepPreviewRequest['view'],
    company: string,
  ): Promise<InventoryPostingError | null> {
    const at = [
      error,
      this.context,
      view,
      postedCountsOf(this.storage),
      this.storage,
      company,
    ] as const;
    return (await overtakenRefusal(...at)) ?? (await movedSinceRefusal(...at));
  }

  /** COUNT-ORDER-1: what this document moves that was counted since. */
  #countedLater(
    view: TaskStepPreviewRequest['view'],
    draft: HydratedAdjustmentDraft,
  ): Promise<string> {
    return countedLaterWords(
      this.context,
      view,
      postedCountsOf(this.storage),
      draft.legalEntityId,
      momentOf(draft),
      draft.lines.flatMap(
        ({ itemId, trackingNumber, fromLocationId, toLocationId }) =>
          [fromLocationId, toLocationId].flatMap((locationId) =>
            locationId ? [{ itemId, trackingNumber, locationId }] : [],
          ),
      ),
    );
  }

  /** The same outside the books, where Post asks for no figures: a review only
   * when there is something to say. Lines that are wrong are Post's to name. */
  async #movedBefore(
    request: TaskStepPreviewRequest,
    draft: HydratedAdjustmentDraft,
    later: string,
  ): Promise<TaskStepPreview | null> {
    if (!later) return null;
    try {
      assertDocumentLines(draft);
    } catch (error) {
      if (error instanceof InventoryPostingError) return null;
      throw error;
    }
    const nameOf = productNames(
      this.context,
      request.view,
      this.#binding.transaction.entityId,
    );
    return {
      kind: 'preview',
      summary: later.trim(),
      columns: ['Line', 'Product', 'Quantity'],
      rows: await Promise.all(
        draft.lines.map(async (line) => [
          line.lineNumber,
          await nameOf(line.itemId),
          `${line.quantity} ${line.unitId}`,
        ]),
      ),
    };
  }

  /** COUNT-BOOKS-1: what Post of a count or adjustment would book; null
   * outside the books and for every other command. */
  async previewTaskStep(
    request: TaskStepPreviewRequest,
  ): Promise<TaskStepPreview | null> {
    const route = postingRoute(request, this.#binding, this.#count);
    let document: DifferenceDocument;
    let revision: number;
    let later = '';
    if (route === 'post') {
      const count = await hydrateStockCount(
        this.context,
        this.#count!,
        request.context,
        request.recordId,
      );
      if (count.state !== this.#count!.states.reviewed) return null;
      revision = count.currentRevision;
      document = await this.#counted(request, count);
      const refused =
        document.company === request.company &&
        revision === request.expectedRevision
          ? await this.#overtaken(request, document, count)
          : null;
      if (refused)
        return {
          kind: 'refused',
          message: refused.details.sentence!,
          ...this.#waysOut(request, document, refused),
        };
    } else if (route === 'document') {
      const draft = await this.#readDraft(
        request,
        request.recordId,
        request.company,
      );
      if (draft.currentRevision === request.expectedRevision)
        later = await this.#countedLater(request.view, draft);
      if (draft.kind === 'transfer') {
        if (
          draft.currentRevision !== request.expectedRevision ||
          !(await companyKeepsStockInBooks(
            this.context,
            request,
            draft.legalEntityId,
          ))
        )
          return this.#movedBefore(request, draft, later);
        const { entityId } = this.#binding.transaction;
        // Lines a person has still to put right are named by Post itself.
        try {
          assertDocumentLines(draft);
        } catch (error) {
          if (error instanceof InventoryPostingError) return null;
          throw error;
        }
        return alsoSaid(
          await previewTransfer(
            this.context,
            request,
            this.#transferred(draft),
            productNames(this.context, request.view, entityId),
            placeNames(this.context, request.view, entityId),
            translateInventoryPostingError,
          ),
          later,
        );
      }
      if (draft.kind !== 'adjustment') return null;
      // Asked before the lines are judged: outside the books the refusal of
      // Post itself names the mistake, as it always did.
      if (
        !(await companyKeepsStockInBooks(
          this.context,
          request,
          draft.legalEntityId,
        ))
      ) {
        // FIRST-STOCK-1: the first opening stock says what is still to choose.
        if (
          isOpening(draft) &&
          draft.legalEntityId === request.company &&
          draft.currentRevision === request.expectedRevision
        ) {
          // A mistake on it is named by Post itself.
          try {
            assertDocumentLines(draft);
          } catch (error) {
            if (error instanceof InventoryPostingError) return null;
            throw error;
          }
          const opening = this.#adjusted(draft, request.recordId);
          const told = await this.#told(
            request,
            opening,
            await this.#firstStock(request, opening),
          );
          if (told) return alsoSaid(told, later);
        }
        return this.#movedBefore(request, draft, later);
      }
      try {
        assertDocumentLines(draft);
      } catch (error) {
        if (!(error instanceof InventoryPostingError)) throw error;
        const said = error.message.slice(error.code.length + 2);
        return {
          kind: 'refused',
          message: `${said.charAt(0).toUpperCase()}${said.slice(1)}. Nothing was posted and stock did not change.`,
        };
      }
      revision = draft.currentRevision;
      document = this.#adjusted(draft, request.recordId);
    } else return null;
    if (
      document.company !== request.company ||
      revision !== request.expectedRevision
    )
      return null;
    const preview = await this.#previewed(request, document);
    if (route !== 'post' || preview?.kind === 'refused')
      return alsoSaid(preview, later);
    // WAITING-STOCK-1: whose hold of free stock gives way to what is missing.
    // MOVE-IN-1: and who gets what opening stock brings.
    const leaving = leavingOf(document.lines);
    const at = [
      this.context,
      request.view,
      this.storage,
      document.company,
    ] as const;
    const giving =
      ((await givingWayWords(...at, leaving))?.words ?? '') +
      (document.openingAt && !document.reversal
        ? await servingWords(
            ...at,
            leaving.map((one) => ({ ...one, quantity: -one.quantity })),
          )
        : '');
    if (preview)
      return giving
        ? { ...preview, summary: preview.summary + giving }
        : preview;
    const first = document.reversal
      ? null
      : await this.#firstStock(request, document);
    return this.#told(
      request,
      document,
      `${first ?? ''}${giving && first ? ' ' : ''}${giving.trim()}`,
    );
  }

  #firstStock(
    request: TaskStepPreviewRequest,
    { company }: DifferenceDocument,
  ) {
    return firstStockWords(this.context, request, this.storage, company);
  }

  /** What has to be said before a yes that books nothing; null: nothing. */
  async #told(
    request: TaskStepPreviewRequest,
    document: DifferenceDocument,
    words: string | null,
  ): Promise<TaskStepPreview | null> {
    if (!words) return null;
    const nameOf = productNames(this.context, request.view, document.entityId);
    return {
      kind: 'preview',
      summary: words,
      columns: ['Line', 'Product', 'Difference'],
      rows: await Promise.all(
        document.lines.map(async (line) => [
          line.number,
          await nameOf(line.itemId),
          `${line.quantity} ${line.unitId}`,
        ]),
      ),
    };
  }

  /** COUNT-BOOKS-1: a count or an adjustment of a company with stock in its
   * books; a transfer books nothing. A document that does not exist yet may
   * become either, so it counts as one that does. */
  async showsFiguresFirst(
    request: Parameters<
      NonNullable<RegisteredCapabilityOperationExecutor['showsFiguresFirst']>
    >[0],
  ): Promise<boolean> {
    const route = postingRoute(request, this.#binding, this.#count);
    if (route !== 'post' && route !== 'document') return false;
    if (
      !(await companyKeepsStockInBooks(this.context, request, request.company))
    )
      return false;
    return (
      route === 'post' ||
      request.recordId === null ||
      (await this.#readDraft(request, request.recordId, request.company))
        .kind === 'adjustment'
    );
  }

  /**
   * STOCK-COUNTS: Start and Review change the count as accepted mutations;
   * Post hands the reviewed count, exactly as stored, to the posting kernel.
   * Each reads the count back under current policy.
   */
  async #executeCount(
    request: RegisteredCapabilityOperationExecutionRequest,
    prepared: PreparedInventoryPosting,
  ): Promise<SemanticOperationResultEnvelope> {
    const count = prepared.count;
    if (
      !count ||
      count.command !== postingRoute(request, this.#binding, this.#count)
    ) {
      throw inputError(
        'the count authorization is not bound to this execution',
      );
    }
    const { input } = prepared;
    const document = await this.#counted(request, count.hydrated);
    const post = async () =>
      this.#posting.postStockCount(
        request.context,
        await this.context.actorIssuer.issue(request.context),
        stockCountPostingCommand(request, input, count.hydrated),
        request.view.pointer,
        await this.#approval(request, document),
      );
    const named = async (error: unknown): Promise<never> => {
      throw (
        (await this.#overtakenWords(
          error,
          request.view,
          count.hydrated.legalEntityId,
        )) ?? error
      );
    };
    // Its lines are the ones of the count it takes back, which Review derives:
    // told here already, and asked again by Post under the stock locks.
    const { hydrated } = count;
    if (
      count.command === 'review' &&
      document.reversal &&
      hydrated.supersedesStockCountId !== null &&
      hydrated.currentRevision === input.expectedRevision
    ) {
      const original = await hydrateStockCount(
        this.context,
        this.#count!,
        request.context,
        hydrated.supersedesStockCountId,
      );
      const refused =
        original.legalEntityId === document.company
          ? await this.#overtaken(
              request,
              {
                ...document,
                lines: (await this.#counted(request, original)).lines,
              },
              hydrated,
            )
          : null;
      if (refused) throw refused;
    }
    const trust =
      count.command === 'post'
        ? (
            await post()
              // Opening stock has the records that wait, a cancelled one has its
              // own and wants another: PostgreSQL ends one, whole; it goes again.
              .catch((error: unknown) => {
                if (
                  !(error instanceof InventoryPostingError) ||
                  error.details.sqlstate !== '40P01'
                )
                  throw error;
                deadlockRetryNotice.getStore()?.(error);
                return post();
              })
              .catch(named)
              .catch(this.#refusedDifference(request, document))
          ).trust
        : await executeStockCountChange(
            this.context,
            this.#count!,
            stockMovesOf(this.storage),
            request,
            count.command,
            input,
            count.hydrated.legalEntityId,
          ).catch(named);
    let readBack;
    try {
      readBack = await this.context.queryGateway.invoke(request.view, {
        arguments: request.authorization.readBackArguments,
        queryId: request.readBackDefinition.queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      });
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) {
        return postingResult(request, { trust }, null);
      }
      throw error;
    }
    const record = readBack.records.find(
      (candidate) => candidate.recordId === input.recordId,
    );
    if (readBack.outcome !== 'exact' || !record) {
      throw inputError('the stock count did not read back exactly');
    }
    return postingResult(request, { trust }, record);
  }
}

/** One more sentence on what a review says; a refusal stays what it is. */
const alsoSaid = (
  preview: TaskStepPreview | null,
  more: string,
): TaskStepPreview | null =>
  preview?.kind === 'preview' && more
    ? { ...preview, summary: preview.summary + more }
    : preview;

function postingResult(
  request: RegisteredCapabilityOperationExecutionRequest,
  posted: {
    readonly trust: {
      readonly changeDocumentId: string;
      readonly domainEventId: string;
      readonly invocationId: string;
      readonly outboxId: string;
    };
  },
  readBack: SemanticOperationResultEnvelope['readBack'],
): SemanticOperationResultEnvelope {
  return Object.freeze({
    kind: 'semanticOperationResult',
    operationId: request.definition.operationId,
    outcome: 'succeeded',
    readBack,
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    trust: Object.freeze({
      changeDocumentId: posted.trust.changeDocumentId,
      domainEventId: posted.trust.domainEventId,
      invocationId: posted.trust.invocationId,
      outboxId: posted.trust.outboxId,
    }),
    unsupportedReason: null,
  });
}

/** Inventory owns the sole adapter from its registered capability to posting. */
export const INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY = Object.freeze({
  capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
  verificationRefusal: INVENTORY_POSTING_VERIFICATION_REFUSAL,
  create(context) {
    const projection = context.projection(PROJECTION_FAMILY_IDS.storageTarget);
    const storage = storageTarget(projection.payload);
    const document = new DocumentStockExecutor(
      context,
      storage,
      projection.contentHash,
    );
    const catalog = context.projection(
      PROJECTION_FAMILY_IDS.operationCatalog,
    ).payload;
    const hasLegacy =
      isRecord(catalog) &&
      Array.isArray(catalog.operations) &&
      catalog.operations.some(
        (op) =>
          isRecord(op) &&
          isRecord(op.effect) &&
          isRecord(op.effect.capability) &&
          op.effect.capability.targetId === INVENTORY_POSTING_CAPABILITY_ID &&
          !Object.hasOwn(op, 'documentPosting') &&
          op.lifecycle === 'active',
      );
    let legacy = hasLegacy
      ? new InventoryPostingCapabilityExecutor(
          context,
          storage,
          projection.contentHash,
        )
      : undefined;
    function executorFor(definition: RegisteredCapabilityOperationDefinition) {
      if (Object.hasOwn(definition, 'documentPosting')) return document;
      return (legacy ??= new InventoryPostingCapabilityExecutor(
        context,
        storage,
        projection.contentHash,
      ));
    }
    return {
      capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
      prepareIssueReview(request) {
        return executorFor(request.definition).prepareIssueReview(request);
      },
      async prepareAuthorization(request) {
        return executorFor(request.definition).prepareAuthorization(request);
      },
      async execute(request) {
        return executorFor(request.definition).execute(request);
      },
      async showsFiguresFirst(request) {
        const executor = executorFor(request.definition);
        return executor instanceof InventoryPostingCapabilityExecutor
          ? executor.showsFiguresFirst(request)
          : false;
      },
      async previewTaskStep(request) {
        const executor = executorFor(request.definition);
        return executor instanceof InventoryPostingCapabilityExecutor
          ? executor.previewTaskStep(request)
          : null;
      },
    };
  },
} satisfies PostgresCapabilityOperationExecutorFactory);

/**
 * Which route an operation of the posting capability takes: a stock
 * document's Post reads back as its transaction; a stock count's command
 * (STOCK-COUNTS) reads back as the count. Anything else is not an admitted
 * operation.
 */
function postingRoute(
  request:
    | RegisteredCapabilityOperationAuthorizationRequest
    | RegisteredCapabilityOperationExecutionRequest
    | Pick<TaskStepPreviewRequest, 'definition' | 'readBackDefinition'>,
  binding: InventoryDraftBinding,
  count: StockCountBinding | null,
): 'document' | StockCountCommand {
  if (
    request.definition.effect.capability.targetId ===
    INVENTORY_POSTING_CAPABILITY_ID
  ) {
    const readBack = request.readBackDefinition;
    const route = legacyInventoryRoute(
      request.definition,
      readBack.sourceEntityId,
      (id, entityId) =>
        !!count &&
        [count.count, count.line].some(
          (entity) =>
            entity.entityId === entityId &&
            entity.columns.some((column) => column.canonicalFieldId === id),
        ),
    );
    if (
      readBack.queryId === request.definition.readBackQueryId &&
      readBack.queryType === 'get' &&
      route &&
      readBack.sourceEntityId ===
        (route === 'document'
          ? binding.transaction.entityId
          : count?.count.entityId)
    )
      return route;
  }
  throw inputError(
    'the posting capability route is not the admitted operation',
  );
}

/**
 * What an adjustment and a transfer command share: the admitted decision, the
 * stored effective time and reason, and the document itself as the posting
 * source -- the pair the editor stored at first save and the source check
 * compared -- so a replay derives the identical command.
 */
function commandEnvelope(
  request: RegisteredCapabilityOperationExecutionRequest,
  input: { readonly expectedRevision: number; readonly recordId: string },
  draft: HydratedAdjustmentDraft,
) {
  return {
    authorization: Object.freeze({
      decision: 'ALLOW' as const,
      evaluatorVersion: request.policyEvaluatorVersion,
      policyVersion: request.policyVersion,
    }),
    channel: request.channel,
    effectiveAt: momentOf(draft),
    idempotencyKey: request.idempotencyKey,
    legalEntityId: draft.legalEntityId,
    reason: Object.freeze({
      code: reasonCode(draft) ?? '',
      narrative: nullableText(
        draft.values[
          fieldId(draft.values, 'inventory_transaction_reason_narrative')
        ],
      ),
    }),
    sourceId: input.recordId,
    sourceRevision: input.expectedRevision,
    sourceType: DOCUMENT_SOURCE_TYPE,
    stockDimensionSetVersion: 'v1' as const,
    transactionId: input.recordId,
  };
}

function adjustmentCommand(
  request: RegisteredCapabilityOperationExecutionRequest,
  input: { readonly expectedRevision: number; readonly recordId: string },
  draft: HydratedAdjustmentDraft,
): InventoryAdjustmentPostingCommandV1 {
  return Object.freeze({
    ...commandEnvelope(request, input, draft),
    lines: adjustmentLines(draft),
  });
}

function adjustmentLines(draft: HydratedAdjustmentDraft) {
  return Object.freeze(
    draft.lines.map((line) => {
      const negative = line.quantity.startsWith('-');
      const locationId = negative ? line.fromLocationId : line.toLocationId;
      if (!locationId) {
        throw inputError(
          'an adjustment line does not name the location implied by its sign',
        );
      }
      return Object.freeze({
        itemId: line.itemId,
        locationId,
        quantityDelta: line.quantity,
        sourceLine: line.lineNumber,
        ...trackingOf(line),
        transactionLineId: line.transactionLineId,
        unitId: line.unitId,
      });
    }),
  );
}

/** Each line moves its quantity out of From and into To, in one posting. */
function transferCommand(
  request: RegisteredCapabilityOperationExecutionRequest,
  input: { readonly expectedRevision: number; readonly recordId: string },
  draft: HydratedAdjustmentDraft,
): InventoryTransferPostingCommandV1 {
  return Object.freeze({
    ...commandEnvelope(request, input, draft),
    lines: transferLines(draft),
  });
}

function transferLines(draft: HydratedAdjustmentDraft) {
  return Object.freeze(
    draft.lines.map((line) => {
      if (!line.fromLocationId || !line.toLocationId) {
        throw inputError('a transfer line does not name both locations');
      }
      return Object.freeze({
        fromLocationId: line.fromLocationId,
        itemId: line.itemId,
        quantity: line.quantity,
        sourceLine: line.lineNumber,
        toLocationId: line.toLocationId,
        ...trackingOf(line),
        transactionLineId: line.transactionLineId,
        unitId: line.unitId,
      });
    }),
  );
}

/** LOT-SERIAL-1: an untracked line keeps the command shape it always had. */
function trackingOf(line: { readonly trackingNumber: string | null }) {
  return line.trackingNumber === null
    ? {}
    : { trackingNumber: line.trackingNumber };
}

function reasonCode(draft: HydratedAdjustmentDraft): string | null {
  return nullableText(
    draft.values[fieldId(draft.values, 'inventory_transaction_reason_code')],
  );
}

/** The moment the document states its stock moved. */
function momentOf(draft: HydratedAdjustmentDraft): string {
  return requiredInstant(
    draft.values[fieldId(draft.values, 'inventory_transaction_effective_at')],
    'effectiveAt',
  );
}

function isOpening(draft: HydratedAdjustmentDraft): boolean {
  return reasonCode(draft) === OPENING_REASON;
}

/**
 * A stock document posts only as itself. The kernel matches the stored source
 * pair to the command's, so a draft naming another source could never post;
 * it is refused here by name instead of as a state conflict.
 */
function assertDocumentSource(
  draft: HydratedAdjustmentDraft,
  recordId: string,
): void {
  const type =
    draft.values[fieldId(draft.values, 'inventory_transaction_source_type')];
  const id =
    draft.values[fieldId(draft.values, 'inventory_transaction_source_id')];
  if (
    type !== DOCUMENT_SOURCE_TYPE ||
    typeof id !== 'string' ||
    id.toLowerCase() !== recordId
  ) {
    throw inputError('the draft does not name itself as its posting source');
  }
}

/**
 * The kernel pins each line's columns to what it does, so a wrong column is
 * named here: a negative adjustment takes stock from its From location, a
 * positive one adds it at its To location, and a transfer names two distinct
 * locations and moves a quantity above zero. Opening stock (ruling R3) is an
 * adjustment that only adds.
 */
function assertDocumentLines(draft: HydratedAdjustmentDraft): void {
  const opening = isOpening(draft);
  if (opening && draft.kind !== 'adjustment') {
    throw inputError('opening stock is recorded as an adjustment');
  }
  for (const line of draft.lines) {
    const label = `line ${line.lineNumber}`;
    const negative = line.quantity.startsWith('-');
    const positive = !negative && line.quantity !== '0';
    if (draft.kind === 'transfer') {
      if (
        !line.fromLocationId ||
        !line.toLocationId ||
        line.fromLocationId === line.toLocationId
      ) {
        throw inputError(
          `${label}: a transfer takes stock from its From location to a different To location`,
        );
      }
      if (!positive) {
        throw inputError(`${label}: a transfer moves a quantity above zero`);
      }
      continue;
    }
    if (opening && !positive) {
      throw inputError(`${label}: opening stock only adds stock`);
    }
    if (negative && (!line.fromLocationId || line.toLocationId)) {
      throw inputError(
        `${label}: a negative adjustment takes stock from its From location and names no To location`,
      );
    }
    if (!negative && (!line.toLocationId || line.fromLocationId)) {
      throw inputError(
        `${label}: a positive adjustment adds stock at its To location and names no From location`,
      );
    }
  }
}

/**
 * Opening stock goes only where the item has none yet at that location in
 * this company. Read before the kernel's stock lock, so it is advisory: a
 * posting landing in between is not seen (the guarantee is a later Critical
 * packet's). Reserved stock needs on-hand, so an empty balance is unreserved.
 */
async function assertOpeningIntoEmptyStock(
  context: PostgresCapabilityOperationExecutorContext,
  binding: InventoryDraftBinding,
  requestContext: RegisteredCapabilityOperationExecutionRequest['context'],
  draft: HydratedAdjustmentDraft,
): Promise<void> {
  const balance = binding.balance;
  await withTrustedRequestTransaction(context.pool, requestContext, (client) =>
    withModuleRuntimeRole(client, async () => {
      for (const line of draft.lines) {
        const stored = await client.query<{ quantity: unknown }>(
          `SELECT ${quoted(balance.postedQuantity)}::text AS quantity
             FROM ${table(balance.entity)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${quoted(balance.legalEntityColumn)} = $3
              AND ${quoted(balance.itemId)}::text = $4
              AND ${quoted(balance.locationId)}::text = $5
              AND ${quoted(balance.entity.archive.archivedAtColumn)} IS NULL`,
          [
            requestContext.tenantId,
            requestContext.environmentId,
            draft.legalEntityId,
            line.itemId,
            line.toLocationId,
          ],
        );
        if (
          stored.rows.some(
            (row) => canonicalDecimal(row.quantity, 'posted quantity') !== '0',
          )
        ) {
          throw inputError(
            `line ${line.lineNumber}: opening stock goes only where the item has none yet`,
          );
        }
      }
    }),
  );
}

async function hydrateInventoryDraft(
  context: PostgresCapabilityOperationExecutorContext,
  binding: InventoryDraftBinding,
  requestContext: RegisteredCapabilityOperationExecutionRequest['context'],
  recordId: string,
  company: string,
): Promise<HydratedAdjustmentDraft> {
  return withTrustedRequestTransaction(context.pool, requestContext, (client) =>
    withModuleRuntimeRole(client, async () => {
      const fields = binding.transaction.columns;
      const header = await client.query<Record<string, unknown>>(
        `SELECT ${quoted(binding.transaction.recordIdentity.column)}::text AS "recordId",
              ${quoted(binding.transaction.optimisticRevision.column)}::integer AS "revision",
              ${quoted(binding.legalEntityColumn)}::text AS "legalEntityId",
              ${fields.map((column, index) => `${quoted(column.physicalName)} AS ${quoted(`field_${String(index)}`)}`).join(',\n              ')}
         FROM ${table(binding.transaction)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(binding.transaction.recordIdentity.column)} = $3 AND ${quoted(binding.legalEntityColumn)} = $4
          AND ${quoted(binding.transaction.archive.archivedAtColumn)} IS NULL`,
        [
          requestContext.tenantId,
          requestContext.environmentId,
          recordId,
          company,
        ],
      );
      const row = header.rows[0];
      if (!row || header.rows.length !== 1) {
        return unavailable();
      }
      const values: Record<string, ImmutableJsonValue> = {};
      fields.forEach((column, index) => {
        values[column.canonicalFieldId] = immutableDatabaseValue(
          row[`field_${String(index)}`],
        );
      });
      const typeValue =
        values[canonicalFieldId(fields, 'inventory_transaction_type')];
      const kind =
        typeof typeValue !== 'string'
          ? null
          : typeValue.endsWith(':option.inventory_transaction_type_adjustment')
            ? ('adjustment' as const)
            : typeValue.endsWith(':option.inventory_transaction_type_transfer')
              ? ('transfer' as const)
              : null;
      // The first refusal release verification's probe meets, byte for byte
      // the factory's declaration (its probe draft is a goods receipt).
      if (!kind) {
        throw inputError(
          'only adjustment and transfer drafts are admitted by this route',
        );
      }
      const lineResult = await client.query<Record<string, unknown>>(
        `SELECT ${quoted(binding.line.recordIdentity.column)}::text AS "recordId",
              ${quoted(binding.lineFields.fromLocationId)}::text AS "fromLocationId",
              ${quoted(binding.lineFields.itemId)}::text AS "itemId",
              ${quoted(binding.lineFields.lineNumber)}::text AS "lineNumber",
              ${quoted(binding.lineFields.quantity)}::text AS "quantity",
              ${quoted(binding.lineFields.toLocationId)}::text AS "toLocationId",
              ${binding.lineFields.trackingNumber ? quoted(binding.lineFields.trackingNumber) : 'NULL::text'} AS "trackingNumber",
              ${quoted(binding.lineFields.unitId)} AS "unitId"
         FROM ${table(binding.line)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(binding.legalEntityColumn)} = $3
          AND ${quoted(binding.lineTransactionColumn)} = $4
          AND ${quoted(binding.line.archive.archivedAtColumn)} IS NULL
        ORDER BY ${quoted(binding.lineFields.lineNumber)},
                 ${quoted(binding.line.recordIdentity.column)}`,
        [
          requestContext.tenantId,
          requestContext.environmentId,
          String(row.legalEntityId),
          recordId,
        ],
      );
      const revision = Number(row.revision);
      if (!Number.isSafeInteger(revision) || revision <= 0) {
        throw inputError(
          'the staged inventory transaction revision is invalid',
        );
      }
      return Object.freeze({
        currentRevision: revision,
        kind,
        legalEntityId: requiredUuid(row.legalEntityId, 'legalEntityId'),
        lines: Object.freeze(
          lineResult.rows.map((line) =>
            Object.freeze({
              fromLocationId: nullableUuid(line.fromLocationId),
              itemId: requiredUuid(line.itemId, 'line.itemId'),
              lineNumber: requiredText(line.lineNumber, 'line.lineNumber'),
              quantity: canonicalDecimal(line.quantity, 'line.quantity'),
              toLocationId: nullableUuid(line.toLocationId),
              // LOT-SERIAL-1: a cleared field (empty or blank) is no number,
              // so an untracked line never refuses as a malformed one.
              trackingNumber:
                line.trackingNumber === null ||
                String(line.trackingNumber).trim() === ''
                  ? null
                  : String(line.trackingNumber),
              transactionLineId: requiredUuid(
                line.recordId,
                'line.transactionLineId',
              ),
              unitId: requiredText(line.unitId, 'line.unitId'),
            }),
          ),
        ),
        values: Object.freeze(values),
      });
    }),
  );
}

function inventoryDraftBinding(
  storage: StorageTargetPayloadV1,
): InventoryDraftBinding {
  const transaction = requiredEntity(storage, 'inventory_transaction');
  const line = requiredEntity(storage, 'inventory_transaction_line');
  if (!transaction.legalEntity || !line.legalEntity) {
    throw inputError('inventory draft storage lacks legal-entity ownership');
  }
  if (transaction.legalEntity.column !== line.legalEntity.column) {
    throw inputError('inventory draft storage legal-entity columns disagree');
  }
  const relation = storage.relations.filter(
    (candidate) =>
      candidate.sourceEntityId === line.entityId &&
      candidate.targetEntityId === transaction.entityId,
  );
  if (relation.length !== 1) {
    throw inputError('inventory transaction lines lack one parent relation');
  }
  const balance = requiredEntity(storage, 'posted_stock_balance');
  if (!balance.legalEntity) {
    throw inputError('posted stock storage lacks legal-entity ownership');
  }
  for (const suffix of [
    'inventory_transaction_effective_at',
    'inventory_transaction_reason_code',
    'inventory_transaction_reason_narrative',
    'inventory_transaction_source_id',
    'inventory_transaction_source_type',
    'inventory_transaction_state',
    'inventory_transaction_type',
  ]) {
    physicalField(transaction, suffix);
  }
  return Object.freeze({
    balance: Object.freeze({
      entity: balance,
      itemId: physicalField(balance, 'posted_stock_balance_item_id'),
      legalEntityColumn: safeIdentifier(balance.legalEntity.column),
      locationId: physicalField(balance, 'posted_stock_balance_location_id'),
      postedQuantity: physicalField(
        balance,
        'posted_stock_balance_posted_quantity',
      ),
    }),
    legalEntityColumn: safeIdentifier(transaction.legalEntity.column),
    line,
    lineFields: Object.freeze({
      fromLocationId: physicalField(
        line,
        'inventory_transaction_line_from_location_id',
      ),
      itemId: physicalField(line, 'inventory_transaction_line_item_id'),
      lineNumber: physicalField(line, 'inventory_transaction_line_line_number'),
      quantity: physicalField(line, 'inventory_transaction_line_quantity'),
      toLocationId: physicalField(
        line,
        'inventory_transaction_line_to_location_id',
      ),
      trackingNumber: line.columns.some((column) =>
        column.canonicalFieldId.endsWith(
          ':field.inventory_transaction_line_tracking_number',
        ),
      )
        ? physicalField(line, 'inventory_transaction_line_tracking_number')
        : null,
      unitId: physicalField(line, 'inventory_transaction_line_unit_id'),
    }),
    lineTransactionColumn: safeIdentifier(
      relation[0]!.relationColumn.physicalName,
    ),
    transaction,
  });
}

function storageTarget(value: unknown): StorageTargetPayloadV1 {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('kind' in value) ||
    value.kind !== 'storageTargetPayload'
  ) {
    throw inputError('the posting capability lacks its storage projection');
  }
  return value as StorageTargetPayloadV1;
}

function requiredEntity(
  storage: StorageTargetPayloadV1,
  suffix: string,
): StorageEntityTarget {
  const matches = storage.entities.filter((entity) =>
    entity.entityId.endsWith(`:entity.${suffix}`),
  );
  if (matches.length !== 1) {
    throw inputError(`inventory storage lacks exactly one ${suffix} entity`);
  }
  return matches[0]!;
}

function physicalField(entity: StorageEntityTarget, suffix: string): string {
  return safeIdentifier(requiredColumn(entity.columns, suffix).physicalName);
}

function canonicalFieldId(
  columns: readonly StorageColumnTarget[],
  suffix: string,
): string {
  return requiredColumn(columns, suffix).canonicalFieldId;
}

function requiredColumn(
  columns: readonly StorageColumnTarget[],
  suffix: string,
): StorageColumnTarget {
  const matches = columns.filter((column) =>
    column.canonicalFieldId.endsWith(`:field.${suffix}`),
  );
  if (matches.length !== 1) {
    throw inputError(`inventory storage lacks exactly one ${suffix} field`);
  }
  return matches[0]!;
}

function postingInput(value: ImmutableJsonValue): {
  readonly expectedRevision: number;
  readonly recordId: string;
} {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.expectedRevision) ||
    Number(value.expectedRevision) <= 0
  ) {
    throw inputError('the posting command record scope is invalid');
  }
  return Object.freeze({
    expectedRevision: Number(value.expectedRevision),
    recordId: requiredUuid(value.recordId, 'recordId'),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
  throw inputError('inventory draft storage returned a non-canonical value');
}

function fieldId(
  values: Readonly<Record<string, ImmutableJsonValue>>,
  suffix: string,
): string {
  const matches = Object.keys(values).filter((id) =>
    id.endsWith(`:field.${suffix}`),
  );
  if (matches.length !== 1) {
    throw inputError(`inventory draft lacks exactly one ${suffix} value`);
  }
  return matches[0]!;
}

function nullableText(value: ImmutableJsonValue | undefined): string | null {
  if (value === null || value === undefined) return null;
  return requiredText(value, 'text');
}

function requiredInstant(
  value: ImmutableJsonValue | undefined,
  name: string,
): string {
  const text = requiredText(value, name);
  const parsed = new Date(text);
  if (Number.isNaN(parsed.valueOf())) throw inputError(`${name} is invalid`);
  return parsed.toISOString();
}

function requiredText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw inputError(`${name} must be nonempty text`);
  }
  return value;
}

export function canonicalDecimal(value: unknown, name: string): string {
  const text = requiredText(value, name);
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/u.exec(text);
  if (!match) throw inputError(`${name} must be a decimal`);
  const fraction = withoutTrailing(match[3] ?? '', '0');
  const magnitude = fraction ? `${match[2]}.${fraction}` : match[2]!;
  return match[1] === '-' && magnitude !== '0' ? `-${magnitude}` : magnitude;
}

function requiredUuid(value: unknown, name: string): string {
  const text = requiredText(value, name).toLowerCase();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(
      text,
    )
  ) {
    throw inputError(`${name} must be a UUID`);
  }
  return text;
}

function nullableUuid(value: unknown): string | null {
  return value === null || value === undefined
    ? null
    : requiredUuid(value, 'nullable UUID');
}

function table(entity: StorageEntityTarget): string {
  return `north_star_module.${quoted(entity.physicalTableName)}`;
}

function quoted(value: string): string {
  return `"${safeIdentifier(value)}"`;
}

function safeIdentifier(value: string): string {
  if (!identifierPattern.test(value)) {
    throw inputError('compiled storage contains an unsafe identifier');
  }
  return value;
}

function inputError(message: string): InventoryPostingError {
  return new InventoryPostingError('INVENTORY_POSTING_INPUT_INVALID', message);
}
