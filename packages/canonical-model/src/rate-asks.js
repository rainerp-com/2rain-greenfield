import { clockAskFields } from './clock-asks.js';
import { TimeClockOperationBinding, } from './time-clock.js';
/**
 * MADE-COST-1: a cost rate by any field of the hour. "Add a pay rate" of a
 * record type may say, beside the person, what the work was (`by`): a choice of
 * the type, which its clock can ask at the end, or a record it links to. The
 * person may then be left out. Which rate counts for an hour, the database says
 * (`north_star_internal.labour_rate_for_hour`): the closest match.
 */
/** Operation family: an older runtime would ask for a person every time, and
 * drop what the rate is for. */
export const RATE_ASKS_OPERATION_READER = 285;
/** At most so many things a rate may say, beside its person. */
export const MOST_RATE_ASKS = 3;
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row.lifecycle !== 'retired' && row.lifecycle !== 'deprecated';
const target = (value) => String(value?.targetId ?? '');
/** The argument of the operation that says what a rate is for: one of its own
 * for each field, as a Task binds single values only. */
export const rateAskArgument = (fieldId) => `about:${fieldId}`;
/** Whether any "Add a pay rate" says what a rate may be for. */
export const hasRateAsks = (definition) => rows(definition, 'operations').some((operation) => operation.timeClock?.by !== undefined);
/** What a rate of this type may be for; null where only a person has one. */
export function rateAsksOf(definition, entityId) {
    for (const operation of rows(definition, 'operations')) {
        if (operation.timeClock === undefined || operation.lifecycle === 'retired')
            continue;
        const { data } = TimeClockOperationBinding.safeParse(operation.timeClock);
        if (data?.operation === 'setRate' && data.entityId === entityId)
            return data.by ?? null;
    }
    return null;
}
/** The choices of a type and its links to other records. */
export function rateAskFields(definition, entityId) {
    const people = new Set(rows(definition, 'operations')
        .map((operation) => operation.timeClock)
        .map((clock) => clock?.workerEntityId));
    const typeOf = (id) => rows(definition, 'entities').find(({ entityId: own }) => own === id);
    return [
        ...clockAskFields(definition, entityId)
            .filter(({ kind }) => kind === 'choice')
            .map(({ id, label }) => ({
            fieldId: id,
            label,
            kind: 'choice',
        })),
        ...rows(definition, 'relations')
            .filter((relation) => active(relation) &&
            relation.ownership === 'reference' &&
            relation.cardinality === 'manyToOne' &&
            target(relation.sourceEntity) === entityId)
            .map((relation) => ({
            fieldId: String(relation.relationId),
            label: String(relation.label ??
                typeOf(target(relation.targetEntity))?.label ??
                relation.relationId),
            kind: 'link',
            ...(people.has(target(relation.targetEntity)) ||
                typeOf(target(relation.targetEntity))?.accountLinkTarget
                ? { person: true }
                : {}),
        })),
    ];
}
/** The binding as a release is read: each in the words it has now, a choice
 * with its options; one that left the type is asked no more. */
export function compiledRateAsks(definition, clock) {
    const { by, entityId } = clock;
    if (!by)
        return clock;
    const known = rateAskFields(definition, String(entityId));
    return {
        ...clock,
        by: by.flatMap(({ fieldId, kind, label }) => {
            const field = known.find((one) => one.fieldId === fieldId);
            if (!field)
                return [];
            return [
                {
                    fieldId,
                    kind,
                    label: (kind === 'link' && label) || field.label,
                    ...(field.person && { person: true }),
                    ...(kind === 'choice' && {
                        options: rows(definition, 'fields')
                            .filter((one) => one.fieldId === fieldId)
                            .flatMap((one) => rows(one.fieldType, 'options'))
                            .filter(active)
                            .map((one) => ({
                            id: String(one.optionId),
                            label: String(one.label),
                        })),
                    }),
                },
            ];
        }),
    };
}
/**
 * "Add a pay rate" of a page with the choices a rate may be for: each is an
 * input worked out when a release is compiled, so one more option is there as
 * soon as the field has it. Its links are inputs of the Task itself.
 */
export function withRateAsks(definition, composition) {
    let changed = false;
    const actions = rows(composition, 'actions').map((action) => {
        const [step, ...others] = rows(action, 'steps');
        const operation = rows(definition, 'operations').find((one) => one.operationId === target(step?.operation) &&
            one.timeClock?.operation === 'setRate');
        if (!operation || !step || others.length)
            return action;
        const { by = [] } = compiledRateAsks(definition, operation.timeClock);
        const choices = by.filter(({ kind }) => kind === 'choice');
        if (!choices.length)
            return action;
        changed = true;
        const own = String(action.actionId).replace(':action.', ':input.');
        const inputs = rows(action, 'inputs');
        const from = Math.max(0, ...inputs.map((one) => Number(one.orderKey)));
        const wanted = choices.map((choice, at) => ({
            ...choice,
            inputId: `${own}_for_${String(at + 1)}`,
        }));
        return {
            ...action,
            inputs: [
                ...inputs,
                ...wanted.map(({ inputId, label, options }, at) => ({
                    inputId,
                    label: `Only for this ${label} (empty: for every one)`,
                    required: false,
                    orderKey: from + at + 1,
                    type: 'text',
                    presentation: {
                        kind: 'choice',
                        options: options.map((one) => ({
                            value: one.id,
                            label: one.label,
                        })),
                    },
                })),
            ],
            steps: [
                {
                    ...step,
                    bindings: [
                        ...rows(step, 'bindings'),
                        ...wanted.map(({ inputId, fieldId }) => ({
                            path: ['arguments', rateAskArgument(fieldId)],
                            value: { source: 'input', inputId },
                        })),
                    ],
                },
            ],
        };
    });
    return changed ? { ...composition, actions } : composition;
}
