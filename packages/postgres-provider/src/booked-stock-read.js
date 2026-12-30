/**
 * BOOKED-STOCK-1: how much of the stock a booking holds at each place and how
 * much is left, for one item or for every item of a company. A record type that
 * is also stock (`documentStock/v6`, effect `transfer`) names its item; every
 * fact is read through the signed-in person's own queries, so their grants and
 * company decide. A person who may not read the units is told that and gets no
 * figure; a read that fails for another reason says so in its own words; nothing
 * here is guessed or shown as 0. What bookings hold comes as totals from the
 * database, in one read however many units there are.
 *
 * It decides nothing: the database refuses the movement itself
 * (`booking_stock_keep`, migration 0259).
 */
import { BOOKING_AVAILABILITY_BINDING } from '@north-star/canonical-model';
import { z } from 'zod';
import { freeToTake, } from '../../canonical-model/src/booked-stock.js';
import { requireSharedListResult, SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { isStockAvailabilityBinding } from './fulfillment-read-model.js';
/** Places one page reads; the page says how many it leaves out. */
const MOST_PLACES = 50;
/** Units one page names; the others are counted beside them. */
const MOST_NAMES = 100;
/** Shown in a sentence with a fixed limit, whatever the record is called. */
const LONGEST_NAME = 60;
const DAY = 86_400_000;
const UNAVAILABLE = 'BOOKED_STOCK_UNAVAILABLE';
const unavailable = () => {
    throw new Error(UNAVAILABLE);
};
/** Refused by policy, or by the booking engine's own two permission checks. */
const isDenied = (error) => error instanceof SemanticQueryPolicyDeniedError ||
    (error instanceof Error && error.message === 'booking.endpointUnavailable');
/**
 * The booking engine answered that it cannot say this here, such as for a type
 * with a rule on which work may use a unit (`booking.eligibilityWorkRequired`),
 * or the type has no such read. A lost connection or a mistake in the program
 * is neither, and stays an error.
 */
const isUnanswered = (error) => error instanceof Error &&
    !isDenied(error) &&
    (error.message === UNAVAILABLE ||
        (error.code === 'P0001' &&
            error.message.startsWith('booking.')));
const queryOf = (entityId, verb) => `${entityId.replace(':entity.', ':query.')}_${verb}`;
const HeldNumber = z.object({
    /** In its canonical form, as movements store it. */
    number: z.string().min(1),
    recordId: z.uuid(),
    out: z.boolean(),
    /** Since when, in the wall time of the calendar it was booked in. */
    from: z.string().optional(),
    /** The booked-for record, only for a person who may read its type. */
    work: z.object({ entityId: z.string(), recordId: z.uuid() }).optional(),
});
/** `booking_stock_shown` (0242, 0254, 0259): totals of one type in one company. */
const Held = z.object({
    stock: z.object({
        places: z.array(z.object({
            itemId: z.uuid(),
            locationId: z.uuid(),
            count: z.int().positive(),
            units: z.array(z.object({ recordId: z.uuid(), out: z.boolean() })),
            numbers: z.array(HeldNumber).optional(),
        })),
        uncounted: z.array(z.object({
            itemId: z.uuid().nullable(),
            count: z.int().positive(),
            units: z.array(z.uuid()),
        })),
        /** KIND-COUNT-1: where some of a kind are asked for by kind. */
        askedByKind: z
            .array(z.object({ itemId: z.uuid(), locationId: z.uuid() }))
            .optional(),
    }),
});
/** Every record type whose units are stock, with its link to the item. */
function unitTypes(view) {
    const types = new Map();
    for (const operation of parsePinnedOperationCatalog(view.projections.operation.payload)) {
        const block = 'documentPosting' in operation ? operation.documentPosting : undefined;
        if (operation.lifecycle === 'active' &&
            block &&
            'effect' in block &&
            block.effect === 'transfer')
            types.set(block.header.entity, block.roles.item);
    }
    return types;
}
/** The type's own read of what is free (`availabilityIds`, by its binding). */
function availabilityOf(view, entityId) {
    const { queries } = view.projections.query.payload;
    const found = queries.find((query) => query.lifecycle === 'active' &&
        query.sourceEntityId === entityId &&
        query.readModel?.binding === BOOKING_AVAILABILITY_BINDING);
    const metric = found?.readModel?.resultFields.availability;
    return found && metric ? { queryId: found.queryId, metric } : unavailable();
}
/** The posted balances, and the same with what live reservations hold there,
 * by the release's one stock read model; without reservations, none. */
function balancesOf(view, ns) {
    const { queries } = view.projections.query.payload;
    const model = queries.find((query) => query.lifecycle === 'active' &&
        isStockAvailabilityBinding(query.readModel?.binding));
    const fieldId = model?.readModel?.resultFields.reserved;
    return {
        queryId: `${ns}:query.posted_stock_balance_list`,
        reserved: model && fieldId ? { queryId: model.queryId, fieldId } : null,
    };
}
/** One record, or the first page of a list, of one company, as this person. */
function readsOf(queries, view, company) {
    const scoped = (queryId) => {
        const scope = registeredSemanticQueryFromPinnedView(view, queryId)?.legalEntityScope;
        if (!scope)
            return {};
        return {
            [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
        };
    };
    const one = async (queryId, recordId, more = {}) => {
        const read = await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: { ...scoped(queryId), recordId, ...more },
        });
        return read.outcome === 'exact' && read.records.length === 1
            ? read.records[0]
            : unavailable();
    };
    /** The first page of a list; `whole` refuses one that has a second. */
    const list = async (queryId, whole, fields) => {
        const read = requireSharedListResult(await queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
                ...scoped(queryId),
                includeArchived: false,
                list: {
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 100,
                    search: '',
                    sort: [],
                    relationLabels: [],
                    ...(fields && { fieldFilters: fields }),
                },
            },
        }));
        const { fieldFilters, hasMore } = read.listCoverage;
        // A narrowing the read did not apply would count another item's stock.
        if ((whole && hasMore) ||
            fields?.some((asked) => !fieldFilters?.some((applied) => applied.fieldId === asked.fieldId &&
                applied.value === asked.value)))
            return unavailable();
        return read.records;
    };
    return { one, list };
}
/** What bookings hold of one type in one company, or null when it has no unit. */
async function heldOf({ one, list }, view, entityId, now) {
    // Any one unit of the company: the answer's totals cover them all.
    const [unit] = await list(queryOf(entityId, 'list'), false);
    if (!unit)
        return null;
    const { queryId, metric } = availabilityOf(view, entityId);
    const answer = await one(queryId, unit.recordId, {
        availability: {
            from: new Date(now).toISOString(),
            until: new Date(now + DAY).toISOString(),
        },
    });
    return Held.parse(answer.values[metric]).stock;
}
/**
 * The booked numbers of a company, and the words for the booking that keeps
 * one, all through this person's own reads. None when they may not read
 * bookings: the database then refuses the movement itself. A type whose
 * bookings cannot be read here is named, and never stops the page that asks.
 */
export function bookedNumbersRead(queries, clock = Date.now) {
    const read = {
        /** Every type whose units are stock, with its link to the item. */
        types: unitTypes,
        /** Of the named types, or of all; one read for each type. */
        async of(view, company, types = unitTypes(view).keys()) {
            const reads = readsOf(queries, view, company);
            const places = new Map();
            const unknown = new Set();
            for (const entityId of types)
                try {
                    const stock = await heldOf(reads, view, entityId, clock());
                    for (const { itemId, locationId, numbers } of stock?.places ?? []) {
                        const key = `${itemId}/${locationId}`;
                        places.set(key, [...(places.get(key) ?? []), ...(numbers ?? [])]);
                    }
                }
                catch (error) {
                    if (isUnanswered(error))
                        unknown.add(entityId);
                    else if (!isDenied(error))
                        throw error;
                }
            return {
                at: (itemId, locationId) => places.get(`${itemId}/${locationId}`.toLowerCase()) ?? [],
                unknown,
            };
        },
        async at(view, company, itemId, locationId) {
            return (await read.of(view, company)).at(itemId, locationId);
        },
        /** "is booked for Visit 12 from 2026-12-23 09:00". */
        async words(view, company, { out, from, work }) {
            const record = work &&
                (await readsOf(queries, view, company)
                    .one(queryOf(work.entityId, 'get'), work.recordId)
                    .catch(() => null));
            const field = work?.entityId.replace(':entity.', ':field.');
            const name = String(record?.values[`${field}_name`] ??
                record?.values[`${field}_number`] ??
                '').trim();
            return `is ${out ? 'out on a booking' : 'booked'} for ${name.slice(0, LONGEST_NAME) || 'a record you may not see'}${from ? ` from ${from}` : ''}`;
        },
    };
    return read;
}
export function bookedStockRead(queries, clock = Date.now) {
    /**
     * PART-FOR-JOB-1: only how many units bookings hold at each place, by the
     * same read. Null when no record type is also stock; `withheld` when this
     * person may not read the units, or they could not be read.
     */
    const places = async (view, company) => {
        const types = unitTypes(view);
        if (!types.size)
            return null;
        try {
            const held = await placesOf(view, readsOf(queries, view, company), null, types);
            return [
                ...[...held.places].map(([key, place]) => ({
                    ...place,
                    askedByKind: held.asked.has(key),
                })),
                // Nothing is booked there by its name.
                ...[...held.asked]
                    .filter(([key]) => !held.places.has(key))
                    .map(([, at]) => ({ ...at, count: 0, units: [], askedByKind: true })),
            ];
        }
        catch {
            return 'withheld';
        }
    };
    /** Null when no record type of this application is also stock. */
    const stock = async (view, company, itemId) => {
        const types = unitTypes(view);
        if (!types.size)
            return null;
        try {
            return await stockOf(view, company, itemId, types);
        }
        catch (error) {
            return { status: isDenied(error) ? 'withheld' : 'failed' };
        }
    };
    return Object.assign(stock, { places });
    /** What bookings hold, by item and place, over every type of unit. */
    async function placesOf(view, reads, itemId, types) {
        const places = new Map();
        const uncounted = { count: 0, units: [] };
        const asked = new Map();
        for (const entityId of types.keys()) {
            const stock = await heldOf(reads, view, entityId, clock());
            if (!stock)
                continue;
            for (const held of stock.places) {
                if (itemId !== null && held.itemId !== itemId)
                    continue;
                const key = `${held.itemId}/${held.locationId}`;
                const place = places.get(key) ?? { ...held, count: 0, units: [] };
                place.count += held.count;
                place.units.push(...held.units.map((u) => ({ entityId, ...u })));
                places.set(key, place);
            }
            for (const at of stock.askedByKind ?? [])
                asked.set(`${at.itemId}/${at.locationId}`, at);
            for (const loose of stock.uncounted) {
                if (itemId !== null && loose.itemId !== itemId)
                    continue;
                uncounted.count += loose.count;
                uncounted.units.push(...loose.units.map((recordId) => ({
                    entityId,
                    recordId,
                    out: false,
                })));
            }
        }
        return { places, uncounted, asked };
    }
    async function stockOf(view, company, itemId, types) {
        const reads = readsOf(queries, view, company);
        const { one, list } = reads;
        const { places, uncounted } = await placesOf(view, reads, itemId, types);
        let names = MOST_NAMES;
        /** Null: over the limit, or a unit this person may not read. */
        const nameOf = async ({ entityId, recordId }) => {
            if (names-- <= 0)
                return null;
            const read = await one(queryOf(entityId, 'get'), recordId).catch(() => null);
            const name = read?.values[`${entityId.replace(':entity.', ':field.')}_name`];
            return read ? String(name ?? '') || 'Unit' : null;
        };
        const [ns] = [...types.keys()][0].split(':');
        const field = (name) => `${ns}:field.${name}`;
        const balances = balancesOf(view, ns);
        const rows = [];
        for (const place of [...places.values()].slice(0, MOST_PLACES)) {
            const filters = [
                { fieldId: field('posted_stock_balance_item_id'), value: place.itemId },
                {
                    fieldId: field('posted_stock_balance_location_id'),
                    value: place.locationId,
                },
            ];
            const sum = (found, fieldId) => found.reduce((total, row) => total + fulfillmentQuantity(String(row.values[fieldId])), 0n);
            // Reservations are a right of their own: without it the booked figures
            // stand, and what is free is not said.
            const reservedRows = balances.reserved
                ? await list(balances.reserved.queryId, true, filters).catch((error) => {
                    if (isDenied(error))
                        return null;
                    throw error;
                })
                : [];
            const stockRows = balances.reserved && reservedRows
                ? reservedRows
                : await list(balances.queryId, true, filters);
            const onHand = sum(stockRows, field('posted_stock_balance_posted_quantity'));
            const booked = fulfillmentQuantity(String(place.count));
            const reserved = !reservedRows
                ? null
                : balances.reserved
                    ? sum(reservedRows, balances.reserved.fieldId)
                    : 0n;
            const named = async (kind, id) => String((await one(queryOf(`${ns}:entity.${kind}`, 'get'), id)).values[field(`${kind}_name`)] ?? '');
            const units = [];
            for (const unit of place.units) {
                const name = await nameOf(unit);
                if (name !== null)
                    units.push({ name, out: unit.out });
            }
            rows.push({
                item: await named('item', place.itemId),
                place: await named('location', place.locationId),
                onHand: fulfillmentDecimal(onHand),
                booked: fulfillmentDecimal(booked),
                reserved: reserved === null ? null : fulfillmentDecimal(reserved),
                free: reserved === null
                    ? null
                    : fulfillmentDecimal(freeToTake(onHand, booked, reserved)),
                units: units.toSorted((a, b) => a.name.localeCompare(b.name)),
                moreUnits: place.count - units.length,
            });
        }
        const loose = [];
        for (const unit of uncounted.units) {
            const name = await nameOf(unit);
            if (name !== null)
                loose.push(name);
        }
        return {
            status: 'ready',
            rows: rows.toSorted((a, b) => a.item.localeCompare(b.item) || a.place.localeCompare(b.place)),
            morePlaces: Math.max(0, places.size - MOST_PLACES),
            uncounted: { count: uncounted.count, names: loose.toSorted() },
        };
    }
}
