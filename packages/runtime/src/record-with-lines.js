export const RECORD_WITH_LINES_LIMITS = Object.freeze({
    /** Every kind together (measured: the record of LINES-AT-ONCE-1). */
    lines: 500,
    /** Of them, lines on which a program of the company runs, each time in a
     * process of its own. */
    programmedLines: 50,
    kinds: 12,
    /** The values of the whole request, as they are sent. */
    bytes: 1024 * 1024,
});
/** It cannot be done, in words: then the record is not made either. */
export class FollowRefused extends Error {
    name = 'FollowRefused';
}
/** "Line 17 of Parts, Quantity: …", for whoever has no page of its own. */
export const placeWords = (place) => [
    ...(place.line === null
        ? []
        : [`Line ${String(place.line)}${place.kind ? ` of ${place.kind}` : ''}`]),
    ...(place.column === null ? [] : [place.column]),
].join(', ');
export const doubtWords = (doubt) => {
    const at = placeWords(doubt);
    return at ? `${at}: ${doubt.reason}` : doubt.reason;
};
export const differenceWords = (one) => one.kept === 'given'
    ? `${placeWords(one)}: ${one.given} as given; your own setup says ${one.ours}.`
    : `${placeWords(one)}: given ${one.given}, but it is worked out as ${one.ours}.`;
/** What is there, in words. */
export const thereWords = ({ type, record, other, }) => [
    `This was made already${other ? ', from other values' : ''}: ${record ? `${type} ${record.label}` : `a ${type} you may not open`}.`,
    ...(other?.differs ?? []).map((one) => `${placeWords(one) || type}: given ${one.given}, there ${one.ours}.`),
    ...(other?.more ? ['More than this differs.'] : []),
    ...(other ? ['Nothing was made or changed now.'] : []),
].join(' ');
/** Each run of line numbers once: "2, 5 to 9". */
const numbersWords = (lines) => {
    const runs = [];
    for (const line of lines) {
        const last = runs.at(-1);
        if (last && line === last[1] + 1)
            last[1] = line;
        else
            runs.push([line, line]);
    }
    return runs
        .map(([from, to]) => from === to ? String(from) : `${String(from)} to ${String(to)}`)
        .join(', ');
};
/** What nobody gave: each column once, with the lines it is filled in on. */
export const filledWords = ({ filled, }) => {
    const columns = new Map();
    for (const at of filled) {
        const key = JSON.stringify([at.kind, at.column]);
        const one = columns.get(key) ?? { at, lines: [] };
        if (at.line !== null)
            one.lines.push(at.line);
        columns.set(key, one);
    }
    return [...columns.values()].map(({ at, lines }) => lines.length
        ? `${at.column ?? ''} (${at.kind ?? ''} ${numbersWords(lines)})`
        : (at.column ?? ''));
};
/**
 * The differences as a card tells them: every number that differs and the first
 * of the others at once, and the rest one press away. Nothing is left out.
 */
export const differencesTold = (differs, first = 20) => {
    let left = first - differs.filter(({ figure }) => figure).length;
    const shown = [];
    const more = [];
    for (const one of differs)
        (one.figure || left-- > 0 ? shown : more).push(differenceWords(one));
    return { shown, more };
};
