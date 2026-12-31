import type { Pool, PoolClient } from 'pg';

import { stockDocumentOf } from '../../canonical-model/src/stock-document.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type {
  CompanyMoveHalf,
  PostgresInventoryPostingService,
} from './inventory-posting-service.js';
import { uuidV5 } from './linked-step-runner.js';
import { withRecordWriterChildRequest } from './record-writer-transaction.js';
import type { ScopedStockIdentityV1 } from './stock-serializer.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

/** The release's own operations on a stock document, or null without them. */
export const stockAdjustmentDocuments = (view: RequestRuntimeView) => {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const live = new Map(
    catalog.flatMap((op) =>
      op.lifecycle === 'active' ? [[op.operationId, op] as const] : [],
    ),
  );
  const found = stockDocumentOf(
    [...live.keys()].map((id) => id.split(':')[0]!),
    (id) => live.get(id),
  );
  return (
    found && {
      ns: found.namespace,
      post: found.post,
      create: found.create,
      createLine: found.createLine,
      entity: found.entityId,
    }
  );
};
export type StockAdjustmentDocuments = NonNullable<
  ReturnType<typeof stockAdjustmentDocuments>
>;

/** The acts that write such a document, and what each does to a piece. */
export const ADJUSTMENT_PRESSES = {
  'company-move': {
    out: 'Moved to another of your companies',
    into: 'Moved here from another of your companies',
  },
  'own-equipment': {
    out: 'Became your own equipment',
    into: 'Own equipment came back into stock',
  },
} as const;
export type AdjustmentPress = keyof typeof ADJUSTMENT_PRESSES;
/** STOCK-ADD-1: a person's own correction, through a button. What it writes is
 * told as any document somebody wrote by hand, so it has no words above. */
export type HandPress = 'correct-stock';
/** The request key under which an act makes, and posts, its document. The
 * receipt under it tells such a document from one that a person wrote. */
export const adjustmentKey = (
  press: AdjustmentPress | HandPress,
  recordId: string,
  does: 'make' | 'post',
) => uuidV5(recordId, `${press}|${does}`);

/** What the document says of one line; goods that leave have a minus sign. */
export interface StockAdjustmentLine {
  readonly recordId: string;
  readonly line: string;
  readonly itemId: string;
  readonly locationId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly number: string | null;
}
/** One ordinary stock adjustment that an engine makes and posts itself. */
export interface StockAdjustment {
  readonly company: string;
  readonly document: string;
  readonly at: string;
  readonly reason: { readonly code: string; readonly narrative: string | null };
  readonly lines: readonly StockAdjustmentLine[];
  /** Names the press in every key it gives away. */
  readonly press: AdjustmentPress | HandPress;
}

/**
 * INTERCO-STOCK-1, MADE-COST-1: an act that moves goods writes the same stock
 * document a person would, and posts it through the one stock kernel, in the
 * transaction of its caller, which holds the stock keys.
 */
export function stockAdjustmentPress(
  ports: {
    readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
    readonly mediation: SemanticOperationMediationAuthority;
    readonly actorIssuer: TrustedActorEnvelopeIssuer;
    /** What a refusal to act at all is called by its caller. */
    readonly refused: () => Error;
  },
  view: RequestRuntimeView,
  docs: StockAdjustmentDocuments,
) {
  const field = (name: string) => `${docs.ns}:field.${name}`;
  const option = (name: string) => `${docs.ns}:option.${name}`;
  const create = (
    operationId: string,
    { company, press }: StockAdjustment,
    recordId: string,
    input: ImmutableJsonValue,
  ) =>
    withRecordWriterChildRequest(view, async (child) => {
      const made = await ports.operationGateway.invoke(
        child,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: adjustmentKey(press, recordId, 'make'),
          confirmationGrant: null,
        },
        ports.mediation.issueInvocation(child, 'UI', company),
      );
      if (made.outcome !== 'succeeded') throw ports.refused();
    });
  return {
    async draft(one: StockAdjustment): Promise<void> {
      const { company, document, at, reason } = one;
      await create(docs.create, one, document, {
        recordId: document,
        legalEntityId: company,
        relations: {},
        values: {
          [field('inventory_transaction_type')]: option(
            'inventory_transaction_type_adjustment',
          ),
          [field('inventory_transaction_state')]: option(
            'inventory_transaction_state_draft',
          ),
          [field('inventory_transaction_reason_code')]: reason.code,
          ...(reason.narrative !== null && {
            [field('inventory_transaction_reason_narrative')]: reason.narrative,
          }),
          [field('inventory_transaction_effective_at')]: at,
          [field('inventory_transaction_recorded_at')]: at,
          [field('inventory_transaction_actor_id')]: view.principalId,
          [field('inventory_transaction_source_type')]: 'inventoryTransaction',
          [field('inventory_transaction_source_id')]: document,
        },
      });
      for (const l of one.lines)
        await create(docs.createLine, one, l.recordId, {
          recordId: l.recordId,
          legalEntityId: company,
          relations: {
            [`${docs.ns}:relation.inventory_transaction_line_transaction`]:
              document,
          },
          values: {
            [field('inventory_transaction_line_line_number')]: l.line,
            [field('inventory_transaction_line_item_id')]: l.itemId,
            [field(
              `inventory_transaction_line_${l.quantity.startsWith('-') ? 'from' : 'to'}_location_id`,
            )]: l.locationId,
            [field('inventory_transaction_line_quantity')]: l.quantity,
            [field('inventory_transaction_line_unit_id')]: l.unitId,
            ...(l.number !== null && {
              [field('inventory_transaction_line_tracking_number')]: l.number,
            }),
          },
        });
    },
    /** `books`: who attests it, where the company keeps stock in its books. */
    async post(
      kernel: PostgresInventoryPostingService,
      one: StockAdjustment,
      hosted: CompanyMoveHalf,
      books: {
        readonly issuer: Pool;
        readonly confirmationId?: string;
      } | null,
      host: {
        readonly client: PoolClient;
        readonly identities: readonly ScopedStockIdentityV1[];
      },
    ): Promise<void> {
      const { document, press } = one;
      const grantId = uuidV5(document, `${press}|${crypto.randomUUID()}`);
      await withRecordWriterChildRequest(view, async (child) => {
        const own = trustedContextForRequestRuntimeView(child);
        const actor = await ports.actorIssuer.issue(own);
        if (actor.actor.executionPrincipal.kind !== 'HUMAN')
          throw ports.refused();
        await kernel.postCompanyMoveHalf(
          own,
          actor,
          {
            authorization: {
              decision: 'ALLOW',
              policyVersion: view.entryPolicyVersion,
              evaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
            },
            channel: 'UI',
            effectiveAt: one.at,
            idempotencyKey: adjustmentKey(press, document, 'post'),
            legalEntityId: one.company,
            lines: one.lines.map((l) => ({
              itemId: l.itemId,
              locationId: l.locationId,
              quantityDelta: l.quantity,
              sourceLine: l.line,
              transactionLineId: l.recordId,
              unitId: l.unitId,
              ...(l.number !== null && { trackingNumber: l.number }),
            })),
            reason: one.reason,
            sourceId: document,
            sourceRevision: 1,
            sourceType: 'inventoryTransaction',
            stockDimensionSetVersion: 'v1',
            transactionId: document,
          },
          view.pointer,
          books
            ? {
                lineSetDigest: undefined,
                grantId,
                ...books,
                operationId: docs.post.operationId,
                fence: view.pointer.fence,
                binding: {
                  bindingVersion: 'stockAccounting/v1',
                  familyId: docs.entity,
                  effect: 'adjustment',
                  assetRole: 'northstar.ledger:role.inventory_asset',
                  // Never read: the act names the other side itself.
                  counterRole: 'northstar.ledger:role.inventory_asset',
                },
              }
            : undefined,
          hosted,
          host,
        );
      });
    },
  };
}
