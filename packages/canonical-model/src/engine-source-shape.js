import { ASKED_RECORD } from './engine-sources.js';
import { recordGetOf } from './record-fact.js';
export const toldColumns = (namespace, 
/** `money`: an amount in the currency that stands in the column `currency`;
 * a day and a moment as such; the rest is said in words. */
columns) => columns.map(([local, label, kind]) => ({
    columnId: `${namespace}:column.${local}`,
    label,
    ...(kind && {
        value: kind === 'money'
            ? { kind, currency: { columnId: `${namespace}:column.currency` } }
            : { kind },
    }),
}));
/** The column of a currency an amount goes with, for an answer about one. */
export const currencyOf = ({ value }) => value?.kind === 'money' && typeof value.currency === 'object'
    ? { currency: value.currency.columnId }
    : {};
export function sourceOfOneRecord(revision, source) {
    const typeIds = [...new Set(source.typeIds)].sort();
    const queryIds = [...new Set([...typeIds, ...(source.restsOn ?? [])])]
        .flatMap((typeId) => {
        const get = recordGetOf(revision, typeId);
        return get ? [String(get.queryId)] : [];
    })
        .sort();
    if (!typeIds.length || !queryIds.length)
        return [];
    const of = `${source.sourceId.split(':')[0]}${ASKED_RECORD}`;
    return [
        {
            sourceId: source.sourceId,
            label: source.label,
            row: source.row,
            columns: [
                {
                    columnId: of,
                    label: 'Record',
                    value: { kind: 'record', typeIds },
                },
                ...source.columns.map(({ columnId, label, value }) => ({
                    columnId,
                    label,
                    value: value ?? { kind: 'text' },
                    empty: true,
                })),
            ],
            narrowedBy: [of],
            companies: 'one',
            judged: true,
            ofOneRecord: true,
            parts: [
                {
                    partId: source.sourceId.replace(':source.', ':part.'),
                    label: source.label,
                    rests: { queryIds, fieldIds: [] },
                },
            ],
            speaksOf: 'now',
            order: [],
            ...(source.ways && { ways: source.ways }),
            ...(source.stays && { stays: source.stays }),
            limits: { rows: source.rows ?? 1_000 },
        },
    ];
}
