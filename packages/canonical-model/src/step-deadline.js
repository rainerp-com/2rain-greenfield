import { clockStageOwners } from './clock-stages.js';
import { sourceTitleFieldId } from './due-again-title.js';
export * from './step-deadline-schema.js';
/** A plain sentence, and the record type it is about. */
export class StepDeadlineRefusal extends Error {
    subject;
    constructor(message, subject) {
        super(message);
        this.subject = subject;
    }
}
const rows = (def, key) => {
    const found = def?.[key];
    return Array.isArray(found) ? found : [];
};
const ref = (value) => String(value?.targetId);
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
export const stepDeadlinesOf = (def) => rows(def, 'stepDeadlines');
export const declaresStepDeadlines = (def) => stepDeadlinesOf(def).length > 0;
/** The company's own list of a type that is not a line, or undefined. */
export function companyListOf(def, entityId, 
/** Lines too, and the types we brought: neither says that it belongs to a
 * company, but its own list is asked for exactly one. */
every = false) {
    const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
    const line = rows(def, 'relations').some((r) => active(r) &&
        r.ownership === 'parentScopedChild' &&
        ref(r.sourceEntity) === entityId);
    if (!active(entity) ||
        (every
            ? !['entityOwned', undefined].includes(entity.companyOwnership)
            : entity.companyOwnership !== 'entityOwned' || line))
        return undefined;
    const lists = rows(def, 'queries').filter((q) => active(q) &&
        q.queryType === 'list' &&
        q.tier === 'q0' &&
        !q.readModel &&
        ref(q.sourceEntity) === entityId &&
        q.legalEntityScope?.cardinality === 'exactlyOne');
    const own = entityId.replace(':entity.', ':query.') + '_list';
    // Another list of a type that does not say so may be of something else.
    const found = lists.find((q) => q.queryId === own) ??
        (entity.companyOwnership === undefined ? undefined : lists[0]);
    return found && String(found.queryId);
}
/** The title of the type's own list, then the text it is known by. */
export function titlesOf(def, entityId, listQueryId) {
    const fields = rows(def, 'fields');
    const list = rows(def, 'surfaces').find((s) => active(s) &&
        s.surfaceRole === 'list' &&
        ref(s.dataSource) === listQueryId &&
        s.list !== undefined)?.list;
    const column = rows(list, 'columns').find((one) => one.role === 'title');
    const text = fields.find((f) => f.fieldId === column?.field &&
        active(f) &&
        ref(f.entity) === entityId &&
        f.fieldType?.kind === 'textFieldType');
    return [
        ...new Set([text?.fieldId, sourceTitleFieldId(fields, entityId)].filter((id) => typeof id === 'string')),
    ];
}
/** The stage the design names for a new record of the type. */
const startStage = (def, entityId) => ref(rows(def, 'stateMachines').find((m) => active(m) && ref(m.entity) === entityId)?.initialState);
/** A date field of a type, by its label; undefined for anything else. */
const dateField = (def, fieldId, entityId) => {
    const found = rows(def, 'fields').find((f) => f.fieldId === fieldId &&
        active(f) &&
        ref(f.entity) === entityId &&
        f.fieldType?.kind === 'dateFieldType');
    return found && String(found.label);
};
/**
 * The one check of the block. Customize apply and the compiler call it, so a
 * design is refused in the same words wherever it is written.
 */
export function bindStepDeadlines(def) {
    return stepDeadlinesOf(def).map((one) => {
        const no = (sentence) => {
            throw new StepDeadlineRefusal(sentence, one.entityId);
        };
        const label = String(rows(def, 'entities').find((e) => e.entityId === one.entityId)?.label ??
            one.entityId);
        const listQueryId = companyListOf(def, one.entityId);
        const titleFieldIds = listQueryId
            ? titlesOf(def, one.entityId, listQueryId)
            : [];
        if (!listQueryId || titleFieldIds.length === 0)
            return no('Choose a record type that belongs to a company, has a name and its own list, and is not a line.');
        const stages = clockStageOwners(def, one.entityId).find((owner) => owner.entityId === one.entityId);
        const stage = stages?.stages.find((s) => s.id === one.stateId);
        if (!stages || !stage)
            return no(`Choose a stage of ${label}.`);
        const bound = {
            ...one,
            entityLabel: label,
            stateLabel: stage.label,
            stateFieldId: stages.stateFieldId,
            startsHere: startStage(def, one.entityId) === one.stateId,
            titleFieldIds,
            listQueryId,
        };
        const { by } = one;
        if (by.kind === 'field') {
            const fieldLabel = dateField(def, by.fieldId, one.entityId);
            return fieldLabel === undefined
                ? no(`Choose a date of ${label}: the day ${stage.label} must be done.`)
                : { ...bound, fieldLabel };
        }
        if (by.kind === 'days' || !by.closed)
            return bound;
        const { closed } = by;
        const closedListQueryId = companyListOf(def, closed.entityId);
        if (!closedListQueryId ||
            dateField(def, closed.fromFieldId, closed.entityId) === undefined ||
            (closed.toFieldId !== undefined &&
                (closed.toFieldId === closed.fromFieldId ||
                    dateField(def, closed.toFieldId, closed.entityId) === undefined)))
            return no('Choose the closed days from a record type that belongs to a company and has its own list: the date a closed day begins, and another date of the same type for its last day, if it has one.');
        return { ...bound, closedListQueryId };
    });
}
/** The first refusal of a definition, or null. */
export function stepDeadlineProblem(def) {
    try {
        bindStepDeadlines(def);
        return null;
    }
    catch (error) {
        if (error instanceof StepDeadlineRefusal)
            return error;
        throw error;
    }
}
/** The resolved block of a pinned surface payload; empty when undeclared. */
export function boundStepDeadlines(surfacePayload) {
    return rows(surfacePayload, 'stepDeadlines');
}
const DAY = 86_400_000;
const number = (day) => Date.parse(`${day}T00:00:00Z`) / DAY;
const text = (n) => new Date(n * DAY).toISOString().slice(0, 10);
/** Whole calendar days from one day to another. */
export const daysBetween = (from, to) => number(to) - number(from);
/** How far closed days are followed: beyond, no day can be told. */
const FARTHEST_DAY = 3660;
/**
 * The day a stage must be done by when it began on `began`: the count-th day
 * after it, or the count-th working day after it. Null when closed days leave
 * no such day within ten years.
 */
export function stepDueDay(began, by, closed) {
    const start = number(began);
    if (by.kind === 'days')
        return text(start + by.count);
    const spans = closed.map(({ from, to }) => {
        const ends = [number(from), number(to ?? from)];
        // Typed the wrong way round, both days and those between are still closed.
        return [Math.min(...ends), Math.max(...ends)];
    });
    let left = by.count;
    for (let day = start + 1; day <= start + FARTHEST_DAY; day += 1) {
        // 1 January 1970 was a Thursday (4).
        const weekday = ((((day + 3) % 7) + 7) % 7) + 1;
        if (!by.weekdays.includes(weekday))
            continue;
        if (spans.some(([from, to]) => day >= from && day <= to))
            continue;
        left -= 1;
        if (left === 0)
            return text(day);
    }
    return null;
}
