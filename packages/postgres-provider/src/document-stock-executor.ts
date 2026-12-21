import { readStockCosts } from './document-stock-cost-inputs.js';
import { display, fraction } from './inventory-valuation.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { type StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  type IssueReviewRequest,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationDefinition,
  type OperationReview,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  approvalRequired,
  documentStockBinding,
  DocumentReferenceChanged,
  readDocumentStock,
  stale,
  unavailable,
  type DocumentStockBinding,
  type DocumentStockImage,
} from './document-stock.js';
import {
  PostgresInventoryPostingService,
  documentStockCompanionId,
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
} from './inventory-posting-service.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const uuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(v);
type ReadRequest = Pick<
  Preparation,
  'context' | 'definition' | 'readBackDefinition' | 'view'
>;

export class DocumentStockExecutor {
  readonly #prepared = new WeakMap<
    Authorization,
    {
      request: Preparation;
      binding: DocumentStockBinding;
      image: DocumentStockImage;
      company: string;
      record: string;
      revision: number;
    }
  >();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
    private readonly storage: StorageTargetPayloadV1,
    private readonly storageHash: string,
  ) {}
  #binding(def: RegisteredCapabilityOperationDefinition) {
    return documentStockBinding(this.storage, def);
  }
  async #discover(
    request: ReadRequest,
    b: DocumentStockBinding,
    company: string,
    record: string,
  ) {
    try {
      return await this.#readReferences(request, b, company, record);
    } catch (error) {
      if (!(error instanceof DocumentReferenceChanged)) throw error;
      return this.#readReferences(request, b, company, record);
    }
  }
  async #readReferences(
    request: ReadRequest,
    b: DocumentStockBinding,
    company: string,
    record: string,
  ) {
    const { readBackDefinition: header, view } = request;
    if (
      !uuid(company) ||
      !uuid(record) ||
      header.sourceEntityId !== b.header.entityId ||
      header.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const get = async (query: typeof header, id: string, stored = false) => {
      const scope = query.legalEntityScope;
      try {
        const result = await this.service.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: id,
            ...(stored ? { includeArchived: true } : {}),
            ...(scope
              ? {
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne' ? company : [company],
                }
              : { legalEntityId: company }),
          },
        });
        const row = result.records.find((r) => r.recordId === id);
        return result.outcome === 'exact' && row ? row : unavailable();
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError)
          return unavailable();
        throw error;
      }
    };
    let visible = await get(header, record);
    const image = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, () =>
          readDocumentStock(client, request.context, b, company, record, false),
        ),
    );
    if (visible.revision !== image.revision) {
      visible = await get(header, record);
      if (visible.revision !== image.revision) return stale();
    }
    const references = new Map<string, number>();
    const witnesses = JSON.parse(image.references) as string[];
    for (const [index, l] of image.lines.entries()) {
      const revisions = JSON.parse(witnesses[index]!) as number[];
      for (const [type, id, revision] of [
        ...(b.original && image.original
          ? [
              [
                b.original.link.target,
                image.original.record,
                image.original.revision,
              ] as const,
            ]
          : []),
        [b.line, l.id, b.original ? revisions[3] : Number(l.revision)],
        [b.item.target, l.itemId, revisions[0]],
        [b.location.target, l.locationId, revisions[1]],
        [b.cost.target, l.costId, revisions[2]],
      ] as const) {
        const key = type.entityId + '|' + id;
        if (references.get(key) === revision) continue;
        const idOfQuery = b.dependencies.reads.find(
          (r) => r.entityId === type.entityId,
        )?.queryId;
        const query =
          idOfQuery && registeredQueryFromPinnedView(view, idOfQuery);
        if (!query || !revision) return unavailable();
        const row = await get(query, id, !!b.original);
        if (row.revision !== Number(revision))
          throw new DocumentReferenceChanged();
        references.set(key, Number(revision));
      }
    }
    return { image, header: visible };
  }
  async prepareIssueReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    const binding = this.#binding(request.definition);
    const { image } = await this.#discover(
      request,
      binding,
      request.company,
      request.recordId,
    );
    if (image.state !== binding.block.state.from || !image.lines.length)
      return stale();
    const reviewCost = async () => {
      const route = this.storage.documentStock;
      if (!route || !('members' in route)) return unavailable();
      const transactionField = route.members.transaction.field;
      const entity = this.storage.entities.find((e) =>
        e.columns.some((c) => c.canonicalFieldId === transactionField),
      );
      if (!entity) return unavailable();
      const sourceId = documentStockCompanionId(
        binding,
        entity.entityId,
        request.recordId,
      );
      const recordedAt = this.service.currentInstant();
      const proposed = image.lines.map((l) => ({
        id: l.id,
        item: l.itemId,
        unit: l.unitId,
        quantity:
          binding.block.effect === 'issue' ? '-' + l.quantity : l.quantity,
        effectiveAt: image.effectiveAt,
        recordedAt,
        sourceType: 'documentStock',
        sourceId,
        sourceLine: l.id,
        role: binding.block.effect,
        reversal: l.originalMovementId ?? null,
      }));
      return withTrustedRequestTransaction(
        this.service.pool,
        request.context,
        (client) =>
          withModuleRuntimeRole(client, () =>
            readStockCosts(
              client,
              this.storage,
              request.context,
              binding,
              request.company,
              proposed,
              request.view.release.releaseId,
              image.lines,
            ),
          ),
      );
    };
    const valued =
      binding.block.costing !== 'quantityOnly' ? await reviewCost() : undefined;
    const journalSummary = () => {
      if (!valued?.stockJournal) return '';
      const hold = ' Closed books or inactive accounts hold the journal.';
      if (binding.price) {
        const values = image.lines.map(
          (line) => valued.costs[line.id]!.components[0]!.minorDelta,
        );
        if (values.every((value) => value === '0'))
          return '. The rounded value is zero. Record stock without a journal entry or supplier bill.';
        return (
          '. Debit inventory and credit the accrued liability for goods received but not yet billed. This creates no supplier bill.' +
          hold +
          (values.includes('0')
            ? ' Lines with zero booked value have no journal entries.'
            : '')
        );
      }
      // COST-OBJECT-SOURCES-1: the issue names its record on the cost line;
      // a return mirrors the original, record included.
      const issueBlock =
        binding.block.effect === 'return'
          ? this.storage.documentStock?.operations.find(
              (d) =>
                binding.block.effect === 'return' &&
                d.operationId === binding.block.issueOperation,
            )?.block
          : binding.block;
      const named =
        !!issueBlock &&
        'costObjectLink' in issueBlock &&
        issueBlock.costObjectLink !== undefined;
      return (
        (image.original
          ? named
            ? '. Restore inventory and reverse the original cost of sales on the same record.'
            : '. Restore inventory and reverse the original cost of sales.'
          : named
            ? '. Debit cost of sales on the record these lines are taken for and credit inventory using the confirmed value.'
            : '. Debit cost of sales and credit inventory using the confirmed value.') +
        hold
      );
    };
    // UI-GAPS-1: the rows name each linked record as the person may see it.
    // Display only -- the input, its digests and the grant stay on the ids.
    const label = async (link: DocumentStockBinding['item'], ids: string[]) =>
      readRecordLabels(
        this.service.queryGateway,
        request.view,
        link.target.entityId,
        ids,
        request.company,
        !!binding.original,
      );
    const [items, locations, costs] = await Promise.all([
      label(
        binding.item,
        image.lines.map((l) => l.itemId),
      ),
      label(
        binding.location,
        image.lines.map((l) => l.locationId),
      ),
      label(
        binding.cost,
        image.lines.map((l) => l.costId),
      ),
    ]);
    const original =
      binding.original && image.original
        ? (await label(binding.original.link, [image.original.record])).get(
            image.original.record,
          )!
        : undefined;
    return {
      input: {
        recordId: request.recordId,
        expectedRevision: image.revision,
        arguments: {
          company: request.company,
          lineSetDigest: image.digest,
          ...(valued
            ? {
                costDigest: valued.digest,
                figuresDigest: valued.figuresDigest,
                ...(valued.stockJournal ? { stockJournal: true } : {}),
              }
            : {}),
        },
      },
      summary:
        (binding.block.effect === 'receive'
          ? (binding.block.costing === 'actual'
              ? 'Receive stock at actual cost effective '
              : 'Receive stock without a cost effective ') + image.effectiveAt
          : image.original
            ? `Return all stock from issue ${original ?? UNOPENABLE_RECORD} effective ${image.effectiveAt}`
            : 'Issue stock effective ' + image.effectiveAt) + journalSummary(),
      columns: [
        'Item',
        'Location',
        'Quantity',
        'Base unit',
        'Cost object',
        ...(binding.price ? ['Unit cost'] : []),
        ...(valued ? ['Coverage', 'Frozen value', 'Uncovered quantity'] : []),
      ],
      rows: image.lines.map((l) => [
        items.get(l.itemId)!,
        locations.get(l.locationId)!,
        l.quantity,
        l.unitId,
        costs.get(l.costId)!,
        ...(binding.price ? [l.currency + ' ' + l.unitCost] : []),
        ...(valued
          ? (() => {
              const c = valued.costs[l.id]!;
              return [
                c.coverageReason
                  ? c.disposition + ' · ' + c.coverageReason
                  : c.disposition,
                c.components
                  .map(
                    (x) =>
                      x.currency +
                      ' ' +
                      display(
                        fraction(
                          BigInt(x.minorDelta),
                          10n ** BigInt(x.minorScale),
                        ),
                        x.minorScale,
                      ),
                  )
                  .join(' · ') || 'Unstated',
                c.unvaluedQuantityDelta.n + '/' + c.unvaluedQuantityDelta.d,
              ];
            })()
          : []),
      ]),
    };
  }
  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = this.#binding(request.definition);
    const v = request.input;
    if (
      !object(v) ||
      !uuid(v.recordId) ||
      !Number.isSafeInteger(v.expectedRevision) ||
      !object(v.arguments) ||
      !uuid(v.arguments.company) ||
      typeof v.arguments.lineSetDigest !== 'string' ||
      ('stockJournal' in v.arguments &&
        (v.arguments.stockJournal !== true ||
          binding.block.costing === 'quantityOnly')) ||
      (binding.block.costing !== 'quantityOnly'
        ? Object.keys(v.arguments).length !==
            (v.arguments.stockJournal === true ? 5 : 4) ||
          typeof v.arguments.figuresDigest !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(v.arguments.figuresDigest) ||
          typeof v.arguments.costDigest !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(v.arguments.costDigest)
        : Object.keys(v.arguments).length !== 2)
    )
      return approvalRequired();
    const company = v.arguments.company,
      record = v.recordId,
      revision = Number(v.expectedRevision);
    const { image } = await this.#discover(request, binding, company, record);
    if (image.digest !== v.arguments.lineSetDigest) return stale();
    if (typeof v.arguments.costDigest === 'string')
      image.costDigest = v.arguments.costDigest;
    const authorization = {
      decisionInput: { legalEntityId: company },
      legalEntityReadScopeIds: [company],
      readBackArguments: {
        recordId: record,
        [request.readBackDefinition.legalEntityScope!.operand.parameterId]:
          company,
      },
    };
    this.#prepared.set(authorization, {
      request,
      image,
      binding,
      company,
      record,
      revision,
    });
    return authorization;
  }
  async execute(request: Execution) {
    const p = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    if (
      !p ||
      p.request.definition !== request.definition ||
      p.request.view !== request.view ||
      p.request.context !== request.context ||
      p.request.inputDigest !== request.inputDigest ||
      p.request.readBackDefinition !== request.readBackDefinition ||
      p.request.idempotencyKey !== request.idempotencyKey
    )
      return unavailable();
    const grantId = this.service.verifyConfirmation?.(
      request.view,
      request.definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const actor = await this.service.actorIssuer.issue(request.context);
    const human =
      actor.actor.approvingHumanId ??
      (actor.actor.executionPrincipal.kind === 'HUMAN'
        ? actor.actor.executionPrincipal.principalId
        : null);
    if (!this.service.approvalPool || !grantId || !human)
      return approvalRequired();
    const { context, view, definition, channel, idempotencyKey } = request;
    await this.service.approvalPool.query(
      'SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)',
      [
        grantId,
        context.tenantId,
        context.environmentId,
        context.principalId,
        human,
        view.release.releaseId,
        view.pointer.fence,
        definition.operationId,
        p.company,
        p.binding.header.entityId,
        p.record,
        p.revision,
        p.image.digest,
        channel,
        JSON.stringify({
          ...(p.binding.block.effect === 'receive' && {
            effect: p.binding.block.effect,
          }),
          ...(p.image.original
            ? {
                originalTransaction: p.image.original.transaction,
                originalRecord: p.image.original.record,
              }
            : {}),
          ...(p.image.costDigest &&
          object(request.input) &&
          object(request.input.arguments)
            ? {
                costDigest: p.image.costDigest,
                figuresDigest: request.input.arguments.figuresDigest,
                ...(request.input.arguments.stockJournal === true
                  ? { stockJournal: true }
                  : {}),
              }
            : {}),
          lines: p.image.lines,
          lineEntity: p.binding.line.entityId,
          costEntity: p.binding.cost.target.entityId,
          effectiveAt: p.image.effectiveAt,
        }),
      ],
    );
    const kernel = new PostgresInventoryPostingService(
      this.service.pool,
      {
        documentStock: { ...p.binding, view, definition },
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: this.storage.documentStock!.dependencySetRoot,
        releaseContentHash: this.service.releaseContentHash,
        releaseId: this.service.releaseId,
        storageTarget: this.storage,
        storageTargetContentHash: this.storageHash,
      },
      { currentInstant: this.service.currentInstant },
    );
    const post = (image: DocumentStockImage) =>
      kernel.postDocumentIssue(context, actor, {
        image,
        operationId: definition.operationId,
        recordId: p.record,
        expectedRevision: p.revision,
        company: p.company,
        grantId,
        humanId: human,
        releaseId: view.release.releaseId,
        ...view.pointer,
        policyVersion: view.entryPolicyVersion,
        idempotencyKey,
        channel,
        authorization: {
          decision: 'ALLOW',
          policyVersion: request.policyVersion,
          evaluatorVersion: request.policyEvaluatorVersion,
        },
      });
    const posted = await post(p.image).catch(async (error: unknown) => {
      if (!(error instanceof DocumentReferenceChanged)) throw error;
      const { image } = await this.#discover(
        request,
        p.binding,
        p.company,
        p.record,
      );
      if (image.digest !== p.image.digest) return stale();
      return post({
        ...image,
        ...(p.image.costDigest ? { costDigest: p.image.costDigest } : {}),
      });
    });
    let readBack = null;
    try {
      readBack = (await this.#discover(request, p.binding, p.company, p.record))
        .header;
    } catch (error) {
      if (!(
        error instanceof InventoryPostingError &&
        (error.code === 'INVENTORY_DOCUMENT_UNAVAILABLE' ||
          error.code === 'INVENTORY_DOCUMENT_REVIEW_CHANGED')
      ))
        throw error;
    }
    const { invocationId, changeDocumentId, domainEventId, outboxId } =
      posted.trust;
    return {
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      kind: 'semanticOperationResult',
      outcome: 'succeeded',
      unsupportedReason: null,
      operationId: definition.operationId,
      readBack,
      trust: { invocationId, changeDocumentId, domainEventId, outboxId },
    } as const;
  }
}
