/**
 * INV-ENGINE-1: every refusal the costing engine can raise is this one typed
 * error (review finding 2). `applyCostDocument` turns it into a refusal result;
 * `replayCostBook` and `allocateRelief` throw it as is. No path throws a plain
 * Error for a condition its caller could meet.
 */
export type CostingRefusalCode =
  | 'COST_DOCUMENT_EMPTY'
  | 'COST_COMPANY_MISMATCH'
  | 'COST_POOL_NOT_LOCKED'
  | 'COST_MOVEMENT_REPLAYED'
  | 'INVENTORY_DOCUMENT_COST_ORDER'
  | 'COST_QUANTITY_INVALID'
  | 'COST_CURRENCY_UNKNOWN'
  | 'COST_UNIT_COST_NEGATIVE'
  | 'COST_POOL_INSUFFICIENT'
  | 'COST_POOL_INVALID'
  | 'COST_MIRROR_UNKNOWN'
  | 'COST_MIRROR_REPEATED'
  | 'COST_LAYER_PART_CONSUMED'
  | 'COST_RELIEF_UNALLOCATABLE'
  | 'COST_REPLAY_INVALID';

export class CostingRefused extends Error {
  constructor(
    readonly code: CostingRefusalCode,
    readonly movement: string | null,
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = 'CostingRefused';
  }
}
