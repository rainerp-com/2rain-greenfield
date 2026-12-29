import { z } from 'zod';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * FREIGHT-COST-1: a cost an issued supplier bill charged (freight, duty)
 * becomes part of what received goods cost. Two person-confirmed operations on
 * the bill's own record, declared by Customize (`declareStockCosts`): `add`
 * spreads an amount over received lines, `undo` takes one addition out again.
 * The ledger works out and checks everything; this is only which record type
 * offers them.
 */
export const STOCK_COST_BINDING_VERSION = 'stockCost/v1' as const;
export const STOCK_COST_ACTS = ['add', 'undo'] as const;
export type StockCostAct = (typeof STOCK_COST_ACTS)[number];
export const STOCK_COST_CAPABILITIES: Readonly<Record<StockCostAct, string>> =
  Object.freeze({
    add: 'northstar.ledger:capability.ledger_stock_cost_add',
    undo: 'northstar.ledger:capability.ledger_stock_cost_undo',
  });
/** The text arguments of each act, in input order. */
export const STOCK_COST_ARGUMENTS: Readonly<
  Record<StockCostAct, readonly string[]>
> = Object.freeze({
  add: ['charge', 'amount', 'receipts', 'split', 'typed', 'digest'],
  undo: ['addition', 'digest'],
});
/** A runtime below this rung does not know the binding. */
export const STOCK_COST_OPERATION_READER = 180;
/** BILL-PRICE-1: nor that a bill's other price may follow the goods. */
export const BILL_PRICE_OPERATION_READER = 256;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
export const StockCostBinding = z.strictObject({
  bindingVersion: z.literal(STOCK_COST_BINDING_VERSION),
  act: z.enum(STOCK_COST_ACTS),
  /** The bill's record type: a payable that posts, with its own issue. */
  entityId: id,
  /**
   * BILL-PRICE-1, on `add` only: a bill of this type at another price than its
   * goods came in at is issued, and the difference follows the goods. Whoever
   * issues it needs this operation's own permission. Absent, it is refused.
   */
  billPrice: z.literal('followsGoods').optional(),
});
export type StockCostBinding = z.infer<typeof StockCostBinding>;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];

/** Any operation of a definition or catalog that carries the binding. */
export function hasStockCosts(value: unknown): boolean {
  return rows(value, 'operations').some((op) => Object.hasOwn(op, 'stockCost'));
}

/** BILL-PRICE-1: a bill type whose other price follows the goods. */
export function hasBillPrice(value: unknown): boolean {
  return rows(value, 'operations').some(
    (op) => record(op.stockCost) && op.stockCost.billPrice !== undefined,
  );
}

/** The bill types that are compared with arrivals: only those know a price the goods came in at. */
export function comparedBillTypes(definition: unknown): readonly string[] {
  return rows(definition, 'openItemPostings').flatMap((rule) =>
    record(rule.receiptComparison) && typeof rule.openItemEntityId === 'string'
      ? [rule.openItemEntityId]
      : [],
  );
}

/**
 * The record types a cost can come from: a supplier's bill that posts to an
 * expense account (a payable debit with its own posting rule).
 */
export function stockCostBillTypes(definition: unknown): readonly string[] {
  const rules = rows(definition, 'openItemPostings');
  return rows(definition, 'openItems').flatMap((item) => {
    const rule = rules.find((r) => r.openItemEntityId === item.entityId);
    const allowed = record(rule?.counterRole)
      ? rule.counterRole.allowedRoleIds
      : undefined;
    return item.direction === 'payable' &&
      item.side === 'debit' &&
      typeof item.entityId === 'string' &&
      Array.isArray(allowed) &&
      allowed.some(
        (role) =>
          role === 'northstar.ledger:role.expense' ||
          role === 'northstar.ledger:role.other_expense',
      )
      ? [item.entityId]
      : [];
  });
}

export const STOCK_COST_COMPILER_SENTENCE =
  'Adding costs to stock needs one Add and one Undo on a supplier bill that posts to an expense account, each under a permission of that bill given by name only.';

export const BILL_PRICE_COMPILER_SENTENCE =
  'A bill at another price can follow the goods only on “Add”, and only on a supplier bill whose lines are compared with what arrived.';

/** The declaration check the compiler runs; null when it is sound or absent. */
export function stockCostDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): { readonly subject: string; readonly rule: string } | null {
  if (pkg.languageVersion !== 'v6') return null;
  const bills = stockCostBillTypes(pkg);
  const compared = comparedBillTypes(pkg);
  const seen = new Set<string>();
  const capabilities = new Set(Object.values(STOCK_COST_CAPABILITIES));
  const acts = new Map<string, number>();
  for (const op of pkg.operations) {
    const own = Object.hasOwn(op, 'stockCost');
    const capability =
      op.effect.kind === 'registeredCapabilityEffect'
        ? op.effect.capability.targetId
        : undefined;
    if (!own && !(capability && capabilities.has(capability))) continue;
    const fail = {
      subject: op.operationId,
      rule: STOCK_COST_COMPILER_SENTENCE,
    };
    const parsed = StockCostBinding.safeParse(
      (op as { stockCost?: unknown }).stockCost,
    );
    if (!parsed.success) return fail;
    const { act, entityId, billPrice } = parsed.data;
    if (billPrice && (act !== 'add' || !compared.includes(entityId)))
      return { subject: op.operationId, rule: BILL_PRICE_COMPILER_SENTENCE };
    const key = `${entityId} ${act}`;
    if (
      seen.has(key) ||
      capability !== STOCK_COST_CAPABILITIES[act] ||
      op.lifecycle !== 'active' ||
      op.tier !== 'o1' ||
      op.confirmation !== 'humanRequired' ||
      !bills.includes(entityId) ||
      pkg.queries.find((q) => q.queryId === op.readBack.targetId)?.sourceEntity
        .targetId !== entityId ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === op.permission.targetId &&
          p.lifecycle === 'active' &&
          p.resource.targetId === entityId &&
          (p as { byNameOnly?: unknown }).byNameOnly === true,
      ) ||
      !pkg.capabilityRequirements.some(
        (c) =>
          c.capabilityId === capability &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported',
      )
    )
      return fail;
    seen.add(key);
    acts.set(entityId, (acts.get(entityId) ?? 0) + 1);
  }
  for (const [entityId, count] of acts)
    if (count !== STOCK_COST_ACTS.length)
      return { subject: entityId, rule: STOCK_COST_COMPILER_SENTENCE };
  return null;
}

/** The way out that is open even after stock left: no act on the cost is needed. */
const USED_GOODS =
  'take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note';

/** What a page says before goods go back: how much of a later cost stays, on how many. */
export const laterCostStays = (amount: string, units: string) =>
  `${amount} of cost added later, such as freight, stays on the ${units} still in stock`;

const SENTENCES: Readonly<Record<string, string>> = Object.freeze({
  noStockBooks:
    'This company does not keep its stock in the books, so a cost cannot be added to stock here. Set up stock accounting first.',
  nothingCharged:
    'Nothing on this bill can be added to stock. The bill must be issued, not void, and have charged an expense account.',
  chargeNeeded:
    'This bill made more than one charge. Choose which charge to add.',
  splitNeeded: 'Choose how to spread the cost.',
  receiptNeeded: 'Choose at least one received line.',
  receiptRepeated: 'A received line is named twice. Name it once.',
  receiptUnavailable:
    'A chosen received line is no longer available: its arrival was taken back, is not in the books, or you may not read its cost. Choose again.',
  tooMany: 'One cost goes to at most 200 received lines. Choose fewer.',
  unitsDiffer:
    'The chosen lines are counted in different units, so they cannot be spread by quantity. Spread by value, or type the amounts.',
  noValue:
    'The chosen lines have no value or quantity to spread by. Type the amounts.',
  notBooked:
    'An item on these lines has stock movements that are not valued in the books yet, so what is left of it cannot be stated. Release the waiting postings first.',
  noCostOfSales:
    'Some of these goods are already gone, and this company has no cost of sales account for stock. Name it in Set up stock accounting first.',
  additionUnavailable: 'Choose a cost that was added from this bill.',
  alreadyUndone: 'This cost was already taken out of stock.',
  stockLeftSince:
    'Stock of these items left after this cost was added, and took its part of the cost with it. Take those goods back first, or leave the cost as it is.',
  mergedSince:
    'Stock of these items was merged into another item after this cost was added, and the cost went with it. It cannot be taken out on its own any more. Leave the cost as it is.',
  undoLeavesLess:
    'Goods of these items went back to the supplier after this cost was added. Without the cost, what was left of them would be worth less than nothing, now or on a day since. Leave the cost as it is, or take those goods in again first where that is possible.',
  sourceInUse:
    'A cost of this bill was added to stock. Undo that first, then void the bill. If that is refused, leave this bill as it is and enter what the supplier gives back as an ordinary credit note.',
  returnLeavesCost: `A cost added later, such as freight, or tax that is not claimed back, stands on goods of this item. Sending this quantity back at the cost of its receipt would leave that cost on goods that are no longer there. Send back fewer, or ${USED_GOODS}. For the tax that is the way out, and its bill stays as it is. Or, if no stock left since that cost was added, undo it on its bill first and then send the goods back.`,
  voidLeavesCost: `A cost was added later to goods of this item, such as freight. Taking this arrival back would leave a value, or leave that cost on goods that are no longer there. ${USED_GOODS[0]!.toUpperCase()}${USED_GOODS.slice(1)}. If you may not do that, ask a person who may. Or, if no stock left since that cost was added, undo it on its bill first, then take the arrival back.`,
  receiptHasCost: `A later cost was added to these goods, so this arrival cannot be taken back as it is. ${USED_GOODS[0]!.toUpperCase()}${USED_GOODS.slice(1)}. Or, if no stock left since that cost was added, undo it on its bill first, then take the arrival back.`,
});

/** BILL-PRICE-1: a bill at another price than its goods came in at. */
const PRICE_SENTENCES: Readonly<Record<string, string>> = Object.freeze({
  notBooked:
    'An item on this bill has stock movements that are not valued in the books yet, so where the difference in price, or its tax that is not claimed back, belongs cannot be stated. Release the waiting postings first. Nothing was changed.',
  goodsBack:
    'Some goods of an arrival on this bill went back to the supplier before it was billed, so a difference in price cannot follow the rest of them. Bill that arrival at the price it came in at, and enter the difference as an ordinary bill or credit note. Nothing was posted.',
  noCostOfSales:
    'Some of these goods are already gone, so a part of the difference in price, or of the tax that is not claimed back, belongs to cost of sales, and this company has no cost of sales account for stock. Name it in Set up stock accounting first.',
  recordUnavailable:
    'Some of these goods were taken for a record that is archived, that you may not read, or that no longer collects costs, and a part of the difference in price belongs on it. Restore the record, or ask for access to it, then issue the bill. Nothing was posted.',
  finishedSince:
    'Some of these goods were taken for a record whose finished goods have already taken its cost into stock, so a lower price can take nothing off it any more. Bill these goods at the price they came in at, and enter the difference as a credit note. Or take the finished goods back first, issue the bill, and finish them again. Nothing was posted.',
  stockLeftSince:
    'Goods of an item on this bill left stock after it was issued and took their part of the difference in price, or of the tax that is not claimed back, with them, so the bill cannot be voided. Take those goods back first. Or leave the bill as it is, and enter what the supplier gives back as a credit note.',
  mergedSince:
    'Stock of an item on this bill was merged into another item after it was issued, and the difference in price, or the tax that is not claimed back, went with it, so the bill cannot be voided. Leave it as it is, and enter what the supplier gives back as a credit note.',
  voidLeavesLess:
    'Without the difference in price of this bill, or its tax that is not claimed back, what is in stock of one of its items would be worth less than nothing, now or on a later day. Leave the bill as it is, and enter what the supplier gives back as a credit note.',
});

/**
 * The sentence for a refusal the ledger names `billPrice.<reason>`, or null. It
 * names days and the bill, never a cost.
 */
export function billPriceSentence(message: string): string | null {
  const named = /\bbillPrice\.([A-Za-z]+)(?::\s*(.*))?/u.exec(message);
  if (!named) return null;
  const [, code, detail = ''] = named;
  const [, day = '', rest = ''] = /^(\S+)\s*(.*)$/su.exec(detail) ?? [];
  switch (code) {
    case 'beforeGoods':
      return `This bill is dated ${day}, and its goods came in on ${rest}. A difference in price can only follow goods that are here. Date the bill ${rest} or later. Nothing was posted.`;
    case 'belowZero':
      return `This bill is cheaper than its goods came in at, and on ${day}, or on a day since, the stock of one of its items was worth less than the difference. Date the bill later, or bill the goods at the price they came in at and enter the difference as a credit note. Nothing was posted.`;
    case 'beforeBill':
      return `The price ${rest ? `of ${rest}` : 'on the bill of these goods'} counts from ${day}. Date this ${day} or later, or void that bill, post this, and enter the bill again.`;
    case 'beforeVoid':
      return `${rest || 'The bill of these goods'} was made void on ${day}, and the goods cost what they came in at only from that day. Date this ${day} or later.`;
    default:
      return PRICE_SENTENCES[code!] ?? null;
  }
}

/**
 * The sentence for a refusal the ledger names `stockCost.<reason>`, or null.
 * `amount` writes minor units in the document's own currency.
 */
export function stockCostSentence(
  message: string,
  amount: (minor: string) => string = (minor) => minor,
): string | null {
  const named = /\bstockCost\.([A-Za-z]+)(?::\s*(.*))?/u.exec(message);
  if (!named) return null;
  const [, code, detail = ''] = named;
  switch (code) {
    case 'amountInvalid':
      return 'Type an amount above zero, with no more decimals than the currency has, for example 12.50.';
    case 'moreThanLeft':
      return `Only ${amount(detail)} of this charge is left to add.`;
    case 'typedTotal':
      return `The typed amounts add up to ${amount(detail)}, not to the amount to add. Make them equal.`;
    case 'otherCurrency':
      return `The bill and a chosen line are in different currencies (${detail}). Choose lines in the bill's currency.`;
    case 'beforeCost': {
      const [, day = '', bill = ''] = /^(\S+)\s*(.*)$/su.exec(detail) ?? [];
      return `The cost ${bill ? `of ${bill}` : 'added to these goods'} counts from ${day}. Date this ${day} or later, or undo that cost, post this, and add it again.`;
    }
    case 'closed': {
      const [day, through] = detail.split(' ');
      return `This would be posted on ${day ?? ''}, and the books are closed through ${through ?? ''}. Nothing is posted into a closed month. Reopen the books, or leave the cost as it is.`;
    }
    default:
      return SENTENCES[code!] ?? null;
  }
}
