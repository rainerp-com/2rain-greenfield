import {
  companyBudgetOf,
  companyBudgetProblem,
} from '../../../canonical-model/src/company-budget.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { applyFileImport } from './declare-file-import.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/** BUDGET-CHARTS-1: names the budget, or takes the name off. No permission,
 * action, field, record or stored value is written or removed. */
export function applyBudget(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBudget' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_BUDGET_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const now = companyBudgetOf(authored);
  if (patch.remove) {
    if (now?.entityId !== patch.entity)
      return refuse(`“${type}” is not your budget.`);
    delete authored.companyBudget;
    return null;
  }
  if (now)
    return refuse(
      now.entityId === patch.entity
        ? `“${type}” is your budget already. To choose other fields, take it off first.`
        : 'Another record type is your budget already. Take that off first: two budgets would leave open which one is compared.',
    );
  if (!patch.account || !patch.month || !patch.amountField)
    return refuse(
      `Choose the fields of “${type}” that hold the account code, the month and the amount.`,
    );
  const budget = {
    entityId: patch.entity,
    accountFieldId: patch.account,
    monthFieldId: patch.month,
    amountFieldId: patch.amountField,
  };
  const problem = companyBudgetProblem(authored, budget);
  if (problem) return refuse(problem.message);
  authored.companyBudget = budget;
  return patch.page ? rowsPage(authored, budget) : null;
}

/** The page people paste a budget into: an entry of “Records from a file” like
 * one a company makes itself, to rename, change or take off there. */
const rowsPage = (
  authored: Json,
  budget: {
    readonly entityId: string;
    readonly accountFieldId: string;
    readonly monthFieldId: string;
    readonly amountFieldId: string;
  },
): Outcome | null =>
  list({ fileImports: authored.fileImports ?? [] }, 'fileImports').some(
    (one) => one.entityId === budget.entityId,
  )
    ? null
    : applyFileImport(authored, {
        kind: 'declareFileImport',
        entity: budget.entityId,
        take: true,
        title: 'Paste rows',
        columns: [
          budget.accountFieldId,
          budget.monthFieldId,
          budget.amountFieldId,
        ],
        months: [budget.monthFieldId],
        across: budget.monthFieldId,
        same: [budget.accountFieldId, budget.monthFieldId],
        ifSame: 'replace',
      });
