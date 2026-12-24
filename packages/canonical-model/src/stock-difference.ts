import { INVENTORY_DOCUMENT_POSTING_ENGINE } from './inventory-document-posting.js';

/**
 * COUNT-BOOKS-1: what a person said yes to, beside the count or stock
 * document itself, in a company that keeps stock in its books: the costs they
 * gave for goods found that have none, and the figures they read. The page
 * adds it to the input of Post; it is part of what the yes is bound to.
 */
export const STOCK_DIFFERENCE_INPUT = 'stockDifference';

export interface StatedStockCost {
  /** An exact decimal, zero included: zero is said, never assumed. */
  readonly unitCost: string;
  readonly currency: string;
}
export interface StockDifferenceInput {
  /** By line of the document. */
  readonly foundCosts?: Readonly<Record<string, StatedStockCost>>;
  /** Of the figures shown; absent when they were withheld. */
  readonly digest?: string;
}

/** Whether an operation posts a count or a stock document, whose Post may
 * carry `STOCK_DIFFERENCE_INPUT`. */
export function postsStockDifference(operation: {
  readonly confirmation?: unknown;
  readonly documentPosting?: unknown;
  readonly effect: {
    readonly kind: string;
    readonly capability?: { readonly targetId: string };
  };
}): boolean {
  return (
    operation.effect.kind === 'registeredCapabilityEffect' &&
    operation.effect.capability?.targetId ===
      INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId &&
    operation.documentPosting === undefined &&
    operation.confirmation === 'humanRequired'
  );
}

const LINE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
export const STATED_COST = /^\d{1,12}(?:\.\d{1,6})?$/u;

/** The input as the page writes it, or null when it is anything else. */
export function parseStockDifferenceInput(
  value: unknown,
): StockDifferenceInput | null {
  if (value === undefined) return {};
  const record = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (
    !record(value) ||
    Object.keys(value).some((key) => !['digest', 'foundCosts'].includes(key))
  )
    return null;
  const { digest, foundCosts } = value;
  if (
    digest !== undefined &&
    !(typeof digest === 'string' && /^[0-9a-f]{64}$/u.test(digest))
  )
    return null;
  if (
    foundCosts !== undefined &&
    !(
      record(foundCosts) &&
      Object.entries(foundCosts).every(
        ([line, cost]) =>
          LINE.test(line) &&
          record(cost) &&
          Object.keys(cost).length === 2 &&
          typeof cost.unitCost === 'string' &&
          STATED_COST.test(cost.unitCost) &&
          typeof cost.currency === 'string' &&
          /^[A-Z]{3}$/u.test(cost.currency),
      )
    )
  )
    return null;
  return value as StockDifferenceInput;
}
