import { createHash } from 'node:crypto';
import { bindValidationPredicate, } from './formula-validation-bindings.js';
import { inspectValidation, sameValidationValue, } from './formula-validation.js';
/** The record's own fields a predicate reads, sorted, each once. */
export function conditionFieldIds(predicate) {
    const ids = new Set();
    const operand = (value) => {
        if (value.kind === 'field' || value.kind === 'path')
            ids.add(value.fieldId);
    };
    const visit = (term) => {
        switch (term.kind) {
            case 'required':
                operand(term.operand);
                return;
            case 'comparison':
                operand(term.left);
                operand(term.right);
                return;
            case 'not':
                visit(term.term);
                return;
            case 'all':
            case 'any':
                term.terms.forEach(visit);
        }
    };
    visit(predicate);
    return [...ids].sort();
}
/** The operand kind a stored column holds, or null when v1 cannot read it. */
export function conditionOperandKind(postgresqlType) {
    if (postgresqlType === 'boolean')
        return { kind: 'boolean' };
    if (postgresqlType === 'date')
        return { kind: 'date' };
    if (postgresqlType === 'numeric')
        return { kind: 'integer' };
    if (postgresqlType === 'text')
        return { kind: 'text' };
    if (typeof postgresqlType !== 'string')
        return null;
    if (/^varchar\(\d{1,6}\)$/u.test(postgresqlType))
        return { kind: 'text' };
    const decimal = /^numeric\((\d{1,2}),(\d{1,2})\)$/u.exec(postgresqlType);
    return decimal
        ? {
            kind: 'decimal',
            precision: Number(decimal[1]),
            scale: Number(decimal[2]),
        }
        : null;
}
function storedColumn(storagePayload, recordTypeId, fieldId) {
    const entities = (storagePayload
        ?.entities ?? []);
    return entities
        .find((entity) => entity.entityId === recordTypeId)
        ?.columns?.find((column) => column.canonicalFieldId === fieldId);
}
function sameKind(type, stored) {
    if (!stored || stored.kind !== type.kind)
        return false;
    return (type.kind !== 'decimal' ||
        (stored.kind === 'decimal' &&
            stored.precision === type.precision &&
            stored.scale === type.scale));
}
/**
 * A8: the predicate types as a validation rule on the record type would
 * (`bindValidationPredicate`: the same refusals), and then refuses whatever
 * could change the condition's truth without a revision of the record: the
 * business date ("today"), a relation path, and any field the record does
 * not store in a column of its own type. A date-time or address operand is a
 * named gap in v1.
 */
export function conditionTriggerRefusal(trigger, revision, storagePayload) {
    const bound = bindValidationPredicate(trigger.condition, trigger.recordTypeId, revision);
    if (bound.status === 'refused')
        return bound.message;
    if (bound.contextDependencies.size > 0)
        return "A condition cannot compare with today's business date: its truth would change at midnight with no saved change (named gap).";
    if (bound.paths.size > 0)
        return "A condition reads only the record's own fields: a linked record can change without this record changing (named gap).";
    for (const [fieldId, type] of bound.dependencies) {
        if (type.kind === 'address' || type.kind === 'dateTime')
            return 'A date-time or address field in a condition is a named gap.';
        const column = storedColumn(storagePayload, trigger.recordTypeId, fieldId);
        if (!sameKind(type, conditionOperandKind(column?.postgresqlType)))
            return `Condition field ${fieldId} has no stored column of its own type on this record type, so its value could change without a revision.`;
    }
    return null;
}
function labelText(label, fallback) {
    if (typeof label === 'string')
        return label;
    if (label && typeof label === 'object') {
        const text = Object.values(label).find((value) => typeof value === 'string');
        if (typeof text === 'string')
            return text;
    }
    return fallback;
}
/**
 * The fields the compiler admits as a condition operand, by the binder's own
 * rule (a `required` probe per field), so the drafter never lists a field the
 * compiler would refuse for its type or classification.
 */
export function workflowConditionFieldTargets(revision) {
    const byType = new Map();
    for (const field of (revision.fields ??
        [])) {
        if (field.lifecycle === 'retired')
            continue;
        const bound = bindValidationPredicate({
            kind: 'required',
            schemaVersion: 'v6',
            operand: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: field.fieldId,
                select: 'value',
            },
        }, field.entity.targetId, revision);
        if (bound.status !== 'bound')
            continue;
        const type = bound.dependencies.get(field.fieldId);
        if (!type || type.kind === 'address' || type.kind === 'dateTime')
            continue;
        const list = byType.get(field.entity.targetId) ?? [];
        list.push({
            fieldId: field.fieldId,
            label: labelText(field.label, field.fieldId),
            type,
        });
        byType.set(field.entity.targetId, list);
    }
    return [...byType]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([recordTypeId, fields]) => ({ recordTypeId, fields }));
}
/** The digest of exactly what a condition's state was derived from. */
export function conditionDigest(trigger) {
    return createHash('sha256')
        .update(JSON.stringify({
        recordTypeId: trigger.recordTypeId,
        condition: trigger.condition,
        rearm: trigger.rearm,
    }))
        .digest('hex');
}
/** The id a change document names a field by (the generic writer's auditFieldId). */
export function conditionAuditFieldId(fieldId) {
    const readable = fieldId.replaceAll(/[^A-Za-z0-9_.-]/g, '.');
    return readable.length <= 120
        ? readable
        : `field.${createHash('sha256').update(fieldId).digest('hex')}`;
}
const unreadable = {
    status: 'refused',
    code: 'VALIDATION_OPERAND_UNREADABLE',
};
const malformed = {
    status: 'refused',
    code: 'VALIDATION_OPERAND_MALFORMED',
};
function operandScalar(values, fieldId, kind) {
    if (!kind || !Object.hasOwn(values, fieldId))
        return unreadable;
    const value = values[fieldId];
    if (value === null)
        return { status: 'absent' };
    if (kind.kind === 'boolean')
        return typeof value === 'boolean'
            ? { status: 'present', scalar: { kind: 'boolean', value } }
            : malformed;
    if (typeof value !== 'string')
        return malformed;
    const scalar = kind.kind === 'decimal'
        ? {
            kind: 'decimal',
            value,
            precision: kind.precision,
            scale: kind.scale,
            currency: null,
            unit: null,
        }
        : { kind: kind.kind, value };
    return sameValidationValue(scalar, scalar)
        ? { status: 'present', scalar }
        : malformed;
}
/**
 * Admission proved every comparison's two sides share a type, currency and
 * unit; stored decimals carry none, so literal decimals drop theirs and the
 * comparison is the exact numeric one.
 */
function runtimePredicate(predicate) {
    const operand = (value) => value.kind === 'literal' && value.scalar.kind === 'decimal'
        ? { ...value, scalar: { ...value.scalar, currency: null, unit: null } }
        : value;
    switch (predicate.kind) {
        case 'required':
            return { ...predicate, operand: operand(predicate.operand) };
        case 'comparison':
            return {
                ...predicate,
                left: operand(predicate.left),
                right: operand(predicate.right),
            };
        case 'not':
            return { ...predicate, term: runtimePredicate(predicate.term) };
        case 'all':
        case 'any':
            return { ...predicate, terms: predicate.terms.map(runtimePredicate) };
    }
}
/**
 * The condition's truth over one set of values: 'true', 'false', 'unknown',
 * or 'refused' when a value cannot be read as its stored kind.
 */
export function evaluateCondition(predicate, kinds, values) {
    const result = inspectValidation(runtimePredicate(predicate), (operand) => operand.kind === 'field'
        ? operandScalar(values, operand.fieldId, kinds[operand.fieldId])
        : unreadable);
    return result.status === 'evaluated' ? result.value : 'refused';
}
/** Two values of one field are the same stored value (exact, by its kind). */
function sameValue(kind, left, right) {
    if (!kind)
        return left === right;
    const a = operandScalar({ v: left }, 'v', kind);
    const b = operandScalar({ v: right }, 'v', kind);
    if (a.status === 'refused' || b.status === 'refused')
        return a.status === b.status && left === right;
    return sameValidationValue(a.status === 'present' ? a.scalar : null, b.status === 'present' ? b.scalar : null);
}
// --------------------------------------------------------------- replay
/**
 * The key a record's archive state is replayed under, beside its operands
 * (F6): change documents record an archive or restore as `archiveStatus`
 * (true: archived). A canonical field id never starts with '#'.
 */
export const CONDITION_ARCHIVE_KEY = '#archived';
/** Decode a change document's field state (redacted or malformed: unreadable). */
export function conditionDocumentState(state) {
    const value = state;
    if (value?.state === 'CLEARED' || value?.state === 'ABSENT')
        return { kind: 'cleared' };
    if (value?.state === 'VALUE' &&
        (value.representation === undefined || value.representation === 'VALUE') &&
        Object.hasOwn(value, 'value'))
        return { kind: 'value', value: value.value };
    return { kind: 'unreadable' };
}
const UNKNOWN = Symbol('unknown');
/**
 * A1-A7 and the X4C-review principle: forward-only replay over committed
 * documents, and a visible gap for everything a document does not explain.
 *
 * - Values are known at the cursor (or, on a baseline, before the record's
 *   creation), at each document's old and new values, and at the stored row.
 *   Between two such observations of a field, the value is carried only when
 *   both agree and every revision between is documented. A disagreement with
 *   no document recording that field (a backfill, an executor's unrecorded
 *   side-change) leaves the field unknown in between and marks the revisions
 *   it spans as unexplained (F2, F3). An undocumented revision is unknown.
 * - A state is committed when its transaction's final one (A1, F1): every
 *   revision between two documents of one writer transaction is intermediate
 *   (its row lock keeps the span contiguous), including undocumented bumps
 *   inside it; a document followed by an undocumented revision has unproven
 *   finality.
 * - An edge is a committed, documented, explained write whose truth is true
 *   while every possibly committed state since the last committed one was
 *   known false (F4: a documented span inside a gap still proves its edge).
 *   Anything else that could rise is a gap, and a gap never fires.
 * - A baseline replays forward from the record's creation and owes only the
 *   writes after the activation anchor (A7, F10).
 */
export function replayCondition(input) {
    const { predicate, kinds, cursor, current } = input;
    const low = cursor ? cursor.revision : 0;
    const high = Math.max(current.revision, low);
    const keys = [...Object.keys(kinds), CONDITION_ARCHIVE_KEY];
    const storedCell = (values, key) => Object.hasOwn(values, key) ? values[key] : UNKNOWN;
    const kindOf = (key) => key === CONDITION_ARCHIVE_KEY ? undefined : kinds[key];
    // One usable document per revision; two at one revision are ambiguous.
    const counts = new Map();
    for (const document of input.documents)
        counts.set(document.revision, (counts.get(document.revision) ?? 0) + 1);
    const byRevision = new Map();
    for (const document of input.documents)
        if (document.revision > low &&
            document.revision <= high &&
            counts.get(document.revision) === 1 &&
            Object.values(document.changes).every((change) => change.old.kind !== 'unreadable' && change.new.kind !== 'unreadable'))
            byRevision.set(document.revision, document);
    const documented = (revision) => byRevision.has(revision);
    const created = !cursor && byRevision.get(1)?.creation === true;
    // (1) Finality (A1, F1).
    const xid = (revision) => byRevision.get(revision)?.writerXid ?? null;
    // The nearest document at or before, and strictly after, each revision.
    const atOrBefore = [];
    const after = [];
    for (let revision = low, seen = null; revision <= high; revision += 1) {
        if (revision > low && documented(revision))
            seen = revision;
        atOrBefore[revision - low] = seen;
    }
    for (let revision = high, seen = null; revision >= low; revision -= 1) {
        after[revision - low] = seen;
        if (revision > low && documented(revision))
            seen = revision;
    }
    const finals = Array.from({ length: high - low + 1 }, (_, index) => {
        const revision = low + index;
        if (revision === high || revision === low)
            return 'yes';
        const before = atOrBefore[index] ?? null;
        const next = after[index] ?? null;
        const own = before === null ? null : xid(before);
        if (own !== null && next !== null && xid(next) === own)
            return 'no';
        if (before === revision && own !== null && next === revision + 1)
            return 'yes'; // the next revision is another transaction's document
        return 'unknown';
    });
    const finality = (revision) => finals[revision - low];
    // (2) Each key's value at each revision low..high, and the unexplained steps.
    const cells = new Map();
    const unexplained = new Set();
    let drift = false; // the stored row disagrees with its last write (no revision)
    for (const key of keys) {
        const row = Array.from({ length: high - low + 1 }, () => UNKNOWN);
        const set = (at, value) => {
            if (row[at - low] === UNKNOWN)
                row[at - low] = value;
        };
        const observations = [];
        if (cursor)
            observations.push({
                at: low,
                value: key === CONDITION_ARCHIVE_KEY
                    ? cursor.archived
                    : storedCell(cursor.values, key),
            });
        else if (created)
            observations.push({
                at: 0,
                value: key === CONDITION_ARCHIVE_KEY ? false : null,
            });
        for (let revision = low + 1; revision <= high; revision += 1) {
            const change = byRevision.get(revision)?.changes[key];
            if (!change)
                continue;
            for (const side of ['old', 'new']) {
                const state = change[side];
                observations.push({
                    at: side === 'old' ? revision - 1 : revision,
                    value: state.kind === 'value' ? state.value : null,
                    document: revision,
                    side,
                });
            }
        }
        observations.push({
            at: high,
            value: key === CONDITION_ARCHIVE_KEY
                ? current.archived
                : storedCell(current.values, key),
            end: true,
        });
        for (const [index, a] of observations.entries()) {
            // A later old value describes the input to its own write. It cannot
            // establish a missing output of an earlier document (a backfill may
            // have intervened). Likewise the stored row anchors the next replay.
            if ((!a.end && a.side !== 'old') || !documented(a.at))
                set(a.at, a.value);
            const b = observations[index + 1];
            if (!b)
                continue;
            if (a.document === b.document && a.side === 'old' && b.side === 'new')
                continue; // the document recorded this step
            const same = sameValue(kindOf(key), a.value, b.value);
            if (a.at === b.at) {
                // Changed with no revision: after the stored row's own write, or
                // before the next write.
                if (!same) {
                    if (b.end)
                        drift = true;
                    else
                        unexplained.add(a.at + 1);
                }
                continue;
            }
            if (same) {
                // Carry the observation forward only through consecutive documents.
                // Even one missing revision can clear a field that a backfill later
                // restores without a revision. This also applies to archive status.
                for (let at = a.at + 1; at <= b.at; at += 1) {
                    if (!documented(at))
                        break;
                    set(at, a.value);
                }
            }
            else {
                // Changed where no document records it (F2, F3).
                for (let revision = a.at + 1; revision <= b.at; revision += 1)
                    if (documented(revision))
                        unexplained.add(revision);
            }
        }
        cells.set(key, row);
    }
    // (3) Truth at each revision.
    const evaluateForEdge = (values) => {
        const result = evaluateCondition(predicate, kinds, values);
        // A comparison with a proven NULL is not true. Missing evidence stays unknown.
        return result === 'unknown' ? 'false' : result;
    };
    const truthAt = (revision) => {
        if (created && revision === 0)
            return 'false'; // not yet created
        const archived = cells.get(CONDITION_ARCHIVE_KEY)[revision - low];
        if (typeof archived !== 'boolean')
            return 'unknown';
        const values = {};
        for (const key of Object.keys(kinds)) {
            const value = cells.get(key)[revision - low];
            if (value === UNKNOWN)
                return 'unknown';
            values[key] = value;
        }
        if (archived)
            return 'false';
        const truth = evaluateForEdge(values);
        return truth === 'refused' ? 'unknown' : truth;
    };
    const currentResult = current.archived
        ? 'false'
        : evaluateForEdge(current.values);
    const currentTruth = currentResult === 'true' ? true : currentResult === 'false' ? false : null;
    // (4) The anchor (A7): the cursor, or on a baseline the newest write at or
    // before activation (the creation itself when it came after).
    const activated = input.activatedAt.getTime();
    let from = low;
    let firstAfter = null;
    if (!cursor) {
        for (const [revision, document] of [...byRevision].sort(([a], [b]) => a - b)) {
            if (document.recordedAt.getTime() <= activated)
                from = revision;
            else if (firstAfter === null)
                firstAfter = revision;
        }
    }
    const reasonFor = (fromRevision, fallback) => !cursor && (firstAfter === null || fromRevision < firstAfter)
        ? 'gap.activation-unproven'
        : fallback;
    // (5) Gaps: every run of unexplained or undocumented steps after the anchor
    // (intermediate bumps inside one transaction excepted).
    const gaps = [];
    const addGap = (gap) => {
        if (!gaps.some((known) => known.reason === gap.reason &&
            known.fromRevision === gap.fromRevision &&
            known.toRevision === gap.toRevision))
            gaps.push(gap);
    };
    const final = new Map();
    for (let revision = from; revision <= high; revision += 1)
        final.set(revision, finality(revision));
    let run = null;
    const closeRun = () => {
        if (run)
            addGap({
                reason: reasonFor(run.from, run.hidden ? 'gap.unobservable' : 'gap.unrevisioned'),
                fromRevision: run.from,
                toRevision: run.to,
            });
        run = null;
    };
    const truth = Array.from({ length: high - from + 1 }, (_, i) => truthAt(from + i));
    if (!cursor && from > 0 && (!created || truth[0] === 'unknown'))
        addGap({
            reason: 'gap.activation-unproven',
            fromRevision: created ? from : 1,
            toRevision: from,
        });
    for (let revision = from + 1; revision <= high; revision += 1) {
        const unknown = final.get(revision) !== 'no' && truth[revision - from] === 'unknown';
        const hidden = !documented(revision) && final.get(revision) !== 'no';
        if (hidden || unexplained.has(revision) || unknown) {
            if (run && run.to === revision - 1 && run.hidden === hidden) {
                run.to = revision;
            }
            else {
                closeRun();
                run = { from: revision, to: revision, hidden };
            }
        }
    }
    closeRun();
    if (drift ||
        (currentTruth === null && !gaps.some((gap) => gap.toRevision === high)))
        addGap({
            reason: 'gap.unrevisioned',
            fromRevision: high,
            toRevision: high,
        });
    const covered = (a, b) => gaps.some((gap) => gap.fromRevision <= b && gap.toRevision >= a);
    const found = [];
    let candidates = [
        { revision: from, truth: truth[0], explained: false },
    ];
    let previous = from;
    const rise = (state) => {
        if (state.truth !== 'true')
            return;
        const all = [...candidates, state];
        const first = all.findIndex((candidate) => candidate.truth === 'true');
        if (all.slice(first).every((candidate) => candidate.truth === 'true')) {
            // Known false, then known true to this committed state: the rise is
            // the first true state's own write (its transaction's final value is
            // true whichever of these states it committed at).
            const edge = all[first];
            if (first > 0 && all.slice(0, first).every((c) => c.truth === 'false')) {
                if (edge.explained && documented(edge.revision)) {
                    found.push({
                        revision: edge.revision,
                        changeDocumentId: byRevision.get(edge.revision).changeDocumentId,
                    });
                    return;
                }
            }
            else if (first === 0)
                return; // true all along: no rise
        }
        const start = candidates[0].revision + 1;
        if (!covered(start, state.revision))
            addGap({
                reason: reasonFor(start, 'gap.unobservable'),
                fromRevision: start,
                toRevision: state.revision,
            });
    };
    for (let revision = from + 1; revision <= high; revision += 1) {
        const finalState = final.get(revision);
        if (finalState === 'no')
            continue;
        let explained = documented(revision);
        for (let step = previous + 1; step <= revision; step += 1)
            if (unexplained.has(step))
                explained = false;
        previous = revision;
        const state = { revision, truth: truth[revision - from], explained };
        if (finalState === 'unknown') {
            candidates.push(state);
            continue;
        }
        rise(state);
        candidates = [state];
    }
    // A change with no revision after the stored write never fires; its gap
    // is recorded above.
    let next = input.nextGeneration;
    const owed = input.rearm === 'once' ? (next === 0 ? found.slice(0, 1) : []) : found;
    const edges = owed.map((edge) => ({ ...edge, generation: next++ }));
    return {
        edges,
        gaps,
        truth: currentTruth,
        refused: currentResult === 'refused',
        nextGeneration: next,
        fired: input.rearm === 'once' && next > 0,
    };
}
