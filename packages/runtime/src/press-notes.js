import { pinnedRecordReadQuery } from './record-read-state.js';
/** Whether the person may read each record type, in the company asked about. */
export async function readableRecordTypes(view, queries, company, recordTypes) {
    const readable = new Set();
    for (const recordType of new Set(recordTypes)) {
        // Asked without reading: no record and no denial is written. An answer
        // that cannot be had is a no.
        const queryId = recordType.includes(':query.')
            ? recordType
            : pinnedRecordReadQuery(view, recordType)?.queryId;
        const answer = queryId &&
            (await queries
                .previewEligibility(view, queryId, company)
                .catch(() => 'ineligible'));
        if (answer === 'eligible')
            readable.add(recordType);
    }
    return readable;
}
/** The sentences as this person may read them; equal plain ones are said once. */
export function sayFor(sentences, readable) {
    const plain = new Set();
    return sentences.flatMap((sentence) => {
        if (sentence.about.every((type) => readable.has(type)))
            return [sentence];
        if (plain.has(sentence.plain))
            return [];
        plain.add(sentence.plain);
        return [{ text: sentence.plain, plain: sentence.plain, about: [] }];
    });
}
/** The stored form: the sentences, and beside each what it takes to read it. */
export const storedPressNotes = (sentences) => ({
    notes: sentences.map(({ text }) => text),
    noteReads: sentences.map(({ plain, about }) => ({ plain, about })),
});
/** What stands for a stored note that does not say what it is about. */
const UNKNOWN = 'This press left a note about a record you may not be able to read. Ask someone who may read this record to check its draft.';
/**
 * A press's stored result with its notes as this person may read them now. A
 * result without notes is returned as it is; `aboutUnknown` are the record
 * types a note stored before `noteReads` existed may tell about.
 */
export async function readablePressNotes(view, queries, company, result, aboutUnknown = []) {
    if (!result || typeof result !== 'object' || Array.isArray(result))
        return result;
    const { notes, noteReads } = result;
    if (!Array.isArray(notes) || !notes.length)
        return result;
    if (noteReads === undefined && !aboutUnknown.length)
        return result;
    const reads = (Array.isArray(noteReads) ? noteReads : []);
    const sentences = notes
        .filter((note) => typeof note === 'string')
        .map((text, at) => ({
        text,
        plain: reads[at]?.plain ?? UNKNOWN,
        about: reads[at]?.about ?? aboutUnknown,
    }));
    const readable = await readableRecordTypes(view, queries, company, sentences.flatMap(({ about }) => about));
    return { ...result, ...storedPressNotes(sayFor(sentences, readable)) };
}
