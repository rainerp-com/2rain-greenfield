/**
 * OUTSIDE-1-B3: what has to be said of a time before the rules of its type can
 * price it: of each rule that prices by something (`bindings.pricedBy`), the item
 * that is taken, or, of a rule by group alone, the group. The question asks it
 * and its reader finds it again, both from here, so that no box can be read as
 * another. Where two rules go by the same link or the same booking it is one box.
 */
import type { BillingPricedBy } from './billing.js';

export interface PricedAsk {
  /** The box of a line it is typed in. */
  readonly id: string;
  readonly entityId: string;
  /** The link of the billed record that would hold it. */
  readonly relationId?: string;
  /** Else the place on it that is booked. */
  readonly slotId?: string;
}

function thingOf({ item, group }: BillingPricedBy) {
  if (item?.source.kind === 'booked')
    return {
      key: `booked ${item.source.slotId}`,
      entityId: item.entityId,
      slotId: item.source.slotId,
    };
  const link = item
    ? {
        relationId: (item.source as { relationId: string }).relationId,
        of: item,
      }
    : { relationId: group!.relationId, of: group! };
  return {
    key: `link ${link.relationId}`,
    entityId: link.of.entityId,
    relationId: link.relationId,
  };
}

/** One box for each thing these rules price by, and which rule reads which. */
export function pricedAsks(
  rules: readonly { readonly pricedBy?: BillingPricedBy | undefined }[],
): {
  readonly asks: readonly PricedAsk[];
  readonly askOf: (pricedBy: BillingPricedBy) => PricedAsk;
} {
  const things = new Map(
    rules
      .flatMap(({ pricedBy }) => (pricedBy ? [thingOf(pricedBy)] : []))
      // By their own names: a design and its release list their rules apart.
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ key, ...thing }) => [key, thing] as const),
  );
  const asks = new Map(
    [...things].map(([key, thing], at) => [
      key,
      { id: at ? `thing${String(at + 1)}` : 'thing', ...thing },
    ]),
  );
  return {
    asks: [...asks.values()],
    askOf: (pricedBy) => asks.get(thingOf(pricedBy).key)!,
  };
}
