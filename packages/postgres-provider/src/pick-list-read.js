import { BookingOwnerLiveSchema, } from '../../canonical-model/src/booking-binding-schema.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import { decimalUnits, lineStockPosition, } from '../../canonical-model/src/line-stock.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, } from '../../runtime/src/semantic-query-gateway.js';
import { readOwnerPage } from './booking-owner-usage.js';
import { storageOf } from './charge-so-far.js';
import { heldForLines, lineStockHoldIdentityKey, readLinesOf, slipLinesOf, } from './line-stock-hold.js';
import { frozenLineStockBindings, lineStockMachines, LineStockStorage, } from './line-stock-guard.js';
import { fieldOf, getOf, inBatches, queryOf, } from './line-stock-position-read.js';
import { readRecordLabels, recordLabelFields, UNOPENABLE_RECORD, } from './record-labels.js';
import { fieldLabel, linkLabel, surfacesOf } from './page-labels.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import { moduleRead } from './stock-numbers-read.js';
export { linkLabel };
/** Records whose bookings one question reads (0336). */
const BOOKING_PAGE = 50;
const words = (id) => {
    const local = id
        .replace(/^.*:(?:entity|field)\./u, '')
        .replace(/^custom_/u, '')
        .replaceAll('_', ' ');
    return local.charAt(0).toUpperCase() + local.slice(1);
};
export function typeLabel(view, entityId) {
    const queryId = queryOf(entityId);
    const list = surfacesOf(view).find((s) => s.surfaceRole === 'list' &&
        !hasSource(s.list) &&
        s.dataSourceQueryId === queryId);
    return typeof list?.label === 'string' ? list.label : words(entityId);
}
/** The record types that book something, each role with what it books. */
export function slotsOf(view) {
    const slots = new Map();
    for (const op of parsePinnedOperationCatalog(view.projections.operation.payload)) {
        const b = op.booking;
        if (op.lifecycle === 'active' &&
            b?.operation === 'hold' &&
            typeof b.ownerEntity === 'string' &&
            typeof b.slotId === 'string' &&
            typeof b.resourceEntity === 'string')
            slots.set(b.ownerEntity, (slots.get(b.ownerEntity) ?? new Map()).set(b.slotId, b.resourceEntity));
    }
    return slots;
}
/** KIND-COUNT-1: the record types that are asked for by how many. None of
 * their records lies at a place, so nothing is chosen for them. */
export function kindTypesOf(view) {
    return new Set(parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((op) => op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.kind === 'class'
        ? [op.booking.resourceEntity]
        : []));
}
/** KIND-COUNT-1: said of an item where Take may be refused, because some of a
 * kind are asked for by kind and none may be missing. */
export const SOME_ASKED_BY_KIND = 'some are asked for by kind, so Take may be refused';
/** The shelves of which that is so. */
export const askedShelves = (kept) => new Set((kept ?? [])
    .filter(({ askedByKind }) => askedByKind)
    .map(({ itemId, locationId }) => lineStockHoldIdentityKey(itemId, locationId)));
/** KIND-COUNT-1: what is asked for and not chosen yet. */
export const notChosenYet = (count, kind) => `${count} ${kind === null ? 'asked for by kind' : `of ${kind}`}, not chosen yet`;
function usageOf(view, entityId) {
    const { queries } = view.projections.query.payload;
    const found = queries?.find((query) => query.sourceEntityId === entityId &&
        query.lifecycle === 'active' &&
        query.readModel?.binding === BOOKING_USAGE_BINDING);
    const field = found?.readModel?.resultFields?.usage;
    return found && field ? { queryId: found.queryId, field } : null;
}
/** The links that can say where a unit is kept: the one its stock names
 * (`documentStock/v6`, effect `transfer`), else each of its type's links to a
 * place. */
export function placeLinksOf(view, storage, entityId) {
    for (const op of parsePinnedOperationCatalog(view.projections.operation.payload)) {
        const block = 'documentPosting' in op ? op.documentPosting : undefined;
        if (op.lifecycle === 'active' &&
            block &&
            'effect' in block &&
            block.effect === 'transfer' &&
            block.header.entity === entityId)
            return [block.roles.location];
    }
    return storage.relations
        .filter((r) => r.sourceEntityId === entityId &&
        r.targetEntityId === `${entityId.split(':')[0]}:entity.location`)
        .map((r) => r.relationId);
}
/** What a record on the list is called by: its name, or, of one that has none
 * (a line of an order that books a unit of its own), the title of its type. */
export function titleFieldOf(view, entity) {
    const has = (field) => entity.columns.some((c) => c.canonicalFieldId === field);
    const name = fieldOf(entity.entityId, 'name');
    const { title } = recordLabelFields(view, entity.entityId);
    return has(name) ? name : has(title) ? title : null;
}
/** PICK-LIST-1: the owner leaves the booked units of a type off the list. */
export const UNITS_OFF = 'off';
/** Said of a booked unit whose type or record the reader may not open. It
 * carries no name, number or type of it. */
export const HIDDEN_UNIT = 'Chosen, you may not see which';
/** LOST-UNIT-2: said in place of a unit that was lost since it was booked. */
export const LOST_UNIT = 'The booked one is lost, choose another';
const isDay = (column) => /^(?:date|timestamp)/u.test(column.postgresqlType);
const least = (a, b) => (a < b ? a : b);
/**
 * PICK-LIST-1: the lines of these records that still take stock. The needs are the Take
 * step's own (`lineStockPosition`), and so is the most one press takes.
 */
export async function neededLines(client, target, catalog, { operationId, binding }, scope, company, hostIds, 
/** Whether the reader may know what is held. */
stock, 
/** Also where the Take step is not offered yet: the company named the
 * stages itself. */
anyStage = false) {
    if (!hostIds.length)
        return [];
    const storage = new LineStockStorage(target);
    const host = storage.entity(binding.host.entity);
    const { takeIn, limitPerSlip } = binding.host;
    const lines = await readLinesOf(client, target, storage, binding, company, {
        hostIds,
    });
    const lineIds = lines.map(({ id }) => id);
    const slips = await slipLinesOf(client, target, storage, catalog, operationId, binding, lineStockMachines(catalog, operationId, binding), hostIds, company);
    const holds = stock
        ? await heldForLines(client, target, scope, company, lineIds)
        : new Map();
    const states = takeIn
        ? new Set((await client.query(`SELECT ${storage.id(host)}::text AS id FROM ${storage.table(host)}
              WHERE ${storage.company(host)}=$1::uuid AND ${storage.id(host)}=ANY($2::uuid[])
                AND ${storage.column(host, takeIn.field)}::text=ANY($3::text[])`, [company, hostIds, takeIn.states])).rows.map(({ id }) => id))
        : new Set(hostIds);
    const perSlip = new Map();
    if (limitPerSlip && lines.length) {
        const line = storage.entity(binding.host.lineEntity);
        const { rows } = await client.query(`SELECT ${storage.id(line)}::text AS id,trim_scale(${storage.column(line, limitPerSlip)})::text AS most
         FROM ${storage.table(line)} WHERE ${storage.company(line)}=$1::uuid
          AND ${storage.id(line)}=ANY($2::uuid[]) AND ${storage.column(line, limitPerSlip)} IS NOT NULL`, [company, lineIds]);
        for (const { id, most } of rows)
            perSlip.set(id, most);
    }
    const position = lineStockPosition(lines.map((l) => ({
        lineId: l.id,
        lineNumber: Number(l.number),
        itemId: l.item,
        stocked: l.stocked,
        quantity: l.quantity,
        // DROP-SHIP-1: goods the supplier delivers are on no shelf.
        direct: l.direct,
    })), slips.filter((s) => s.slipState === 'taken'));
    const owed = new Map(position.lines.map((p) => [
        p.lineId,
        p.status.kind === 'toTake' ? decimalUnits(p.status.quantity) : 0n,
    ]));
    const waiting = Map.groupBy(slips.filter((s) => s.slipState === 'waiting'), (s) => s.hostLineId);
    return lines.flatMap((line) => {
        const most = perSlip.get(line.id);
        const all = owed.get(line.id) ?? 0n;
        const take = most === undefined ? all : least(all, decimalUnits(most));
        const offered = states.has(line.hostId);
        if (take <= 0n || !(offered || anyStage))
            return [];
        return [
            {
                line,
                take,
                offered,
                held: (holds.get(line.id) ?? []).reduce((sum, hold) => sum + decimalUnits(hold.quantity), 0n),
                waiting: (waiting.get(line.id) ?? []).map((s) => s.slipLineId),
            },
        ];
    });
}
export function pickListRead(pool, queries) {
    const mayRead = async (view, company, queryIds) => {
        for (const queryId of new Set(queryIds))
            if (!registeredSemanticQueryFromPinnedView(view, queryId) ||
                (await queries.previewEligibility(view, queryId, company)) !==
                    'eligible')
                return false;
        return true;
    };
    /** The record types with something to take that this person may read. */
    const types = async (view, company) => {
        const storage = await storageOf(pool, view);
        const found = [];
        for (const entityId of new Set([
            ...frozenLineStockBindings(view.projections.operation.payload).map(({ binding }) => binding.host.entity),
            ...[...slotsOf(view)].flatMap(([owner, slots]) => [...slots.values()].some((unit) => placeLinksOf(view, storage, unit).length)
                ? [owner]
                : []),
        ])) {
            const entity = storage.entities.find((e) => e.entityId === entityId);
            if (!entity?.legalEntity ||
                !(await mayRead(view, company, [getOf(entityId), queryOf(entityId)])))
                continue;
            found.push({
                entityId,
                label: typeLabel(view, entityId),
                days: entity.columns.flatMap((column) => {
                    const label = isDay(column) && fieldLabel(view, column.canonicalFieldId);
                    return label ? [{ fieldId: column.canonicalFieldId, label }] : [];
                }),
            });
        }
        return found.sort((a, b) => a.label.localeCompare(b.label));
    };
    const placeNamer = (view, company, ns) => {
        const names = new Map();
        return async (id) => {
            if (!names.has(id))
                for (const [key, name] of await readRecordLabels(queries, view, `${ns}:entity.location`, [id], company, true))
                    names.set(key, name);
            return names.get(id);
        };
    };
    /** Units that are booked by these records and not yet out. None is left out
     * without a word: what is not known of one is said (`noPlace`). */
    const unitsOut = async (view, company, target, entityId, records, 
    /** The link the owner chose for a type of unit, or `UNITS_OFF`. */
    chosen = {}) => {
        const unread = [];
        const storage = new LineStockStorage(target);
        const placeName = placeNamer(view, company, entityId.split(':')[0]);
        const slots = slotsOf(view).get(entityId);
        const usage = slots && usageOf(view, entityId);
        if (!usage || !records.length)
            return { rows: [], unread };
        if (!(await mayRead(view, company, [usage.queryId]))) {
            unread.push({
                denied: true,
                names: records.map(({ name }) => name),
            });
            return { rows: [], unread };
        }
        const found = [];
        // The database takes a page of records at a time and asks each one's rights.
        for (let at = 0; at < records.length; at += BOOKING_PAGE) {
            const page = records.slice(at, at + BOOKING_PAGE);
            const answers = await readOwnerPage(pool, view, usage.queryId, page.map(({ recordId }) => recordId), null);
            for (const record of page) {
                const live = BookingOwnerLiveSchema.safeParse(answers.get(record.recordId)?.answer);
                if (!live.success) {
                    unread.push({
                        denied: false,
                        names: [record.name],
                    });
                    continue;
                }
                for (const booking of live.data.bookings) {
                    const unitType = slots.get(booking.slotId);
                    if (booking.state !== 'inUse' &&
                        unitType &&
                        chosen[unitType] !== UNITS_OFF)
                        found.push({ record, unitType, booking });
                }
            }
        }
        const kinds = kindTypesOf(view);
        const names = new Map();
        const places = new Map();
        const linkOf = new Map();
        for (const [unitType, of] of Map.groupBy(found, (one) => one.unitType)) {
            const links = placeLinksOf(view, target, unitType);
            const link = links.length === 1
                ? links[0]
                : (links.find((id) => id === chosen[unitType]) ?? null);
            linkOf.set(unitType, link ?? (links.length ? 'links' : 'none'));
            const ids = [
                ...new Set(of.flatMap(({ booking }) => booking.resourceId ?? [])),
            ];
            for (const labels of await inBatches(ids, (id) => readRecordLabels(queries, view, unitType, [id], company)))
                for (const [id, name] of labels)
                    names.set(id, name);
            // Only of those the reader opens: where another one lies is not told.
            const open = ids.filter((id) => names.get(id) !== UNOPENABLE_RECORD);
            if (!link || !open.length)
                continue;
            const unit = storage.entity(unitType);
            const { rows: at } = await moduleRead(pool, view, (client) => client.query(`SELECT ${storage.id(unit)}::text AS id,${storage.relation(unit, link)}::text AS place
             FROM ${storage.table(unit)}
            WHERE ${storage.id(unit)}=ANY($1::uuid[]) AND ${storage.company(unit)}=$2::uuid`, [open, company]));
            for (const { id, place } of at)
                places.set(id, place);
        }
        const rows = [];
        for (const { record, unitType, booking } of found) {
            const unitId = booking.resourceId;
            const name = unitId === null ? undefined : names.get(unitId);
            const hidden = name === undefined || name === UNOPENABLE_RECORD;
            const asked = kinds.has(unitType) ? (booking.quantity ?? '1') : null;
            const lost = booking.unitLost === true;
            const placeId = hidden || lost ? null : (places.get(unitId) ?? null);
            const link = linkOf.get(unitType);
            rows.push({
                record,
                place: placeId ? await placeName(placeId) : null,
                placeId,
                ...(!placeId && {
                    noPlace: asked !== null
                        ? 'notChosen'
                        : lost
                            ? 'lost'
                            : hidden
                                ? 'hidden'
                                : link === 'links' || link === 'none'
                                    ? link
                                    : 'empty',
                }),
                what: asked !== null
                    ? notChosenYet(asked, hidden ? null : name)
                    : lost
                        ? LOST_UNIT
                        : hidden
                            ? HIDDEN_UNIT
                            : name,
                unit: null,
                take: asked ?? '1',
                from: booking.agreed.start,
                held: booking.state === 'hold' ? { until: booking.deadline } : null,
            });
        }
        return { rows, unread };
    };
    return {
        types,
        placeNamer,
        unitsOut,
    };
}
