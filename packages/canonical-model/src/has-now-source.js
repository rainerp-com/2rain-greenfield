import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { active, rows, target } from './record-fact.js';
/** HAS-NOW-1 as others may list it: who has a record, what it still has, and
 * where it is. */
export const WHO_HAS_SOURCE = 'northstar.custody:source.who_has';
export const STILL_HAS_SOURCE = 'northstar.custody:source.still_has';
export const WHERE_SOURCE = 'northstar.custody:source.where_it_is';
const TIMES = [
    ['since', 'Since'],
    ['until', 'Agreed until'],
];
export const WHO_HAS_COLUMNS = toldColumns('northstar.custody', [
    ['holder', 'Who has it'],
    ['said', 'In words'],
    ...TIMES,
]);
export const STILL_HAS_COLUMNS = toldColumns('northstar.custody', [
    ['held', 'What it has'],
    ['said', 'In words'],
    ['line', 'Line'],
    ...TIMES,
]);
export const WHERE_COLUMNS = toldColumns('northstar.custody', [
    ['place', 'Where it is'],
]);
/** The types that can be had, those that can have something, and those whose
 * place is followed, whichever block hands them over. */
function custody(revision) {
    const had = [];
    const having = [];
    const placed = [];
    const parentOf = new Map(rows(revision, 'relations')
        .filter((one) => active(one) && one.ownership === 'parentScopedChild')
        .map((one) => [target(one.sourceEntity), target(one.targetEntity)]));
    // What a line has is told on its record too.
    const has = (typeId) => {
        const parent = parentOf.get(String(typeId));
        having.push(String(typeId), ...(parent ? [parent] : []));
    };
    for (const operation of rows(revision, 'operations')) {
        if (!active(operation))
            continue;
        const booking = operation.booking;
        if (booking) {
            const thing = String(booking.memberEntity ?? booking.resourceEntity);
            had.push(thing);
            has(booking.ownerEntity);
            placed.push(thing);
        }
        const clock = operation.timeClock;
        if (clock?.operation === 'clockIn') {
            had.push(String(clock.workerEntityId));
            has(clock.entityId);
        }
    }
    const design = mergedSteps(revision);
    for (const machine of rows(design, 'stateMachines'))
        if (active(machine))
            for (const move of rows(machine, 'transitions'))
                for (const step of stepsOfMove(design, move)) {
                    const link = rows(revision, 'relations').find((one) => one.relationId === step.relationId);
                    if (active(link) && step.operationKind === 'move') {
                        had.push(target(link.targetEntity));
                        has(target(machine.entity));
                    }
                }
    return { had, having, placed };
}
registerEngineSourceProvider({
    provider: 'northstar.custody',
    sources: (revision) => {
        const { had, having, placed } = custody(revision);
        return [
            ...sourceOfOneRecord(revision, {
                sourceId: WHO_HAS_SOURCE,
                label: 'Who has it now',
                row: 'One record that has this one now.',
                columns: WHO_HAS_COLUMNS,
                typeIds: had,
                restsOn: having,
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: STILL_HAS_SOURCE,
                label: 'What this record has now',
                row: 'One thing or person this record has now.',
                columns: STILL_HAS_COLUMNS,
                typeIds: having,
                restsOn: had,
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: WHERE_SOURCE,
                label: 'Where it is',
                row: 'The place it was taken to, in the company’s own words.',
                columns: WHERE_COLUMNS,
                typeIds: placed,
            }),
        ];
    },
});
