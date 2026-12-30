/**
 * RECORD-FOLLOWS-1: what holds together in "a record that follows", and the
 * resolved form the runtime reads. Customize and the compiler call the same
 * check; what a stage means comes from `billStagesOf`, never from its name.
 */
import { billStagesOf, listOr } from './bill-stages.js';
import { sourceTitleFieldId } from './due-again-title.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { sameCalendar } from './copied-moment.js';
export * from './record-follower-schema.js';
/**
 * A runtime below this rung would save the first record and leave its follower
 * as it was, without a word, so a release that declares one asks for it.
 * Provisional; renumbered at integration.
 */
export const RECORD_FOLLOWER_OPERATION_READER = 238;
/**
 * RECORD-FOLLOWS-2: a runtime below this rung would take two buttons that make
 * one type for the same one, write no choice, and read a date with a time as
 * an instant. Provisional; renumbered at integration.
 */
export const RECORDS_APART_OPERATION_READER = 240;
/** A follower may have a follower, and that one another. */
export const FOLLOWERS_DEEP = 3;
const rows = (def, key) => {
    const value = def?.[key];
    return Array.isArray(value) ? value : [];
};
const ref = (value) => String(value?.targetId ?? '');
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
export const recordFollowersOf = (def) => rows(def, 'recordFollowers');
export const declaresRecordFollowers = (def) => recordFollowersOf(def).length > 0;
/** A name with its article: an owner's own word begins as it likes. */
export const withArticle = (label, first = false) => `${first ? 'A' : 'a'}${/^[aeiou]/iu.test(label) ? 'n' : ''} ${label}`;
const isMoment = (def, id) => rows(def, 'fields').find((field) => field.fieldId === id)?.fieldType?.kind === 'dateTimeFieldType';
/** RECORD-FOLLOWS-2: whether a design needs what that rung reads. */
export const declaresRecordsApart = (def) => recordFollowersOf(def).some(({ date }) => isMoment(def, date?.from)) ||
    rows(def, 'documentGenerations').some(({ target }) => target.kind === 'create' &&
        (target.mark !== undefined ||
            target.header.some(({ from }) => isMoment(def, from))));
/** The followers of a release, from its surface manifest. */
export const boundFollowersOf = (payload) => rows(payload, 'recordFollowers');
class Unfit extends Error {
}
const unfit = (sentence) => {
    throw new Unfit(sentence);
};
/** The one lifecycle of a type: its first stage and its actions. */
export function followerActions(def, entityId) {
    const design = mergedSteps(def);
    const machine = rows(design, 'stateMachines').find((one) => active(one) && ref(one.entity) === entityId);
    const operations = rows(def, 'operations').filter(active);
    return {
        first: machine && ref(machine.initialState),
        stages: rows(machine, 'states').map((state) => ({
            id: String(state.stateId),
            label: String(state.label ?? state.stateId),
        })),
        actions: rows(machine, 'transitions').flatMap((move) => {
            const operation = operations.find((op) => ref(op.effect?.transition) ===
                String(move.transitionId));
            return operation
                ? [
                    {
                        operationId: String(operation.operationId),
                        label: String(operation.label ?? 'this action'),
                        from: ref(move.fromState),
                        to: ref(move.toState),
                        /** Pressed with nothing but the record: no value, approval or
                         * step, its own or one that a company rule proposes, that a person would have to read first. */
                        plain: move.approval === undefined &&
                            rows(move, 'argumentFields').length === 0 &&
                            stepsOfMove(design, move).length === 0,
                    },
                ]
                : [];
        }),
    };
}
/** Whether a stage of this type is called off by its own design. */
export const calledOffStages = (def, entityId) => new Set(billStagesOf(def, entityId)
    .filter(({ cancelled }) => cancelled)
    .map(({ id }) => id));
/** A button that can make a follower: one record, once, linked back. */
export const followerButton = (generation) => generation?.target.kind === 'create' &&
    generation.target.repeat === 'once' &&
    !generation.target.perLine &&
    !generation.target.perLinked &&
    generation.target.backLinkRelationId !== undefined &&
    /:entity\.custom_/u.test(generation.target.entityId);
/** Whether each company has records of this type of its own. */
export const ownedByCompany = (def, entityId) => rows(def, 'entities').find((one) => one.entityId === entityId)
    ?.companyOwnership === 'entityOwned';
/** Whether an edit of this type is a request that somebody else approves. */
const waitsForYes = (def, entityId) => rows(def, 'operations').some((op) => active(op) &&
    op.changeApproval !== undefined &&
    ref(op.effect?.entity) === entityId);
/** Days worked out from a date with a time: a booking's own dates move those,
 * at a door that does not read what follows. */
function fromMoments(def) {
    const moments = new Set(rows(def, 'fields')
        .filter((field) => field.fieldType?.kind === 'dateTimeFieldType')
        .map((field) => String(field.fieldId)));
    const found = new Set();
    const derived = ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((key) => rows(def, key));
    let size = -1;
    while (size !== found.size) {
        size = found.size;
        for (const one of derived) {
            const text = JSON.stringify(one);
            if ([...moments, ...found].some((id) => text.includes(`"${id}"`)))
                found.add(String(one.fieldId));
        }
    }
    return found;
}
/** Whether a worked-out day reads fields of another type: the record above. */
function readsAbove(def, entityId, fieldId) {
    const derived = ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((key) => rows(def, key));
    const theirs = rows(def, 'fields')
        .filter((field) => ref(field.entity) !== entityId)
        .map((field) => String(field.fieldId));
    const seen = new Set([fieldId]);
    for (const id of seen)
        for (const one of derived) {
            if (String(one.fieldId) !== id)
                continue;
            const text = JSON.stringify(one);
            if (theirs.some((other) => text.includes(`"${other}"`)))
                return true;
            for (const { fieldId: next } of derived)
                if (text.includes(`"${String(next)}"`))
                    seen.add(String(next));
        }
    return false;
}
/** Whether a rule that names these stages answers otherwise after a move. */
const crosses = (stages, { from, to }) => stages.includes(from) !== stages.includes(to);
/**
 * Why the stages a rule names cannot be watched: something moves a record of
 * this type through them while nobody presses that record and reads what
 * follows. A customer's own answer by a link; money recorded on another
 * record; a button of another record that makes or takes back a slip.
 */
function unreadMove(def, entityId, stages, told) {
    const machine = rows(def, 'stateMachines').find((one) => active(one) && ref(one.entity) === entityId);
    if (!machine)
        return null;
    const { label, made } = told;
    const stageName = (id) => `“${String(rows(machine, 'states').find((s) => s.stateId === id)?.label ?? id)}”`;
    const moveOf = (transitionId) => {
        const move = rows(machine, 'transitions').find((one) => one.transitionId === transitionId);
        return move ? { from: ref(move.fromState), to: ref(move.toState) } : null;
    };
    const operations = rows(def, 'operations').filter(active);
    for (const link of rows(def, 'customerLinks').filter(active)) {
        const purpose = link.purpose;
        if (link.entityId !== entityId || purpose?.kind !== 'decide')
            continue;
        for (const id of [purpose.approveOperationId, purpose.declineOperationId]) {
            const effect = operations.find((op) => op.operationId === id)?.effect;
            const move = moveOf(ref(effect?.transition));
            if (move && crosses(stages, move))
                return `By “${String(link.label)}” the customer moves ${withArticle(label)} from ${stageName(move.from)} to ${stageName(move.to)}, and nobody of the company then reads that ${withArticle(made)} follows. Choose stages that this answer does not change, or do without one of the two.`;
        }
    }
    const settles = rows(def, 'openItems').find((one) => one.entityId === entityId)?.states;
    const ends = rows(def, 'openItemApplications').flatMap((one) => [
        one.sourceRelationId,
        one.targetRelationId,
    ]);
    if (settles &&
        rows(def, 'relations').some((r) => ends.includes(r.relationId) && ref(r.targetEntity) === entityId)) {
        const owed = [settles.open, settles.partiallySettled, settles.settled].map(String);
        if (new Set(owed.map((id) => stages.includes(id))).size > 1)
            return `${withArticle(label, true)} goes between ${listOr(owed.map(stageName))} when money is recorded on another page, which does not say that ${withArticle(made)} follows. Choose all three of them, or none.`;
    }
    for (const op of operations) {
        const posting = op.documentPosting;
        // Pressed on the record itself: its page says what has to be done.
        if (posting?.header?.entity === entityId)
            continue;
        for (const transition of rows(op.effect, 'transitions')) {
            const move = moveOf(ref(transition));
            if (move && crosses(stages, move))
                return `“${String(op.label ?? 'A button')}” of another record moves ${withArticle(label)} from ${stageName(move.from)} to ${stageName(move.to)}, and does not say that ${withArticle(made)} follows. Choose stages that it does not change.`;
        }
    }
    return null;
}
/** The buttons and price plans that draft a document of this type, or its
 * lines, on the page of another record, which says nothing of what follows. */
function draftedBy(def, entityId) {
    for (const one of rows(def, 'documentGenerations'))
        if (one.target?.documentEntityId === entityId)
            return `“${String(one.label)}”`;
    for (const plan of rows(def, 'billingPlans')) {
        const drafts = plan.bindings?.drafts;
        if (drafts?.documentEntityId === entityId)
            return 'A price plan';
    }
    for (const op of rows(def, 'operations').filter(active)) {
        const capability = ref(op.effect?.capability);
        const read = rows(def, 'queries').find((query) => query.queryId === ref(op.readBack));
        if (capability === LINE_STOCK_DRAFT_CAPABILITY &&
            ref(read?.sourceEntity) === entityId)
            return `“${String(op.label ?? 'A button')}”`;
    }
    return null;
}
/** Fields the application works out: nobody, and no follower, writes them. */
const workedOut = (def) => new Set(['derivedDecimals', 'derivedTotals', 'rollups']
    .flatMap((key) => rows(def, key))
    .map((one) => String(one.fieldId)));
/** The dates of a type, with a time or without: `write`, only those a person
 * may change; to follow, all but a day worked out from a date with a time. */
export function followerDates(def, entityId, write) {
    const kept = write ? workedOut(def) : fromMoments(def);
    return rows(def, 'fields')
        .filter((field) => active(field) &&
        ref(field.entity) === entityId &&
        ['dateFieldType', 'dateTimeFieldType'].includes(String(field.fieldType?.kind)) &&
        !kept.has(String(field.fieldId)))
        .map((field) => ({
        id: String(field.fieldId),
        label: String(field.label),
    }));
}
/** RENT-STOPS-1: the booking roles of a type whose charge can stop before the
 * return, by the name of the role. */
export function stoppingRoles(def, entityId) {
    const booked = rows(def, 'operations').flatMap((op) => {
        const booking = op.booking;
        return active(op) && booking?.ownerEntity === entityId
            ? [{ op, booking }]
            : [];
    });
    return booked
        .filter(({ booking }) => booking.records === 'chargeStops' && booking.operation === 'pause')
        .map(({ booking }) => ({
        id: String(booking.slotId),
        label: String(booked.find((one) => one.booking.slotId === booking.slotId &&
            one.booking.operation === 'start')?.op.label ?? 'What is booked').replace(/^Hand over /u, ''),
    }));
}
/** RENT-STOPS-1: whether a design needs what that rung reads. */
export const declaresFollowedStop = (def) => recordFollowersOf(def).some(({ date }) => date?.stopOf !== undefined);
function bindOne(def, follower) {
    const generation = rows(def, 'documentGenerations').find(({ operationId }) => operationId === follower.operationId);
    if (!followerButton(generation))
        return unfit('Choose a button that makes one record from the first one, once, with a link back to it.');
    const { target, sourceEntityId, label: buttonLabel } = generation;
    const { entityId, backLinkRelationId } = target;
    const typeLabel = (id) => String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);
    const [sourceLabel, label] = [typeLabel(sourceEntityId), typeLabel(entityId)];
    const { date, stateIds, above } = follower;
    if (!date && !stateIds)
        return unfit(`Say when ${withArticle(sourceLabel)} needs ${withArticle(label)}: when it has a date, when it is in a stage, or both.`);
    if (date) {
        if (date.stopOf !== undefined &&
            !stoppingRoles(def, sourceEntityId).some(({ id }) => id === date.stopOf))
            return unfit(`Choose something booked for ${withArticle(sourceLabel)} whose charge can stop before its return. Let it stop first.`);
        if (date.from !== undefined &&
            !followerDates(def, sourceEntityId, false).some((f) => f.id === date.from))
            return unfit(`Choose a date of ${sourceLabel} that is not worked out from one with a time.`);
        if (!followerDates(def, entityId, true).some((f) => f.id === date.to))
            return unfit(`Choose a date of ${label} that a person may change.`);
        if (date.from !== undefined &&
            isMoment(def, date.to) &&
            !isMoment(def, date.from))
            return unfit(`The date of ${label} has a time and the date of ${sourceLabel} has none, so nobody would know the hour. Choose a date without a time to follow it.`);
        if (isMoment(def, date.to) &&
            !sameCalendar(def, [...(date.from ? [date.from] : []), date.to]))
            return unfit(`Both dates must keep their time by the company's calendar, so that the ${label} is at the same time.`);
        // RENT-STOPS-1: the day of a stop is written after the button has made it.
        if (date.stopOf !== undefined &&
            rows(def, 'fields').some((f) => f.fieldId === date.to && f.required) &&
            !target.header.some((m) => m.to === date.to))
            return unfit(`The date of ${label} must be given when one is made, and a stop is copied by no button. Let “${buttonLabel}” copy a date of the ${sourceLabel} into it, or let it be empty.`);
        if (date.from !== undefined &&
            date.stopOf === undefined &&
            !target.header.some((m) => m.from === date.from && m.to === date.to))
            return unfit(`“${buttonLabel}” does not copy that date into the ${label}. Let the button copy it, so the ${label} is made on the right day.`);
    }
    const own = followerActions(def, sourceEntityId);
    const needsIn = (ids, stages, of) => {
        if (ids.some((id) => !stages.some((stage) => stage.id === id)))
            unfit(`Choose stages of ${of}.`);
    };
    if (stateIds)
        needsIn(stateIds, own.stages, sourceLabel);
    const gate = generation.gateStateIds;
    if (gate && (!stateIds || stateIds.some((id) => !gate.includes(id))))
        return unfit(`“${buttonLabel}” works only in some stages of ${sourceLabel}. Choose the stages in which ${withArticle(label)} is needed from those.`);
    const relations = rows(def, 'relations').filter(active);
    const link = above &&
        relations.find((r) => r.relationId === above.relationId &&
            ref(r.sourceEntity) === sourceEntityId);
    if (above) {
        if (!link)
            return unfit(`Choose a record that ${withArticle(sourceLabel)} links to.`);
        const aboveId = ref(link.targetEntity);
        needsIn(above.stateIds, followerActions(def, aboveId).stages, typeLabel(aboveId));
        if (!ownedByCompany(def, aboveId))
            return unfit(`All companies share ${typeLabel(aboveId)}, so its stage cannot say whether ${withArticle(sourceLabel)} of one company needs ${withArticle(label)}. Choose a record of the company itself, or stages of ${sourceLabel}.`);
    }
    const made = label;
    const silent = (stateIds &&
        unreadMove(def, sourceEntityId, stateIds, {
            label: sourceLabel,
            made,
        })) ??
        (link && above
            ? unreadMove(def, ref(link.targetEntity), above.stateIds, {
                label: typeLabel(ref(link.targetEntity)),
                made,
            })
            : null);
    if (silent)
        return unfit(silent);
    const theirs = followerActions(def, entityId);
    const over = calledOffStages(def, entityId);
    const follows = follower.followStateIds;
    if (theirs.stages.length === 0 ? follows : !follows)
        return unfit(`Choose the stages of ${label} in which it still follows. In any other it is started, and is left alone.`);
    if (follows) {
        needsIn(follows, theirs.stages, label);
        if (!follows.includes(theirs.first) || follows.some((id) => over.has(id)))
            return unfit(`${withArticle(label, true)} follows in the first stage of ${withArticle(label)}, and never in one that is called off. Choose the stages again.`);
    }
    // A type with lines is edited in some of its stages only.
    const editable = rows(def, 'surfaces').find((surface) => active(surface) &&
        String(surface.surfaceId).endsWith(`:surface.${entityId.slice(entityId.indexOf(':entity.') + 8)}_form`))?.documentEditor?.editableStateIds;
    if (date && editable && follows?.some((id) => !editable.includes(id)))
        return unfit(`${withArticle(label, true)} cannot be changed in every stage in which it should follow. Open those stages for changes first, or choose fewer.`);
    const action = (operationId) => {
        const found = theirs.actions.find((one) => one.operationId === operationId);
        if (!found)
            return unfit(`Choose an action of ${label}.`);
        if (!found.plain)
            return unfit(`“${found.label}” asks for a value, waits for an approval or does other steps too. Choose an action of ${label} that only changes its stage.`);
        return found;
    };
    const offs = (follower.callOffOperationIds ?? []).map(action);
    for (const off of offs)
        if (!follows?.includes(off.from) || !over.has(off.to))
            return unfit(`“${off.label}” cannot call ${withArticle(label)} off: it must start in a stage in which the ${label} follows and lead to a stage that is marked as called off.`);
    if (new Set(offs.map(({ from }) => from)).size !== offs.length)
        return unfit(`Two of these actions call ${withArticle(label)} off from the same stage. Choose one for each stage.`);
    const up = follower.takeUpOperationId === undefined
        ? undefined
        : action(follower.takeUpOperationId);
    if (up &&
        (!offs.length ||
            offs.some(({ to }) => to !== up.from) ||
            !follows?.includes(up.to)))
        return unfit(`“${up.label}” cannot take ${withArticle(label)} up again: it must lead from the stage it is called off in to one in which it follows.`);
    // An approver would say yes to an edit without reading what follows it.
    const asked = [sourceEntityId, entityId].find((id) => waitsForYes(def, id));
    if (asked)
        return unfit(`Changes of “${typeLabel(asked)}” wait for an approval, and whoever approves one does not read what follows it. Take that approval off, or do without ${withArticle(label)} that follows.`);
    const update = `${entityId.replace(':entity.', ':operation.')}_update`;
    if (!rows(def, 'operations').some((op) => active(op) && op.operationId === update))
        return unfit(`${withArticle(label, true)} cannot be changed, so it cannot follow.`);
    const parent = relations.find((r) => r.ownership === 'parentScopedChild' &&
        ref(r.sourceEntity) === sourceEntityId);
    // A new draft is needed at once only where its first stage counts.
    const drafts = (type, counts) => {
        const by = draftedBy(def, type);
        const { first, stages } = followerActions(def, type);
        if (by && (!first || !counts || counts.includes(first)))
            unfit(`${by} drafts ${withArticle(typeLabel(type))} on the page of another record, which does not say that ${withArticle(label)} follows. Choose stages of ${typeLabel(type)} without its first one${first ? `, “${stages.find(({ id }) => id === first)?.label ?? ''}”` : ''}.`);
    };
    drafts(sourceEntityId, stateIds);
    if (parent)
        drafts(ref(parent.targetEntity), above && above.relationId === parent.relationId
            ? above.stateIds
            : undefined);
    const fields = rows(def, 'fields');
    const mark = target.mark;
    const written = fields.find((field) => field.fieldId === mark?.fieldId)?.fieldType?.options?.find((option) => option.optionId === mark?.optionId)?.label;
    const sourceTitle = sourceTitleFieldId(fields, sourceEntityId);
    const title = sourceTitleFieldId(fields, entityId);
    return {
        ...follower,
        buttonLabel,
        sourceEntityId,
        sourceLabel,
        entityId,
        label: mark ? `${label} (${String(written)})` : label,
        backLinkRelationId,
        updateOperationId: update,
        ...(mark ? { apart: true } : {}),
        ...(date && (date.stopOf !== undefined || isMoment(def, date.from))
            ? {
                moment: isMoment(def, date.to) ? 'time' : 'day',
            }
            : {}),
        ...(parent
            ? {
                lineOf: {
                    relationId: String(parent.relationId),
                    entityId: ref(parent.targetEntity),
                },
            }
            : {}),
        ...(link ? { aboveEntityId: ref(link.targetEntity) } : {}),
        ...(date?.from && readsAbove(def, sourceEntityId, date.from)
            ? { dateFromAbove: true }
            : {}),
        ...(sourceTitle ? { sourceTitleFieldId: sourceTitle } : {}),
        ...(title ? { titleFieldId: title } : {}),
    };
}
/** No type follows itself, however many are between, and at most three deep. */
function refuseCircle(followers) {
    const walk = (types) => {
        const last = types.at(-1);
        for (const next of followers) {
            if (next.sourceEntityId !== last.id)
                continue;
            const path = [...types, { id: next.entityId, label: next.label }];
            const told = path.map(({ label }) => `“${label}”`).join(', then ');
            if (types.some(({ id }) => id === next.entityId))
                unfit(`These records would follow each other in a circle: ${told}. Take one of them out.`);
            if (types.length > FOLLOWERS_DEEP)
                unfit(`At most ${String(FOLLOWERS_DEEP)} records follow one another: ${told} is one too many.`);
            walk(path);
        }
    };
    for (const { sourceEntityId: id, sourceLabel: label } of followers)
        walk([{ id, label }]);
}
export function bindRecordFollowers(def) {
    const bound = recordFollowersOf(def).map((one) => bindOne(def, one));
    const twice = bound.find((one, at) => bound.findIndex((other) => other.operationId === one.operationId) !== at);
    if (twice)
        unfit(`${withArticle(twice.label, true)} already follows ${withArticle(twice.sourceLabel)} this way.`);
    // RENT-STOPS-1: two of them would send somebody twice for one thing.
    const both = bound.find(({ date, entityId, sourceEntityId }, at) => bound.some((other, n) => n < at &&
        date?.stopOf !== undefined &&
        other.date?.stopOf === date.stopOf &&
        other.entityId === entityId &&
        other.sourceEntityId === sourceEntityId));
    if (both)
        unfit(`Each stop already has ${withArticle(both.label)} of the same type. Two would send somebody twice for one thing: let one rule go by the stop, and the other by a date.`);
    refuseCircle(bound);
    return bound;
}
/** Why the block does not hold together, in the owner's words; or null. */
export function recordFollowerProblem(def) {
    try {
        bindRecordFollowers(def);
        return null;
    }
    catch (error) {
        if (error instanceof Unfit)
            return error.message;
        throw error;
    }
}
