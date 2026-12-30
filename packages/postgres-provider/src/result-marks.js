import { POSTING_RULE_ROLES } from '../../canonical-model/src/posting-rule.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';
/** SHOP-RESULT-1B: the kinds the company gave a name, and the list of each. */
export function namedResultKinds(view) {
    const { ledgerDimensions } = view.projections.query.payload;
    return (ledgerDimensions?.kinds ?? []).flatMap(({ dimensionId, entityId, label }) => label === undefined ? [] : [{ id: dimensionId, label, entityId }]);
}
/** Each declared kind by its ID, as the company calls it. */
export function resultKinds(view) {
    const { ledgerDimensions } = view.projections.query.payload;
    return new Map((ledgerDimensions?.kinds ?? []).map(({ dimensionId, label }) => [
        dimensionId,
        label ?? dimensionId,
    ]));
}
/**
 * The name of each mark, read as this person; an archived one keeps its name.
 * Who may not read it learns that there is one, and nothing else.
 */
export async function resultMarkNames(gateway, view, company, marked) {
    const kinds = resultKinds(view);
    const names = new Map();
    const lists = Map.groupBy(marked.flatMap(({ dimensions }) => dimensions ?? []), (mark) => mark.entityId);
    for (const [entityId, marks] of lists)
        for (const [id, name] of await readRecordLabels(gateway, view, entityId, marks.map((mark) => mark.recordId), company, true))
            names.set(`${entityId} ${id}`, name);
    return ({ dimensionId, entityId, recordId }) => {
        const name = names.get(`${entityId} ${recordId}`);
        if (name !== undefined && name !== UNOPENABLE_RECORD)
            return name;
        const kind = kinds.get(dimensionId) ?? dimensionId;
        return `${/^[aeiou]/iu.test(kind) ? 'an' : 'a'} ${kind.charAt(0).toLowerCase()}${kind.slice(1)} you may not see`;
    };
}
/** One column for each kind this paper can give, beside the entry's own. */
export async function resultMarkColumns(gateway, view, company, given, legs) {
    const kinds = resultKinds(view);
    const nameOf = await resultMarkNames(gateway, view, company, legs);
    return {
        columns: given.map((id) => kinds.get(id) ?? id),
        cells: legs.map(({ roleId, dimensions }) => given.map((id) => {
            const mark = dimensions?.find((one) => one.dimensionId === id);
            if (mark)
                return nameOf(mark);
            const at = POSTING_RULE_ROLES[roleId]?.roleClass;
            return at === 'income' || at === 'expense' ? 'Not marked' : '';
        })),
    };
}
/** The kinds that goods give, by their ID. */
export function goodsKinds(view) {
    const { ledgerDimensions } = view.projections.query.payload;
    return (ledgerDimensions?.kinds ?? [])
        .filter(({ goods }) => goods !== undefined)
        .map(({ dimensionId }) => dimensionId);
}
/**
 * SHOP-RESULT-2: one column for each kind that goods give, with a cell for each
 * of these goods. The database answers as it will mark them (0330), by the name
 * this person may read. Nothing is asked, and nothing is added, where the
 * company names no such kind.
 */
export async function goodsMarkColumns(pool, context, view, company, goods) {
    const given = goodsKinds(view);
    if (given.length === 0)
        return { columns: [], cells: goods.map(() => []) };
    const names = resultKinds(view);
    const { rows } = await withRecordWrite(pool, context, (client) => client.query('SELECT platform.stock_marks_shown($1,$2,$3,$4) AS marks', [
        view.release.releaseId.toLowerCase(),
        view.pointer.fence,
        company,
        JSON.stringify(goods.map((one) => ({
            movement: one.movement,
            line_entity: one.lineEntity,
            line: one.line,
            entity: one.entity,
            record: one.record ?? null,
            cost_entity: one.costEntity ?? null,
            cost: one.cost ?? null,
            location: one.location,
        }))),
    ]));
    const marks = rows[0]?.marks ?? {};
    return {
        columns: given.map((id) => names.get(id) ?? id),
        cells: goods.map(({ movement }) => given.map((id) => marks[movement]?.[id] ?? 'Not marked')),
    };
}
