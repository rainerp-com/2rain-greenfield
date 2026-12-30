/**
 * LIST-SEARCH slice 1: the search profile derived from a record type's
 * definition (design §2.1). Pure: no storage, no SQL.
 */
import { SEARCH_PROFILE_FIELD_CAP, searchKeySegmentTag, } from '../../canonical-model/src/search-key.js';
const SEARCHABLE_KINDS = new Set(['textFieldType', 'integerFieldType']);
/** Classification `confidential` and `restricted` never enter a profile (A3). */
const SEARCHABLE_CLASSIFICATIONS = new Set(['public', 'internal']);
export function deriveSearchSegments(fields) {
    const eligible = fields
        .filter((field) => field.lifecycle !== 'retired' &&
        SEARCHABLE_KINDS.has(field.kind) &&
        SEARCHABLE_CLASSIFICATIONS.has(field.classification) &&
        !field.recordReference)
        .sort((left, right) => left.orderKey - right.orderKey ||
        (left.canonicalFieldId < right.canonicalFieldId ? -1 : 1));
    const display = eligible.find((field) => field.kind === 'textFieldType');
    const rank = (field) => field === display ? 0 : field.identifier ? 1 : 2;
    // Cut order (A8e): display, identifiers, then by orderKey; the cap counts a group once.
    const groupRank = new Map();
    for (const field of eligible)
        groupRank.set(field.groupId, Math.min(groupRank.get(field.groupId) ?? 2, rank(field)));
    const groupOrder = [...groupRank.keys()].sort((left, right) => groupRank.get(left) - groupRank.get(right) ||
        firstIndex(eligible, left) - firstIndex(eligible, right));
    const kept = new Set(groupOrder.slice(0, SEARCH_PROFILE_FIELD_CAP));
    return eligible
        .filter((field) => kept.has(field.groupId))
        .map((field) => ({
        canonicalFieldId: field.canonicalFieldId,
        role: field === display
            ? 'display'
            : field.identifier
                ? 'identifier'
                : 'text',
        sourceColumn: field.physicalName,
        tag: searchKeySegmentTag(field.physicalName),
    }))
        .sort((left, right) => left.sourceColumn < right.sourceColumn
        ? -1
        : left.sourceColumn > right.sourceColumn
            ? 1
            : 0);
}
/**
 * Grow-only (design §3.2, §3.6): a segment, once in a record type's key, stays
 * until an explicit rebuild design removes it. A retired field or a field the
 * 12-cap now cuts keeps its segment; the derived ones are added. A kept
 * segment whose field is now confidential or restricted stays in the layout
 * but is marked withheld, so no query reads it. Ordered by physical column (N1).
 */
export function growSearchSegments(previous, derived, withheldColumns) {
    const byColumn = new Map();
    for (const segment of previous) {
        const { withheld: _withheld, ...kept } = segment;
        void _withheld;
        byColumn.set(segment.sourceColumn, withheldColumns.has(segment.sourceColumn)
            ? { ...kept, withheld: true }
            : kept);
    }
    for (const segment of derived)
        byColumn.set(segment.sourceColumn, segment);
    return [...byColumn.values()].sort((left, right) => left.sourceColumn < right.sourceColumn
        ? -1
        : left.sourceColumn > right.sourceColumn
            ? 1
            : 0);
}
function firstIndex(fields, groupId) {
    return fields.findIndex((field) => field.groupId === groupId);
}
