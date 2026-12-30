import { trustedContextForRequestRuntimeView, } from '@north-star/runtime/request-runtime-view';
import { legacyInventoryRoute } from '../../canonical-model/src/inventory-document-posting.js';
import { legacyOrderActions, orderActionCatalog, } from '../../canonical-model/src/order-action.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { arrivingLots, lotLines, postedEntity, } from './lot-lines.js';
import { lotDatesOf } from './stock-lot-expiry.js';
import { getOf, inBatches } from './line-stock-position-read.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { RECEIVING_CAPABILITY_ID } from './goods-receipt.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from './inventory-posting-service.js';
import { storageOf } from './charge-so-far.js';
import { fulfillmentColumn, fulfillmentTable, quoteFulfillmentIdentifier as q, } from './fulfillment.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
import { mayReadMovements, moduleRead, stockNumbersRead, } from './stock-numbers-read.js';
/**
 * SHOP-STOCK-1: what the pages of daily stock read and write: which part a
 * company added, the dates of lots, and each yes to an expired one. The
 * database (0306) decides every right; a refusal comes back in words.
 */
const SENTENCES = {
    'stockLot.notOpen': 'This is not open here yet. Nothing was changed.',
    'stockLot.ownerOnly': 'Only the owner can change this. Nothing was changed.',
    'stockLot.companyUnknown': 'Choose one of your own active companies. Nothing was changed.',
    'stockLot.itemOff': 'The lots of this item have no expiry date in this company. Nothing was changed. The owner can turn it on.',
    'stockLot.denied': 'You may not do this in this company. Nothing was changed. A lot gets its date from a person who may bring stock in there.',
    'stockLot.dateInvalid': 'That is not a day a lot can expire on. Nothing was changed.',
    'stockLot.reasonRequired': 'Say why, in 3 to 300 characters. Nothing was changed.',
    'stockLot.quantityInvalid': 'Enter how many, as a number above zero. Nothing was changed.',
    'stockLot.refusedHere': 'This company does not let an expired lot go out, so there is no yes to give. Nothing was changed.',
    'stockLot.daysInvalid': 'Enter a number of days from 1 to 3650. Nothing was changed.',
    'stockLot.changed': 'This lot has another date now, or it is not expired. Nothing was changed. Look at it again.',
};
/** The database's refusal in words, or undefined when it is another failure. */
function sentenceOf(error) {
    const { message, detail } = (error ?? {});
    if (message !== 'stockLot.correctionReason')
        return SENTENCES[String(message)];
    const { lot, expiresOn } = JSON.parse(String(detail));
    return `Lot ${lot} is good to ${expiresOn} already, so another day needs a reason, in 3 to 300 characters. Nothing was changed. Correct it on the page of its item, with “Date of a lot”, and say why.`;
}
/**
 * The operations of this release that post a document which can bring stock
 * in: an order's receipt, a stock document, a count, and an owner's own
 * document that receives. Not everything their capabilities hold: whoever may
 * cancel an order or a count moves no stock. The database asks the person's
 * right to each.
 */
function bringStockIn(view) {
    const catalog = view.projections.operation.payload;
    const released = orderActionCatalog(catalog)?.inbound?.post;
    return parsePinnedOperationCatalog(catalog).flatMap((op) => {
        if (op.lifecycle !== 'active' ||
            op.effect.kind !== 'registeredCapabilityEffect')
            return [];
        const posting = 'documentPosting' in op ? op.documentPosting : undefined;
        const family = registeredSemanticQueryFromPinnedView(view, op.readBackQueryId)?.sourceEntityId;
        if (!family)
            return [];
        const namespace = `${family.split(':')[0]}:operation.`;
        const route = legacyInventoryRoute(op, family, () => true);
        const receives = posting && 'effect' in posting
            ? posting.effect === 'receive'
            : op.effect.capability.targetId === RECEIVING_CAPABILITY_ID
                ? op.operationId ===
                    (released ?? legacyOrderActions('inbound', namespace).post)
                : op.effect.capability.targetId === INVENTORY_POSTING_CAPABILITY_ID &&
                    (route === 'document' || route === 'post');
        return receives ? [op.operationId] : [];
    });
}
/**
 * Every page's menu asks this, so a page's read snapshot carries it in its
 * opening statement (BATCH-272). The database decides every right in it.
 */
export const STOCK_PARTS_SHOWN = Object.freeze({
    sql: `SELECT jsonb_build_object('lotExpiry',lot_expiry,'pickList',pick_list,'owner',owner,'added',added) FROM platform.stock_parts_shown()`,
});
/** The namespace of the supplied stock records. */
const namespaceOf = (storage) => storage.entities
    .find((e) => e.entityId.endsWith(':entity.inventory_movement'))
    .entityId.split(':')[0];
const SET_DAY = 'SELECT platform.stock_lot_date_set($1,$2,$3,$4,$5,$6,$7,$8)';
export function lotExpiryScreens(pool, queries) {
    const numbers = stockNumbersRead(pool, queries);
    /** One governed write; the database's refusal comes back in words. */
    const write = async (view, sql, 
    /** One call for each; all of them or none. */
    ...calls) => {
        try {
            await withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => {
                for (const values of calls)
                    await client.query(sql, [...values]);
            });
            return null;
        }
        catch (error) {
            const said = sentenceOf(error);
            if (said)
                return said;
            throw error;
        }
    };
    /** What is on hand of these items, by lot and place, with its day. */
    const onHand = (view, storage, company, itemIds) => {
        const movement = storage.entities.find((e) => e.entityId.endsWith(':entity.inventory_movement'));
        const m = (name) => q(fulfillmentColumn(movement, `inventory_movement_${name}`));
        return moduleRead(pool, view, async (client) => {
            const day = await client.query(`SELECT north_star_internal.inventory_business_period(
           north_star_internal.trusted_tenant_id(),clock_timestamp())::text AS today`);
            const { rows } = await client.query(`SELECT h.item::text AS item,h.lot,h.place::text AS place,trim_scale(h.quantity)::text AS quantity,
                d.expires_on::text AS expires,coalesce(d.expired,false) AS expired,
                d.expires_on-$3::date AS "daysLeft"
           FROM (SELECT ${m('item_id')} AS item,${m('tracking_number')} AS lot,${m('location_id')} AS place,
                        sum(${m('quantity_delta')}) AS quantity
                   FROM ${fulfillmentTable(movement)}
                  WHERE tenant_id=north_star_internal.trusted_tenant_id()
                    AND environment_id=north_star_internal.trusted_environment_id()
                    AND ${q(movement.legalEntity.column)}=$1::uuid AND ${m('item_id')}::text=ANY($2::text[])
                    AND ${m('tracking_number')} IS NOT NULL AND archived_at IS NULL
                  GROUP BY 1,2,3 HAVING sum(${m('quantity_delta')})>0) h
           LEFT JOIN north_star_internal.stock_lot_dates_of($1::uuid,$2::uuid[],NULL) d
             ON (d.item_id::text,d.lot)=(h.item::text,h.lot)
          ORDER BY d.expires_on NULLS LAST,h.lot,h.item,h.place`, [company, itemIds, day.rows[0].today]);
            return { today: day.rows[0].today, held: rows };
        });
    };
    /** The unit an item's stock is counted in, as this person's own read says. */
    const unitOf = async (view, entityId, itemId) => {
        try {
            const { records } = await queries.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: getOf(entityId),
                arguments: { recordId: itemId, includeArchived: true },
            });
            const unit = records[0]?.values[`${entityId.replace(':entity.', ':field.')}_base_unit`];
            return typeof unit === 'string' && unit ? unit : null;
        }
        catch (error) {
            if (error instanceof SemanticQueryPolicyDeniedError)
                return null;
            throw error;
        }
    };
    const ruleOf = async (view, company) => {
        const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT refuse_expired AS refuse FROM platform.stock_lot_rule($1::uuid)', [company]));
        return rows[0] ?? { refuse: false };
    };
    const screens = {
        /** What is open here at all, whether the reader is the owner, and what
         * each company they work in added. */
        shown(view) {
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client, snapshot) => (snapshot?.openingRead(STOCK_PARTS_SHOWN) ??
                (await client.query(`SELECT (${STOCK_PARTS_SHOWN.sql}) AS shown`)).rows[0].shown));
        },
        async parts(view, company) {
            const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT part,item_id::text AS item FROM platform.stock_parts_on($1::uuid)', [company]));
            return {
                pickList: rows.some(({ part }) => part === 'pickList'),
                items: new Set(rows.flatMap(({ item }) => (item ? [item] : []))),
            };
        },
        async setPart(view, change) {
            if (change.itemId &&
                change.on &&
                (await numbers.modes(view, [change.itemId])).get(change.itemId) !==
                    'batch')
                return 'Only an item followed by lot can have expiry dates. Nothing was changed. Choose Tracking: By batch on the item before its first stock movement.';
            return write(view, 'SELECT platform.stock_part_set($1,$2,$3,$4)', [
                change.company,
                change.part,
                change.itemId,
                change.on,
            ]);
        },
        /** One lot, with why when it has another day already. */
        setDate(view, change) {
            return write(view, SET_DAY, [
                change.company,
                change.itemId,
                canonicalStockTrackingNumber(change.lot),
                change.expires,
                bringStockIn(view),
                change.reason ?? null,
                change.form ?? null,
                change.shown ?? null,
            ]);
        },
        /**
         * LOT-EXPIRY-1: the days of several lots, all or none. Nobody corrects a
         * day here: a lot that has another one refuses them all.
         */
        setDates(view, company, lots) {
            const operations = bringStockIn(view);
            return write(view, SET_DAY, 
            // In one order, so that two people at one moment wait and never lock.
            ...lots
                .map(({ itemId, lot, expires }) => [
                company,
                itemId.toLowerCase(),
                canonicalStockTrackingNumber(lot),
                expires,
                operations,
                null,
                null,
                null,
            ])
                .toSorted((a, b) => `${String(a[1])}/${String(a[2])}` <
                `${String(b[1])}/${String(b[2])}`
                ? -1
                : 1));
        },
        setRule(view, company, rule) {
            return write(view, 'SELECT platform.stock_lot_rule_set($1,$2,(SELECT r.soon_days FROM platform.stock_lot_rule($1) r))', [company, rule.refuse]);
        },
        /**
         * The lots a Task is about to bring in, of the items whose lots have a
         * day in this company: those typed in it, and those its document names.
         * Empty for everybody else, asked before anything else is read.
         */
        async arriving(view, company, task) {
            const posts = bringStockIn(view).filter((id) => task.operationIds.includes(id));
            if (!posts.length)
                return [];
            // The page's snapshot carries this for its menu: no question of its own
            // (BATCH-276; the page budget counts four statements for one).
            const { added } = await screens.shown(view);
            const items = new Set(added.flatMap((one) => one.part === 'lotExpiry' &&
                one.item &&
                one.company === company.toLowerCase()
                ? [one.item]
                : []));
            if (!items.size)
                return [];
            const storage = await storageOf(pool, view);
            const headers = new Set(posts.map((id) => postedEntity(view, id)));
            const documents = lotLines(view, storage).filter(({ headerEntityId }) => headers.has(headerEntityId));
            const lots = new Map();
            await moduleRead(pool, view, async (client) => {
                const named = task.typed
                    .map(({ itemId, lot }) => ({
                    itemId: itemId.toLowerCase(),
                    lot: canonicalStockTrackingNumber(lot),
                }))
                    .filter(({ itemId }) => items.has(itemId));
                for (const lines of documents)
                    named.push(...(await arrivingLots(client, lines, company, task.recordId, [
                        ...items,
                    ])));
                for (const itemId of new Set(named.map((one) => one.itemId))) {
                    const dates = await lotDatesOf(client, company, itemId);
                    for (const one of named)
                        if (one.itemId === itemId)
                            lots.set(`${itemId}/${one.lot}`, {
                                ...one,
                                expires: dates.get(one.lot)?.expires ?? null,
                            });
                }
            });
            if (!lots.size)
                return [];
            const names = await readRecordLabels(queries, view, `${namespaceOf(storage)}:entity.item`, [...new Set([...lots.values()].map(({ itemId }) => itemId))], company, true);
            return [...lots.values()].map((lot) => ({
                ...lot,
                item: names.get(lot.itemId),
            }));
        },
        /** Days pasted from a spreadsheet, for lots on hand: all rows or none. */
        async fromFile(view, company, rows) {
            const storage = await storageOf(pool, view);
            if (!(await mayReadMovements(queries, view, storage, company)))
                return 'You may not see the stock movements of this company. Nothing was changed.';
            const { items } = await screens.parts(view, company);
            const { held } = await onHand(view, storage, company, [...items]);
            const entityId = `${namespaceOf(storage)}:entity.item`;
            const field = (name) => `${entityId.replace(':entity.', ':field.')}_${name}`;
            const key = (text) => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
            /** By name and by code; two items of one name answer to neither. */
            const called = new Map();
            await inBatches([...items], async (itemId) => {
                try {
                    const { records } = await queries.invoke(view, {
                        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: getOf(entityId),
                        arguments: { recordId: itemId, includeArchived: true },
                    });
                    for (const name of ['name', 'sku']) {
                        const value = records[0]?.values[field(name)];
                        if (typeof value !== 'string' || !value.trim())
                            continue;
                        const known = called.get(key(value)) ?? new Set();
                        called.set(key(value), known.add(itemId));
                    }
                }
                catch (error) {
                    if (!(error instanceof SemanticQueryPolicyDeniedError))
                        throw error;
                }
            });
            const here = new Set(held.map(({ item, lot }) => `${item}/${lot}`));
            const lots = new Map();
            for (const { row, item, lot, expires } of rows) {
                const found = [...(called.get(key(item)) ?? [])];
                const refuse = (why) => `Row ${String(row)}: ${why} Nothing was changed.`;
                if (found.length !== 1)
                    return refuse(found.length
                        ? `more than one item is called “${item}”. Use its code.`
                        : `no item whose lots have a day here is called “${item}”.`);
                const canonical = canonicalStockTrackingNumber(lot);
                const at = `${found[0]}/${canonical}`;
                if (!here.has(at))
                    return refuse(`no lot “${lot}” of ${item} is on hand. Bring it in first.`);
                const before = lots.get(at);
                if (before && before.expires !== expires)
                    return refuse(`lot “${lot}” of ${item} is in this list twice, with two days.`);
                lots.set(at, { itemId: found[0], lot: canonical, expires });
            }
            return screens.setDates(view, company, [...lots.values()]);
        },
        allow(view, yes) {
            return write(view, 'SELECT platform.stock_expired_allow($1,$2,$3,$4,$5,$6,$7)', [
                yes.company,
                yes.itemId,
                canonicalStockTrackingNumber(yes.lot),
                yes.expires,
                yes.quantity,
                yes.reason,
                yes.form,
            ]);
        },
        /** Whether this person may bring stock in there, and so date its lots. */
        async mayDate(view, company) {
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.stock_lot_date_allowed($1::uuid,$2) AS may', [company, bringStockIn(view)])).rows[0].may);
        },
        /** What this person's form with this key did; null: nothing. */
        async formDid(view, form) {
            return withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query(`SELECT act,lot,expires_on::text AS expires,trim_scale(quantity)::text AS quantity
                 FROM platform.stock_lot_form_did($1::uuid)`, [form])).rows[0] ?? null, 'read committed');
        },
        /** What the company chose, and the lots of one asked item. Which lots end
         * soon is a report of the company (BOOKS-REPORT-1). */
        async page(view, company, asked) {
            const storage = await storageOf(pool, view);
            if (!(await mayReadMovements(queries, view, storage, company)))
                return 'withheld';
            const ns = namespaceOf(storage);
            const { items } = await screens.parts(view, company);
            const rule = await ruleOf(view, company);
            const { held, today } = asked.itemId
                ? await onHand(view, storage, company, [asked.itemId])
                : { held: [], today: null };
            const names = (entity, ids) => readRecordLabels(queries, view, `${ns}:entity.${entity}`, [...new Set(ids)], company, true);
            const itemNames = await names('item', [
                ...held.map(({ item }) => item),
                ...(asked.itemId ? [asked.itemId] : []),
            ]);
            const places = await names('location', held.map(({ place }) => place));
            const { mayDate, dates, yeses } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => ({
                mayDate: (await client.query('SELECT platform.stock_lot_date_allowed($1::uuid,$2) AS may', [company, bringStockIn(view)])).rows[0].may,
                dates: asked.itemId
                    ? (await client.query(`SELECT lot,expires_on::text AS expires,reason,said_by AS by,changed_at AS at
                     FROM platform.stock_lot_date_changes($1,$2)`, [company, asked.itemId])).rows
                    : [],
                yeses: asked.itemId
                    ? (await client.query(`SELECT lot,expires_on::text AS expires,quantity,reason,said_by AS by,given_at AS at,
                          taken,taken_on::text AS "takenOn" FROM platform.stock_expired_yeses($1,$2)`, [company, asked.itemId])).rows
                    : [],
            }));
            return {
                today,
                mayDate,
                rule,
                lots: held.map((row) => ({
                    itemId: row.item,
                    item: itemNames.get(row.item),
                    lot: row.lot,
                    place: places.get(row.place),
                    quantity: row.quantity,
                    expires: row.expires,
                    expired: row.expired,
                })),
                item: asked.itemId
                    ? {
                        id: asked.itemId,
                        label: itemNames.get(asked.itemId),
                        mode: (await numbers.modes(view, [asked.itemId])).get(asked.itemId) ??
                            'none',
                        unit: await unitOf(view, `${ns}:entity.item`, asked.itemId),
                        on: items.has(asked.itemId),
                        dates: dates.map((d) => ({ ...d, at: d.at.toISOString() })),
                        yeses: yeses.map((y) => ({ ...y, at: y.at.toISOString() })),
                    }
                    : null,
            };
        },
    };
    return screens;
}
