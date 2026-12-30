import { documentGenerationsOf } from './document-generation.js';
/** Where a field ID may stand in a payload and the field still be words. */
const SHOWN_OR_TYPED = {
    // What a person may type; and, in every payload, what a customer's link
    // shows the customer.
    operation: /^(?:operations\.inputContract\.(?:fields\.fieldId|writableFieldIds)|customerLinks\.purpose\.disclosedFieldIds)$/u,
    // What a page reads, and finding a record by the text on it.
    query: /^(?:queries\.(?:selections|resolveMatchKeys)\.fieldId|customerLinks\.purpose\.disclosedFieldIds)$/u,
    // The pages themselves, and the buttons and rate plans that write words
    // into it or take their own words from it. A value a button COPIES there (a
    // unit, a serial number, an order number) is part of what it bills, so it
    // is not on this list.
    surface: /^(?:surfaces\..+|customerLinks\.purpose\.disclosedFieldIds|billingPlans\.bindings\.drafts\.wordsFieldId|documentGenerations\.target\.lines\.describeFieldId|documentGenerations\.target\.(?:lines|sources)\.words\.(?:toFieldId|ownFieldId|link\.nameFieldId|link\.codeFieldId))$/u,
    // A check reads it: never words.
    formulaRule: /^$/u,
};
// The ID part is optional so that a run of letters with none is read once, not
// again from each of its letters; a match without it names no candidate.
const FIELD_ID = /[a-z][a-z0-9.]*(?::field\.[a-z0-9_]+(?:[.-][a-z0-9_]+)*)?/gu;
/** Every field ID that stands in `payload` where words may not. */
function readElsewhere(payload, allowed, candidates, found) {
    const hit = (text, path) => {
        if (allowed.test(path))
            return;
        // Alone, or inside a longer text (a formula, a key).
        if (text.includes(':field.'))
            for (const [id] of text.matchAll(FIELD_ID))
                if (candidates.has(id))
                    found.add(id);
    };
    const walk = (value, path) => {
        if (typeof value === 'string')
            hit(value, path);
        else if (Array.isArray(value))
            for (const one of value)
                walk(one, path);
        else if (value && typeof value === 'object') {
            const row = value;
            // Text shown on several lines is still text; any other declared meaning
            // (a currency code, a time zone) is not.
            if (path === 'logicalFieldBindings' && row.logicalType === 'longText')
                return;
            for (const [key, one] of Object.entries(row)) {
                if (key.includes(':field.'))
                    hit(key, `${path}.{}`);
                walk(one, path ? `${path}.${key}` : key);
            }
        }
    };
    walk(payload, '');
}
/** The words among `textFieldIds` (the text fields of one line type). */
export function wordFieldIds(release, textFieldIds) {
    const candidates = new Set(textFieldIds);
    const read = new Set();
    for (const [family, allowed] of Object.entries(SHOWN_OR_TYPED))
        readElsewhere(release[family], allowed, candidates, read);
    return new Set([...candidates].filter((id) => !read.has(id)));
}
/** The fields that a button of this release copies a value into, line by line. */
export function copiedLineFieldIds(surface) {
    const { documentGenerations = [] } = surface;
    return new Set(documentGenerations.flatMap(({ target }) => target.kind === 'collect'
        ? target.sources.flatMap((source) => (source.copy ?? []).map((m) => m.to))
        : target.kind === 'bill' && target.lines.kind !== 'time'
            ? (target.lines.copy ?? []).map((m) => m.to)
            : []));
}
/** The longest words one line carries, whatever its field could hold. */
export const LINE_WORDS_MAXIMUM = 400;
/** A long text is cut at a word with "...", never refused. */
export function cutAtWord(text, maximum) {
    const points = [...text];
    // The database and the write path both count characters, not UTF-16 units.
    if (points.length <= maximum)
        return text;
    if (maximum <= 3)
        return points.slice(0, maximum).join('');
    const room = points.slice(0, maximum - 3);
    const next = points[maximum - 3];
    let end = room.length;
    if (!/\s/u.test(next)) {
        while (end > 0 && !/\s/u.test(room[end - 1]))
            end -= 1;
        // One word longer than the room is cut inside it.
        if (end < room.length / 2)
            end = room.length;
    }
    return `${room.slice(0, end).join('').trimEnd()}...`;
}
const oneLine = (text) => (text ?? '').replace(/\s+/gu, ' ').trim();
/**
 * What a drafted line says: the billed line's own words when it has any, else
 * the name of the record it links to with its code. Null when there is
 * nothing to say (the line is billed all the same).
 */
export function lineWords(said, maximum) {
    const own = oneLine(said.own);
    const name = oneLine(said.name);
    const code = oneLine(said.code);
    const text = own || (name && code && name !== code ? `${name} (${code})` : name || code);
    return text ? cutAtWord(text, Math.min(maximum, LINE_WORDS_MAXIMUM)) : null;
}
/** Whether a button writes words of its own choosing (its own reader rung). */
export const declaresLineWords = (generation) => {
    const { target } = generation;
    if (target.kind === 'collect')
        return target.sources.some((source) => source.words !== undefined);
    return (target.kind === 'bill' &&
        target.lines.kind === 'relation' &&
        target.lines.words !== undefined);
};
/** The fields a words choice reads, on the billed row and on the linked one. */
export const wordsReads = (words) => ({
    own: words.ownFieldId,
    link: words.link?.relationId,
    linked: [words.link?.nameFieldId, words.link?.codeFieldId].filter((id) => id !== undefined),
});
/**
 * The one field a new draft of `documentEntityId` is named in: the field that
 * names the type on every page (the first key it is looked up by), when that
 * is a free text a person may type, two may share it and no button fills it. Never another
 * field: the next text may be the customer's own order number.
 */
export function draftNameField(def, documentEntityId) {
    const v6 = def;
    const active = (x) => x.lifecycle !== 'retired';
    const resolve = def.queries.find((q) => active(q) &&
        q.queryType === 'resolve' &&
        q.sourceEntity.targetId === documentEntityId);
    const naming = [...(resolve?.resolveMatchKeys ?? [])].sort((a, b) => a.orderKey - b.orderKey)[0]?.field.targetId;
    const field = def.fields.find((f) => f.fieldId === naming);
    if (!field ||
        !active(field) ||
        field.fieldType.kind !== 'textFieldType' ||
        field.numbering !== undefined ||
        // A code (a currency, a time zone) is stored as text and names nothing.
        (v6.logicalFields ?? []).some((x) => x.fieldId === naming && x.logicalType !== 'longText') ||
        // An approval also reads designs as they were written, with less filled in.
        def.stateMachines.some((m) => m.stateField?.fieldId ===
            naming))
        return { why: 'unnamed' };
    // Two invoices of one customer, amount and day would share it.
    const { businessKey } = field;
    if (businessKey !== undefined && businessKey !== 'none')
        return { why: 'unique', label: field.label };
    const fills = documentGenerationsOf(def).find(({ target }) => target.kind === 'create' &&
        target.entityId === documentEntityId &&
        (target.header.some((m) => m.to === naming) ||
            target.stampFieldIds?.includes(field.fieldId)));
    return fills
        ? { why: 'filled', label: field.label, by: fills.label }
        : { fieldId: field.fieldId, label: field.label };
}
/** What a new draft is called, for the owner who builds the button. */
export function draftNameSentence(name, document) {
    if ('fieldId' in name)
        return `A new draft is named in “${name.label}” by its customer, its amount and the day; a person may type another name.`;
    if (name.why === 'unique')
        return `A new draft gets no name, because no two “${document}” may have the same “${name.label}”.`;
    return name.why === 'filled'
        ? `A new draft gets no name, because the button “${name.by}” already fills “${name.label}”.`
        : `A new draft gets no name, because “${document}” is not called by a text a person types.`;
}
/** The bill buttons as the release stores them: each with its draft's name. */
export function namedDrafts(def, generations) {
    return generations.map((generation) => {
        const { target } = generation;
        if (target.kind !== 'bill' || !declaresLineWords(generation))
            return generation;
        const name = draftNameField(def, target.documentEntityId);
        return 'fieldId' in name
            ? { ...generation, target: { ...target, draftNameFieldId: name.fieldId } }
            : generation;
    });
}
