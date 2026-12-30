export const RECORD_CODE_REFUSALS = Object.freeze({
    notFound: 'That record is not here, or you cannot open it.',
    notAllowed: 'You do not have the right to change the codes of this record.',
    notMadeHere: 'Codes are not made here for these records.',
    tooShort: 'A code has at least 3 letters or digits.',
    tooLong: 'A code has at most 120 letters or digits.',
    taken: 'This code is already in use here, on another record.',
    numberOf: 'This is already the number of another record here.',
    gone: 'This code is not on this record any more.',
    removed: 'That record was removed, so it takes no code. Restore it first, or choose another one.',
});
/** The sentence of a refusal the database raised itself; null for another. */
export function recordCodeSentence(message) {
    const [family, reason = ''] = message.split('.');
    if (family !== 'recordCode')
        return null;
    if (reason === 'kept')
        return 'What was put on or taken off stays readable as it was. Put the code on again, or take it off.';
    return Object.hasOwn(RECORD_CODE_REFUSALS, reason)
        ? RECORD_CODE_REFUSALS[reason]
        : null;
}
export class RecordCodeRefusal extends Error {
    reason;
    constructor(reason) {
        super(RECORD_CODE_REFUSALS[reason]);
        this.name = 'RecordCodeRefusal';
        this.reason = reason;
    }
}
/** The most codes of one record a page tells of; it says when there are more. */
export const RECORD_CODES_SHOWN = 200;
/** What a scan named, as one text: a record, or one batch or unit of it. */
export const scannedText = ({ recordId, trackingNumber }) => `${recordId}${trackingNumber ? `:${encodeURIComponent(trackingNumber)}` : ''}`;
export function scannedThing(text) {
    const found = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?::(.+))?$/u.exec(text);
    if (!found)
        return null;
    try {
        const number = decodeURIComponent(found[2] ?? '').trim();
        return {
            recordId: found[1],
            ...(number && { trackingNumber: number }),
        };
    }
    catch {
        return null;
    }
}
/** The code a paper prints of a record: the newest one made here, else the
 * newest one it came with; never that of another batch or unit than the one it
 * is of. Null: it has none. */
export function codeToPrint(codes, part = null) {
    const own = codes
        .filter(({ removedAt, trackingNumber }) => removedAt === null && trackingNumber === part)
        .sort((a, b) => a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : 0);
    return (own.find(({ made }) => made) ?? own[0])?.code ?? null;
}
