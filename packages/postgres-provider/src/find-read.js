/**
 * The reading half of `find-source.ts`. It searches nothing itself: each type's
 * own list is asked, through the gateway and as this person, so a type, a
 * record, a field or a company that is kept from them is not searched, not
 * counted and not told apart from one that is not there. Only where no list
 * finds the words is each asked once more, for words with one slip.
 */
import { FIND, FIND_LIMIT, FIND_OF_TYPE, FIND_PROVIDER, FITS, } from '../../canonical-model/src/find-source.js';
import { pinnedRecordCodes } from '../../canonical-model/src/record-codes.js';
import { normalizeSearchText, parseSearchText, } from '../../canonical-model/src/search-key.js';
import { requireSharedListResult, SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { NAME_KEPT } from './engine-read-common.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { recordCodesOn } from './record-codes.js';
import { searchKeyServesText } from './search-key-predicate.js';
/** What stays of a read's time for its page, after the search: what was found is
 * shown also when a type takes all the search may take. */
const SHOWN_MS = 1_000;
/** Lists asked at a time, for one search. */
const AT_ONCE = 4;
/** The longest text a list searches. */
const LONGEST = 240;
/** The list each type is searched by, for the types this person may open. */
async function listsToAsk({ view, partIds, company, queryGateway, }) {
    const known = new Map();
    const may = (queryId, fieldId, read) => {
        const question = `${read} ${queryId} ${fieldId}`;
        const asked = known.get(question) ??
            queryGateway
                .previewEligibility(view, queryId, registeredQueryFromPinnedView(view, queryId)?.legalEntityScope
                ? company
                : null, read, [fieldId])
                .then((answer) => answer === 'eligible');
        known.set(question, asked);
        return asked;
    };
    const source = (view.engines?.sources ?? []).find(({ provider }) => provider === FIND_PROVIDER);
    const types = (source?.detail?.types ?? {});
    const pages = view.projections.surface.payload.surfaces;
    const lists = (source?.parts ?? []).flatMap(({ partId, rests }) => {
        const type = types[partId];
        const query = registeredQueryFromPinnedView(view, rests.queryIds[0]);
        return partIds.includes(partId) &&
            type &&
            query?.sourceEntityId === type.entityId
            ? [
                {
                    partId,
                    entityId: type.entityId,
                    queryId: query.queryId,
                    scope: query.legalEntityScope
                        ? {
                            parameterId: query.legalEntityScope.operand.parameterId,
                            one: query.legalEntityScope.cardinality === 'exactlyOne',
                        }
                        : null,
                    most: Math.min(FIND_OF_TYPE, query.maximumResultCount),
                    type,
                    /** How its own page is arranged, where it is. */
                    list: pages.find((page) => page.dataSourceQueryId === query.queryId &&
                        page.surfaceRole === 'list' &&
                        page.lifecycle !== 'retired' &&
                        page.list &&
                        !page.list.source)?.list,
                },
            ]
            : [];
    });
    return Promise.all(lists.map(async ({ list, ...one }) => {
        const allowed = async (links, read) => {
            const answers = await Promise.all(links.map(({ queryId, fieldId }) => may(queryId, fieldId, read)));
            return links.filter((_, index) => answers[index]);
        };
        const withheld = await queryGateway.previewWithheldFields(view, one.queryId, one.scope ? [company] : []);
        return {
            ...one,
            unnamed: withheld.has(one.type.title),
            links: await allowed((list?.columns ?? []).flatMap(({ relation, reference, field }) => relation && reference
                ? [
                    {
                        fieldId: reference.labelField.targetId,
                        queryId: reference.query.targetId,
                        relationId: field,
                    },
                ]
                : []), 'label'),
            others: await allowed((list?.searchChildren ?? []).map((child) => ({
                fieldId: child.field,
                queryId: child.query.targetId,
                relationId: child.relation,
            })), 'query'),
        };
    }));
}
const SAID = [FITS.exact, FITS.field, FITS.begins, FITS.holds];
/** What of a record the words are in, the best first. */
function fitOf({ type }, record, text) {
    const { compact, tokens } = parseSearchText(text);
    let best = { fit: 4, where: null };
    const said = [
        ...Object.entries({ ...record.values, ...record.displayValues }).map(([id, value]) => [id, value, true]),
        // The name of a record it links to is not its own, however well it fits.
        ...Object.entries(record.relationLabels ?? {}).map(([id, { label }]) => [id, label, false]),
    ];
    for (const [id, value, itself] of said) {
        const label = type.labels[id];
        if (typeof value !== 'string' || label === undefined)
            continue;
        // A line that says it is not the thing that is called so.
        const own = itself && !type.ofAnother;
        const here = normalizeSearchText(value);
        const fit = own && here === compact
            ? type.keys.includes(id)
                ? 1
                : 2
            : own && here.startsWith(compact)
                ? 3
                : here.includes(compact) ||
                    (tokens.length > 1 && tokens.every((one) => here.includes(one)))
                    ? 4
                    : 0;
        if (fit && (fit < best.fit || best.where === null))
            best = { fit, where: `${label}: ${value.slice(0, 200)}` };
    }
    return best;
}
async function ask({ view, company, queryGateway }, asked, search, matchMode) {
    try {
        return requireSharedListResult(await queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: asked.queryId,
            arguments: {
                includeArchived: false,
                ...(asked.scope && {
                    [asked.scope.parameterId]: asked.scope.one ? company : [company],
                }),
                list: {
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    cursor: null,
                    pageSize: asked.most,
                    search,
                    matchMode,
                    // An exact name stands before the longer ones that begin with it.
                    sort: asked.unnamed
                        ? []
                        : [{ fieldId: asked.type.title, direction: 'ascending' }],
                    relationLabels: asked.links,
                    ...(asked.others.length && { searchChildren: asked.others }),
                },
            },
        }));
    }
    catch (error) {
        // The right ended since it was asked: the same as never having had it.
        if (error instanceof SemanticQueryPolicyDeniedError)
            return null;
        throw error;
    }
}
/** What is asked besides, where one look does not hold all. */
const BETTER = {
    substring: ['exactly', 'begins'],
    begins: ['exactly'],
    nearly: [],
};
async function find(at, lists, text, matchMode) {
    const rows = [];
    const cut = new Set();
    const unread = [];
    const one = async (asked) => {
        const found = await ask(at, asked, text, matchMode);
        if (!found)
            return;
        const records = new Map(found.records.map((record) => [record.recordId, record]));
        if (found.listCoverage.hasMore) {
            cut.add(asked.entityId);
            // Too many for one look: what is exactly the words, and what begins with
            // them, are asked for by themselves, so that the best are always among
            // those that are told.
            try {
                for (const better of BETTER[matchMode])
                    for (const record of (await ask(at, asked, text, better))?.records ??
                        [])
                        records.set(record.recordId, record);
            }
            catch {
                // What the first look found is told all the same.
                unread.push(asked.partId);
            }
        }
        const { title } = asked.type;
        for (const record of records.values()) {
            const { fit, where } = fitOf(asked, record, text);
            const name = record.displayValues?.[title] ?? record.values[title];
            rows.push({
                rowId: `${asked.entityId} ${record.recordId}`,
                values: {
                    [FIND.record]: `${asked.entityId} ${record.recordId}`,
                    [FIND.title]: asked.unnamed
                        ? NAME_KEPT
                        : typeof name === 'string' && name
                            ? name
                            : null,
                    [FIND.type]: asked.entityId,
                    [FIND.where]: where,
                    [FIND.fit]: matchMode === 'nearly' ? FITS.nearly : SAID[fit - 1],
                },
            });
        }
    };
    // A type that is slow, or that cannot be read, takes nothing from the others:
    // what they find is told, and that this one is missing is said.
    const waiting = [...lists];
    const left = () => Math.max(1, at.remaining() - SHOWN_MS);
    const next = async () => {
        for (let asked = waiting.shift(); asked; asked = waiting.shift())
            if (left() <= 1)
                unread.push(asked.partId);
            else
                try {
                    await one(asked);
                }
                catch {
                    unread.push(asked.partId);
                }
    };
    await requestDeadline.run(left, () => Promise.all(Array.from({ length: AT_ONCE }, next)));
    if (rows.length > FIND_LIMIT) {
        rows.sort((a, b) => (a.values[FIND.fit] < b.values[FIND.fit] ? -1 : 1));
        rows.length = FIND_LIMIT;
        cut.add('all');
    }
    return {
        kind: 'rows',
        rows,
        ...(cut.size && { more: true }),
        ...(unread.length && { unread }),
        ...(!cut.size &&
            !unread.length &&
            rows.length === 1 &&
            rows[0].values[FIND.fit] === FITS.exact && { sure: true }),
    };
}
/**
 * SCAN-1: the records whose code this text is, by the one lookup every scan has
 * (`recordsNamed`), which reads each as this person. The code is the record's
 * own, so it stands first, as exactly it. Their own numbers the lists find.
 */
async function coded({ view, company, queryGateway, pool }, lists, text) {
    const types = new Set(pinnedRecordCodes(view.projections.surface.payload).map(({ entityId }) => entityId));
    const those = lists.filter(({ entityId }) => types.has(entityId));
    const codes = recordCodesOn(pool);
    if (!codes || !those.length)
        return { rows: [], unread: [] };
    try {
        const { records } = await recordsNamed({ view, company, queries: queryGateway, codes, only: 'codes' }, text);
        return {
            rows: records.flatMap((one) => {
                const asked = those.find(({ entityId }) => entityId === one.entityId);
                const record = `${one.entityId} ${one.recordId}`;
                return asked && !one.archived
                    ? [
                        {
                            rowId: record,
                            values: {
                                [FIND.record]: record,
                                [FIND.title]: asked.unnamed ? NAME_KEPT : one.label,
                                [FIND.type]: one.entityId,
                                [FIND.where]: one.trackingNumber
                                    ? `Code of ${one.trackingNumber}: ${text}`
                                    : `Code: ${text}`,
                                [FIND.fit]: FITS.exact,
                            },
                        },
                    ]
                    : [];
            }),
            unread: [],
        };
    }
    catch {
        // What the lists find is told all the same, and that this is missing.
        return { rows: [], unread: those.map(({ partId }) => partId) };
    }
}
/** Both answers as one: a record that both have stands once, with its code. */
function together(codes, found) {
    if (found.kind !== 'rows' || !(codes.rows.length + codes.unread.length))
        return found;
    const { sure: _sure, ...rest } = found;
    void _sure;
    const own = new Set(codes.rows.map(({ rowId }) => rowId));
    const rows = [
        // One record, also where two of its units have codes that read alike.
        ...codes.rows.filter(({ rowId }, at) => codes.rows.findIndex((one) => one.rowId === rowId) === at),
        ...found.rows.filter(({ rowId }) => !own.has(rowId)),
    ].slice(0, FIND_LIMIT);
    const unread = [...new Set([...codes.unread, ...(found.unread ?? [])])];
    return {
        ...rest,
        rows,
        ...(unread.length && { unread }),
        ...(!found.more &&
            !unread.length &&
            rows.length === 1 &&
            rows[0].values[FIND.fit] === FITS.exact && { sure: true }),
    };
}
registerEngineSourceReader({
    provider: FIND_PROVIDER,
    prepare: async (at) => {
        const text = (at.text ?? '').trim().slice(0, LONGEST);
        if (parseSearchText(text).compact === '')
            return { kind: 'rows', rows: [] };
        const lists = await listsToAsk(at);
        const codes = await coded(at, lists, text);
        // One or two letters are in nearly every text: only what begins with them.
        const short = !searchKeyServesText(text);
        const found = await find(at, lists, text, short ? 'begins' : 'substring');
        // Not where a type could not be read: the right word may stand there.
        return together(codes, !short &&
            !codes.rows.length &&
            found.kind === 'rows' &&
            found.rows.length === 0 &&
            !found.unread
            ? await find(at, lists, text, 'nearly')
            : found);
    },
});
