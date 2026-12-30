import { frozenLineStockBindings, LineStockStorage, } from './line-stock-guard.js';
/** The lines of this table whose item may be chosen later, if it may. */
export const itemLaterOf = (catalog, lineEntityId) => frozenLineStockBindings(catalog).find(({ binding: { host } }) => host.lineEntity === lineEntityId && host.itemLater !== undefined)?.binding.host;
/** The live lines of one record that name no item yet, in their order. Read
 * with the module's own rights: the caller asks who may be told. */
export async function linesWithoutItem(client, target, catalog, lineEntityId, company, hostId) {
    const host = itemLaterOf(catalog, lineEntityId);
    if (!host)
        return [];
    const storage = new LineStockStorage(target);
    const line = storage.entity(host.lineEntity);
    const number = storage.column(line, `${host.lineEntity.replace(':entity.', ':field.')}_line_number`);
    const { rows } = await client.query(`SELECT ${storage.id(line)}::text AS id, ${number}::text AS number,
            ${storage.column(line, host.itemLater.words)}::text AS words
       FROM ${storage.table(line)}
      WHERE ${storage.relation(line, host.lines)} = $1::uuid
        AND ${storage.company(line)} = $2::uuid
        AND ${storage.archived(line)} IS NULL
        AND ${storage.relation(line, host.item)} IS NULL
      ORDER BY ${number}, 1`, [hostId, company]);
    return rows;
}
/** `Line 2 'seal, about 40 mm'` */
export const lineWithoutItemName = ({ number, words, }) => `Line ${number}${words?.trim() ? ` '${words.trim()}'` : ''}`;
export const chooseItemFirst = (line) => `${lineWithoutItemName(line)}: choose its item first.`;
