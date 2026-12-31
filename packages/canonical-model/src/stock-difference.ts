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

/**
 * COUNT-ORDER-2: the lines Return to counting takes out of a reviewed count,
 * by record id. The count then stays reviewed: the other lines keep their
 * figures and the moment they were counted.
 */
export const LINES_TAKEN_OUT = 'takeOut';

/** Whether an operation is a command of a stock document that posts nothing,
 * one of which may carry `LINES_TAKEN_OUT`; the executor says which. */
export const mayTakeLinesOut = (
  operation: Parameters<typeof postsStockDifference>[0],
): boolean =>
  operation.confirmation === 'none' &&
  postsStockDifference({ ...operation, confirmation: 'humanRequired' });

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

/** The lines named, each once; null when it is anything else. */
export const parseLinesTakenOut = (value: unknown): readonly string[] | null =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((id) => typeof id === 'string' && LINE.test(id)) &&
  new Set(value).size === value.length
    ? (value as readonly string[])
    : null;
