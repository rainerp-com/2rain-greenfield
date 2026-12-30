import { lineParent, } from '../../canonical-model/src/block-host.js';
import { directlyWrittenEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import { DEFAULT_MAXIMUM_LINES } from '../../canonical-model/src/line-totals.js';
import { slug } from '../../canonical-model/src/record-field.js';
import { TIME_TOTAL_SOURCE } from '../../canonical-model/src/time-totals.js';
import { totalPlaces } from './apply/place-field.js';
const rows = (value) => (value ?? []);
const key = (label) => String(label).trim().toLowerCase();
/** What the lines' own hours are called when this makes them. */
const HOURS_NAMES = ['Actual hours', 'Clocked hours', 'Hours clocked'];
/** The names and IDs one record type already uses, stored fields included. */
function namesOf(source, entityId) {
    const owned = (rowsOfOne) => rowsOfOne.filter((one) => one.entityId === entityId ||
        one.entity?.targetId === entityId);
    const every = [
        ...rows(source.fields),
        ...rows(source.calculatedDisplayFields),
        ...rows(source.rollups),
        ...rows(source.derivedTotals),
    ];
    return {
        labels: new Set(owned(every).map((one) => key(one.label))),
        ids: new Set(every.map((one) => String(one.fieldId))),
    };
}
/** The ID `addDerivedValue` gives a value of this name. */
function valueId(entityId, name) {
    const [namespace, local = ''] = entityId.split(':entity.');
    return `${String(namespace)}:field.custom_${local.replace(/^custom_/u, '')}_${slug(name).slice(0, 45)}`;
}
/** What the record can say about the hours of one type of its lines. */
export function lineHours(source, entityId) {
    const entity = rows(source.entities).find((e) => e.entityId === entityId);
    const parent = entity && lineParent(source, entityId);
    if (!parent)
        return null;
    const totals = rows(source.rollups);
    const over = totals.filter((total) => total.entityId === parent.entityId &&
        total.relationId === parent.relationId);
    const hours = totals.filter((total) => total.entityId === entityId &&
        total.source?.kind === TIME_TOTAL_SOURCE &&
        (total.operator ?? 'sum') === 'sum');
    const sums = over.filter((total) => 
    // One narrowed to some lines is not the hours of all of them.
    total.filter === undefined &&
        total.window === undefined &&
        hours.some((inner) => inner.fieldId === total.aggregandFieldId));
    const shown = sums.some((total) => totalPlaces(source, parent.entityId, String(total.fieldId))
        .length > 0);
    const stated = over.find((total) => total.maximumLines !== undefined);
    const maximumLines = stated ? Number(stated.maximumLines) : null;
    const { labels, ids } = namesOf(source, entityId);
    const free = (name) => !labels.has(key(name)) && !ids.has(valueId(entityId, name));
    let hoursName = HOURS_NAMES.find(free);
    for (let n = 2; !hoursName; n += 1)
        if (free(`${HOURS_NAMES[0]} ${String(n)}`))
            hoursName = `${HOURS_NAMES[0]} ${String(n)}`;
    return {
        entityId,
        label: String(entity.label),
        parent,
        hoursFieldId: hours[0] ? String(hours[0].fieldId) : null,
        hoursName,
        // The binder of totals asks the same list, with the same line maximum.
        addable: !directlyWrittenEntityIds({
            permissions: [],
            queries: [],
            ...source,
            relations: source.relations ?? [],
            operations: source.operations ?? [],
        }, {
            entityId: parent.entityId,
            relationId: parent.relationId,
            maximumLines: maximumLines ?? DEFAULT_MAXIMUM_LINES,
        }).has(entityId),
        maximumLines,
        shown,
        unplaced: !shown && sums[0] ? String(sums[0].label) : null,
    };
}
/** Every type of lines people clock on. */
export function clockedLines(source) {
    const clocked = new Set(rows(source.operations).flatMap((operation) => {
        const block = operation.timeClock;
        return operation.lifecycle !== 'retired' && block?.operation === 'clockIn'
            ? [String(block.entityId)]
            : [];
    }));
    return rows(source.entities).flatMap((entity) => {
        const entityId = String(entity.entityId);
        if (!clocked.has(entityId) || entity.lifecycle === 'retired')
            return [];
        const lines = lineHours(source, entityId);
        return lines ? [lines] : [];
    });
}
/** Whether "Hours of its lines" is offered: it can work, and is not there. */
export const lineHoursOffered = (lines) => lines.addable && !lines.shown && lines.unplaced === null;
/** The title of the existing form that places a live total. */
export const SHOW_TOTAL_FORM = 'Show a total that is live already';
export const LINE_HOURS_SENTENCES = {
    /** Beside a new clock on lines, and in what the approver reads. */
    notShown: (lines, record) => `The hours of these lines are not shown on the ${record} yet. Once this change is live, add them in Customize: “Hours of its lines”, ${record}: ${lines}.`,
    shown: (record) => `The ${record} shows the hours of these lines together.`,
    /** Its binder always refuses this total, so nothing is offered. */
    notAddable: (record) => `The hours of these lines cannot be added up on the ${record}: the server writes these lines itself. Each line shows its own time.`,
    /** The total is there and stands nowhere: the form that places it. */
    unplaced: (record, total) => `The ${record} adds the hours of these lines as “${total}”, but no page and no list shows it yet. When it is live, place it in Customize: “${SHOW_TOTAL_FORM}”, ${record}: ${total}.`,
    where: (lines, record) => `People open one line of ${lines} from its ${record} and clock in there.`,
    heard: (lines, record) => `An automation on ${record} does not hear these clocks. One on ${lines} does.`,
    /** HAS-NOW-1: the record is asked with its lines. */
    asked: (lines, record) => `A rule that waits until nobody is clocked in on the ${record} also waits for people clocked in on its ${lines}.`,
    notBilled: (lines, record) => `Time clocked on ${lines} has no pay rate and cannot be billed yet: they are lines of ${record}, and only time clocked on the ${record} itself can.`,
};
/** Whether the record shows, can show or can never show these hours. */
export function lineHoursState(lines) {
    const record = lines.parent.label;
    if (lines.shown)
        return LINE_HOURS_SENTENCES.shown(record);
    if (lines.unplaced !== null)
        return LINE_HOURS_SENTENCES.unplaced(record, lines.unplaced);
    return lines.addable
        ? LINE_HOURS_SENTENCES.notShown(lines.label, record)
        : LINE_HOURS_SENTENCES.notAddable(record);
}
/** What a clock on these lines means for their record, for both readers. */
export function clockedLineSentences(lines) {
    const record = lines.parent.label;
    return [
        LINE_HOURS_SENTENCES.where(lines.label, record),
        lineHoursState(lines),
        LINE_HOURS_SENTENCES.heard(lines.label, record),
        LINE_HOURS_SENTENCES.asked(lines.label, record),
        LINE_HOURS_SENTENCES.notBilled(lines.label, record),
    ];
}
/** The words of the total itself. */
export const lineHoursSentence = (lines, label) => `“${label}” on ${lines.parent.label} adds the hours clocked on its ${lines.label}, rounded once. A clock that still runs counts up to now, and what is billed, paid or booked counts it once it has stopped. Removed lines are not counted, nor is time clocked on the ${lines.parent.label} itself. People who may not see the time of the ${lines.label} read “Hidden”.`;
/**
 * The change behind "Hours of its lines": the lines' own hours when they have
 * none yet, then their sum on the record. Null when it is there already, can
 * never be added up, or has no name.
 */
export function draftLineHours(lines, label, place) {
    if (!lineHoursOffered(lines) || !label.trim())
        return null;
    const total = (entity, value) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: { kind: 'total', ...value },
    });
    const sum = (hoursFieldId) => total(lines.parent.entityId, {
        label: label.trim(),
        relationId: lines.parent.relationId,
        aggregandFieldId: hoursFieldId,
        ...(lines.maximumLines !== null && { maximumLines: lines.maximumLines }),
        ...place,
    });
    if (lines.hoursFieldId)
        return sum(lines.hoursFieldId);
    return {
        kind: 'changeSet',
        patches: [
            total(lines.entityId, {
                label: lines.hoursName,
                source: { kind: TIME_TOTAL_SOURCE },
            }),
            sum(valueId(lines.entityId, lines.hoursName)),
        ],
    };
}
