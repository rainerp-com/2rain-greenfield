import { active, rows } from './record-fact.js';
export function lineCountField(operations, boxes) {
    const own = new Set(boxes.map(({ fieldId }) => fieldId));
    const said = new Set(rows({ operations }, 'operations')
        .filter(active)
        .flatMap(({ documentPosting, lineStock }) => [
        documentPosting?.roles
            ?.quantity,
        lineStock?.host?.quantity,
    ])
        .concat(boxes.filter(({ priced }) => priced).map((one) => one.fieldId))
        .filter((id) => typeof id === 'string' && own.has(id)));
    const found = said.size
        ? [...said]
        : boxes.filter(({ number }) => number).map(({ fieldId }) => fieldId);
    return found.length === 1 ? found[0] : null;
}
/** One more than an exact number, in its own spelling; 1 for an empty box and
 * null for anything that is no number above or at nothing. */
export function oneMore(value) {
    if (value === null || value === undefined)
        return '1';
    if (typeof value !== 'number' && typeof value !== 'string')
        return null;
    const text = String(value).trim();
    if (!text)
        return '1';
    const found = /^(\d{1,30})(\.\d{1,18})?$/u.exec(text);
    return found ? `${String(BigInt(found[1]) + 1n)}${found[2] ?? ''}` : null;
}
