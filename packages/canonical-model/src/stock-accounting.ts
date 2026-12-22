import { z } from 'zod';
import { matchesOrderPosting } from './order-action.js';
import routes from './stock-accounting-routes.json' with { type: 'json' };

export const STOCK_ACCOUNTING_OPERATION_READER = 30;

export const StockAccountingBinding = z.strictObject({
  bindingVersion: z.literal('stockAccounting/v1'),
  familyId: z.string(),
  effect: z.enum([
    'receipt',
    'shipment',
    'transfer',
    'count',
    'correction',
    'adjustment',
  ]),
  assetRole: z.literal('northstar.ledger:role.inventory_asset'),
  counterRole: z.string(),
});
export type StockAccountingBinding = z.infer<typeof StockAccountingBinding>;

export function reviewsStockTransfer(op: object): boolean {
  return (
    'stockBinding' in op &&
    (op.stockBinding as StockAccountingBinding | undefined)?.effect ===
      'transfer'
  );
}

export function hasStockAccounting(value: unknown): boolean {
  return (
    !!value &&
    typeof value === 'object' &&
    'operations' in value &&
    Array.isArray(value.operations) &&
    value.operations.some((op) => op && Object.hasOwn(op, 'stockBinding'))
  );
}

export function stockAccountingProblem(
  op: {
    operationId: string;
    effect: unknown;
    confirmation?: unknown;
    tier?: unknown;
    documentPosting?: unknown;
    stockBinding?: unknown;
    orderAction?: unknown;
  },
  source?: string,
): string | undefined {
  if (op.stockBinding === undefined) return;
  if (op.documentPosting !== undefined) return 'exclusivePostingBinding';
  const binding = StockAccountingBinding.safeParse(op.stockBinding);
  if (!binding.success) return 'stockAccountingBinding';
  const b = binding.data;
  const route = routes[b.effect];
  const ns = op.operationId.split(':')[0];
  const effect = op.effect as {
    kind?: string;
    capability?: { targetId?: string };
  } | null;
  if (
    (op.orderAction === undefined
      ? op.operationId !== ns + ':operation.' + route.operation
      : !matchesOrderPosting(op.orderAction, route)) ||
    b.familyId !== ns + ':entity.' + route.family ||
    (source !== undefined && b.familyId !== source) ||
    op.tier !== 'o1' ||
    op.confirmation !== 'humanRequired' ||
    effect?.kind !== 'registeredCapabilityEffect' ||
    effect.capability?.targetId !== route.capability ||
    !route.counters.includes(b.counterRole)
  )
    return 'stockAccountingBinding';
}
