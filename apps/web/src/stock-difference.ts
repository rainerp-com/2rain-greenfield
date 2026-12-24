import { postsStockDifference } from '../../../packages/canonical-model/src/stock-difference.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';

/**
 * COUNT-BOOKS-1: Post of a count or stock document in a company that keeps its
 * stock in the books. Its review says what would be booked (`previewTaskStep`);
 * goods found that have no known cost get a box each. The boxes are the page's
 * own: no published design declares them, and in every other company the
 * provider asks for none, so the Task stays as it was.
 */
type Action = SurfaceComposition['actions'][number];
type Input = Action['inputs'][number];

/** What a posted document booked, in sentences; none outside the books. */
export type StockDifferencesGateway = (
  view: RequestRuntimeView,
  company: string,
  entityId: string,
  recordId: string,
) => Promise<readonly string[]>;

export const postsStock = (entityId: string) =>
  /:entity\.(?:inventory_transaction|stock_count)$/u.test(entityId);

/** Not a canonical ID, so no declared input can carry it. */
const COST = 'found-cost.';

export const asksOnlyFoundCosts = (action: Action) =>
  action.inputs.every(({ inputId }) => inputId.startsWith(COST));

/** What was typed, by line. */
export const foundCostAnswers = (
  inputs: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(inputs).flatMap(([id, value]) =>
      id.startsWith(COST) ? [[id.slice(COST.length), value]] : [],
    ),
  );

/** The Post step with a box for each cost it needs, or null. */
export async function offerFoundCosts(
  view: RequestRuntimeView,
  gateway: Pick<SemanticOperationGateway, 'previewTaskStep'>,
  action: Action,
  company: string | null,
  record: { readonly recordId: string; readonly revision: number },
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  const [step, ...others] = action.steps;
  if (!step || others.length || action.inputs.length || action.rows || !company)
    return null;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === step.operation.targetId);
  if (!operation || !postsStockDifference(operation)) return null;
  const preview = await gateway
    .previewTaskStep(view as never, operation.operationId, {
      recordId: record.recordId,
      expectedRevision: record.revision,
      company,
    })
    // The review asks again and says why it could not be worked out.
    .catch(() => null);
  if (preview?.kind !== 'refused' || !preview.asks?.length) return null;
  return {
    action: {
      ...action,
      inputs: preview.asks.map(({ id, label }, index) => ({
        inputId: `${COST}${id}` as Input['inputId'],
        label,
        type: 'text' as const,
        required: false,
        orderKey: (index + 1) * 10,
      })),
    },
    inputs: {},
  };
}

/** A refusal the stock engine wrote for the person who pressed. */
export function stockDifferenceRefusal(failure: unknown): string | null {
  if (
    !(failure instanceof Error) ||
    failure.name !== 'InventoryPostingError' ||
    !('details' in failure)
  )
    return null;
  const { sentence } = (failure.details ?? {}) as { sentence?: unknown };
  return typeof sentence === 'string' ? sentence : null;
}
