import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { readRecordLabels, recordLabel, recordLabelFields, typeReadQuery, UNOPENABLE_RECORD, } from './record-labels.js';
import { quotedIdentifier as quoted, recordTable } from './record-table.js';
import { withRecordWrite } from './record-writer-transaction.js';
const sql = ({ line, ...head }) => ({
    table: recordTable({ physicalTableName: head.table }),
    id: quoted(head.id),
    company: quoted(head.company),
    archived: quoted(head.archived),
    countedAt: quoted(head.countedAt),
    recordedAt: quoted(head.recordedAt),
    kind: quoted(head.kind),
    place: quoted(head.place),
    state: quoted(head.state),
    supersedes: quoted(head.supersedes),
    line: {
        table: recordTable({ physicalTableName: line.table }),
        company: quoted(line.company),
        archived: quoted(line.archived),
        count: quoted(line.count),
        item: quoted(line.item),
        number: line.number === null ? 'NULL::text' : `l.${quoted(line.number)}`,
    },
});
const NAMED = 3;
const canonicalNumber = (typed) => typed?.trim() ? canonicalStockTrackingNumber(typed) : '';
const keyOf = ({ itemId, locationId, trackingNumber }) => [
    itemId.toLowerCase(),
    locationId.toLowerCase(),
    canonicalNumber(trackingNumber),
].join('\u001f');
/**
 * Each of these stocks that a posted, standing count counted after `since`,
 * with the last such count. Read as the module role. A count that was taken back
 * does not stand, and taking one back is not counting. Whoever posts holds the
 * stock locks of the items it asks about, and so did whoever posted the other
 * count: of two at once the second one sees the first.
 */
export async function countedAfter(client, counts, scope, company, stocks, since) {
    if (!stocks.length)
        return [];
    const head = sql(counts);
    const { line } = head;
    const { rows } = await client.query(`SELECT l.${line.item}::text AS item, c.${head.place}::text AS location,
            ${line.number} AS number,
            c.${head.id}::text AS "countId", c.${head.countedAt} AS "countedAt"
       FROM ${line.table} l
       JOIN ${head.table} c
         ON c.tenant_id = l.tenant_id AND c.environment_id = l.environment_id
        AND c.${head.company} = l.${line.company}
        AND c.${head.id} = l.${line.count}
      WHERE l.tenant_id = $1 AND l.environment_id = $2
        AND l.${line.company} = $3
        AND l.${line.item} = ANY($4::uuid[])
        AND l.${line.archived} IS NULL
        AND c.${head.place} = ANY($5::uuid[])
        AND c.${head.countedAt} > $6::timestamptz
        AND c.${head.state} = $7 AND c.${head.kind} <> $8
        AND c.${head.archived} IS NULL
        AND NOT EXISTS (
          SELECT FROM ${head.table} back
           WHERE back.tenant_id = $1 AND back.environment_id = $2
             AND back.${head.company} = $3
             AND back.${head.supersedes} = c.${head.id}
             AND back.${head.state} = $7 AND back.${head.kind} = $8
             AND back.${head.archived} IS NULL)
      ORDER BY c.${head.countedAt}, c.${head.id}`, [
        scope.tenantId,
        scope.environmentId,
        company,
        [...new Set(stocks.map(({ itemId }) => itemId))],
        [...new Set(stocks.map(({ locationId }) => locationId))],
        since,
        counts.posted,
        counts.takenBack,
    ]);
    const last = new Map(rows.map((row) => [
        keyOf({
            itemId: row.item,
            locationId: row.location,
            trackingNumber: row.number,
        }),
        { countId: row.countId, countedAt: row.countedAt.toISOString() },
    ]));
    return stocks.flatMap((stock) => {
        const later = last.get(keyOf(stock));
        return later ? [{ ...stock, later }] : [];
    });
}
/**
 * The lines of this count whose stock a later count already settled. A count is
 * measured by its own moment. Taking one back is measured by the moment it was
 * posted: only a count made after that has it in its figures, so a count that
 * was wrongly posted behind a later one can still be taken back.
 */
export async function settledLater(client, counts, scope, count) {
    const stocks = count.lines
        .filter(({ difference }) => !/^-?0(?:\.0+)?$/u.test(difference))
        .map(({ line, itemId, trackingNumber }) => ({
        line,
        itemId,
        trackingNumber: trackingNumber ?? null,
        locationId: count.locationId,
    }));
    if (!stocks.length)
        return [];
    let since = count.countedAt;
    if (count.takesBack !== null) {
        const head = sql(counts);
        since = (await client.query(`SELECT ${head.recordedAt} AS at FROM ${head.table}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${head.company} = $3 AND ${head.id} = $4`, [scope.tenantId, scope.environmentId, count.company, count.takesBack])).rows[0]?.at?.toISOString();
        // Not a posted count: the engine's own check says so.
        if (since === undefined)
            return [];
    }
    return countedAfter(client, counts, scope, count.company, stocks, since);
}
/** The refusal of the engine and of Review. The lines travel in the details as
 * far as the page's own side, which names what this person may read. */
export function countedLaterError(found, takesBack) {
    return new InventoryPostingError('INVENTORY_COUNTED_LATER', takesBack
        ? 'a later posted count already counted what this one left, so it cannot be taken back alone'
        : 'a later posted count of the same stock stands, so this one would book its difference twice', {
        [FOUND]: JSON.stringify(found),
        ...(takesBack && { takesBack: 'yes' }),
    });
}
const FOUND = 'countedLater';
/** Names as this person's own reads show them. */
async function namesFor(reader, view, source, company, stocks) {
    const read = (entityId, ids) => readRecordLabels(reader.queryGateway, view, entityId, ids, company, true);
    const items = await read(source.itemEntityId, stocks.map(({ itemId }) => itemId));
    const places = await read(source.placeEntityId, stocks.map(({ locationId }) => locationId));
    // The count itself is read whole, so its moment is told only to a person who
    // may read that too, not to one who may see names alone.
    const counts = new Map();
    const get = typeReadQuery(view, source.entityId);
    for (const id of get
        ? new Set(stocks.map(({ later }) => later.countId))
        : []) {
        const row = await reader.queryGateway
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: get.queryId,
            arguments: {
                recordId: id,
                ...(get.legalEntityScope && {
                    [get.legalEntityScope.operand.parameterId]: company,
                }),
            },
        })
            .then((answer) => answer.records.find((one) => one.recordId === id))
            // A read that is refused shows nothing.
            .catch(() => undefined);
        const name = recordLabel(row, recordLabelFields(view, source.entityId));
        const counted = source.countedAtFieldId;
        const at = row?.withheldFieldIds?.includes(counted)
            ? undefined
            : row?.values[counted];
        if (row && name !== UNOPENABLE_RECORD)
            counts.set(id, { name, at: typeof at === 'string' ? at : null });
    }
    const { zone } = await withRecordWrite(reader.pool, trustedContextForRequestRuntimeView(view), (client) => companyAccountHorizon(client, company));
    const named = (names, id, unread) => {
        const name = names.get(id);
        return name === undefined || name === UNOPENABLE_RECORD ? unread : name;
    };
    return {
        item: ({ itemId, trackingNumber }) => named(items, itemId, 'a product you cannot open') +
            (trackingNumber ? ` number ${trackingNumber}` : ''),
        place: ({ locationId }) => named(places, locationId, 'a place you cannot open'),
        /** Neither number nor moment to a person who may not read the count. */
        count: ({ countId }) => {
            const count = counts.get(countId);
            return (count && {
                name: count.name,
                moment: count.at === null ? null : companyMomentWords(count.at, zone),
            });
        },
    };
}
const more = (left, one, many) => left > 0 ? ` and ${String(left)} more ${left === 1 ? one : many}` : '';
/** The refusal in words, for the person who pressed; any other error is null. */
export async function countedLaterRefusal(error, reader, view, source, company) {
    if (!(error instanceof InventoryPostingError) ||
        error.code !== 'INVENTORY_COUNTED_LATER' ||
        !error.details[FOUND])
        return null;
    const found = JSON.parse(error.details[FOUND]);
    const shown = found.slice(0, NAMED);
    const names = await namesFor(reader, view, source, company, shown);
    const lines = shown
        .map((line) => {
        const count = names.count(line.later);
        return `line ${line.line}, ${names.item(line)}, by ${count ? `count ${count.name}${count.moment ? ` of ${count.moment}` : ''}` : 'a later count you cannot open'}`;
    })
        .join('; ') + more(found.length - shown.length, 'line', 'lines');
    const sentence = error.details.takesBack
        ? `This count cannot be taken back alone. What it left was counted again since: ${lines}. Taking it back would change stock that was counted. Nothing was posted and stock did not change. Take the later count back first. Or put this one away with Cancel count and, if something is still wrong, count again or write an adjustment.`
        : `This was counted again later, and that count is posted: ${lines}. Posting this one too would book the same difference twice. Nothing was posted and stock did not change. Put this count away with Cancel count. If something is still wrong, count again or write an adjustment.`;
    return new InventoryPostingError(error.code, sentence, { sentence });
}
/**
 * Before the yes to a document that moves stock at a moment of its own: which of
 * its stock a posted count counted after that moment. It is no refusal, goods
 * are often written down late; '' when there is nothing to say.
 */
export async function countedLaterWords(reader, view, source, company, effectiveAt, stocks) {
    const context = trustedContextForRequestRuntimeView(view);
    const found = await withRecordWrite(reader.pool, context, (client) => withModuleRuntimeRole(client, () => countedAfter(client, source, context, company, stocks, effectiveAt)));
    const each = [...new Map(found.map((one) => [keyOf(one), one])).values()];
    if (!each.length)
        return '';
    const shown = each.slice(0, NAMED);
    const names = await namesFor(reader, view, source, company, shown);
    const said = shown.map((stock) => {
        const count = names.count(stock.later);
        return `${names.item(stock)} at ${names.place(stock)}${count ? `${count.moment ? ` on ${count.moment}` : ''} (count ${count.name})` : ''}`;
    });
    return ` Counted later than the moment of this document: ${said.join('; ')}${more(each.length - shown.length, 'product', 'products')}; the stock there will differ from what was counted.`;
}
