import { createHash } from 'node:crypto';
import { z } from 'zod';
import { isTenantId, localOf } from './apply/shared.js';

const role = <T extends string>(name: T) =>
  `northstar.ledger:role.${name}` as const;
const income = [
  role('revenue'),
  role('other_income'),
  role('discounts_given'),
] as const;
const expense = [
  role('expense'),
  role('other_expense'),
  role('prepaid_expense'),
  role('fixed_asset'),
  role('bank_fees'),
] as const;
const receipt = [role('cash'), role('undeposited_funds')] as const;
const payment = [role('cash')] as const;
const roles = z.enum([...income, ...expense, ...receipt]);
export const postingShape = z.strictObject({
  direction: z.enum(['receivable', 'payable']),
  side: z.enum(['debit', 'credit']),
  lineEntityId: z.string().nullable(),
});
export type PostingShape = z.infer<typeof postingShape>;
const table = {
  receivable: {
    debit: { lined: income, entered: income },
    credit: { lined: income, entered: receipt },
  },
  payable: {
    debit: { lined: expense, entered: expense },
    credit: { lined: expense, entered: payment },
  },
};
export function postingRoles(shape: PostingShape): readonly string[] {
  return table[shape.direction][shape.side][
    shape.lineEntityId === null ? 'entered' : 'lined'
  ];
}
export function postingRoleLabel(id: string): string {
  const words = id.split('.').at(-1)!.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
export function postingChoiceSchema(entity: z.ZodString) {
  return z.strictObject({
    kind: z.literal('declareOpenItemPosting'),
    entity,
    defaultRoleId: roles,
    allowedRoleIds: z.array(roles).min(1).max(32),
    lineChoosesAccount: z.boolean().optional(),
    /**
     * JOB-PROFITABILITY-2: one of the lines' links to a cost-object record
     * type (listed per posting target); each posted line's record is then
     * stored on its revenue or expense journal line.
     */
    costObjectLink: entity.optional(),
  });
}

/**
 * JOB-PROFITABILITY-2: the line links a posting rule may carry onto journal
 * lines: a live to-one reference from the item's own lines to a record type
 * declared as a cost object (Customize: declareJournalCostObject).
 */
export function postingCostObjectLinks(
  definition: {
    readonly relations?: readonly Json[] | undefined;
    readonly costObjects?: readonly unknown[] | undefined;
  },
  lineEntityId: string | null,
): readonly { relationId: string; targetEntityId: string }[] {
  if (!lineEntityId) return [];
  const types = new Set(
    ((definition.costObjects ?? []) as readonly Json[]).map((c) => c.entityId),
  );
  return (definition.relations ?? []).flatMap((r) => {
    const source = (r.sourceEntity as Json | undefined)?.targetId;
    const target = (r.targetEntity as Json | undefined)?.targetId;
    return r.lifecycle !== 'retired' &&
      source === lineEntityId &&
      r.cardinality === 'manyToOne' &&
      r.ownership === 'reference' &&
      typeof r.relationId === 'string' &&
      typeof target === 'string' &&
      types.has(target)
      ? [{ relationId: r.relationId, targetEntityId: target }]
      : [];
  });
}
type Json = Record<string, unknown>;
export function targetPostingShape(
  definition: {
    readonly openItems?: readonly unknown[] | undefined;
    readonly relations?: readonly Json[] | undefined;
  },
  entity: string,
): PostingShape | null {
  const item = (definition.openItems as readonly Json[] | undefined)?.find(
    (i) => i.entityId === entity,
  );
  if (!item?.documentDateFieldId) return null;
  const relationId = (item.lines as Json | undefined)?.relationId;
  const line =
    relationId &&
    (definition.relations?.find((r) => r.relationId === relationId)
      ?.sourceEntity as Json | undefined);
  const shape = postingShape.safeParse({
    direction: item.direction,
    side: item.side,
    lineEntityId: item.lines ? (line as Json | undefined)?.targetId : null,
  });
  return shape.success ? shape.data : null;
}
export function postingRuleId(choice: {
  entity: string;
  defaultRoleId: string;
  allowedRoleIds: readonly string[];
  lineChoosesAccount?: boolean | undefined;
  receiptComparison?:
    | { orderAccountRelationId: string; orderUnitPriceFieldId: string }
    | undefined;
  stockLines?:
    | { itemFieldId: string; quantityFieldId: string; receiptLink: string }
    | undefined;
  costObjectLink?: string | undefined;
}) {
  const digest = createHash('sha256')
    .update(
      JSON.stringify([
        choice.entity,
        choice.defaultRoleId,
        [...choice.allowedRoleIds].sort(),
        choice.lineChoosesAccount === true,
        // Keep historical rule IDs byte-identical for ordinary postings.
        ...(choice.stockLines
          ? [
              choice.stockLines.itemFieldId,
              choice.stockLines.quantityFieldId,
              choice.stockLines.receiptLink,
            ]
          : []),
        ...(choice.receiptComparison
          ? [
              choice.receiptComparison.orderAccountRelationId,
              choice.receiptComparison.orderUnitPriceFieldId,
            ]
          : []),
        ...(choice.costObjectLink ? ['costObject', choice.costObjectLink] : []),
      ]),
    )
    .digest('hex');
  return choice.entity.split(':')[0] + ':posting.custom_' + digest;
}

export function postingPin(
  definition: Parameters<typeof targetPostingShape>[0],
  choice: Parameters<typeof postingRuleId>[0],
) {
  const shape = targetPostingShape(definition, choice.entity);
  if (!shape) return undefined;
  const line = shape.lineEntityId;
  return {
    ...shape,
    ruleId: postingRuleId(choice),
    lineRoleFieldId:
      choice.lineChoosesAccount && line
        ? line.split(':')[0] +
          ':field.' +
          (isTenantId(line) ? '' : 'custom_') +
          localOf(line) +
          '_posting_role'
        : null,
  };
}
