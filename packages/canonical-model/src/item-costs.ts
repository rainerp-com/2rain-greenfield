/**
 * COST-HIDDEN-1: what an item costs to buy (its standard cost in each
 * currency) is shown to a person who may read what items cost, and to nobody
 * else. This file is the one list of those fields.
 *
 * There is no permission named "costs". What an item costs is answered by one
 * released query, "Inventory value", and that query names the reads it is
 * worked out from (stock movements, receipts, supplier bills, purchase
 * orders). A person who holds them all in some company already reads the
 * item's average cost there; that is the right asked for here. The gateways
 * take the reads from the release, so they are not listed twice.
 */

/**
 * What an item's cost query states, by which the release's own is found:
 * the average cost of an item.
 */
export const ITEM_COST_RESULT = 'average_cost' as const;

/** Asked of the policy for one of the reads above, naming no company. */
export const ITEM_COST_POLICY_INPUT_KIND =
  'registeredItemCostPolicyInput' as const;

const ITEM = ':entity.item';
const ITEM_COST_FIELDS = [
  'item_standard_cost_cad',
  'item_standard_cost_usd',
  'item_standard_cost_eur',
] as const;

export const isItemEntity = (entityId: string): boolean =>
  entityId.endsWith(ITEM);
/** The rows that say what stock came and went. */
export const isMovementEntity = (entityId: string): boolean =>
  entityId.endsWith(':entity.inventory_movement');

/** The standard cost fields of an item type; none for any other type. */
export function standardCostFieldIds(entityId: string): readonly string[] {
  if (!isItemEntity(entityId)) return [];
  const namespace = entityId.slice(0, -ITEM.length);
  return ITEM_COST_FIELDS.map((field) => `${namespace}:field.${field}`);
}

/**
 * LOOKUP-KEEP-1: the currency of an item's own price or standard cost. The
 * platform keeps one plain number in each currency, and only the field says
 * which. Null: not one of them.
 */
export function itemAmountCurrency(
  entityId: string,
  fieldId: string,
): 'CAD' | 'USD' | 'EUR' | null {
  if (!isItemEntity(entityId)) return null;
  const code = /:field\.item_(?:price|standard_cost)_(cad|usd|eur)$/u.exec(
    fieldId,
  )?.[1];
  return code ? (code.toUpperCase() as 'CAD' | 'USD' | 'EUR') : null;
}

/** Whether a declaration or a request names one of `fieldIds` anywhere. */
export function namesField(
  value: unknown,
  fieldIds: ReadonlySet<string>,
): boolean {
  if (fieldIds.size === 0 || value === undefined) return false;
  const text = JSON.stringify(value) ?? '';
  return [...fieldIds].some((fieldId) => text.includes(`"${fieldId}"`));
}

/**
 * COST-HOME-1: the name under which the cost query of a release in which
 * nothing brings goods in at a cost names a read that nobody can hold: a cost
 * stored some other way (an opening stock) is then told to nobody.
 */
export const NO_COST_SOURCE = 'noCostSource' as const;

/**
 * COST-HOME-1: of the reads an item's cost query names, those of an owner's own
 * documents that bring goods in at a cost. The compiler names them by their
 * record type, the built-in ones have a plain name.
 */
export function ownCostReads<Reference>(
  queries: Readonly<Record<string, Reference>>,
): Readonly<Record<string, Reference>> {
  return Object.fromEntries(
    Object.entries(queries).filter(([name]) => name.includes(':entity.')),
  );
}

/** The record types whose reads together show what each customer pays. */
export const AGREED_PRICE_TYPES = [
  ':entity.price_list',
  ':entity.price_list_entry',
  ':entity.price_list_assignment',
] as const;
