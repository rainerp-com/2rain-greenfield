import { z } from 'zod';
import {
  budgetPage,
  budgetTypeOf,
  companyBudgetOf,
  type BudgetField,
} from '../../../canonical-model/src/company-budget.js';
import { applyBudget } from '../apply/declare-budget.js';
import { isTenantId } from '../apply/shared.js';
import { WrittenPage } from '../rows-pages.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type the owner built that can be the budget, or that is it. */
export interface BudgetOffer {
  readonly entityId: string;
  readonly label: string;
  readonly isBudget: boolean;
  readonly accounts: readonly BudgetField[];
  readonly months: readonly BudgetField[];
  readonly amounts: readonly (BudgetField & {
    readonly currencyCode: string;
  })[];
}

/** The persisted member; what drafts it says all but the page. */
export const BudgetPatch = z.strictObject({
  kind: z.literal('declareBudget'),
  entity: draftId,
  account: draftId.optional(),
  month: draftId.optional(),
  // Not `amount`: in an approval that is an object (as in declareBuyingOrders).
  amountField: draftId.optional(),
  remove: z.literal('yes').optional(),
  /** IMPORT-BOOKS-1: the page for rows its list also gets, whole, as it was
   * written when this was drafted. A member from before has none. */
  writes: WrittenPage.optional(),
});

type Row = Record<string, unknown>;
/** Nothing is offered beside a budget but taking it off. */
export function budgetOffers(definition: Readonly<Row>): BudgetOffer[] {
  const now = companyBudgetOf(definition)?.entityId;
  return ((definition.entities ?? []) as readonly Row[])
    .map((entity) => String(entity.entityId))
    .filter((id) => isTenantId(id) && (!now || now === id))
    .flatMap((id) => {
      const type = budgetTypeOf(definition, id);
      if (typeof type === 'string') return [];
      const { label, accounts, months, amounts } = type;
      return [
        {
          entityId: id,
          label,
          isBudget: now === id,
          accounts,
          months,
          amounts: amounts.map(({ fieldId, label: name, currencyCode }) => ({
            fieldId,
            label: name,
            currencyCode,
          })),
        },
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the approver reads when a budget comes or goes. */
export function budgetSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = companyBudgetOf(from);
  const after = companyBudgetOf(to);
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  const label = (def: Readonly<Row>, key: string, id: string) =>
    String(
      ((def[key] ?? []) as readonly Row[]).find(
        (row) => (key === 'entities' ? row.entityId : row.fieldId) === id,
      )?.label ?? id,
    );
  return [
    ...(before
      ? [
          `“${label(from, 'entities', before.entityId)}” is no longer the budget. The income statement shows what was posted, without Budget and Difference. The rows stay stored.`,
        ]
      : []),
    ...(after
      ? [
          `“${label(to, 'entities', after.entityId)}” is the budget of each company: “${label(to, 'fields', after.accountFieldId)}” is the account code, “${label(to, 'fields', after.monthFieldId)}” the month and “${label(to, 'fields', after.amountFieldId)}” the amount. The income statement shows Budget and Difference beside the posted figure when it is run for whole months. Only a person who may read both the statement and “${label(to, 'entities', after.entityId)}” with these three fields sees them. It posts nothing and gives nobody a new right.`,
        ]
      : []),
  ];
}

const choices = (fields: readonly BudgetField[]) =>
  fields.map((f) => ({ value: f.fieldId, label: f.label }));

/** BUDGET-CHARTS-1 descriptor: one schema for the form and the drafter. */
export const budgetKind = defineChangeKind({
  kind: 'declareBudget',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_BUDGET_INVALID',
    repairable: true,
    rules: [
      'declareBudget names a listed record type you built, and which of its listed fields hold the account code (text), the month (a date) and the amount (money with one fixed currency). The type belongs to one company, is not lines, has no stages and requires no other field. There is one budget: another one is refused until the first is taken off with remove "yes", which names the type alone.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'budgetOffers', offers: budgetOffers },
  apply: applyBudget,
  drafter: {
    input: BudgetPatch.omit({ writes: true }),
    toMembers: ({ req }) => {
      const { account, month, amountField, remove } = req as {
        readonly [key: string]: string | undefined;
      };
      return [
        {
          ...req,
          ...(remove === undefined &&
            account &&
            month &&
            amountField && {
              writes: budgetPage({ account, month, amountField }),
            }),
        },
      ];
    },
    guidance:
      'Use declareBudget when the owner wants to compare what was posted with a budget ("show the budget beside the income statement", "are we over budget"). A row is one account code, one month and one amount. When no listed type fits, first add a record type with a text field, a date field and a money field with a fixed currency, all three required, and name it here in the same change set. The income statement then shows Budget and Difference for whole months, for people who may read both. It has no budget by department, quarter or record, warns nobody and stops nothing. Its list also gets a page to paste rows into, “Paste rows”, which declareFileImport changes or takes off. remove "yes" takes the budget off and keeps the rows. Publishing adds no permissions and posts nothing.',
    examples: [
      {
        kind: 'declareBudget',
        entity: 'northstar.app:entity.custom_example',
        account: 'northstar.app:field.custom_example_account',
        month: 'northstar.app:field.custom_example_month',
        amountField: 'northstar.app:field.custom_example_amount',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => (label ? `Budget: “${label}”` : 'Budget'),
    fields: [
      {
        name: 'account',
        label: 'Account code',
        control: 'select',
        options: (offer) =>
          (offer as BudgetOffer).isBudget
            ? []
            : choices((offer as BudgetOffer).accounts),
      },
      {
        name: 'month',
        label: 'Month (any day in it)',
        control: 'select',
        options: (offer) =>
          (offer as BudgetOffer).isBudget
            ? []
            : choices((offer as BudgetOffer).months),
      },
      {
        name: 'amountField',
        label: 'Amount',
        control: 'select',
        options: (offer) =>
          (offer as BudgetOffer).isBudget
            ? []
            : (offer as BudgetOffer).amounts.map((f) => ({
                value: f.fieldId,
                label: `${f.label} (${f.currencyCode})`,
              })),
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as BudgetOffer).entityId,
      ...((offer as BudgetOffer).isBudget && { remove: 'yes' }),
    }),
    offerLabel: (offer) =>
      (offer as BudgetOffer).isBudget
        ? `${(offer as BudgetOffer).label}: no longer the budget (leave the fields empty)`
        : `${(offer as BudgetOffer).label}: use it as the budget`,
    listed: true,
  },
});
