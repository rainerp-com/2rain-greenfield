import { z } from 'zod';

import { DocumentPostingBinding } from './document-posting-schema.js';
import type { OpenItemDeclaration } from './open-item-schema.js';

/**
 * SUPPLIER-CREDIT-1: a supplier's credit note for goods that went back after
 * they were billed. The credit names one return, and each of its lines one line
 * of that return with a quantity and the amount the supplier credits. The
 * database takes the cents that wait on the return off the received-not-billed
 * account and books what is between on "Price difference" (0251).
 */
export const PRICE_DIFFERENCE_ROLE =
  'northstar.ledger:role.purchase_price_variance';
/** A runtime below this rung would post the credit against no goods. */
export const RETURNED_GOODS_OPERATION_READER = 159;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function declaresReturnedGoods(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) => isRecord(item) && item.returned !== undefined,
    )
  );
}

export const returnedGoodsDeclaration = (id: z.ZodType<string>) =>
  z.strictObject({
    returnRelationId: id,
    lineRelationId: id,
    quantityFieldId: id,
  });

export const returnedGoodsBinding = (id: z.ZodType<string>) =>
  returnedGoodsDeclaration(id).extend({
    sendBack: z.strictObject({
      operationId: id,
      entityId: id,
      lineEntityId: id,
      lineParentRelationId: id,
      originalLineRelationId: id,
    }),
    /** The bill types whose goods can be credited, with their supplier. */
    bills: z
      .array(z.strictObject({ entityId: id, counterpartyRelationId: id }))
      .min(1)
      .max(64),
    /** Every credit type of the same suppliers, itself included, whose unused
     * credits are named in the review. */
    credits: z
      .array(
        z.strictObject({
          entityId: id,
          counterpartyRelationId: id,
          currencyFieldId: id,
          balanceFieldId: id,
          numberFieldId: id,
          stateFieldId: id,
          live: z.array(id).length(2),
        }),
      )
      .min(1)
      .max(64),
  });
export type ReturnedGoodsBinding = z.infer<
  ReturnType<typeof returnedGoodsBinding>
>;

interface Type {
  readonly entityId: string;
  readonly direction: 'receivable' | 'payable';
  readonly side: 'debit' | 'credit';
  readonly counterpartyRelationId: string;
  readonly currencyFieldId: string;
  readonly numberFieldId: string;
  readonly balanceFieldId: string;
  readonly stateFieldId: string;
  readonly scale: number;
  readonly lines?:
    | {
        readonly entityId: string;
        readonly relationId: string;
        readonly amountFieldId: string;
      }
    | undefined;
  readonly states: {
    readonly open: string;
    readonly partiallySettled: string;
  };
  readonly posting?:
    | {
        readonly counterRole: {
          readonly defaultRoleId: string;
          readonly allowedRoleIds: readonly string[];
          readonly [key: string]: unknown;
        };
      }
    | undefined;
}
interface Model {
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle: string;
    readonly required?: boolean;
    readonly cardinality: string;
    readonly ownership: string;
    readonly sourceEntity: { readonly targetId: string };
    readonly targetEntity: { readonly targetId: string };
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly lifecycle: string;
    readonly presence?: string;
    readonly entity: { readonly targetId: string };
    readonly fieldType: { readonly kind: string };
  }[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle: string;
  }[];
  readonly openItemPostings?:
    | readonly {
        readonly openItemEntityId: string;
        readonly receiptComparison?: unknown;
      }[]
    | undefined;
  readonly documentTaxes?: readonly { readonly entityId: string }[] | undefined;
}

/** Money paid is no credit note: its counter account is cash. */
const paid = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
]);

/** What the credit type reads, or why it is not one, in words. */
export function bindReturnedGoods(
  model: Model,
  item: OpenItemDeclaration,
  types: ReadonlyMap<string, Type>,
  mapped: boolean,
): ReturnedGoodsBinding | string {
  const own = types.get(item.entityId)!;
  const declared = item.returned!;
  const relationOf = (id: string) =>
    model.relations.find((r) => r.relationId === id);
  const requiredLink = (id: string, source: string | undefined) => {
    const link = relationOf(id);
    return link?.lifecycle === 'active' &&
      link.required === true &&
      link.cardinality === 'manyToOne' &&
      link.ownership === 'reference' &&
      link.sourceEntity.targetId === source
      ? link.targetEntity.targetId
      : undefined;
  };
  const partyOf = (type: Type) =>
    relationOf(type.counterpartyRelationId)?.targetEntity.targetId;
  const goods = requiredLink(declared.returnRelationId, own.entityId);
  let sendBack: ReturnedGoodsBinding['sendBack'] | undefined;
  for (const operation of model.operations) {
    if (operation.lifecycle !== 'active' || !('documentPosting' in operation))
      continue;
    const parsed = DocumentPostingBinding.safeParse(operation.documentPosting);
    if (
      parsed.success &&
      'effect' in parsed.data &&
      parsed.data.effect === 'sendBack' &&
      parsed.data.header.entity === goods
    )
      sendBack = {
        operationId: operation.operationId,
        entityId: parsed.data.header.entity,
        lineEntityId: parsed.data.lines.entity,
        lineParentRelationId: parsed.data.lines.relation,
        originalLineRelationId: parsed.data.lines.originalLine,
      };
  }
  const quantity = model.fields.find(
    (f) => f.fieldId === declared.quantityFieldId,
  );
  const role = own.posting?.counterRole;
  if (
    own.direction !== 'payable' ||
    own.side !== 'credit' ||
    !own.lines ||
    !item.void ||
    item.carryIn ||
    !mapped ||
    !sendBack ||
    requiredLink(declared.lineRelationId, own.lines.entityId) !==
      sendBack.lineEntityId ||
    quantity?.lifecycle !== 'active' ||
    quantity.entity.targetId !== own.lines.entityId ||
    quantity.fieldType.kind !== 'exactDecimalFieldType' ||
    quantity.presence !== 'required' ||
    quantity.fieldId === own.lines.amountFieldId
  )
    return 'A credit for goods sent back is a supplier credit with lines that can be voided, a required link to one return, and per line a required link to a line of that return and a quantity.';
  if (
    role?.defaultRoleId !== PRICE_DIFFERENCE_ROLE ||
    role.allowedRoleIds.length !== 1 ||
    Object.keys(role).length !== 2
  )
    return 'A credit for goods sent back books its difference on Price difference and on no other account.';
  const party = partyOf(own);
  const compared = new Set(
    (model.openItemPostings ?? []).flatMap((rule) =>
      rule.receiptComparison === undefined ? [] : [rule.openItemEntityId],
    ),
  );
  const bills = [...types.values()].filter(
    (type) =>
      type.direction === 'payable' &&
      type.side === 'debit' &&
      compared.has(type.entityId) &&
      partyOf(type) === party,
  );
  if (!bills.length)
    return 'A credit for goods sent back needs a bill type of the same suppliers whose lines are compared with what was received.';
  // SALES-TAX-T7A: the credit gives back what the bill bore, so it has a place
  // for tax as soon as one of its bill types has.
  const taxed = new Set(model.documentTaxes?.map((tax) => tax.entityId));
  if (
    taxed.has(own.entityId) !== bills.some((bill) => taxed.has(bill.entityId))
  )
    return 'A supplier bill and the credit for its goods sent back have sales tax together or not at all: add it to both in one change.';
  return {
    ...declared,
    sendBack,
    bills: bills.map(({ entityId, counterpartyRelationId }) => ({
      entityId,
      counterpartyRelationId,
    })),
    credits: [...types.values()]
      .filter(
        (type) =>
          type.direction === 'payable' &&
          type.side === 'credit' &&
          partyOf(type) === party &&
          type.posting?.counterRole.allowedRoleIds.some((id) => !paid.has(id)),
      )
      .map((type) => ({
        entityId: type.entityId,
        counterpartyRelationId: type.counterpartyRelationId,
        currencyFieldId: type.currencyFieldId,
        balanceFieldId: type.balanceFieldId,
        numberFieldId: type.numberFieldId,
        stateFieldId: type.stateFieldId,
        live: [type.states.open, type.states.partiallySettled],
      })),
  };
}
