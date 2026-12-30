import { agreeingLinksOf, oneLinksOf, } from './linked-record-facts.js';
import { builtInCreditReads, compileCreditLimit, creditLimitProblem, } from './credit-limit.js';
import { billsPaidProblem, compileBillsPaid } from './bills-paid.js';
import { recordReadQuery } from './record-read-query.js';
import { PROGRESS_REMAINING_CAPABILITY } from './progress-reader.js';
import { isStartingValue } from './starting-value-schema.js';
import { TIME_ENTRIES_READ_CAPABILITY } from './time-clock.js';
export const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
export const active = (row) => row !== undefined && row.lifecycle !== 'retired';
export const target = (value) => String(value?.targetId ?? '');
/** Whether a record of this type can be booked, by itself or as a member. */
export const isBookedType = (revision, entityId) => rows(revision, 'operations').some((op) => {
    const b = op.booking;
    return (active(op) &&
        (b?.resourceEntity === entityId || b?.memberEntity === entityId));
});
/** SELL-HOME-1: where a record of a type that is also stock names its item and
 * its place (`documentStock/v6`), or null for a type that is no stock. */
export const stockOfType = (operations, entityId) => {
    for (const operation of operations) {
        const block = operation.documentPosting;
        if (active(operation) &&
            block?.effect === 'transfer' &&
            block.header?.entity === entityId &&
            block.roles)
            return block.roles;
    }
    return null;
};
export const stateFieldIdOf = (machine) => String(machine.stateField?.fieldId ??
    String(machine.machineId).replace(':', ':derived_state_field.'));
// READ-RIGHT-1: the read of the record itself, whatever else reads the type.
const getOf = (revision, entityId) => recordReadQuery({
    operations: rows(revision, 'operations'),
    queries: rows(revision, 'queries'),
}, entityId);
export const recordGetOf = getOf;
/** The line tables of a type whose lines carry an answer a move can look at. */
export function lineAnswersOf(revision, entityId) {
    return rows(revision, 'relations').flatMap((r) => {
        if (!active(r) ||
            r.ownership !== 'parentScopedChild' ||
            target(r.targetEntity) !== entityId)
            return [];
        const lineEntityId = target(r.sourceEntity);
        const get = getOf(revision, lineEntityId);
        const fields = rows(revision, 'fields').filter((f) => active(f) && target(f.entity) === lineEntityId);
        const kindOf = (f) => f.fieldType?.kind;
        // Normalized, the stage is also a field of the lines; it is added once.
        const stages = new Set(rows(revision, 'stateMachines').map(stateFieldIdOf));
        const choices = fields
            .filter((f) => kindOf(f) === 'enumFieldType' && !stages.has(String(f.fieldId)))
            .map((f) => ({
            fieldId: String(f.fieldId),
            label: String(f.label),
            options: rows(f.fieldType, 'options').map((o) => ({
                id: String(o.optionId),
                label: String(o.label),
            })),
        }));
        // A line's own stages are an answer too, given by its moves.
        const machine = rows(revision, 'stateMachines').find((m) => active(m) && target(m.entity) === lineEntityId);
        if (machine)
            choices.push({
                fieldId: stateFieldIdOf(machine),
                label: 'Stage',
                options: rows(machine, 'states').map((s) => ({
                    id: String(s.stateId),
                    label: String(s.label),
                })),
            });
        const texts = fields.filter((f) => kindOf(f) === 'textFieldType');
        const title = texts.find((f) => f.presence === 'required') ?? texts[0];
        const number = fields.find((f) => String(f.fieldId).endsWith('_line_number'));
        return get && choices.length
            ? [
                {
                    relationId: String(r.relationId),
                    lineEntityId,
                    ...(number ? { numberFieldId: String(number.fieldId) } : {}),
                    ...(title ? { titleFieldId: String(title.fieldId) } : {}),
                    label: String(rows(revision, 'entities').find((e) => e.entityId === lineEntityId)?.label ?? lineEntityId),
                    readQueryId: String(get.queryId),
                    flags: fields
                        .filter((f) => kindOf(f) === 'booleanFieldType')
                        .map((f) => ({
                        fieldId: String(f.fieldId),
                        label: String(f.label),
                    })),
                    choices,
                },
            ]
            : [];
    });
}
/** The "take from stock" operation of a type's lines, or null. */
export function takeOperationOf(revision, entityId) {
    const operation = rows(revision, 'operations').find((op) => active(op) &&
        op.lineStock?.host?.entity ===
            entityId);
    return operation ? String(operation.operationId) : null;
}
/** JOB-RIGHT-1: the buttons that bill what those slips took, and on what. */
export function takenBillingOf(revision, entityId) {
    const take = takeOperationOf(revision, entityId);
    return rows(revision, 'documentGenerations').flatMap((button) => {
        const bill = button.target;
        const lines = bill?.lines;
        const get = getOf(revision, String(bill?.documentEntityId));
        return take !== null &&
            button.sourceEntityId === entityId &&
            bill?.kind === 'bill' &&
            lines?.kind === 'taken' &&
            lines.takeOperationId === take &&
            get &&
            rows(revision, 'operations').some((op) => active(op) && op.operationId === button.operationId)
            ? [
                {
                    label: String(button.label),
                    price: {
                        priceFieldId: String(lines.priceFieldId),
                        currency: bill.currency,
                    },
                    readQueryId: String(get.queryId),
                },
            ]
            : [];
    });
}
/** Whether people clock in on records of this type. */
export const isClockedType = (revision, entityId) => rows(revision, 'operations').some((op) => {
    const clock = op.timeClock;
    return (active(op) &&
        clock?.operation === 'clockIn' &&
        clock.entityId === entityId);
});
/** The linked type's machine and the get that shows one record of it. */
export function linkedStateSource(revision, entityId, relationId) {
    const relation = rows(revision, 'relations').find((r) => r.relationId === relationId &&
        active(r) &&
        r.cardinality === 'manyToOne' &&
        target(r.sourceEntity) === entityId);
    const targetEntityId = target(relation?.targetEntity);
    const machine = rows(revision, 'stateMachines').find((m) => active(m) && target(m.entity) === targetEntityId);
    const owned = (of) => rows(revision, 'entities').find((e) => e.entityId === of)
        ?.companyOwnership === 'entityOwned';
    const get = getOf(revision, targetEntityId);
    // Both sides belong to one company, so the read has the record's company.
    if (!machine || !get || !owned(entityId) || !owned(targetEntityId))
        return null;
    return {
        targetEntityId,
        stateFieldId: stateFieldIdOf(machine),
        stateIds: rows(machine, 'states').map((s) => String(s.stateId)),
        readQueryId: String(get.queryId),
    };
}
/** More live records than this are not held still for one action. */
export const MAX_LINKED_HERE = 500;
/**
 * Lines of the record itself are not among them: `linesIn` looks at those.
 *
 * What links here is asked for its own stage; a line without stages of its own
 * for the stage of the record it stands on, and the condition says so
 * (`throughLines`). `through` reads a condition by what it says and never by
 * what the design has now, so one that was approved keeps its meaning and its
 * bytes when the lines get stages later.
 */
export function linkedHereOf(revision, entityId, through) {
    const owned = (of) => {
        const entity = rows(revision, 'entities').find((e) => e.entityId === of);
        return active(entity) && entity.companyOwnership === 'entityOwned';
    };
    const machineOf = (of) => rows(revision, 'stateMachines').find((m) => active(m) && target(m.entity) === of);
    if (!owned(entityId))
        return [];
    return rows(revision, 'relations').flatMap((r) => {
        if (!active(r) ||
            r.cardinality !== 'manyToOne' ||
            r.ownership === 'parentScopedChild' ||
            target(r.targetEntity) !== entityId)
            return [];
        const from = target(r.sourceEntity);
        const parent = (through ?? !machineOf(from))
            ? rows(revision, 'relations').find((p) => active(p) &&
                p.ownership === 'parentScopedChild' &&
                target(p.sourceEntity) === from)
            : undefined;
        if (through && !parent)
            return [];
        const sourceEntityId = parent ? target(parent.targetEntity) : from;
        if (parent && sourceEntityId === entityId)
            return [];
        const machine = machineOf(sourceEntityId);
        const get = getOf(revision, sourceEntityId);
        return machine && get && owned(sourceEntityId)
            ? [
                {
                    relationId: String(r.relationId),
                    sourceEntityId,
                    label: parent
                        ? `${labelOf(revision, sourceEntityId)} with a line of ${labelOf(revision, from)}`
                        : labelOf(revision, sourceEntityId),
                    ...(parent && {
                        throughLines: {
                            lineEntityId: from,
                            parentRelationId: String(parent.relationId),
                        },
                    }),
                    stateFieldId: stateFieldIdOf(machine),
                    states: rows(machine, 'states').map((s) => ({
                        id: String(s.stateId),
                        label: String(s.label),
                    })),
                    readQueryId: String(get.queryId),
                },
            ]
            : [];
    });
}
/** What a condition of the design looks at. */
export const linkedHereBy = (revision, entityId, condition) => linkedHereOf(revision, entityId, condition.throughLines === true).find((one) => one.relationId === condition.relationId);
/** PARTS-BY-SECTION-1: an action waits for records by the link of their lines;
 * an older runtime would look for that link on the record itself. */
export function waitsThroughLines(revision) {
    return rows(revision, 'stateMachines').some((machine) => rows(machine, 'transitions').some((t) => rows(t, 'conditions').some((c) => c.kind === 'linkedHereIn' && c.throughLines === true)));
}
const labelOf = (revision, entityId) => String(rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
    entityId);
export function lineCountsOf(revision, entityId) {
    const links = rows(revision, 'progressLinks');
    const by = (chosen) => [
        ...new Set(chosen.map((l) => labelOf(revision, String(l.targetHeaderType)))),
    ];
    return rows(revision, 'progressMeasures').flatMap((measure) => {
        const relation = rows(revision, 'relations').find((r) => active(r) && r.relationId === measure.sourceParentRelation);
        if (target(relation?.targetEntity) !== entityId)
            return [];
        const remaining = rows(revision, 'queries').find((q) => {
            const model = q.readModel;
            return (active(q) &&
                model?.binding === measure.id &&
                target(model?.capability) === PROGRESS_REMAINING_CAPABILITY);
        });
        const queries = remaining?.readModel?.queries;
        const lineEntityId = String(measure.sourceLineType);
        const number = rows(revision, 'fields').find((f) => active(f) &&
            target(f.entity) === lineEntityId &&
            String(f.fieldId).endsWith('_line_number'));
        const counting = by(links.filter((l) => l.measureId === measure.id && l.kind !== 'reduce'));
        const cap = measure.cap;
        const of = cap?.kind === 'link'
            ? by(links.filter((l) => cap.linkIds.includes(l.id)))
            : [];
        return remaining && queries && counting.length
            ? [
                {
                    measureId: String(measure.id),
                    relationId: String(relation.relationId),
                    lineEntityId,
                    ...(number ? { numberFieldId: String(number.fieldId) } : {}),
                    remainingQueryId: String(remaining.queryId),
                    readQueryIds: [
                        ...new Set(Object.values(queries).map(target)),
                    ].sort(),
                    linesLabel: labelOf(revision, lineEntityId),
                    countedBy: `${counting.join(', ')}${of.length ? ` (of what ${of.join(', ')} counted)` : ''}`,
                },
            ]
            : [];
    });
}
/** FORM-GAPS-1: the texts the owner built on a record type, one of which an
 * action can ask for. One that is always filled in asks for nothing. */
export function givenTextsOf(revision, entityId) {
    return rows(revision, 'fields').flatMap((f) => active(f) &&
        target(f.entity) === entityId &&
        f.fieldType?.kind === 'textFieldType' &&
        f.presence !== 'required' &&
        String(f.fieldId).includes(':field.custom_') &&
        !f.numbering
        ? [{ fieldId: String(f.fieldId), label: String(f.label) }]
        : []);
}
/** JOB-GAPS-276: the optional numbers and amounts the owner built on a record
 * type and a person fills in, one of which an action can ask for. */
export function givenNumbersOf(revision, entityId) {
    const workedOut = new Set([
        ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) => rows(revision, section).map((one) => String(one.fieldId))),
        // LOOKUP-KEEP-1: what was looked up is written by the server alone.
        ...rows(revision, 'resolvedValues')
            .filter(isStartingValue)
            .map((one) => String(one.referenceValueFieldId)),
    ]);
    return rows(revision, 'fields').flatMap((f) => active(f) &&
        target(f.entity) === entityId &&
        ['integerFieldType', 'exactDecimalFieldType'].includes(String(f.fieldType?.kind)) &&
        f.presence !== 'required' &&
        String(f.fieldId).includes(':field.custom_') &&
        !f.numbering &&
        !workedOut.has(String(f.fieldId))
        ? [{ fieldId: String(f.fieldId), label: String(f.label) }]
        : []);
}
const givenFieldOf = (revision, entityId, fieldId) => [
    ...givenTextsOf(revision, entityId),
    ...givenNumbersOf(revision, entityId),
].find((one) => one.fieldId === fieldId);
export function lineListsOf(revision, entityId) {
    return rows(revision, 'relations').flatMap((r) => {
        const lineEntityId = target(r.sourceEntity);
        const get = active(r) &&
            r.ownership === 'parentScopedChild' &&
            target(r.targetEntity) === entityId &&
            rows(revision, 'entities').some((e) => active(e) && e.entityId === lineEntityId) &&
            getOf(revision, lineEntityId);
        return get
            ? [
                {
                    relationId: String(r.relationId),
                    lineEntityId,
                    label: labelOf(revision, lineEntityId),
                    readQueryId: String(get.queryId),
                },
            ]
            : [];
    });
}
export function sameableOf(revision, entityId) {
    const entity = rows(revision, 'entities').find((e) => e.entityId === entityId);
    const machine = rows(revision, 'stateMachines').find((m) => active(m) && target(m.entity) === entityId);
    const get = getOf(revision, entityId);
    if (!active(entity) ||
        entity.companyOwnership !== 'entityOwned' ||
        !machine ||
        !get)
        return null;
    const kinds = {
        textFieldType: 'text',
        dateFieldType: 'date',
    };
    return {
        parts: [
            ...rows(revision, 'fields').flatMap((field) => {
                const on = kinds[String(field.fieldType?.kind)];
                return active(field) && target(field.entity) === entityId && on
                    ? [{ id: String(field.fieldId), label: String(field.label), on }]
                    : [];
            }),
            ...oneLinksOf(revision, entityId).map((link) => ({
                id: link.relationId,
                label: link.words,
                on: 'link',
            })),
        ],
        stateFieldId: stateFieldIdOf(machine),
        states: rows(machine, 'states').map((state) => ({
            id: String(state.stateId),
            label: String(state.label),
        })),
        readQueryId: String(get.queryId),
    };
}
/** The compiled get of a record type, as `getOf` finds it in a design. */
const compiledGet = ({ operations, queries }, entityId) => {
    const get = recordReadQuery({
        operations: operations,
        queries: queries,
    }, entityId);
    return get ? [{ of: entityId, queryId: String(get.queryId) }] : [];
};
/** SELL-HOME-1: the gets of the record types that may have one of these. */
const holderReads = (entityId, catalogs) => catalogs.operations.flatMap((operation) => {
    if (!active(operation))
        return [];
    // The compiled action: its own steps and those of a company rule, joined.
    const effect = operation.effect;
    const opens = operation.opens;
    return [
        ...(effect.linkedSteps?.some((step) => step.operationKind === 'move' && step.targetEntityId === entityId)
            ? [
                {
                    of: target(effect.entity),
                    queryId: String(operation.readBackQueryId),
                },
            ]
            : []),
        ...(opens ? compiledGet(catalogs, opens.entityId) : []),
    ];
});
/**
 * What "line 2 (SKU) has 3 not taken" is read from: the line that asks, the
 * slips and returns that settle it, and the item it names. A read the release
 * does not have is a read nobody holds, so nothing is said by it.
 */
export function partsReads(takeOperationId, catalogs) {
    const find = (operationId) => catalogs.operations.find((op) => op.operationId === operationId);
    const binding = find(takeOperationId)?.lineStock;
    if (!binding)
        return { figure: null, item: [] };
    const postingOf = (operationId) => find(operationId)?.documentPosting;
    const headerOf = (operationId) => String(postingOf(operationId)?.header?.entity);
    const slip = headerOf(binding.slip.issueOperation);
    const back = headerOf(binding.return.returnOperation);
    const figure = [
        binding.host.lineEntity,
        slip,
        `${slip}_lines`,
        back,
        // A return of part of a slip has lines, and the figure rests on them.
        ...(postingOf(binding.return.returnOperation)?.lines
            ? [`${back}_lines`]
            : []),
    ].map((entityId) => compiledGet(catalogs, entityId));
    return {
        figure: figure.every((one) => one.length) ? figure.flat() : null,
        item: compiledGet(catalogs, `${binding.host.entity.split(':')[0]}:entity.item`),
    };
}
/** The read that shows who is clocked in on a record of this type. */
export const clocksRead = (entityId, { queries }) => queries
    .filter((q) => active(q) &&
    q.sourceEntityId === entityId &&
    target(q.readModel?.capability) ===
        TIME_ENTRIES_READ_CAPABILITY)
    .slice(0, 1)
    .map((q) => ({ of: String(q.queryId), queryId: String(q.queryId) }));
const linkedNameOf = (link) => ({
    relationId: link.relationId,
    entityId: link.targetEntityId,
    words: link.words,
    ...(link.nameFieldId ? { nameFieldId: link.nameFieldId } : {}),
    readQueryId: link.readQueryId,
});
/** The link, and the line of its record with what each answer is called. */
function activeLink(revision, entityId, c) {
    const link = oneLinksOf(revision, entityId).find((l) => l.relationId === c.relationId);
    if (!link || !c.line)
        return link ? { link } : null;
    const table = link.lines.find((t) => t.relationId === c.line.relationId);
    const answers = c.line.answers.flatMap(({ fieldId, value }) => {
        const choice = table?.choices.find((one) => one.fieldId === fieldId);
        const option = choice?.options.find((one) => one.id === value);
        return option
            ? [{ fieldId, value, words: `${choice.label} is ${option.label}` }]
            : [];
    });
    return table &&
        answers.length === c.line.answers.length &&
        new Set(answers.map((one) => one.fieldId)).size === answers.length
        ? {
            link,
            line: {
                relationId: table.relationId,
                entityId: table.lineEntityId,
                label: table.label,
                answers,
            },
        }
        : null;
}
const agreedLinks = (revision, entityId, c) => agreeingLinksOf(revision, entityId).find((one) => one.through.relationId === c.relationId &&
    one.theirs.relationId === c.theirRelationId &&
    one.own.relationId === c.ownRelationId);
export const RECORD_FACTS = {
    /** The record this one links to is in one of these stages. */
    linkedIn: {
        problem: (revision, entityId, condition) => {
            const source = linkedStateSource(revision, entityId, condition.relationId);
            return source &&
                condition.stateIds.every((state) => source.stateIds.includes(state))
                ? null
                : 'a linked condition names a link to one record of a type with states that the same company owns and people can read, and states of that type';
        },
        compile: (revision, entityId, c) => {
            const source = linkedStateSource(revision, entityId, c.relationId);
            return source
                ? {
                    kind: 'linkedIn',
                    relationId: c.relationId,
                    targetEntityId: source.targetEntityId,
                    targetStateFieldId: source.stateFieldId,
                    stateIds: [...c.stateIds],
                    readQueryId: source.readQueryId,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.targetEntityId, queryId: c.readQueryId }],
    },
    /** No booking of this record is held, confirmed or in use. */
    notBooked: {
        problem: (revision, entityId, condition) => !isBookedType(revision, entityId)
            ? 'only a record type that is booked can be booked'
            : condition.stockLeaves && !condition.nobodyHas
                ? 'how the stock leaves is said only beside "nothing has it"'
                : null,
        compile: (_revision, _entityId, c) => ({ ...c }),
        // Each booking's own record type decides whether its record is named.
        reads: (c, entityId, catalogs) => [
            ...catalogs.operations.flatMap((operation) => {
                const b = operation.booking;
                return active(operation) &&
                    b?.ownerEntity &&
                    (b.resourceEntity === entityId || b.memberEntity === entityId)
                    ? [
                        {
                            of: b.ownerEntity,
                            queryId: String(operation.readBackQueryId),
                        },
                    ]
                    : [];
            }),
            // SELL-HOME-1: every type whose action moves it by a step, or that an
            // action opens with a link to it: each may have it.
            ...(c.nobodyHas ? holderReads(entityId, catalogs) : []),
            // The item and the place of its stock.
            ...(c.nobodyHas && stockOfType(catalogs.operations, entityId)
                ? ['item', 'location'].flatMap((type) => compiledGet(catalogs, `${entityId.split(':')[0]}:entity.${type}`))
                : []),
        ],
    },
    /** Every line, or every marked line, has one of these answers. */
    linesIn: {
        problem: (revision, entityId, condition) => {
            const table = lineAnswersOf(revision, entityId).find((one) => one.relationId === condition.relationId);
            const choice = table?.choices.find((one) => one.fieldId === condition.fieldId);
            return !choice ||
                !condition.values.every((value) => choice.options.some((option) => option.id === value)) ||
                (condition.whenFieldId &&
                    !table.flags.some((f) => f.fieldId === condition.whenFieldId))
                ? 'a condition on lines names a line table of the record that people can read, a choice on its lines and answers of that choice'
                : null;
        },
        compile: (revision, entityId, c) => {
            const table = lineAnswersOf(revision, entityId).find((one) => one.relationId === c.relationId);
            const choice = table?.choices.find((one) => one.fieldId === c.fieldId);
            return table && choice
                ? {
                    kind: c.kind,
                    relationId: c.relationId,
                    lineEntityId: table.lineEntityId,
                    ...(table.numberFieldId
                        ? { numberFieldId: table.numberFieldId }
                        : {}),
                    ...(table.titleFieldId ? { titleFieldId: table.titleFieldId } : {}),
                    ...(c.whenFieldId ? { whenFieldId: c.whenFieldId } : {}),
                    fieldId: c.fieldId,
                    fieldLabel: choice.label,
                    values: [...c.values],
                    options: choice.options.map((option) => ({ ...option })),
                    ...(c.whenNone ? { whenNone: c.whenNone } : {}),
                    readQueryId: table.readQueryId,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.lineEntityId, queryId: c.readQueryId }],
    },
    /** What the lines ask for was taken from stock. */
    partsTaken: {
        problem: (revision, entityId) => takeOperationOf(revision, entityId)
            ? null
            : 'only a record type whose lines are taken from stock can wait for them',
        compile: (revision, entityId, c) => {
            const takeOperationId = takeOperationOf(revision, entityId);
            return takeOperationId
                ? { kind: c.kind, takeOperationId, otherwise: c.otherwise }
                : null;
        },
        reads: (c, _entityId, catalogs) => {
            const { figure, item } = partsReads(c.takeOperationId, catalogs);
            return [...(figure ?? []), ...item];
        },
    },
    /** Nobody is clocked in on this record or on a line of it. */
    clocksStopped: {
        problem: (revision, entityId) => isClockedType(revision, entityId)
            ? null
            : 'only a record type people clock in on can wait for the clocks',
        compile: (_revision, _entityId, c) => ({ ...c }),
        reads: (_c, entityId, catalogs) => clocksRead(entityId, catalogs),
    },
    /** Nothing its slips took is still out. */
    partsBack: {
        problem: (revision, entityId) => takeOperationOf(revision, entityId)
            ? null
            : 'only a record type whose lines are taken from stock can wait for them to be back',
        compile: (revision, entityId, c) => {
            const takeOperationId = takeOperationOf(revision, entityId);
            const [billing] = takenBillingOf(revision, entityId);
            return takeOperationId
                ? {
                    kind: c.kind,
                    takeOperationId,
                    ...(billing ? { price: billing.price } : {}),
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c, _entityId, catalogs) => {
            const { figure, item } = partsReads(c.takeOperationId, catalogs);
            return [...(figure ?? []), ...item];
        },
    },
    /** Nothing its slips took is out and on no issued invoice. */
    partsBilled: {
        problem: (revision, entityId) => takenBillingOf(revision, entityId).length
            ? null
            : 'only a record type with a button that bills what was taken can wait for the bill',
        compile: (revision, entityId, c) => {
            const takeOperationId = takeOperationOf(revision, entityId);
            const billing = takenBillingOf(revision, entityId);
            return takeOperationId && billing.length
                ? {
                    kind: c.kind,
                    takeOperationId,
                    price: billing[0].price,
                    billReadQueryIds: [
                        ...new Set(billing.map((one) => one.readQueryId)),
                    ].sort(),
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c, _entityId, catalogs) => {
            const { figure, item } = partsReads(c.takeOperationId, catalogs);
            return [
                ...(figure ?? []),
                ...item,
                ...c.billReadQueryIds.map((queryId) => ({ of: queryId, queryId })),
            ];
        },
    },
    /** Every record that links to this one is in one of these stages. */
    linkedHereIn: {
        problem: (revision, entityId, condition) => {
            const from = linkedHereBy(revision, entityId, condition);
            return from &&
                !(from.throughLines && condition.stays) &&
                condition.stateIds.every((id) => from.states.some((s) => s.id === id))
                ? null
                : 'a condition on what links here names the link of a record type with states that the same company owns and people can read, and states of that type';
        },
        compile: (revision, entityId, c) => {
            const from = linkedHereBy(revision, entityId, c);
            return from
                ? {
                    kind: c.kind,
                    relationId: c.relationId,
                    sourceEntityId: from.sourceEntityId,
                    ...(from.throughLines && { throughLines: from.throughLines }),
                    sourceStateFieldId: from.stateFieldId,
                    stateIds: [...c.stateIds],
                    ...(c.whenNone ? { whenNone: c.whenNone } : {}),
                    readQueryId: from.readQueryId,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.sourceEntityId, queryId: c.readQueryId }],
    },
    /** Nothing is left of what a count of the record's lines measures. */
    countedInFull: {
        problem: (revision, entityId, condition) => lineCountsOf(revision, entityId).some((one) => one.measureId === condition.measureId)
            ? null
            : 'a condition on a count names a count of the lines of this record type that can say what is left',
        compile: (revision, entityId, c) => {
            const count = lineCountsOf(revision, entityId).find((one) => one.measureId === c.measureId);
            return count
                ? {
                    kind: c.kind,
                    relationId: count.relationId,
                    lineEntityId: count.lineEntityId,
                    ...(count.numberFieldId
                        ? { numberFieldId: count.numberFieldId }
                        : {}),
                    remainingQueryId: count.remainingQueryId,
                    readQueryIds: [...count.readQueryIds],
                    countedBy: count.countedBy,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => c.readQueryIds.map((queryId) => ({ of: queryId, queryId })),
    },
    /** A text of the record itself is filled in. */
    textGiven: {
        problem: (revision, entityId, condition) => givenFieldOf(revision, entityId, condition.fieldId)
            ? null
            : 'an action asks for a text field or a number of its own record that a person fills in and that may be empty',
        compile: (revision, entityId, c) => {
            const field = givenFieldOf(revision, entityId, c.fieldId);
            return field
                ? {
                    kind: c.kind,
                    fieldId: c.fieldId,
                    fieldLabel: field.label,
                    otherwise: c.otherwise,
                }
                : null;
        },
        // That it is empty is said to whoever may make the move, and no text.
        reads: () => [],
    },
    /** SMALL-GAPS-275: the record this one links to is still active. */
    linkedActive: {
        problem: (revision, entityId, c) => activeLink(revision, entityId, c)
            ? null
            : 'a condition on a linked record names a link of the record to one record of a type people can read, and choices of the lines of that type',
        compile: (revision, entityId, c) => {
            const found = activeLink(revision, entityId, c);
            return found
                ? {
                    kind: c.kind,
                    link: linkedNameOf(found.link),
                    ...(found.line ? { line: found.line } : {}),
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.link.entityId, queryId: c.link.readQueryId }],
    },
    /** SMALL-GAPS-275: two links lead to the same record. */
    linksAgree: {
        problem: (revision, entityId, c) => c.saves && c.otherwise !== 'refuse'
            ? 'only an action that is refused can ask the same at every save'
            : agreedLinks(revision, entityId, c)
                ? null
                : 'a comparison of two links names a link of the record, a link of the record it leads to, and another link of the record itself to the same record type',
        compile: (revision, entityId, c) => {
            const links = agreedLinks(revision, entityId, c);
            return links
                ? {
                    kind: c.kind,
                    entityId,
                    through: linkedNameOf(links.through),
                    theirs: linkedNameOf(links.theirs),
                    own: linkedNameOf(links.own),
                    ...(c.saves ? { saves: c.saves } : {}),
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [c.through, c.own].map((link) => ({
            of: link.entityId,
            queryId: link.readQueryId,
        })),
    },
    /** BILL-FIRST-1: no other record of the type says the same. */
    noOther: {
        problem: (revision, entityId, c) => {
            const same = sameableOf(revision, entityId);
            const wanted = [...c.fieldIds, ...c.relationIds];
            return same &&
                wanted.length > 0 &&
                new Set(wanted).size === wanted.length &&
                c.fieldIds.every((id) => same.parts.some((one) => one.id === id && one.on !== 'link')) &&
                c.relationIds.every((id) => same.parts.some((one) => one.id === id && one.on === 'link')) &&
                c.stateIds.every((id) => same.states.some((one) => one.id === id))
                ? null
                : 'a condition on another record that says the same names texts, dates or links of its own record type, and stages of it';
        },
        compile: (revision, entityId, c) => {
            const same = sameableOf(revision, entityId);
            return same
                ? {
                    kind: c.kind,
                    entityId,
                    parts: [...c.fieldIds, ...c.relationIds].flatMap((id) => same.parts.find((one) => one.id === id) ?? []),
                    stateFieldId: same.stateFieldId,
                    stateIds: [...c.stateIds],
                    readQueryId: same.readQueryId,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.entityId, queryId: c.readQueryId }],
    },
    /** A named list of the record has at least one line. */
    hasLine: {
        problem: (revision, entityId, condition) => lineListsOf(revision, entityId).some((one) => one.relationId === condition.relationId)
            ? null
            : 'an action asks for a line in a list of its own record that people can read',
        compile: (revision, entityId, c) => {
            const list = lineListsOf(revision, entityId).find((one) => one.relationId === c.relationId);
            return list
                ? {
                    kind: c.kind,
                    relationId: c.relationId,
                    lineEntityId: list.lineEntityId,
                    linesLabel: list.label,
                    readQueryId: list.readQueryId,
                    otherwise: c.otherwise,
                }
                : null;
        },
        reads: (c) => [{ of: c.lineEntityId, queryId: c.readQueryId }],
    },
    /** GOING-OUT-1: what the bills of the record owe is paid. */
    billsPaid: {
        problem: billsPaidProblem,
        compile: compileBillsPaid,
        reads: (c) => [...c.billReadQueryIds, ...c.heldReadQueryIds].map((queryId) => ({
            of: queryId,
            queryId,
        })),
    },
    /** The customer stays within the credit limit. */
    creditLimit: {
        problem: creditLimitProblem,
        compile: compileCreditLimit,
        // The customer's name comes from the get of the customer type itself.
        reads: (c, _entityId, { queries }) => [
            { of: c.customerEntityId, queryId: c.customerReadQueryId },
            ...c.works.flatMap(({ entityId, readQueryIds: [own, lines] }) => [
                { of: entityId, queryId: own },
                ...(lines ? [{ of: lines, queryId: lines }] : []),
            ]),
            ...[
                ...c.charges.flatMap((one) => one.readQueryId ?? []),
                ...builtInCreditReads(c, queries),
            ].map((queryId) => ({ of: queryId, queryId })),
        ],
    },
};
/** The reads the sentence of one compiled condition rests on. */
export const recordFactReads = (condition, entityId, catalogs) => RECORD_FACTS[condition.kind].reads(condition, entityId, catalogs);
/** FACTS-1: said beside a clock that still runs on a record that is over. It
 * warns; whether such a clock may be started is not decided here. */
export const RUNNING_CLOCK_MARKS = {
    finished: 'Still running on a finished record',
    cancelled: 'Still running on a cancelled record',
};
/** Every move of a record type that an action of the release makes. */
export const movesOfType = (operations, entityId) => operations.flatMap((operation) => {
    const effect = operation.effect;
    if (!active(operation) || !effect)
        return [];
    return effect.kind === 'transitionStateEffect' &&
        target(effect.entity) === entityId
        ? [effect]
        : rows(effect, 'moves').filter((move) => move.entityId === entityId);
});
/**
 * Whether a record is over: a cancelling move led to its stage, or no action
 * leads out of it. A finished stage that can be opened again is not told apart
 * from one in the middle of the work, so nothing is said of it.
 */
export function endedAs(operations, entityId, values) {
    const moves = movesOfType(operations, entityId);
    const field = moves.find((move) => move.stateFieldId)?.stateFieldId;
    const stage = field === undefined ? undefined : values[String(field)];
    if (typeof stage !== 'string')
        return null;
    if (moves.some((move) => move.cancels === true && move.toStateId === stage))
        return 'cancelled';
    return moves.some((move) => move.fromStateId === stage) ? null : 'finished';
}
