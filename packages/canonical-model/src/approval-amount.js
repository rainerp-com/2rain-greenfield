import { derivedOperandIds } from './line-totals.js';
import { recordReadQuery } from './record-read-query.js';
/** The figure an order page's total carries in its read model. */
const ORDER_TOTAL = 'order_total';
const list = (value) => Array.isArray(value) ? value : [];
/** The currency one stored amount is in, as the design declares it. */
function currencyOf(source, fieldId, recordType) {
    const field = source.fields.find((one) => one.fieldId === fieldId);
    const type = field?.fieldType;
    if (type?.kind === 'moneyFieldType' && type.currencyCode)
        return { code: type.currencyCode };
    const entity = source.entities?.find((one) => one.entityId === field?.entity.targetId);
    const bound = entity?.reportSource?.amounts?.find((one) => one.fieldId === fieldId)?.currency;
    if (!bound)
        return 'none';
    if (bound.currencyCode)
        return { code: bound.currencyCode };
    // A line's currency is the record's own only when it is read from there.
    const holder = source.fields.find((one) => one.fieldId === bound.fieldId);
    return bound.fieldId && holder?.entity.targetId === recordType
        ? { fieldId: bound.fieldId }
        : 'mixed';
}
/** The one currency of several figures; a plain number says nothing of it. */
function together(currencies) {
    const stated = [
        ...new Map(currencies
            .filter((one) => one !== 'none')
            .map((one) => [JSON.stringify(one), one])).values(),
    ];
    return stated.length === 0
        ? 'none'
        : stated.length === 1
            ? stated[0]
            : 'mixed';
}
/** The totals one total is made of, itself last, and the amounts it reads. */
function parts(source, fieldId) {
    const rollups = new Map();
    const derived = new Map();
    const stored = new Set();
    const visit = (id) => {
        if (rollups.has(id) || derived.has(id) || stored.has(id))
            return;
        const rollup = list(source.rollups).find((r) => r.fieldId === id);
        const total = list(source.derivedTotals).find((d) => d.fieldId === id);
        if (rollup)
            rollups.set(id, rollup);
        else if (total) {
            derived.set(id, total);
            for (const operand of derivedOperandIds(total.expression))
                visit(operand);
        }
        else
            stored.add(id);
    };
    visit(fieldId);
    return {
        rollups: [...rollups.values()],
        derived: [...derived.values()],
        stored: [...stored],
    };
}
const OTHER_RECORDS = 'The amount an approval goes by is made only of the record’s own amounts and lines. A total of other records or of clocked time can change after somebody said yes.';
/** The compiled amount, or why it cannot be one. */
export function compiledApprovalAmount(source, entityId, declared) {
    const read = recordReadQuery(source, entityId)?.queryId;
    const settle = (compiled, currency) => {
        if (currency === 'mixed')
            return {
                rule: 'The amount an approval goes by is in one currency: its own, or the one the record names.',
            };
        if (currency === 'none')
            return declared.currencyCode === undefined
                ? compiled
                : {
                    rule: 'This amount is a plain number without a currency, so its limits have none either.',
                };
        if ('code' in currency)
            return declared.currencyCode === undefined ||
                declared.currencyCode === currency.code
                ? { ...compiled, currencyCode: currency.code }
                : {
                    rule: `This amount is in ${currency.code}, so its limits are too.`,
                };
        return declared.currencyCode === undefined
            ? {
                rule: 'Records of this type name their own currency, so say which currency the limits are in.',
            }
            : {
                ...compiled,
                currencyCode: declared.currencyCode,
                currencyFieldId: currency.fieldId,
            };
    };
    if (declared.fieldId === undefined) {
        const shown = source.queries?.filter((query) => query.lifecycle !== 'retired' &&
            query.sourceEntity.targetId === entityId &&
            query.queryType === 'get' &&
            typeof totalOf(query) === 'string');
        const currencyFieldId = `${entityId.replace(':entity.', ':field.')}_currency`;
        return shown?.length === 1 &&
            source.fields.some((field) => field.fieldId === currencyFieldId)
            ? settle({
                kind: 'orderTotal',
                fieldId: totalOf(shown[0]),
                queryId: shown[0].queryId,
            }, { fieldId: currencyFieldId })
            : { rule: 'Say which amount of the record the approval goes by.' };
    }
    const { fieldId } = declared;
    if (read === undefined)
        return {
            rule: 'Nothing in this application reads such a record for a person, so nobody could see the amount.',
        };
    const issued = list(source.openItems).find((one) => one.entityId === entityId);
    if (issued?.lines && fieldId === issued.subtotalFieldId) {
        const { relationId, amountFieldId } = issued.lines;
        const lines = source.fields.find((one) => one.fieldId === amountFieldId)
            ?.entity.targetId;
        const each = lines && recordReadQuery(source, lines)?.queryId;
        if (!each)
            return {
                rule: 'Nothing in this application reads such a line for a person, so nobody could see the amount.',
            };
        return settle({
            kind: 'lines',
            fieldId,
            queryId: read,
            of: {
                entityId: lines,
                relationId,
                fieldId: amountFieldId,
                queryId: each,
            },
        }, currencyOf(source, amountFieldId, entityId));
    }
    if (issued &&
        [
            issued.subtotalFieldId,
            issued.totalFieldId,
            issued.appliedFieldId,
            issued.balanceFieldId,
        ].includes(fieldId))
        return {
            rule: 'This figure is written when the document is issued, so an approval before that cannot go by it. Take its amount, or what its lines add up to.',
        };
    const { rollups, derived, stored } = parts(source, fieldId);
    for (const id of stored) {
        const field = source.fields.find((one) => one.fieldId === id &&
            one.lifecycle !== 'retired' &&
            one.entity.targetId === entityId);
        const kind = field?.fieldType
            ?.kind;
        if (!field || (id === fieldId && !isAmount(kind)))
            return {
                rule: 'The amount an approval goes by is an amount or a total of the record itself.',
            };
    }
    if (!rollups.length && !derived.length)
        return settle({ kind: 'field', fieldId, queryId: read }, currencyOf(source, fieldId, entityId));
    if ([...rollups, ...derived].some((one) => one.entityId !== entityId) ||
        rollups.some((one) => one.source !== undefined ||
            one.window !== undefined ||
            !source.relations.some((relation) => relation.relationId === one.relationId &&
                relation.lifecycle !== 'retired' &&
                relation.ownership === 'parentScopedChild' &&
                relation.targetEntity.targetId === entityId) ||
            // The lines' own total of something else.
            list(source.rollups).some((inner) => inner.fieldId === one.aggregandFieldId)))
        return { rule: OTHER_RECORDS };
    return settle({
        kind: 'total',
        fieldId,
        queryId: read,
        totalIds: [...rollups, ...derived].map((one) => one.fieldId).sort(),
    }, together([
        ...stored,
        ...rollups
            .filter((one) => one.operator !== 'count')
            .flatMap((one) => one.aggregandFieldId ?? []),
    ].map((id) => currencyOf(source, id, entityId))));
}
const isAmount = (kind) => kind === 'moneyFieldType' || kind === 'exactDecimalFieldType';
function totalOf(query) {
    return query.readModel?.resultFields?.[ORDER_TOTAL];
}
/** Every amount of a record type an approval can go by. */
export function approvalAmountChoices(source, entityId) {
    const candidates = [
        undefined,
        ...source.fields
            .filter((field) => field.entity.targetId === entityId && field.lifecycle !== 'retired')
            .map(({ fieldId }) => fieldId),
        ...[
            ...list(source.rollups),
            ...list(source.derivedTotals),
        ]
            .filter((total) => total.entityId === entityId)
            .map(({ fieldId }) => fieldId),
    ];
    return [...new Set(candidates)].flatMap((fieldId) => {
        const declared = fieldId === undefined ? {} : { fieldId };
        const plain = compiledApprovalAmount(source, entityId, declared);
        if (!('rule' in plain))
            return [
                {
                    ...declared,
                    ...(plain.currencyCode ? { currencyCode: plain.currencyCode } : {}),
                },
            ];
        const asked = compiledApprovalAmount(source, entityId, {
            ...declared,
            currencyCode: 'CAD',
        });
        return 'rule' in asked ? [] : [{ ...declared, asksCurrency: true }];
    });
}
/** An exact decimal, or null for anything that is not one. */
function exact(value) {
    const match = /^-?(\d{1,60})(?:\.(\d{1,60}))?$/u.exec(value);
    if (!match)
        return null;
    const fraction = match[2] ?? '';
    return { units: BigInt(`${match[1]}${fraction}`), scale: fraction.length };
}
/** Whether the size of an amount is above a limit, exactly. */
function above(amount, limit) {
    const a = exact(amount);
    const b = exact(limit);
    if (!a || !b)
        return null;
    return a.units * 10n ** BigInt(b.scale) > b.units * 10n ** BigInt(a.scale);
}
/**
 * How many of the steps this amount asks for, or null when the amount cannot
 * be worked out: then nothing runs, asked or not. An amount below zero counts
 * by its size. A record in another currency than the limits is never compared
 * with them: it asks everybody.
 */
export function approvalStepsNeeded(approval, now) {
    return approvalStepsAsked(approval, now)?.length ?? null;
}
/**
 * BILL-CONTROL-1: which steps those are, counted from 1, in order and without a
 * gap: the step for a line over its limit is the first of an approval, and the
 * amounts follow. Where whoever lets such a line through is asked for the
 * amount as well, one yes covers both: it is bound to the same lines.
 */
export function approvalStepsAsked(approval, now) {
    const { amount, lines, steps } = approval;
    if (!steps?.length)
        return [1];
    if (lines && !now?.over)
        return null;
    const byAmount = steps.flatMap((step, at) => step.above === undefined
        ? []
        : [{ ...step, above: step.above, at: at + 1 }]);
    let asked = [];
    if (amount) {
        if (!now || now.amount === null || exact(now.amount) === null)
            return null;
        asked =
            amount.currencyFieldId && now.currency !== amount.currencyCode
                ? byAmount
                : byAmount.filter((step) => above(now.amount, step.above) === true);
    }
    const who = (step) => JSON.stringify(step.approver);
    const first = lines &&
        now.over.length > 0 &&
        !asked.some((step) => who(step) === who(steps[0]));
    return [...(first ? [1] : []), ...asked.map(({ at }) => at)];
}
/**
 * APPROVED-AMOUNT-1: an order whose rest is closed at what came is worth less
 * than was approved, and stays inside it. Only an order's own total, and only
 * in the currency it was approved in.
 */
export function insideApproved(kind, approved, now) {
    return (kind === 'orderTotal' &&
        approved.amount !== null &&
        now.amount !== null &&
        now.currency === approved.currency &&
        above(now.amount, approved.amount) === false);
}
/** Why these steps cannot stand together, or null. */
export function approvalStepsProblem(steps) {
    const seen = new Set();
    if (steps.some((step, at) => (step.above === undefined) !== (step.lines === true) ||
        (step.lines === true && at > 0)))
        return 'A step of an approval is asked from an amount, or for a line over its limit; that one comes first.';
    // Whoever lets a line through may also be one who approves an amount.
    const byAmount = steps.flatMap(({ above: limit, approver }) => limit === undefined ? [] : [{ limit, approver }]);
    for (const [at, { limit, approver }] of byAmount.entries()) {
        if (at > 0 && above(limit, byAmount[at - 1].limit) !== true)
            return 'Each next step of an approval starts at a higher amount than the one before it.';
        const who = JSON.stringify(approver);
        if (seen.has(who))
            return 'Each step of an approval is decided by somebody else.';
        seen.add(who);
    }
    return null;
}
