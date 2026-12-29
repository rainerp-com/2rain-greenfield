import type { ReceiptComparison } from '../../canonical-model/src/receipt-comparison.js';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  COST_HOLDING_ROLES,
  HELD_MONEY_ROLE,
  PRICE_DIFFERENCE_ROLE,
} from '@north-star/canonical-model';
import { WRITTEN_OFF_ROLES } from '../../canonical-model/src/record-members.js';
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
// DEPOSIT-HOLD-1: HELD_MONEY_ROLE is offered to no document by its shape;
// only `creditRefund` (apply/open-item-posting.ts) admits it.
// SUPPLIER-CREDIT-1: nor is PRICE_DIFFERENCE_ROLE; only a supplier credit for
// goods sent back takes it, alone.
const roles = z.enum([
  ...income,
  ...expense,
  ...receipt,
  HELD_MONEY_ROLE,
  PRICE_DIFFERENCE_ROLE,
  // BILL-CONTROL-1: only for money paid to a supplier before the bill.
  role('other_current_asset'),
  role('supplier_prepayments'),
]);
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
/**
 * BOOKS-GAPS-1: what is never paid is a cost. A lined credit to a customer may
 * be one, as the credit form asks it; it is offered to no type that has yet to
 * say what it is, as money held and a refund are not.
 */
export const writtenOffRoles = (shape: PostingShape): readonly string[] =>
  shape.direction === 'receivable' &&
  shape.side === 'credit' &&
  shape.lineEntityId !== null
    ? [...WRITTEN_OFF_ROLES]
    : [];
/** Why a credit note that writes off and sales tax do not go together. */
export const WRITE_OFF_WITHOUT_TAX =
  'A credit note that writes off what a customer never pays carries no sales tax. What becomes of that tax is for the accountant to decide.';
export function postingRoleLabel(id: string): string {
  const words = id.split('.').at(-1)!.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
/** BILL-CONTROL-1: said wherever the account of money paid ahead is chosen. */
export const PAID_AHEAD_ACCOUNT =
  'Which account is right is your accountant’s decision. The company’s account list says which of its accounts this is.';
/** BILL-ACCOUNT-1: the field added to the lines, found again by this label. */
export const LINE_ACCOUNT_LABEL = 'Account number';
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
    /**
     * DEFERRED-REVENUE-1: lines of a lined invoice may be recognized over
     * time. Adds a "Recognize from" date to the lines and either a
     * "Recognize until" date or a whole number of "Recognition periods"
     * (calendar months). A line with a start date posts to deferred revenue
     * and is moved to its income role month by month by a confirmed run.
     */
    recognizeOverTime: z.enum(['endDate', 'periods']).optional(),
    /**
     * DEFERRED-REVENUE-1 (credit notes): on a lined receivable credit, the
     * stored header link that names the deferred invoice it credits (one of
     * the target's offered `creditLinks`). The next recognition run reduces
     * that invoice's unrecognized periods pro rata.
     */
    creditsInvoiceRelationId: z.string().min(1).max(200).optional(),
    /**
     * PREPAID-SPREAD-1: lines of a lined bill may be paid for several months.
     * Adds "Cost from" (a date) and "Number of months" to the lines. A line
     * with both posts to this existing asset account and moves to its own cost
     * account in equal monthly shares, each confirmed by a person.
     */
    spreadCosts: z.enum(COST_HOLDING_ROLES).optional(),
    /**
     * BILL-ACCOUNT-1: each line may say which account it goes to. Adds an
     * "Account number" to the lines. For a type that posts already, sent with
     * the roles that stand, it adds this alone.
     */
    lineAccounts: z.literal(true).optional(),
    /**
     * BILL-CONTROL-1: a supplier's document that is issued only with one posted
     * payment used on it. 'ahead': money paid before the bill, on the asset
     * account named here. 'back': money the supplier paid back.
     */
    supplierMoney: z.enum(['ahead', 'back']).optional(),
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
  recognizeOverTime?: 'endDate' | 'periods' | undefined;
  creditsInvoiceRelationId?: string | undefined;
  spreadCosts?: string | undefined;
  lineAccounts?: true | undefined;
  receiptComparison?: ReceiptComparison | undefined;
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
          ? 'arrivalAccountRelationId' in choice.receiptComparison
            ? ['arrival', choice.receiptComparison.arrivalAccountRelationId]
            : [
                choice.receiptComparison.orderAccountRelationId,
                choice.receiptComparison.orderUnitPriceFieldId,
              ]
          : []),
        ...(choice.costObjectLink ? ['costObject', choice.costObjectLink] : []),
        ...(choice.recognizeOverTime
          ? ['recognition', choice.recognizeOverTime]
          : []),
        ...(choice.creditsInvoiceRelationId
          ? ['credits', choice.creditsInvoiceRelationId]
          : []),
        ...(choice.spreadCosts ? ['spreadCosts', choice.spreadCosts] : []),
        ...(choice.lineAccounts ? ['lineAccounts'] : []),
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

/**
 * DEFERRED-REVENUE-1: the header links a lined receivable credit may name as
 * "the deferred invoice it credits": active, many-to-one links from the
 * credit's own type to a lined receivable invoice type whose posting rule
 * recognizes lines over time.
 */
export function creditInvoiceLinks(
  definition: {
    readonly openItems?: readonly unknown[] | undefined;
    readonly relations?: readonly Json[] | undefined;
    readonly openItemPostings?: readonly unknown[] | undefined;
  },
  entity: string,
): readonly { relationId: string; label: string }[] {
  const shape = targetPostingShape(definition, entity);
  if (
    !shape ||
    shape.direction !== 'receivable' ||
    shape.side !== 'credit' ||
    shape.lineEntityId === null
  )
    return [];
  const recognizing = (target: unknown) => {
    const invoice = targetPostingShape(definition, String(target));
    const rule = (definition.openItemPostings as Json[] | undefined)?.find(
      (r) => r.openItemEntityId === target,
    );
    const declared = (rule?.counterRole as Json | undefined)?.recognition as
      Json | undefined;
    return (
      invoice?.direction === 'receivable' &&
      invoice.side === 'debit' &&
      invoice.lineEntityId !== null &&
      typeof declared?.startFieldId === 'string'
    );
  };
  return (definition.relations ?? [])
    .filter(
      (r) =>
        (r.sourceEntity as Json | undefined)?.targetId === entity &&
        r.lifecycle !== 'retired' &&
        r.cardinality === 'manyToOne' &&
        recognizing((r.targetEntity as Json | undefined)?.targetId),
    )
    .map((r) => ({
      relationId: String(r.relationId),
      label:
        typeof r.label === 'string'
          ? r.label
          : String(r.relationId)
              .split(':relation.')
              .at(-1)!
              .replace(/^custom_/u, '')
              .replaceAll('_', ' '),
    }));
}
