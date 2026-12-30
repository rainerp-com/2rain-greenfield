import { decimalUnits } from '../../canonical-model/src/line-stock.js';
/** Of these billed lines, those a void left as not to be billed again. */
export async function letGoLines(client, lineIds) {
    if (!lineIds.length)
        return new Map();
    const { rows } = await client.query(`SELECT line_id::text, item_id::text, recorded_on, recorded_by, share_minor::text
       FROM north_star_internal.open_item_lines_let_go($1::uuid[])`, [[...new Set(lineIds)]]);
    return new Map(rows.map((row) => [
        row.line_id,
        {
            itemId: row.item_id,
            on: row.recorded_on,
            by: row.recorded_by,
            shareMinor: row.share_minor === null ? null : BigInt(row.share_minor),
        },
    ]));
}
/** What such a line still counts as billed of its slip: never more than is
 * out, for what came back of it is nobody's to credit. */
export const stillBilled = (quantity, out) => units(quantity) > units(out) ? out : quantity;
/** A stored decimal arrives at its column's scale. */
const units = (value) => decimalUnits(value.includes('.') ? value.replace(/\.?0+$/u, '') : value);
