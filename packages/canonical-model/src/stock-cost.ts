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
export const STOCK_COST_OPERATION_READER = 174;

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

/** The declaration check the compiler runs; null when it is sound or absent. */
export function stockCostDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): { readonly subject: string; readonly rule: string } | null {
  if (pkg.languageVersion !== 'v6') return null;
  const bills = stockCostBillTypes(pkg);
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
    const { act, entityId } = parsed.data;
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
  taxed:
    'This bill has sales tax. Whether tax on such a cost belongs in the value of stock is a question for your accountant, so a bill with tax cannot be added to stock yet. Nothing was changed.',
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
  returnLeavesCost: `A cost added later, such as freight, stands on goods of this item. Sending this quantity back at the cost of its receipt would leave that cost on goods that are no longer there. Send back fewer, or ${USED_GOODS}. Or, if no stock left since that cost was added, undo it on its bill first and then send the goods back.`,
  voidLeavesCost: `A cost was added later to goods of this item, such as freight. Taking this arrival back would leave a value, or leave that cost on goods that are no longer there. ${USED_GOODS[0]!.toUpperCase()}${USED_GOODS.slice(1)}. If you may not do that, ask a person who may. Or, if no stock left since that cost was added, undo it on its bill first, then take the arrival back.`,
  receiptHasCost: `A later cost was added to these goods, so this arrival cannot be taken back as it is. ${USED_GOODS[0]!.toUpperCase()}${USED_GOODS.slice(1)}. Or, if no stock left since that cost was added, undo it on its bill first, then take the arrival back.`,
});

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
