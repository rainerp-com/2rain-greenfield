/**
 * STAGE-BILLS-1: "When this stage is reached, prepare the bill", and what the
 * lines of a bill button are. The first writes nothing new: one ordinary step
 * for each button that bills the record, charges first, and for the action that
 * leads back the step that takes a press back. The second is one choice of the
 * line whose options the owner gives a meaning. Nothing is read from a name.
 */
import { z } from 'zod';
import { BILL_RULE_PERCENT, billRulesSchema, DIFFERENCE_WORDS, } from '../../canonical-model/src/bill-rules.js';
import { billStagesOf, listOr } from '../../canonical-model/src/bill-stages.js';
import { amountCurrency, billRulesProblem, documentGenerationsOf, } from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema, normalizeApplicationPackage, VersionedNormalizedApplicationPackageSchema, } from '../../canonical-model/src/index.js';
import { DeclareDocumentGenerationSchema, } from './document-generation.js';
import { relationLabels } from './relation-labels.js';
import { draftLinkedStep, linkedStepTargets, } from './linked-step.js';
const definitionOf = (source) => {
    const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
    return (parsed.success ? parsed.data : normalizeApplicationPackage(source));
};
const live = (row) => row.lifecycle !== 'retired';
export function billRuleButtons(source) {
    const def = definitionOf(source);
    const typeName = (id) => def.entities.find((e) => e.entityId === id)?.label ?? id;
    const linkName = relationLabels(def);
    const stagesOf = (id) => def.stateMachines
        .filter((m) => live(m) && m.entity.targetId === id)
        .flatMap((m) => m.states.map((s) => ({ id: s.stateId, label: s.label })));
    const fieldsOf = (id) => def.fields.filter((f) => live(f) && f.entity.targetId === id);
    return documentGenerationsOf(def).flatMap((button) => {
        const { target, sourceEntityId } = button;
        if (target.kind !== 'bill' || target.lines.kind === 'time')
            return [];
        const { lines } = target;
        const table = def.relations.find((r) => r.relationId === lines.relationId)
            ?.sourceEntity.targetId;
        if (!table)
            return [];
        const fits = (rules) => billRulesProblem(def, { ...button, rules }) === null;
        const choices = fieldsOf(table).flatMap((f) => f.fieldType.kind === 'enumFieldType'
            ? [
                {
                    id: f.fieldId,
                    label: f.label,
                    options: f.fieldType.options.map((o) => ({
                        id: o.optionId,
                        label: o.label,
                    })),
                },
            ]
            : []);
        const amounts = (id) => fieldsOf(id).filter((f) => f.fieldType.kind === 'moneyFieldType' ||
            f.fieldType.kind === 'exactDecimalFieldType');
        const any = choices.find(({ options }) => options.length);
        const waiting = (until) => !!any &&
            fits({
                marks: {
                    fieldId: any.id,
                    waits: [{ optionId: any.options[0].id, until: until }],
                },
            });
        const costs = amounts(table).filter((f) => f.fieldId !== lines.amountFieldId);
        const holders = [
            { id: sourceEntityId, link: undefined, label: '' },
            ...def.relations
                .filter((r) => live(r) &&
                r.ownership === 'reference' &&
                r.sourceEntity.targetId === sourceEntityId)
                .map((r) => ({
                id: r.targetEntity.targetId,
                link: r.relationId,
                label: `${typeName(r.targetEntity.targetId)}: `,
            })),
        ];
        return [
            {
                button: button.operationId,
                source: sourceEntityId,
                label: button.label,
                description: `${typeName(sourceEntityId)} · ${button.label}`,
                choices,
                mayTotal: !!any &&
                    fits({ marks: { fieldId: any.id, agreed: [any.options[0].id] } }),
                books: waiting({ kind: 'back' }),
                waitsFor: def.relations.flatMap((r) => {
                    const other = r.sourceEntity.targetId === sourceEntityId ||
                        r.sourceEntity.targetId === table
                        ? r.targetEntity.targetId
                        : r.sourceEntity.targetId;
                    const stages = stagesOf(other);
                    return live(r) &&
                        stages.length &&
                        waiting({
                            kind: 'linked',
                            relationId: r.relationId,
                            stateIds: [stages[0].id],
                        })
                        ? [
                            {
                                id: r.relationId,
                                label: `${typeName(other)}`,
                                stages,
                            },
                        ]
                        : [];
                }),
                costs: lines.kind === 'relation' && !lines.share && lines.words
                    ? costs.map((f) => ({ id: f.fieldId, label: f.label }))
                    : [],
                bought: lines.kind === 'relation' && !lines.share && lines.words && costs[1]
                    ? def.relations.flatMap((r) => {
                        const [from, to] = [r.sourceEntity, r.targetEntity].map(({ targetId }) => targetId);
                        const amounts = def.fields.filter(({ fieldId }) => costs.some((one) => one.fieldId === fieldId));
                        return live(r) &&
                            (from === table) !== (to === table) &&
                            amounts.some((expected) => amounts.some((actual) => actual !== expected &&
                                fits({
                                    difference: {
                                        expectedFieldId: expected.fieldId,
                                        actualFieldId: actual.fieldId,
                                        percent: '0',
                                        bought: { relationId: r.relationId },
                                    },
                                })))
                            ? [
                                {
                                    id: r.relationId,
                                    label: from === table
                                        ? `${linkName(r.relationId)} (${typeName(to)})`
                                        : `${typeName(from)} by “${linkName(r.relationId)}”`,
                                },
                            ]
                            : [];
                    })
                    : [],
                deposits: lines.kind === 'relation' &&
                    lines.share &&
                    !lines.share.depositFieldId
                    ? holders.flatMap(({ id, link, label }) => amounts(id).flatMap((f) => {
                        const currency = link && amountCurrency(def, f);
                        const kept = {
                            fieldId: f.fieldId,
                            ...(link && { relationId: link }),
                            ...(currency &&
                                currency.kind === 'stored' && {
                                currencyFieldId: currency.fieldId,
                            }),
                        };
                        return fits({ deposit: kept })
                            ? [
                                {
                                    id: kept.fieldId,
                                    label: `${label}${f.label}`,
                                    ...(link && { link }),
                                    ...(kept.currencyFieldId && {
                                        currency: kept.currencyFieldId,
                                    }),
                                },
                            ]
                            : [];
                    }))
                    : [],
                stages: lines.kind === 'relation' && lines.share
                    ? billStagesOf(def, sourceEntityId)
                        .filter(({ id, cancelled }) => !cancelled &&
                        (!button.gateStateIds || button.gateStateIds.includes(id)))
                        .map(({ id, label }) => ({ id, label }))
                    : [],
                now: button.rules ?? null,
            },
        ];
    });
}
const id = z.string().min(1).max(200);
/** What the form and the assistant send: listed values only. */
export const BillRulesDraft = z.strictObject({
    /** A listed button. */
    button: id,
    /** Its rules, of listed IDs; null takes all of them off. */
    rules: billRulesSchema(CanonicalIdSchema).nullable(),
});
export function draftBillRules(buttons, input) {
    const parsed = BillRulesDraft.safeParse(input);
    const found = parsed.success && buttons.find((one) => one.button === parsed.data.button);
    if (!parsed.success || !found)
        throw new Error('Choose a listed button that bills the lines of a record, and say what its lines are with its listed choice, amounts and stages.');
    return DeclareDocumentGenerationSchema.parse({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: found.label,
        source: found.source,
        target: { kind: 'rules', button: found.button, rules: parsed.data.rules },
    });
}
export { BILL_RULE_PERCENT };
/** What the author and the approver read of these rules, in the owner's words. */
export function billRulesSentences(source, button) {
    const def = definitionOf(source);
    const { rules, target, label } = button;
    if (!rules)
        return [
            `“${label}” bills every line again: no line is an agreed total, waits or is left out, and no difference or deposit is worked out.`,
        ];
    if (target.kind !== 'bill' || target.lines.kind === 'time')
        return [];
    const type = (entityId) => def.entities.find((e) => e.entityId === entityId)?.label ?? 'record';
    const field = (fieldId) => def.fields.find((f) => f.fieldId === fieldId)?.label ?? fieldId;
    const stage = new Map(def.stateMachines.flatMap((m) => m.states.map((s) => [s.stateId, s.label])));
    const source_ = type(button.sourceEntityId);
    const { marks, difference, deposit, upTo } = rules;
    const said = [];
    if (marks) {
        const choice = def.fields.find((f) => f.fieldId === marks.fieldId);
        const options = new Map(choice?.fieldType.kind === 'enumFieldType'
            ? choice.fieldType.options.map((o) => [o.optionId, o.label])
            : []);
        const named = (ids) => listOr(ids.map((one) => `“${options.get(one) ?? one}”`));
        const of = `“${choice?.label ?? 'a choice'}”`;
        if (marks.agreed)
            said.push(`A line whose ${of} is ${named(marks.agreed)} is the agreed total of its ${source_}: while it is there, whatever its amount, nothing else of that ${source_} is billed, by no button and no action: not its other lines, hours, parts or charges. A ${source_} has one such line. It covers this ${source_} only: hours or work billed on another record that is linked to it come beside it. Work that was billed before has to be voided or credited first.`);
        if (marks.extra)
            said.push(`A line whose ${of} is ${named(marks.extra)} is billed on top of an agreed total.`);
        if (marks.never)
            said.push(`A line whose ${of} is ${named(marks.never)} is never billed.`);
        for (const { optionId, until } of marks.waits ?? []) {
            const link = until.kind === 'linked'
                ? def.relations.find((r) => r.relationId === until.relationId)
                : undefined;
            const other = link?.sourceEntity.targetId === button.sourceEntityId ||
                def.relations.find((r) => r.relationId ===
                    target.lines.relationId)?.sourceEntity.targetId === link?.sourceEntity.targetId
                ? link?.targetEntity.targetId
                : link?.sourceEntity.targetId;
            said.push(`A line whose ${of} is ${named([optionId])} waits: it is billed once ${until.kind === 'back'
                ? `nothing the ${source_} booked is planned or out any more, whatever way it ended. Where nothing was ever booked it is billed with the rest, and the page says so`
                : `the ${type(other)} is ${listOr(until.stateIds.map((one) => `“${stage.get(one) ?? one}”`))}`}. Until then the bill names it and what it waits for.`);
        }
        const rest = [...options.keys()].filter((one) => ![
            ...(marks.agreed ?? []),
            ...(marks.extra ?? []),
            ...(marks.never ?? []),
            ...(marks.waits ?? []).map(({ optionId }) => optionId),
        ].includes(one));
        said.push(`A line without one of these${rest.length ? `, also ${named(rest)},` : ''} is an ordinary line. Once a line is on an issued bill, its ${of} stays as it is.`);
    }
    if (difference)
        said.push(`When “${field(difference.actualFieldId)}” of a line is more than its “${field(difference.expectedFieldId)}”, the difference is billed with ${difference.percent} % on top, as a line of its own that says “${difference.words ?? DIFFERENCE_WORDS}”; the first line stays as it is. Only where the line is billed at “${field(difference.expectedFieldId)}” plus ${difference.percent} %; any other amount is named, to be looked at by hand. When it cost less, the page says how much less, and nothing is credited by itself. The bill never shows a cost or the percentage.`, ...(difference.bought
            ? [
                `Where “${field(difference.actualFieldId)}” is empty, it is what suppliers billed for what is linked to the line by “${relationLabels(def)(difference.bought.relationId)}”: every bill that is issued and not void, less what credits that name a line of such a bill take off, and for what is not billed yet the price of the order, while the order is in a stage at which it counts (“Ordered cost”); the page says how much of it is still to come. Where that goes by quantity and a bill says none in the order’s unit, a person types the figure. A bill that is a cost of another record is not counted here, and the page says so, unless it was written while the line itself stood on that record. A figure a person typed counts instead, and the page says so. A credit that names no line of a bill takes nothing off. Nothing that is issued changes: the difference stands on the next draft, and a draft is not issued once the supplier’s side changed; the button is then pressed again. A line that is an agreed total does not grow by it.`,
            ]
            : []));
    if (deposit)
        said.push(`The deposit in “${field(deposit.fieldId)}”${deposit.relationId ? ` of the ${type(def.relations.find((r) => r.relationId === deposit.relationId)?.targetEntity.targetId)}` : ''} is divided over the lines that were taken up, by what is agreed for each; the last one billed takes the odd cents. Each bill says which part to take off; it is still taken off by applying the customer’s money.`);
    for (const { stateId, percent } of upTo ?? [])
        said.push(`An action that leads to “${stage.get(stateId) ?? stateId}” and bills with “${label}” bills up to ${percent} % of each line.`);
    return said;
}
const targetIdOf = (ref) => ref?.targetId;
/** The steps that bill the record itself, charges first. */
function billSteps(source, steps, action, stage) {
    const buttons = documentGenerationsOf(definitionOf(source));
    const leftOut = [];
    const rank = (step) => (step.acts === 'billTime' ? 0 : 1);
    const chosen = steps
        .filter((step) => (step.acts === 'billLines' || step.acts === 'billTime') &&
        !step.link &&
        !step.madeBy)
        .sort((a, b) => rank(a) - rank(b))
        .filter((step) => {
        if (step.onlyAfter && !step.onlyAfter.includes(action)) {
            leftOut.push(`“${step.operationLabel}” does not bill in the stage this action leads to.`);
            return false;
        }
        const button = buttons.find((b) => b.operationId === step.operation);
        const lines = button?.target.kind === 'bill' ? button.target.lines : null;
        if (lines?.kind === 'relation' &&
            lines.share &&
            !button.rules?.upTo?.some(({ stateId }) => stateId === stage)) {
            leftOut.push(`“${step.operationLabel}” bills in shares, and nobody said up to which percent this stage bills. Say it under “What the lines of a bill are” first.`);
            return false;
        }
        return true;
    });
    return { chosen, leftOut };
}
export function stageBillTargets(source) {
    const design = source;
    const targets = linkedStepTargets(source);
    return targets.flatMap((target) => {
        const machine = (design.stateMachines ?? []).find((m) => targetIdOf(m.entity) === target.entityId && m.lifecycle !== 'retired');
        const transitions = (machine?.transitions ?? []);
        const actions = target.moves.flatMap((move) => {
            const { chosen, leftOut } = billSteps(source, target.steps, move.action, move.leadsTo);
            const open = chosen.filter((step) => !move.does?.some((done) => done.operation === step.operation));
            if (!open.length)
                return [];
            const is = transitions.find((t) => t.label === move.action);
            return [
                {
                    action: move.action,
                    from: move.from,
                    to: move.to,
                    bills: open.map((step) => step.operationLabel),
                    leftOut,
                    members: open.map((step) => draftLinkedStep(targets, {
                        kind: 'addLinkedStep',
                        entity: target.entityId,
                        action: move.action,
                        operation: step.operation,
                        whenNothing: 'goOn',
                    })),
                    backs: move.does?.length
                        ? []
                        : target.moves.flatMap((back) => {
                            const t = transitions.find((one) => one.label === back.action);
                            const pressed = (design.operations ?? []).find((op) => op.lifecycle !== 'retired' &&
                                targetIdOf(op.effect?.transition) ===
                                    is?.transitionId);
                            return !back.does?.length &&
                                pressed &&
                                targetIdOf(t?.fromState) === targetIdOf(is?.toState) &&
                                targetIdOf(t?.toState) === targetIdOf(is?.fromState)
                                ? [
                                    {
                                        action: back.action,
                                        member: {
                                            kind: 'addLinkedStep',
                                            entity: target.entityId,
                                            action: back.action,
                                            operation: String(pressed.operationId),
                                            undoes: String(is.transitionId),
                                        },
                                    },
                                ]
                                : [];
                        }),
                },
            ];
        });
        return actions.length
            ? [{ entity: target.entityId, label: target.label, actions }]
            : [];
    });
}
export const StageBillDraft = z.strictObject({
    entity: id,
    /** A listed action, by its label. */
    action: z.string().min(1).max(80),
    /** A listed way back, which then takes the draft back. */
    back: z.string().min(1).max(80).optional(),
});
/** The steps this choice writes, and what the author reads beside them. */
export function draftStageBill(targets, input) {
    const wanted = StageBillDraft.parse(input);
    const target = targets.find((one) => one.entity === wanted.entity);
    const listed = target?.actions.find((one) => one.action === wanted.action);
    if (!target || !listed)
        throw new Error('Choose a listed record type and one of its actions that can prepare the bill.');
    const back = listed.backs.find((one) => one.action === wanted.back);
    if (wanted.back !== undefined && !back)
        throw new Error(`Choose an action that leads straight back from “${listed.to}” to “${listed.from}” and does no step yet.`);
    const patches = [...listed.members, ...(back ? [back.member] : [])];
    return {
        // One change alone is no set of them.
        member: patches.length === 1
            ? patches[0]
            : { kind: 'changeSet', patches },
        sentences: stageBillSentences(target.label, listed, back?.action),
    };
}
/** Said to the author beside the steps it writes. */
const stageBillSentences = (type, { action, to, bills, leftOut }, back) => [
    `When a person confirms “${action}” on a ${type}, which leads to “${to}”, the same page shows what is still to bill and the same yes makes the draft: ${bills.map((one) => `“${one}”`).join(', then ')}. Nothing is issued and nothing is sent. What there is nothing of is passed over.`,
    ...leftOut,
    ...(back
        ? [
            `“${back}” takes that draft back, while nobody issued it. A bill that was issued since is named, and nothing is undone.`,
        ]
        : []),
    `Only a person on the page can confirm “${action}” from then on: an automation, an import or the assistant that presses it today is refused, and says so.`,
];
