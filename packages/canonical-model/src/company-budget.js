import { z } from 'zod';
import { active, rows, target } from './record-fact.js';
/**
 * BUDGET-CHARTS-1: the owner-built record type a company calls its budget:
 * one row for each account and month. The income statement reads it, for a
 * person who may read it, and shows Budget and Difference. Nothing is stored
 * beside the rows and nothing posts. An application that names no budget
 * compiles to the bytes it had.
 */
/** A lower runtime does not know the key and would show no budget. */
export const COMPANY_BUDGET_OPERATION_READER = 227;
export const companyBudgetSchemas = (id) => ({
    companyBudget: z
        .strictObject({
        entityId: id,
        accountFieldId: id,
        monthFieldId: id,
        amountFieldId: id,
    })
        .optional(),
});
export const companyBudgetOf = (def) => def?.companyBudget ??
    null;
/** Rows of a budget: account, month and amount, or a column for each month. */
export const budgetPage = (of) => ({
    title: 'Paste rows',
    columns: [
        { column: of.account },
        { column: of.month, month: true },
        { column: of.amountField },
    ],
    across: of.month,
    same: { columns: [of.account, of.month], then: 'replace' },
});
/** What the statement says of the rows it reads, for whatever takes rows. */
export function budgetRowsTaken(def) {
    const budget = companyBudgetOf(def);
    return budget
        ? [
            {
                entityId: budget.entityId,
                readAsFigures: true,
                starts: () => budgetPage({
                    account: budget.accountFieldId,
                    month: budget.monthFieldId,
                    amountField: budget.amountFieldId,
                }),
            },
        ]
        : [];
}
const kindOf = (field) => field.fieldType?.kind;
/**
 * The parts of a type that can be a budget, or the reason why not. A row is
 * an account, a month and an amount and nothing else that must be filled in,
 * so rows can be pasted. A type with stages is refused: whether a draft
 * already counts would be a guess.
 */
export function budgetTypeOf(def, entityId) {
    const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
    if (!active(entity))
        return 'This record type is not in use.';
    const label = String(entity.label);
    if (entity.companyOwnership !== 'entityOwned')
        return `“${label}” is shared by all companies. A budget belongs to one company.`;
    const links = rows(def, 'relations').filter((r) => active(r) && target(r.sourceEntity) === entityId);
    if (links.some((r) => r.ownership === 'parentScopedChild'))
        return `“${label}” is the lines of another record. A budget is a record type of its own.`;
    if (rows(def, 'stateMachines').some((m) => active(m) && target(m.entity) === entityId))
        return `“${label}” has stages. A budget has none, so that every row counts.`;
    const fields = rows(def, 'fields').filter((f) => active(f) && target(f.entity) === entityId);
    const amounts = entity.reportSource?.amounts ?? [];
    const named = (f) => ({
        fieldId: String(f.fieldId),
        label: String(f.label),
    });
    const type = {
        entityId,
        label,
        accounts: fields.filter((f) => kindOf(f) === 'textFieldType').map(named),
        months: fields.filter((f) => kindOf(f) === 'dateFieldType').map(named),
        amounts: fields.flatMap((f) => {
            const currency = amounts.find((a) => a.fieldId === f.fieldId)?.currency;
            return kindOf(f) === 'exactDecimalFieldType' &&
                currency?.kind === 'fixed' &&
                currency.currencyCode
                ? [
                    {
                        ...named(f),
                        currencyCode: currency.currencyCode,
                        scale: Number(f.fieldType.scale),
                    },
                ]
                : [];
        }),
    };
    if (!type.accounts.length)
        return `“${label}” needs a text field for the account code.`;
    if (!type.months.length)
        return `“${label}” needs a date field for the month.`;
    if (!type.amounts.length)
        return `“${label}” needs a money field with one fixed currency.`;
    const must = [
        ...fields
            .filter((f) => f.presence === 'required')
            .map((f) => String(f.fieldId)),
        ...links
            .filter((r) => r.presence === 'required' || r.required === true)
            .map((r) => String(r.relationId)),
    ];
    const fits = (list) => list.filter((f) => must.includes(f.fieldId)).length;
    const known = [...type.accounts, ...type.months, ...type.amounts].map((f) => f.fieldId);
    if (must.some((one) => !known.includes(one)) ||
        [type.accounts, type.months, type.amounts].some((list) => fits(list) > 1))
        return `“${label}” asks for more than an account, a month and an amount. Nothing else may be required.`;
    return type;
}
const calls = (def, budget) => {
    const list = rows(def, 'queries').find((q) => active(q) &&
        q.queryType === 'list' &&
        q.tier === 'q0' &&
        !q.readModel &&
        // The type's own list of every row, not a narrower one beside it.
        q.queryId === budget.entityId.replace(':entity.', ':query.') + '_list' &&
        target(q.sourceEntity) === budget.entityId &&
        q.legalEntityScope
            ?.cardinality === 'exactlyOne');
    const create = rows(def, 'operations').find((o) => {
        const effect = o.effect;
        return (active(o) &&
            effect?.kind === 'createRecordEffect' &&
            target(effect.entity) === budget.entityId);
    });
    return { list, create };
};
/** What does not hold together, in words, or null. */
export function companyBudgetProblem(def, budget = companyBudgetOf(def)) {
    if (!budget)
        return null;
    const { entityId } = budget;
    const type = budgetTypeOf(def, entityId);
    if (typeof type === 'string')
        return { entityId, message: type };
    const parts = [
        [type.accounts, budget.accountFieldId, 'account code', 'text field'],
        [type.months, budget.monthFieldId, 'month', 'date field'],
        [
            type.amounts,
            budget.amountFieldId,
            'amount',
            'money field with one fixed currency',
        ],
    ];
    for (const [offered, chosen, part, kind] of parts)
        if (!offered.some((f) => f.fieldId === chosen))
            return {
                entityId,
                message: `Choose a ${kind} of “${type.label}” for the ${part}.`,
            };
    const chosen = parts.map(([, fieldId]) => fieldId);
    const other = rows(def, 'fields').find((f) => active(f) &&
        target(f.entity) === entityId &&
        f.presence === 'required' &&
        !chosen.includes(f.fieldId));
    if (other)
        return {
            entityId,
            message: `“${String(other.label)}” must be filled in on “${type.label}” and is not part of the budget. Choose it, or let it be empty.`,
        };
    const { list, create } = calls(def, budget);
    if (!list || !create)
        return {
            entityId,
            message: `“${type.label}” needs a list and a form of its own.`,
        };
    return null;
}
export function bindCompanyBudget(def) {
    const budget = companyBudgetOf(def);
    if (!budget || companyBudgetProblem(def, budget))
        return null;
    const type = budgetTypeOf(def, budget.entityId);
    const amount = type.amounts.find((f) => f.fieldId === budget.amountFieldId);
    const account = rows(def, 'fields').find((f) => f.fieldId === budget.accountFieldId);
    const { list, create } = calls(def, budget);
    return {
        ...budget,
        label: type.label,
        currencyCode: amount.currencyCode,
        scale: amount.scale,
        accountLength: Number(account.fieldType.maximumLength),
        rowsWhole: [
            budget.accountFieldId,
            budget.monthFieldId,
            budget.amountFieldId,
        ].every((id) => rows(def, 'fields').some((f) => f.fieldId === id && f.presence === 'required')),
        listQueryId: String(list.queryId),
        createOperationId: String(create.operationId),
    };
}
/** The budget of a pinned surface payload. */
export const boundCompanyBudget = (surfacePayload) => surfacePayload
    ?.companyBudget ?? null;
