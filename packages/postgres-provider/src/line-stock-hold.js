import { bookedStockRefusal } from './booked-stock-refusal.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { lineStockBindings, lineStockWaitingAt, lineStockPosition, } from '../../canonical-model/src/line-stock.js';
import { fulfillmentColumn, fulfillmentDecimal, fulfillmentOption, fulfillmentQuantity, fulfillmentTable, quoteFulfillmentIdentifier as qf, holdOrderLineColumn, stockHoldBinding, } from './fulfillment.js';
import { freeAtIdentities, reservedAtIdentity, writeReservationCoverage, } from './fulfillment-lifecycle.js';
import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import { cameOnOrderLineSql, LineStockStorage, lineDeliveredSql, lineStockMachines, slipLineBackSql, } from './line-stock-guard.js';
import { recordCreations, recordTransitions, } from './record-creation-occurrences.js';
import { acquireStockIdentityLocks, holdsStockIdentities, } from './stock-serializer.js';
export const LINE_STOCK_HOLD_REFUSED = 'LINE_STOCK_HOLD_REFUSED';
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const quote = (identifier) => `"${identifier}"`;
export function holdColumns(target) {
    const binding = stockHoldBinding(target);
    if (!binding)
        return null;
    const r = binding.reservation;
    const col = (suffix) => qf(fulfillmentColumn(r, suffix));
    const orderLine = holdOrderLineColumn(binding);
    return {
        binding,
        table: fulfillmentTable(r),
        company: qf(r.legalEntity.column),
        number: col('reservation_number'),
        state: col('reservation_state'),
        stateColumn: fulfillmentColumn(r, 'reservation_state'),
        item: col('reservation_item_id'),
        location: col('reservation_location_id'),
        quantity: col('reservation_quantity'),
        unit: col('reservation_unit_id'),
        reason: col('reservation_reason'),
        record: col('reservation_held_for_record'),
        line: col('reservation_held_for_line'),
        own: orderLine === null ? '' : `AND ${qf(orderLine)} IS NULL`,
        active: fulfillmentOption(r, 'reservation_state', 'active'),
        live: ['active', 'partially_consumed'].map((s) => fulfillmentOption(r, 'reservation_state', s)),
        released: fulfillmentOption(r, 'reservation_state', 'released'),
    };
}
/**
 * The bindings that hold, each with its approved moves (rule C).
 * PART-FOR-JOB-1: lines that only hold what arrives for them have no move
 * that places a hold; their release moves are the derived ones.
 */
function holdingBindings(catalog) {
    return lineStockBindings(catalog)
        .map((found) => {
        const { hold, orderedOn } = found.binding.host;
        if (hold !== undefined || orderedOn === undefined)
            return found;
        const arrivals = { placeMoves: [], releaseMoves: orderedOn.releaseMoves };
        return {
            ...found,
            binding: {
                ...found.binding,
                host: { ...found.binding.host, hold: arrivals },
            },
        };
    })
        .filter((b) => b.binding.host.hold !== undefined)
        .map((b) => ({
        ...b,
        approvedMoves: b.binding.host.hold.approvedMoves ?? [],
    }));
}
function roleOf(binding, approvedMoves, write) {
    const hold = binding.host.hold;
    if (!hold)
        return null;
    if (write.entityId === binding.host.entity) {
        if (write.effectKind === 'transitionStateEffect') {
            // Rule A: only the declared moves place or release a hold.
            if (hold.placeMoves.includes(write.operationId))
                return 'place';
            if (hold.releaseMoves.includes(write.operationId))
                return 'release';
            // Rule C: an approved move holds again only for a record whose own
            // hold a decline released (decided under the record's lock below).
            if (approvedMoves.includes(write.operationId))
                return 'approved';
            return null;
        }
        if (write.effectKind === 'archiveRecordEffect')
            return 'archive';
        // The take-from place is on the record: it cannot change under a hold.
        return write.effectKind === 'updateRecordEffect' &&
            binding.host.location.on === 'header' &&
            Object.hasOwn(write.relations, binding.host.location.relation)
            ? 'location'
            : null;
    }
    return write.entityId === binding.host.lineEntity &&
        [
            'createRecordEffect',
            'updateRecordEffect',
            'archiveRecordEffect',
            'restoreRecordEffect',
        ].includes(write.effectKind)
        ? 'lines'
        : null;
}
function itemNames(binding) {
    const ns = binding.host.entity.split(':')[0];
    return {
        entityId: `${ns}:entity.item`,
        policy: `${ns}:field.item_inventory_policy`,
        baseUnit: `${ns}:field.item_base_unit`,
        label: `${ns}:field.item_sku`,
        name: `${ns}:field.item_name`,
        stocked: `${ns}:option.item_inventory_policy_stocked`,
    };
}
export async function readLines(client, target, storage, binding, hostId, company) {
    return {
        label: await readLabel(client, storage, binding, hostId, company),
        lines: await readLinesOf(client, target, storage, binding, company, {
            hostIds: [hostId],
        }),
    };
}
/** The record's name, as its holds are called by it. */
async function readLabel(client, storage, binding, hostId, company) {
    const host = storage.entity(binding.host.entity);
    const header = await client.query(`SELECT ${storage.column(host, `${binding.host.entity.replace(':entity.', ':field.')}_name`)}::text AS label
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid`, [hostId, company]);
    return header.rows[0]?.label ?? null;
}
/** The current lines of several records, or these lines, in one read. */
export async function readLinesOf(client, target, storage, binding, company, of) {
    const host = storage.entity(binding.host.entity);
    const line = storage.entity(binding.host.lineEntity);
    const names = itemNames(binding);
    const item = target.entities.find((e) => e.entityId === names.entityId);
    if (!item)
        throw new Error('line-stock hold storage is missing the item');
    const itemColumn = (fieldId) => {
        const found = item.columns.find((c) => c.canonicalFieldId === fieldId);
        if (!found)
            throw new Error(`line-stock hold storage is missing ${fieldId}`);
        return quote(found.physicalName);
    };
    const tracking = itemTrackingMode(target);
    const lineLocation = binding.host.location.on === 'line'
        ? `l.${storage.relation(line, binding.host.location.relation)}::text`
        : `h.${storage.relation(host, binding.host.location.relation)}::text`;
    const lines = 'lineIds' in of;
    const unit = binding.host.unit
        ? `l.${storage.column(line, binding.host.unit)}::text`
        : 'NULL::text';
    const rows = await client.query(`SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, `${binding.host.lineEntity.replace(':entity.', ':field.')}_line_number`)}::text AS number,
            h.${storage.id(host)}::text AS host,
            l.${storage.archived(line)} IS NOT NULL AS archived,
            i.${itemColumn(names.name)}::text AS name,
            l.${storage.relation(line, binding.host.item)}::text AS item,
            COALESCE(i.${itemColumn(names.policy)} = $3, false) AS stocked,
            ${lineDeliveredSql(storage, binding, 'l')} AS direct,
            trim_scale(l.${storage.column(line, binding.host.quantity)})::text AS quantity,
            ${lineLocation} AS location,
            ${unit} AS unit,
            i.${itemColumn(names.baseUnit)}::text AS base_unit,
            i.${itemColumn(names.label)}::text AS sku,
            ${tracking ? `i.${tracking.column}::text` : 'NULL::text'} AS tracking
       FROM ${storage.table(line)} l
       JOIN ${storage.table(host)} h
         ON h.${storage.id(host)} = l.${storage.relation(line, binding.host.lines)}
        AND h.${storage.company(host)} = l.${storage.company(line)}
       LEFT JOIN north_star_module.${quote(item.physicalTableName)} i
         ON i.${quote(item.recordIdentity.column)} = l.${storage.relation(line, binding.host.item)}
        AND i.tenant_id = l.tenant_id AND i.environment_id = l.environment_id
        ${item.legalEntity ? `AND i.${quote(item.legalEntity.column)} = l.${storage.company(line)}` : ''}
      WHERE l.${lines ? storage.id(line) : storage.relation(line, binding.host.lines)} = ANY($1::uuid[])
        AND l.${storage.company(line)} = $2::uuid
        ${lines ? '' : `AND l.${storage.archived(line)} IS NULL`}
      ORDER BY 2`, ['lineIds' in of ? of.lineIds : of.hostIds, company, names.stocked]);
    return rows.rows.map((r) => ({
        id: r.id,
        hostId: r.host,
        archived: r.archived,
        name: r.name,
        number: r.number,
        item: r.item,
        stocked: r.stocked,
        direct: r.direct,
        quantity: r.quantity,
        location: r.location,
        unit: r.unit,
        baseUnit: r.base_unit,
        sku: r.sku,
        followed: tracking !== null && tracking.modeOf(r.tracking) !== 'none',
    }));
}
/** Slip lines of the record that are Ready or Taken (not returned). */
export async function slipLinesOf(client, target, storage, catalog, take, binding, machines, 
/** One record, or several in one read. */
hostId, company) {
    const issue = (catalog.operations ?? []).find((o) => o.operationId === binding.slip.issueOperation)
        ?.documentPosting;
    const slipLineEntityId = target.relations.find((r) => r.relationId === issue?.lines.relation)?.sourceEntityId;
    if (!issue || !slipLineEntityId)
        throw new Error(`line-stock hold catalog is malformed for ${take}`);
    const slip = storage.entity(machines.slip.entityId);
    const slipLine = storage.entity(slipLineEntityId);
    const result = await client.query(`SELECT s.${storage.id(slip)}::text AS slip,
            sl.${storage.id(slipLine)}::text AS slip_line,
            s.${storage.column(slip, machines.slip.nameFieldId)}::text AS name,
            s.${storage.column(slip, machines.slip.stateFieldId)}::text AS state,
            ${slipLineBackSql(storage, machines, slip, slipLine, '$2')},
            sl.${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line,
            sl.${storage.relation(slipLine, issue.roles.item)}::text AS item,
            trim_scale(sl.${storage.column(slipLine, issue.roles.quantity)})::text AS quantity
       FROM ${storage.table(slip)} s
       JOIN ${storage.table(slipLine)} sl
         ON sl.${storage.relation(slipLine, issue.lines.relation)} = s.${storage.id(slip)}
        AND sl.${storage.company(slipLine)} = s.${storage.company(slip)}
      WHERE s.${storage.relation(slip, binding.slip.host)} = ANY($1::uuid[])
        AND s.${storage.company(slip)} = $5::uuid
        AND s.${storage.column(slip, machines.slip.stateFieldId)} = ANY(ARRAY[$3, $4]::text[])`, [
        typeof hostId === 'string' ? [hostId] : hostId,
        machines.back.returned,
        machines.slip.taken,
        machines.slip.ready,
        company,
    ]);
    return result.rows.map((r) => ({
        slipId: r.slip,
        slipLineId: r.slip_line,
        slipName: r.name,
        slipState: r.state === machines.slip.taken ? 'taken' : 'waiting',
        returned: r.returned,
        ...(r.returned_quantity !== null && {
            returnedQuantity: r.returned_quantity,
        }),
        ...(r.not_again !== null && { notAgain: r.not_again }),
        hostLineId: r.host_line,
        itemId: r.item,
        quantity: r.quantity,
    }));
}
/**
 * PART-FOR-JOB-1: how a hold that a receipt made is told from one a move
 * placed, on every row that goes on holding it. Migration 0260 counts by it.
 */
export const ARRIVED = 'Held when it arrived';
/**
 * WAITING-STOCK-1: the end of the number of a hold that was made of stock
 * nobody had ordered for its line: `from` and the head of the ID of the arrival
 * that brought it or of the hold a person let go, or `stock`. It has the reason of
 * every hold a receipt makes, so migration 0260 counts it with them.
 */
export const givenFrom = (recordId) => ` from ${recordId === null ? 'stock' : recordId.slice(0, 8)}`;
export const GIVEN = / from (?:[0-9a-f]{8}|stock)$/u;
/** TAKEN-LINE-1: a hold that the save of its line made; it follows its line. */
const SAVED = 'Held when its line was saved';
/** TAKEN-LINE-1: made by a put-back. It follows its line too: a person puts
 * parts back to lower the line, and the hold may not stand in the way then. */
const RETURNED = 'Held again when it was put back';
/** LINES-FOLLOW-1: a hold a move had placed, all of it given up by its line. No
 * move released it, so the record still holds: what the line asks for next is
 * held for it as far as it is free. A later move settles it. */
const FOLLOWED = 'Released with its line; the record still holds';
const FOLLOW_SETTLED = 'Released with its line; settled by a later move';
/** Whether a move of the record placed it: its line then waits for a release. */
const placedByMove = (hold) => hold.reason !== ARRIVED && hold.reason !== SAVED && hold.reason !== RETURNED;
async function liveHolds(client, cols, scope, company, hostId) {
    const result = await client.query(`SELECT record_id::text AS id, ${cols.line} AS line, ${cols.item} AS item,
            ${cols.location} AS location, ${cols.unit} AS unit,
            ${cols.number} AS number,
            ${cols.state} AS state, ${cols.reason} AS reason,
            trim_scale(${cols.quantity})::text AS quantity
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.record} = $4 ${cols.own}
        AND ${cols.state} = ANY($5::text[]) AND archived_at IS NULL
      ORDER BY record_id FOR NO KEY UPDATE`, [scope.tenantId, scope.environmentId, company, hostId, cols.live]);
    return result.rows.map(({ number, ...r }) => ({
        ...r,
        quantity: fulfillmentQuantity(r.quantity),
        given: GIVEN.test(number),
        sequence: Number(/-(\d+) [0-9a-f]{8}(?: from |$)/u.exec(number)?.[1] ?? 0),
    }));
}
/** LINES-FOLLOW-1: the newest hold of a line gives first, always the same. */
const oldestFirst = (a, b) => (a.sequence ?? 0) - (b.sequence ?? 0) || (a.id < b.id ? -1 : 1);
/**
 * Every release of a hold is a transition row of its own (Active ->
 * Released), after its UPDATE, in the company the UPDATE returned, so a
 * "reservation released" workflow never misses one.
 */
async function nameRelease(client, cols, company, reservationId) {
    await recordTransitions(client, cols.binding.reservation, cols.stateColumn, company, reservationId, cols.active, cols.released);
}
/** The reason a declined approval writes on the holds it releases. */
const DECLINED = 'Released when the approval was declined';
/** The same release once a declared move or the approved move has answered it. */
const DECLINE_SETTLED = 'Released when the approval was declined; settled by a later move';
/**
 * Rule C: whether a declined approval released this record's own hold and
 * no move has placed or released since (`settleDeclines`).
 */
export async function declinePending(client, cols, scope, company, hostId) {
    const found = await client.query(`SELECT 1 FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.record} = $4 ${cols.own}
        AND ${cols.state} = $5 AND ${cols.reason} = $6
        AND archived_at IS NULL
      LIMIT 1`, [
        scope.tenantId,
        scope.environmentId,
        company,
        hostId,
        cols.released,
        DECLINED,
    ]);
    return (found.rowCount ?? 0) > 0;
}
/**
 * Rule C: a declared hold or release move, or the approved move, answers
 * the decline before it, so a later approved move does not hold again on
 * its account. Only the reason of the released rows changes.
 */
async function settleDeclines(client, cols, scope, company, hostId) {
    await client.query(`UPDATE ${cols.table}
        SET ${cols.reason} = CASE ${cols.reason} WHEN $6 THEN $7 ELSE $9 END,
            revision = revision + 1
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.record} = $4 ${cols.own}
        AND ${cols.state} = $5 AND ${cols.reason} IN ($6, $8)
        AND archived_at IS NULL`, [
        scope.tenantId,
        scope.environmentId,
        company,
        hostId,
        cols.released,
        DECLINED,
        DECLINE_SETTLED,
        // LINES-FOLLOW-1: a move answers what a line gave up before it, too.
        FOLLOWED,
        FOLLOW_SETTLED,
    ]);
}
async function releaseHold(client, cols, scope, company, hold, reason) {
    const updated = await client.query(`UPDATE ${cols.table}
        SET ${cols.state} = $5, ${cols.reason} = $6, revision = revision + 1
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND record_id = $4 AND ${cols.state} = $7
      RETURNING ${cols.company}::text AS company`, [
        scope.tenantId,
        scope.environmentId,
        company,
        hold.id,
        cols.released,
        reason,
        cols.active,
    ]);
    if (updated.rowCount !== 1)
        throw new Error('line-stock hold changed while it was being released');
    await nameRelease(client, cols, updated.rows[0].company, hold.id);
    await writeReservationCoverage(client, cols.binding, scope, company, hold.id, '0', hold.unit);
}
/**
 * PART-FOR-JOB-1: a hold keeps its row and holds less. One UPDATE of that row,
 * so a slip that counts what is held and waits for it counts the new quantity;
 * a new row beside a released one would be missed by it.
 */
async function lowerHold(client, cols, scope, company, hold, quantity) {
    const updated = await client.query(`UPDATE ${cols.table}
        SET ${cols.quantity} = $5::numeric, revision = revision + 1
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND record_id = $4 AND ${cols.state} = $6
        AND ${cols.quantity} = $7::numeric`, [
        scope.tenantId,
        scope.environmentId,
        company,
        hold.id,
        fulfillmentDecimal(quantity),
        cols.active,
        fulfillmentDecimal(hold.quantity),
    ]);
    if (updated.rowCount !== 1)
        throw new Error('line-stock hold changed while it was being lowered');
    await writeReservationCoverage(client, cols.binding, scope, company, hold.id, fulfillmentDecimal(quantity), hold.unit);
}
/**
 * LINES-MOVE-1: the live holds of a line that goes to another record go with
 * it, each on its own row: the same item, place and quantity, so nothing is
 * freed or held for a moment in between, and the sum of what is held stays.
 *
 * Where the record it comes into does not hold for its lines, a hold that an
 * action placed goes on as one that the save of its line made: it follows its
 * line, and nothing else of that record begins to hold for it. On the way back
 * (`holds`) a hold has the reason it had, and what the move itself added is let
 * go, unless the record it comes back to holds for its lines now. Returns what
 * was let go.
 *
 * LINES-FOLLOW-1: a record that holds by a move of its own, and by no stage,
 * goes on holding when its last held line leaves: a line added there later is
 * held. That is remembered on the record that was left, never on the new one.
 */
export async function holdsFollowLine(client, target, catalog, scope, company, line, { from, to, holds, }) {
    const cols = holdColumns(target);
    if (!cols)
        return [];
    const mine = (await liveHolds(client, cols, scope, company, from)).filter((hold) => hold.line === line.recordId);
    if (!mine.length)
        return [];
    const holding = [];
    for (const { binding } of holdingBindings(catalog))
        if (binding.host.lineEntity === line.entityId &&
            binding.host.linesFollow?.held === true &&
            (await holdsByMove(client, target, catalog, binding, cols, scope, company, from)))
            holding.push(binding);
    const stands = await holdsForLinesOf(client, target, catalog, line.entityId, scope, company, to);
    const freed = [];
    for (const hold of mine) {
        if (!stands &&
            holds?.added.includes(hold.id) &&
            hold.state === cols.active) {
            await releaseHold(client, cols, scope, company, hold, 'Released when the move of its line was taken back');
            freed.push(hold);
            continue;
        }
        const was = holds?.before.find((one) => one.id === hold.id);
        const reason = was ? was.reason : hold.reason;
        const moved = await client.query(`UPDATE ${cols.table}
          SET ${cols.record} = $6, ${cols.reason} = $7, revision = revision + 1
        WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
          AND record_id = $4 AND ${cols.record} = $5`, [
            scope.tenantId,
            scope.environmentId,
            company,
            hold.id,
            from,
            to,
            !stands && placedByMove({ reason }) ? SAVED : reason,
        ]);
        if (moved.rowCount !== 1)
            throw new Error('line-stock hold changed while its line was moved');
    }
    for (const binding of holding)
        if (!(await holdsByMove(client, target, catalog, binding, cols, scope, company, from))) {
            await rememberHolding(client, cols, scope, company, from, mine[0]);
            break;
        }
    return freed;
}
/** The record a held line left holds on: a released hold says so, as one that
 * its line gave up does (`FOLLOWED`). It holds nothing itself. */
async function rememberHolding(client, cols, scope, company, hostId, hold) {
    await insertHold(client, cols, scope, company, hostId, {
        item: hold.item,
        location: hold.location,
        quantity: hold.quantity,
        unit: hold.unit,
        line: hold.line,
        label: null,
        lineNumber: '0',
        reason: FOLLOWED,
        released: true,
    });
}
/** LINES-MOVE-1: whether this record holds for lines of this type as they are
 * saved (`holdsForSavedLines`). */
export async function holdsForLinesOf(client, target, catalog, lineEntityId, scope, company, hostId) {
    for (const { binding } of holdingBindings(catalog))
        if (binding.host.lineEntity === lineEntityId &&
            (await holdsForSavedLines(client, target, catalog, binding, scope, company, hostId)))
            return true;
    return false;
}
/** LINES-MOVE-1: the lines that move and take stock, as the hold reads them,
 * each with the Take that serves it. */
export async function stockOfLines(client, target, catalog, company, lineIds) {
    const storage = new LineStockStorage(target);
    const found = [];
    for (const { operationId, binding } of lineStockBindings(catalog))
        found.push({
            take: operationId,
            binding,
            lines: await readLinesOf(client, target, storage, binding, company, {
                lineIds,
            }),
        });
    return found;
}
/** Their stock keys, held or not, at the place they take it from: before the
 * rows, as a receipt and a slip take them. */
export async function lockStockOfLines(client, target, catalog, scope, company, lineIds) {
    await lockIdentities(client, scope, company, (await stockOfLines(client, target, catalog, company, lineIds)).flatMap(({ lines }) => lines));
}
export async function insertHold(client, cols, scope, company, hostId, hold) {
    // Reservation numbers are unique: the record's label, then the hold's
    // sequence on this line (every hold of the line counts, released too).
    // The record's row lock serializes every writer of its holds.
    const sequence = await client.query(`SELECT count(*)::text AS n FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.line} = $4`, [scope.tenantId, scope.environmentId, company, hold.line]);
    // The line ID's head keeps two records with one label apart.
    const number = `${(hold.label ?? 'Hold').slice(0, 30)}/${hold.lineNumber}-${String(Number(sequence.rows[0].n) + 1)} ${hold.line.slice(0, 8)}${hold.from ?? ''}`;
    const inserted = await client.query(`INSERT INTO ${cols.table}
       (tenant_id, environment_id, ${cols.company}, record_id, revision, archived_at,
        ${cols.number}, ${cols.state}, ${cols.item}, ${cols.location},
        ${cols.quantity}, ${cols.unit}, ${cols.record}, ${cols.line}, ${cols.reason})
     VALUES ($1, $2, $3, gen_random_uuid(), 1, NULL, $4, $5, $6, $7, $8::numeric, $9, $10, $11, $12)
     RETURNING record_id::text AS id`, [
        scope.tenantId,
        scope.environmentId,
        company,
        number,
        hold.released ? cols.released : cols.active,
        hold.item,
        hold.location,
        fulfillmentDecimal(hold.quantity),
        hold.unit,
        hostId,
        hold.line,
        hold.reason ?? null,
    ]);
    const id = inserted.rows[0].id;
    // Nothing was reserved, so nothing is told of it.
    if (!hold.released)
        await recordCreations(client, cols.binding.reservation, company, [id]);
    await writeReservationCoverage(client, cols.binding, scope, company, id, hold.released ? '0' : fulfillmentDecimal(hold.quantity), hold.unit);
    return { id, number };
}
/** What is free at one place in one company: on hand less every live reservation. */
export async function freeAt(client, cols, scope, company, item, location) {
    const balance = cols.binding.balance;
    const onHand = await client.query(`SELECT coalesce(sum(${qf(fulfillmentColumn(balance, 'posted_stock_balance_posted_quantity'))}),0)::text AS quantity
       FROM ${fulfillmentTable(balance)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${qf(balance.legalEntity.column)} = $3
        AND ${qf(fulfillmentColumn(balance, 'posted_stock_balance_item_id'))} = $4
        AND ${qf(fulfillmentColumn(balance, 'posted_stock_balance_location_id'))} = $5
        AND archived_at IS NULL`, [scope.tenantId, scope.environmentId, company, item, location]);
    const reserved = await reservedAtIdentity(client, cols.binding, scope, company, item, location);
    return fulfillmentQuantity(onHand.rows[0].quantity) - reserved;
}
function identitiesOf(scope, company, lines) {
    return lines.flatMap((l) => l.item && l.location
        ? [
            {
                tenantId: scope.tenantId,
                environmentId: scope.environmentId,
                legalEntityId: company,
                itemId: l.item,
                locationId: l.location,
            },
        ]
        : []);
}
/** The one place a hold takes the stock identity locks: all of them at once. */
async function takeIdentities(client, identities) {
    if (identities.length)
        await acquireStockIdentityLocks(client, identities);
}
async function lockIdentities(client, scope, company, lines) {
    const identities = identitiesOf(scope, company, lines);
    await takeIdentities(client, identities);
}
/**
 * Release every Active hold of one record in its company, in one statement,
 * so a second release finds nothing and frees nothing more. Each release is
 * a transition row of its own, and its coverage goes to zero. The caller
 * holds the record's row lock. Returns what each hold released frees.
 */
export async function releaseLineStockHoldsOf(client, target, scope, company, hostId, reason, 
/**
 * Write each release's transition row. Only a governed write can (the
 * occurrence is sealed by its trust outbox row); the one caller outside
 * one is a declined approval (`releaseLineStockHoldsOnDecline`).
 */
named = true) {
    const cols = holdColumns(target);
    if (!cols)
        return [];
    const released = await client.query(`UPDATE ${cols.table}
        SET ${cols.state} = $5, ${cols.reason} = $6, revision = revision + 1
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.record} = $4 ${cols.own}
        AND ${cols.state} = $7 AND archived_at IS NULL
      RETURNING record_id::text AS id, ${cols.unit} AS unit,
                ${cols.company}::text AS company, ${cols.item} AS item,
                ${cols.location} AS location,
                trim_scale(${cols.quantity})::text AS quantity`, [
        scope.tenantId,
        scope.environmentId,
        company,
        hostId,
        cols.released,
        reason,
        cols.active,
    ]);
    for (const row of released.rows) {
        if (named)
            await nameRelease(client, cols, row.company, row.id);
        await writeReservationCoverage(client, cols.binding, scope, row.company, row.id, '0', row.unit);
    }
    return released.rows.map(({ item, location, quantity }) => ({
        item,
        location,
        quantity: fulfillmentQuantity(quantity),
    }));
}
/**
 * Before the request key (F2): the stock identities a place move would
 * hold, read without locks. The move re-reads them under the record's lock.
 */
export async function lineStockHoldIdentities(client, target, catalog, 
/** STEPS-1: every record's move the press makes, locked in one plan. */
writes, scope, 
/** STEPS-2 (b): the records whose slip this very press makes and takes. */
takes = [], 
/** DELIVER-UNIT-1: the stock of the units its steps move, in the same plan. */
units = [], 
/** LINES-FOLLOW-1: false where the caller takes them with others of its own. */
take = true) {
    const identities = [...units];
    for (const write of writes) {
        // TAKEN-LINE-1: a line that can hold more after its write.
        identities.push(...(await savedLineIdentities(client, target, catalog, write, scope)));
        // PART-FOR-JOB-1: a line that can hold less after its write.
        if (write.effectKind !== 'createRecordEffect' &&
            holdsArrivalsFor(catalog, write.entityId)) {
            identities.push(...(await heldIdentities(client, target, 'line', write.recordId, scope)));
            continue;
        }
        // An edit of the record itself, which calculates its lines again: one lock
        // for all they hold, before the record's row, as a receipt and a slip do.
        if (write.effectKind === 'updateRecordEffect') {
            identities.push(...(await heldIdentities(client, target, 'record', write.recordId, scope)), 
            // TAKEN-LINE-1: and for what they may hold once they are calculated.
            ...(await savedRecordIdentities(client, target, catalog, write, scope)));
            continue;
        }
        if (write.effectKind !== 'transitionStateEffect')
            continue;
        // WAITING-STOCK-1: what this move lets go is held for the next in line.
        if (linesWait(catalog) &&
            holdingBindings(catalog).some(({ binding }) => binding.host.entity === write.entityId &&
                binding.host.hold.releaseMoves.includes(write.operationId)))
            identities.push(...(await heldIdentities(client, target, 'record', write.recordId, scope)));
        const placing = holdingBindings(catalog).filter(({ binding, approvedMoves }) => binding.host.entity === write.entityId &&
            (binding.host.hold.placeMoves.includes(write.operationId) ||
                approvedMoves.includes(write.operationId)));
        if (!placing.length || !holdColumns(target))
            continue;
        const storage = new LineStockStorage(target);
        for (const { binding } of placing) {
            const host = storage.entity(binding.host.entity);
            const companies = await client.query(`SELECT ${storage.company(host)}::text AS company FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1`, [write.recordId]);
            for (const { company } of companies.rows) {
                const { lines } = await readLines(client, target, storage, binding, write.recordId, company);
                identities.push(...identitiesOf(scope, company, lines));
            }
        }
    }
    for (const { company, lines } of await linesTaken(client, target, catalog, takes))
        identities.push(...identitiesOf(scope, company, lines));
    if (take)
        await takeIdentities(client, identities);
    return identities;
}
/** The stock a line of a record that holds asks for, as it is being saved. */
async function savedLineIdentities(client, target, catalog, write, scope) {
    // The lines first: a release whose holds name no record has none that hold.
    const holding = holdingBindings(catalog).filter(({ binding: { host } }) => host.lineEntity === write.entityId &&
        (host.hold.holdingStates?.length || host.linesFollow?.held));
    if (write.effectKind === 'archiveRecordEffect' ||
        !holding.length ||
        !holdColumns(target))
        return [];
    const storage = new LineStockStorage(target);
    const found = [];
    for (const { binding } of holding) {
        const { host } = binding;
        const field = recordStateField(catalog, binding);
        if (field === undefined)
            continue;
        const header = storage.entity(host.entity);
        const line = storage.entity(host.lineEntity);
        const at = (relationId) => {
            const value = write.relations?.[relationId];
            return typeof value === 'string' ? value : null;
        };
        const stored = write.effectKind !== 'createRecordEffect';
        const own = (relationId) => stored ? `l.${storage.relation(line, relationId)}::text` : 'NULL::text';
        const { rows } = await client.query(`SELECT h.${storage.company(header)}::text AS company,
              coalesce($2::text, ${own(host.item)}) AS item,
              ${host.location.on === 'line'
            ? `coalesce($3::text, ${own(host.location.relation)})`
            : `coalesce($3::text, h.${storage.relation(header, host.location.relation)}::text)`} AS location
         FROM ${storage.table(header)} h
         ${stored ? `JOIN ${storage.table(line)} l ON l.${storage.relation(line, host.lines)} = h.${storage.id(header)} AND l.${storage.company(line)} = h.${storage.company(header)}` : ''}
        WHERE ${stored ? `l.${storage.id(line)}` : `h.${storage.id(header)}`}::text = $1
          AND ($5 OR h.${storage.column(header, field)}::text = ANY($4::text[]))`, [
            stored ? write.recordId : at(host.lines),
            at(host.item),
            host.location.on === 'line' ? at(host.location.relation) : null,
            host.hold.holdingStates ?? [],
            // LINES-FOLLOW-1: it may hold in any stage, by a hold a move placed.
            host.linesFollow?.held === true,
        ]);
        for (const { company, item, location } of rows)
            if (item && location)
                found.push({
                    tenantId: scope.tenantId,
                    environmentId: scope.environmentId,
                    legalEntityId: company,
                    itemId: item,
                    locationId: location,
                });
    }
    return found;
}
/** The stock all lines of a record ask for, while it stands where it holds. */
async function savedRecordIdentities(client, target, catalog, write, scope) {
    const holding = holdingBindings(catalog).filter(({ binding: { host } }) => host.entity === write.entityId &&
        (host.hold.holdingStates?.length || host.linesFollow?.held));
    const cols = holdColumns(target);
    if (!holding.length || !cols)
        return [];
    const storage = new LineStockStorage(target);
    const found = [];
    for (const { binding } of holding) {
        const host = storage.entity(binding.host.entity);
        const { rows } = await client.query(`SELECT ${storage.company(host)}::text AS company FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1`, [write.recordId]);
        for (const { company } of rows)
            if (
            // LINES-FOLLOW-1: by the question every save asks, where holds follow.
            await (binding.host.linesFollow?.held
                ? holdsByMove(client, target, catalog, binding, cols, scope, company, write.recordId)
                : lineStockRecordHolds(client, target, catalog, binding, company, write.recordId)))
                found.push(...identitiesOf(scope, company, await readLinesOf(client, target, storage, binding, company, {
                    hostIds: [write.recordId],
                })));
    }
    return found;
}
/** The lines of each record whose slip a list makes and takes. */
async function linesTaken(client, target, catalog, takes) {
    const taken = [];
    for (const { takeOperationId, hostId } of takes) {
        const binding = lineStockBindings(catalog).find(({ operationId }) => operationId === takeOperationId)?.binding;
        if (!binding)
            continue;
        const storage = new LineStockStorage(target);
        const host = storage.entity(binding.host.entity);
        const companies = await client.query(`SELECT ${storage.company(host)}::text AS company FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1`, [hostId]);
        for (const { company } of companies.rows)
            taken.push({
                company,
                lines: (await readLines(client, target, storage, binding, hostId, company)).lines,
            });
    }
    return taken;
}
/**
 * LEDGER-ENTRIES-1: the items those slips can take, for the plan of locks. Read
 * again under the locks of their records, so no line changes any more. Null
 * when a line got another item or place since its stock was locked, and
 * somebody else has that stock: the list may not wait for it now.
 */
/** BILL-FIRST-1: whether lines of this type can hold what is bought for them. */
export const holdsForLines = (catalog, entityId) => holdingBindings(catalog).some(({ binding }) => binding.host.lineEntity === entityId);
export async function itemsTaken(client, target, catalog, takes, scope) {
    const identities = (await linesTaken(client, target, catalog, takes)).flatMap(({ company, lines }) => identitiesOf(scope, company, lines));
    return (await holdsStockIdentities(client, identities))
        ? identities.map(({ itemId }) => itemId)
        : null;
}
/**
 * PART-FOR-JOB-1: the stock identity locks of the live holds of one line, or
 * of every line of one record: the locks every writer of a hold and every slip takes first. Taken before the request
 * key on the common path, and again (re-entrant) once the line was written,
 * for a hold that came in between.
 */
async function lockHeld(client, target, by, id, scope) {
    const identities = await heldIdentities(client, target, by, id, scope);
    await takeIdentities(client, identities);
}
async function heldIdentities(client, target, by, id, scope) {
    const cols = holdColumns(target);
    if (!cols)
        return [];
    const { rows } = await client.query(`SELECT DISTINCT ${cols.company}::text AS company, ${cols.item} AS item,
            ${cols.location} AS location
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols[by]} = $3
        ${cols.own} AND ${cols.state} = $4
        AND archived_at IS NULL`, [scope.tenantId, scope.environmentId, id, cols.active]);
    return rows.map((row) => ({
        tenantId: scope.tenantId,
        environmentId: scope.environmentId,
        legalEntityId: row.company,
        itemId: row.item,
        locationId: row.location,
    }));
}
/** WAITING-STOCK-1: whether lines of any record of this release can wait. */
export const linesWait = (catalog) => lineStockBindings(catalog).some(({ binding }) => lineStockWaitingAt(binding).length > 0);
/**
 * Inside the write's transaction, before anything is written: place,
 * release, or refuse a line or archive write while the record holds stock.
 * Returns what a release let go, and the record that let it go.
 */
export async function applyLineStockHold(client, target, catalog, write, scope, refuse) {
    const bindings = holdingBindings(catalog);
    if (!bindings.length)
        return [];
    const letGo = [];
    const storage = new LineStockStorage(target);
    for (const { operationId: take, binding, approvedMoves } of bindings) {
        const role = roleOf(binding, approvedMoves, write);
        if (role === null)
            continue;
        const cols = holdColumns(target);
        if (!cols)
            throw refuse(LINE_STOCK_HOLD_REFUSED, 'Holding stock needs stock reservations in this release.');
        const company = await write.company();
        if (company === null)
            throw new Error('line-stock hold could not resolve the write company');
        const host = storage.entity(binding.host.entity);
        let hostId = role === 'lines' ? null : write.recordId;
        if (role === 'lines') {
            const line = storage.entity(binding.host.lineEntity);
            if (write.effectKind === 'createRecordEffect') {
                const parent = write.relations[binding.host.lines];
                hostId = typeof parent === 'string' ? parent : null;
            }
            else {
                const found = await client.query(`SELECT ${storage.relation(line, binding.host.lines)}::text AS parent
             FROM ${storage.table(line)}
            WHERE ${storage.id(line)} = $1 AND ${storage.company(line)} = $2::uuid`, [write.recordId, company]);
                hostId = found.rows[0]?.parent ?? null;
            }
        }
        if (hostId === null)
            continue;
        const noun = sentence(binding.noun);
        if (role === 'lines' || role === 'archive' || role === 'location') {
            const place = role === 'location'
                ? `, ${storage.relation(host, binding.host.location.relation)}::text AS place`
                : '';
            const locked = await client.query(`SELECT 1${place} FROM ${storage.table(host)}
          WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          ${role === 'lines' ? 'FOR SHARE' : 'FOR UPDATE'}`, [hostId, company]);
            if (locked.rowCount === 0)
                continue;
            // The same place again is no change of place.
            if (role === 'location' &&
                (locked.rows[0].place ?? null) ===
                    (write.relations[binding.host.location.relation] ?? null))
                continue;
            const holds = await liveHolds(client, cols, scope, company, hostId);
            // PART-FOR-JOB-1, TAKEN-LINE-1: a line no move has held for can change,
            // and a new one can come; after the write it holds what it needs and
            // gives up what it does not (`settleArrivedHolds`, `holdSavedLine`).
            // Rule J: so can any line where its goods can be ordered for it and the
            // design does not say that the record's stage holds.
            // LINES-FOLLOW-1: or where the company chose that the hold follows.
            if (role === 'lines' &&
                (binding.host.linesFollow?.held === true ||
                    !holds.some((h) => h.line === write.recordId && placedByMove(h)) ||
                    (binding.host.orderedOn !== undefined &&
                        !(await lineStockRecordHolds(client, target, catalog, binding, company, hostId)))))
                continue;
            const byHand = holds.length > 0 &&
                role !== 'lines' &&
                (await letGoByPerson(client, target, catalog, binding, company, hostId))(holds[0]);
            if (holds.length)
                throw refuse(LINE_STOCK_HOLD_REFUSED, role === 'lines'
                    ? `${noun} are held for this record. Release the hold before changing the lines.`
                    : role === 'location'
                        ? `${noun} are held for this record at its place. ${byHand ? 'Let them go on its page' : 'Release the hold'} before changing where they are taken from.`
                        : `${noun} are held for this record. ${byHand ? 'Let them go on its page' : 'Release the hold'} before archiving it.`);
            continue;
        }
        if (role === 'release') {
            await client.query(`SELECT 1 FROM ${storage.table(host)}
          WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          FOR UPDATE`, [hostId, company]);
            const freed = await releaseLineStockHoldsOf(client, target, scope, company, hostId, 'Released when the record moved');
            letGo.push({ company, freed, by: { recordId: hostId } });
            await settleDeclines(client, cols, scope, company, hostId);
            continue;
        }
        // Place: the stock identity locks first, then the record's row lock.
        // An approved move holding again says so when the stock is now short.
        const reholding = role === 'approved';
        const discovered = await readLines(client, target, storage, binding, hostId, company);
        await lockIdentities(client, scope, company, discovered.lines);
        const locked = await client.query(`SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
          AND ${storage.archived(host)} IS NULL
        FOR UPDATE`, [hostId, company]);
        if (locked.rowCount === 0)
            continue;
        // Rule C, read under the record's row lock: an approved move holds
        // again only when the record holds nothing and a decline released its
        // own hold, with no declared move placing or releasing since.
        if (role === 'approved' &&
            ((await liveHolds(client, cols, scope, company, hostId)).length > 0 ||
                !(await declinePending(client, cols, scope, company, hostId))))
            continue;
        const { label, lines } = await readLines(client, target, storage, binding, hostId, company);
        await lockIdentities(client, scope, company, lines);
        const machines = lineStockMachines(catalog, take, binding);
        const slipLines = await slipLinesOf(client, target, storage, catalog, take, binding, machines, hostId, company);
        const position = lineStockPosition(lines.map((l) => ({
            lineId: l.id,
            lineNumber: Number(l.number),
            itemId: l.item,
            stocked: l.stocked,
            direct: l.direct,
            quantity: l.quantity,
        })), slipLines.filter((s) => s.slipState === 'taken'));
        const holds = await liveHolds(client, cols, scope, company, hostId);
        // A waiting slip's quantity is held too: only posting it relieves a hold.
        for (const p of position.lines) {
            if (p.status.kind !== 'toTake')
                continue;
            const line = lines.find((l) => l.id === p.lineId);
            const held = holds
                .filter((h) => h.line === line.id)
                .reduce((sum, h) => sum + h.quantity, 0n);
            let need = fulfillmentQuantity(p.status.quantity) - held;
            if (need <= 0n)
                continue;
            const what = line.sku ?? 'its item';
            // LOT-SERIAL-2: this hold keeps a quantity and nobody has chosen a
            // number yet. Keeping "some of them" is not a hold on numbered stock.
            if (line.followed)
                throw refuse(LINE_STOCK_HOLD_REFUSED, `Line ${line.number}: ${what} is followed by lot or serial number, and this step cannot hold numbered stock yet. Nothing was held. Take it from stock instead, where its number is chosen, or hold it from a sales order.`);
            if (!line.location)
                throw refuse(LINE_STOCK_HOLD_REFUSED, `Line ${line.number} needs a location to hold ${what} at.`);
            if (!line.baseUnit)
                throw new Error('line-stock hold item has no base unit');
            if (binding.host.unit &&
                line.unit !== null &&
                line.unit !== line.baseUnit)
                throw refuse(LINE_STOCK_HOLD_REFUSED, `Line ${line.number} is in ${line.unit}, but ${what} is counted in ${line.baseUnit}. Change the line to ${line.baseUnit}.`);
            const free = await freeAt(client, cols, scope, company, line.item, line.location);
            // TAKEN-LINE-1 (c): where the rest can be ordered for the line, what is
            // here is held now and an arrival holds the rest. Elsewhere nothing would
            // ever bring it, so the move waits as before.
            if (binding.host.orderedOn !== undefined && free < need)
                need = free;
            if (need <= 0n)
                continue;
            if (free < need)
                throw refuse(LINE_STOCK_HOLD_REFUSED, `Only ${fulfillmentDecimal(free > 0n ? free : 0n)} of ${what} is free at this location; line ${line.number} needs ${fulfillmentDecimal(need)}. Nothing was held.${reholding ? ' This move holds the stock again, so it waits until that much is free.' : ''}`);
            await insertHold(client, cols, scope, company, hostId, {
                label,
                lineNumber: line.number,
                line: line.id,
                item: line.item,
                location: line.location,
                unit: line.baseUnit,
                quantity: need,
            });
        }
        // Whatever this move held, a decline before it is answered.
        await settleDeclines(client, cols, scope, company, hostId);
    }
    return letGo;
}
/** Whether the record holds any stock now (the draft step's notice). */
export async function lineStockHoldsLive(client, target, binding, scope, company, hostId) {
    if (!binding.host.hold && !binding.host.orderedOn)
        return false;
    const cols = holdColumns(target);
    if (!cols)
        return false;
    return (await liveHolds(client, cols, scope, company, hostId)).length > 0;
}
/**
 * The record's state field: the take steps' field, else the state field
 * every move of the record carries in the compiled catalog.
 */
export function recordStateField(catalog, binding) {
    if (binding.host.takeIn)
        return binding.host.takeIn.field;
    const operations = catalog?.operations ?? [];
    for (const o of operations) {
        const e = o.effect;
        if (e?.kind === 'transitionStateEffect' &&
            e.entity?.targetId ===
                binding.host.entity &&
            typeof e.stateFieldId === 'string')
            return e.stateFieldId;
    }
    return undefined;
}
/**
 * Whether the record is in a state in which it holds (ruling b), read under
 * the record's row lock the caller holds.
 */
export async function lineStockRecordHolds(client, target, catalog, binding, company, hostId) {
    return recordStandsAt(client, target, catalog, binding, company, hostId, binding.host.hold?.holdingStates ?? []);
}
/** Whether the live record is at one of `states` now. */
export async function recordStandsAt(client, target, catalog, binding, company, hostId, states) {
    const field = recordStateField(catalog, binding);
    if ((typeof states !== 'function' && !states.length) || field === undefined)
        return false;
    const storage = new LineStockStorage(target);
    const host = storage.entity(binding.host.entity);
    const found = await client.query(`SELECT ${storage.column(host, field)}::text AS state
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        AND ${storage.archived(host)} IS NULL`, [hostId, company]);
    const state = String(found.rows[0]?.state);
    return typeof states === 'function'
        ? found.rows.length > 0 && states(state)
        : states.includes(state);
}
/**
 * APPROVAL-COMPOSES-1 (ruling b). Inside the posting kernel's transaction,
 * after its stock identity locks: a confirmed put-back of a record that is
 * still in a holding state holds what came back again for the record, per
 * record line and place. The record's row is locked here (identity locks,
 * then the record, as a hold move), so a Cancel and the put-back run one
 * after the other. Null when the record holds nothing any more.
 */
export async function planLineStockPutBackHold(client, target, catalog, operationId, scope, company, slipId, returned) {
    const found = holdingBindings(catalog).find(({ binding }) => binding.return.returnOperation === operationId);
    if (!found)
        return null;
    const cols = holdColumns(target);
    if (!cols)
        return null;
    const { operationId: take, binding } = found;
    const storage = new LineStockStorage(target);
    const machines = lineStockMachines(catalog, take, binding);
    const issue = (catalog.operations ?? []).find((o) => o.operationId === binding.slip.issueOperation)
        ?.documentPosting;
    const slipLineEntityId = target.relations.find((r) => r.relationId === issue?.lines.relation)?.sourceEntityId;
    if (!issue || !slipLineEntityId)
        throw new Error(`line-stock hold catalog is malformed for ${take}`);
    const slip = storage.entity(machines.slip.entityId);
    const slipLine = storage.entity(slipLineEntityId);
    const host = storage.entity(binding.host.entity);
    const head = await client.query(`SELECT ${storage.relation(slip, binding.slip.host)}::text AS host,
            ${storage.column(slip, machines.slip.nameFieldId)}::text AS name
       FROM ${storage.table(slip)}
      WHERE ${storage.id(slip)} = $1 AND ${storage.company(slip)} = $2::uuid`, [slipId, company]);
    const hostId = head.rows[0]?.host;
    if (!hostId)
        return null;
    const locked = await client.query(`SELECT ${storage.column(host, `${binding.host.entity.replace(':entity.', ':field.')}_name`)}::text AS label
       FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
      FOR UPDATE`, [hostId, company]);
    if (locked.rowCount !== 1 ||
        // LINES-FOLLOW-1: by the question every save asks, where holds follow.
        !(await (binding.host.linesFollow?.held
            ? holdsByMove(client, target, catalog, binding, cols, scope, company, hostId)
            : lineStockRecordHolds(client, target, catalog, binding, company, hostId))))
        return null;
    const lines = await client.query(`SELECT ${storage.id(slipLine)}::text AS id,
            ${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line
       FROM ${storage.table(slipLine)}
      WHERE ${storage.relation(slipLine, issue.lines.relation)} = $1
        AND ${storage.company(slipLine)} = $2::uuid`, [slipId, company]);
    const hostLineOf = new Map(lines.rows.map((r) => [r.id, r.host_line]));
    const back = new Map();
    for (const r of returned) {
        const hostLine = hostLineOf.get(r.slipLineId);
        if (!hostLine)
            continue;
        const key = `${hostLine}\u001f${lineStockHoldIdentityKey(r.itemId, r.locationId)}`;
        const before = back.get(key);
        back.set(key, {
            holdId: '',
            line: hostLine,
            lineNumber: '0',
            item: r.itemId,
            location: r.locationId,
            unit: r.unitId,
            quantity: 0n,
            relief: (before?.relief ?? 0n) + fulfillmentQuantity(r.quantity),
        });
    }
    if (!back.size)
        return null;
    return {
        cols,
        scope,
        company,
        hostId,
        label: locked.rows[0].label,
        slipName: head.rows[0].name,
        rows: [...back.values()],
        putBack: { target, catalog, take, binding },
    };
}
/** The receipt whose lines a return to the supplier, or goods of one taken in
 * again, are read by (SUPPLIER-CREDIT-1); a receipt is its own. */
function arrivalBehind(catalog, operationId) {
    const block = (catalog.operations ?? []).find((o) => o.operationId === operationId)?.documentPosting;
    const before = block?.sendBackOperation ?? block?.receiveOperation;
    return typeof before === 'string'
        ? arrivalBehind(catalog, before)
        : operationId;
}
/**
 * PART-FOR-JOB-1: the records' lines this receipt's lines were ordered for:
 * receipt line, its order line, and the line of a live record that order line
 * names, in this company. An order line that names lines of two records says
 * no single one, so what arrives on it is held for neither.
 */
async function arrivalsFor(client, target, catalog, operationId, company, receiptLineIds) {
    const settled = stockSettlementRead(catalog, arrivalBehind(catalog, operationId));
    if (settled?.direction !== 'supply')
        return [];
    const takes = holdingBindings(catalog).flatMap((found) => {
        const link = found.binding.host.orderedOn?.relation;
        return link !== undefined &&
            target.relations.find((r) => r.relationId === link)?.sourceEntityId ===
                settled.hostLineEntityId
            ? [{ ...found, link }]
            : [];
    });
    if (!takes.length || !receiptLineIds.length)
        return [];
    const storage = new LineStockStorage(target);
    const receiptLine = storage.entity(settled.lineEntityId);
    const orderLine = storage.entity(settled.hostLineEntityId);
    const found = [];
    for (const { operationId: take, binding, link } of takes) {
        const line = storage.entity(binding.host.lineEntity);
        const host = storage.entity(binding.host.entity);
        const { rows } = await client.query(
        // Each line by its key, in this order (OFFSET 0): in a new company, whose
        // tables PostgreSQL has not counted yet, it chose every order line beside
        // every record's line, and the read grew with each arrival.
        `SELECT rl.${storage.id(receiptLine)}::text AS receipt_line,
              l.id::text AS line,
              h.id::text AS host
         FROM ${storage.table(receiptLine)} rl
        CROSS JOIN LATERAL (
          SELECT ol.${storage.relation(orderLine, link)} AS line
            FROM ${storage.table(orderLine)} ol
           WHERE ol.${storage.id(orderLine)} = rl.${storage.relation(receiptLine, settled.lineOriginRelationId)}
             AND ol.${storage.company(orderLine)} = $2::uuid OFFSET 0) ol
        CROSS JOIN LATERAL (
          SELECT l.${storage.id(line)} AS id, l.${storage.relation(line, binding.host.lines)} AS host
            FROM ${storage.table(line)} l
           WHERE l.${storage.id(line)} = ol.line
             AND l.${storage.company(line)} = $2::uuid
             AND l.${storage.archived(line)} IS NULL OFFSET 0) l
        CROSS JOIN LATERAL (
          SELECT h.${storage.id(host)} AS id
            FROM ${storage.table(host)} h
           WHERE h.${storage.id(host)} = l.host
             AND h.${storage.company(host)} = $2::uuid
             AND h.${storage.archived(host)} IS NULL OFFSET 0) h
        WHERE rl.${storage.id(receiptLine)} = ANY($1::uuid[])
          AND rl.${storage.company(receiptLine)} = $2::uuid`, [receiptLineIds, company]);
        for (const row of rows)
            found.push({
                take,
                binding,
                hostId: row.host,
                line: row.line,
                receiptLineId: row.receipt_line,
            });
    }
    const named = new Map();
    for (const { receiptLineId } of found)
        named.set(receiptLineId, (named.get(receiptLineId) ?? 0) + 1);
    // One order for every receipt: two of them never lock two records crosswise.
    return found
        .filter(({ receiptLineId }) => named.get(receiptLineId) === 1)
        .sort((a, b) => (a.hostId < b.hostId ? -1 : a.hostId > b.hostId ? 1 : 0));
}
/** Records locked in the one order every posting takes them in. */
async function lockHosts(client, storage, company, hosts) {
    const locked = new Set();
    for (const { entityId, recordId } of hosts.toSorted((a, b) => a.recordId < b.recordId ? -1 : a.recordId > b.recordId ? 1 : 0)) {
        if (locked.has(recordId))
            continue;
        locked.add(recordId);
        const host = storage.entity(entityId);
        await client.query(`SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        FOR UPDATE`, [recordId, company]);
    }
    return locked;
}
/** WAITING-STOCK-1: the records whose lines wait for what was let go. */
export const lockWaitingHosts = (client, target, company, waiting) => lockHosts(client, new LineStockStorage(target), company, waiting);
/** PART-FOR-JOB-1: the records a receipt brings something in for, locked in
 * one order and before the item rows, as `lockLineStockHost` does. */
export async function lockArrivalHosts(client, target, catalog, operationId, company, receiptLineIds, 
/** WAITING-STOCK-1: the records that wait for what nobody ordered it for. */
waiting = []) {
    if (!holdColumns(target))
        return new Set();
    const named = await arrivalsFor(client, target, catalog, operationId, company, receiptLineIds);
    return lockHosts(client, new LineStockStorage(target), company, [
        ...named.map(({ binding, hostId }) => ({
            entityId: binding.host.entity,
            recordId: hostId,
        })),
        ...waiting,
    ]);
}
/**
 * PART-FOR-JOB-1. Inside a receipt's posting transaction, under the record
 * locks `lockArrivalHosts` took: what each record's lines get of it, one plan
 * per record. A record that ended, was cancelled or was let go meanwhile gets
 * nothing: its goods are free stock.
 */
export async function planLineStockArrivals(client, target, catalog, operationId, scope, company, 
/** The records `lockArrivalHosts` locked; no other is written. */
locked, arrived) {
    const cols = holdColumns(target);
    if (!cols)
        return [];
    const byHost = new Map();
    const lineOf = new Map(arrived.map((line) => [line.receiptLineId, line]));
    for (const found of await arrivalsFor(client, target, catalog, operationId, company, arrived.map((line) => line.receiptLineId))) {
        const { take, binding, hostId, line, receiptLineId } = found;
        if (!locked.has(hostId))
            continue;
        const got = lineOf.get(receiptLineId);
        const relief = fulfillmentQuantity(got.quantity);
        if (relief <= 0n)
            continue;
        const plan = byHost.get(hostId) ?? { take, binding, rows: [] };
        byHost.set(hostId, plan);
        const same = plan.rows.findIndex((r) => r.line === line &&
            r.item === got.itemId &&
            r.location === got.locationId);
        const row = {
            holdId: '',
            line,
            lineNumber: '0',
            item: got.itemId,
            location: got.locationId,
            unit: got.unitId,
            quantity: 0n,
            relief: relief + (plan.rows[same]?.relief ?? 0n),
        };
        if (same < 0)
            plan.rows.push(row);
        else
            plan.rows[same] = row;
    }
    const plans = [];
    for (const [hostId, { take, binding, rows }] of byHost)
        if (await recordStandsAt(client, target, catalog, binding, company, hostId, binding.host.orderedOn.arrivalStates))
            plans.push({
                cols,
                scope,
                company,
                hostId,
                label: null,
                slipName: '',
                rows,
                putBack: { target, catalog, take, binding, arrived: true },
            });
    return plans;
}
/**
 * PART-FOR-JOB-1. Goods of an arrival go back to the supplier, in that posting,
 * under the stock locks and then the record locks `lockArrivalHosts` took. What
 * came for a record's line and is held for it goes back with its hold; what
 * came beyond its need was never held, and goes first. A hold that something
 * else made is lowered only where the goods could not leave otherwise. The
 * order brings the line as much again while it is open, or it is short again.
 */
export async function planLineStockSentBack(client, target, catalog, operationId, scope, company, locked, 
/** By the line of the arrival that each goes back out of. */
sent) {
    const cols = holdColumns(target);
    const read = stockSettlementRead(catalog, arrivalBehind(catalog, operationId));
    if (!cols || read?.direction !== 'supply' || !locked.size)
        return [];
    const found = (await arrivalsFor(client, target, catalog, operationId, company, sent.map((line) => line.receiptLineId))).filter(({ hostId }) => locked.has(hostId));
    if (!found.length)
        return [];
    const storage = new LineStockStorage(target);
    const forLine = new Map(found.map((f) => [f.receiptLineId, f]));
    // What is free at each place, less what leaves of it for no record's line.
    const free = new Map();
    const going = new Map();
    for (const { receiptLineId, itemId, locationId, quantity } of sent) {
        const shelf = lineStockHoldIdentityKey(itemId, locationId);
        if (!free.has(shelf))
            free.set(shelf, await freeAt(client, cols, scope, company, itemId, locationId));
        const f = forLine.get(receiptLineId);
        const leaves = fulfillmentQuantity(quantity);
        if (f) {
            const key = `${f.line}\u001f${shelf}`;
            going.set(key, (going.get(key) ?? 0n) + leaves);
        }
        else
            free.set(shelf, free.get(shelf) - leaves);
    }
    const plans = [];
    for (const hostId of new Set(found.map((f) => f.hostId))) {
        const mine = found.filter((f) => f.hostId === hostId);
        const { take, binding } = mine[0];
        const holds = (await liveHolds(client, cols, scope, company, hostId)).filter((h) => h.state === cols.active);
        const { label, lines } = await readLines(client, target, storage, binding, hostId, company);
        const { lines: positions } = lineStockPosition(lines.map((l) => ({
            lineId: l.id,
            lineNumber: Number(l.number),
            itemId: l.item,
            stocked: l.stocked,
            direct: l.direct,
            quantity: l.quantity,
        })), (await slipLinesOf(client, target, storage, catalog, take, binding, lineStockMachines(catalog, take, binding), hostId, company)).filter((s) => s.slipState === 'taken'));
        const rows = [];
        for (const line of new Set(mine.map((f) => f.line))) {
            const own = holds.filter((h) => h.line === line);
            const came = await cameForLine(client, storage, read, binding.host.orderedOn.relation, line, lines.find((l) => l.id === line)?.item ?? null, company);
            const used = own.reduce((sum, h) => sum + h.quantity, 0n) +
                fulfillmentQuantity(positions.find((p) => p.lineId === line)?.out ?? '0');
            let spare = came > used ? came - used : 0n;
            for (const [key, leaves] of going) {
                if (!key.startsWith(`${line}\u001f`))
                    continue;
                const shelf = key.slice(line.length + 1);
                const here = own
                    .filter((h) => lineStockHoldIdentityKey(h.item, h.location) === shelf)
                    .toSorted((a, b) => Number(b.reason === ARRIVED && !b.given) -
                    Number(a.reason === ARRIVED && !a.given));
                const arrived = here
                    .filter((h) => h.reason === ARRIVED && !h.given)
                    .reduce((sum, h) => sum + h.quantity, 0n);
                const beyond = leaves > spare ? leaves - spare : 0n;
                spare -= leaves - beyond;
                const left = free.get(shelf);
                const lacking = leaves > left ? leaves - (left > 0n ? left : 0n) : 0n;
                let relief = beyond < arrived ? beyond : arrived;
                if (lacking > relief)
                    relief = lacking;
                let undone = relief;
                for (const hold of here) {
                    if (undone <= 0n)
                        break;
                    const part = undone < hold.quantity ? undone : hold.quantity;
                    undone -= part;
                    rows.push({
                        holdId: hold.id,
                        line,
                        lineNumber: lines.find((l) => l.id === line)?.number ?? '0',
                        item: hold.item,
                        location: hold.location,
                        unit: hold.unit,
                        quantity: hold.quantity,
                        relief: part,
                        reason: hold.reason,
                        given: hold.given === true,
                    });
                }
                free.set(shelf, left - (leaves - (relief - undone)));
            }
        }
        if (rows.length)
            plans.push({
                cols,
                scope,
                company,
                hostId,
                label,
                slipName: '',
                ended: 'Went back to the supplier',
                rows,
            });
    }
    return plans;
}
/** What came for one line on every order for it and is here or was taken. */
async function cameForLine(client, storage, read, link, lineId, 
/** What the line asks for: another item on an order for it is not its own. */
itemId, company) {
    const orderLine = storage.entity(read.hostLineEntityId);
    const values = [lineId, company, itemId];
    const { rows } = await client.query(`SELECT coalesce(sum(${cameOnOrderLineSql(storage, read, `ol.${storage.id(orderLine)}`, '$2::uuid', (value) => `$${String(values.push(value))}`)}), 0)::text AS came
       FROM ${storage.table(orderLine)} ol
      WHERE ol.${storage.relation(orderLine, link)} = $1
        AND ol.${storage.company(orderLine)} = $2::uuid
        AND ol.${storage.relation(orderLine, read.hostItemRelationId)} = $3::uuid`, values);
    return fulfillmentQuantity(rows[0].came);
}
/**
 * PART-FOR-JOB-1: what is held for these lines, for a page: no lock, and the
 * caller has checked that the person may read reservations. The caller has
 * also checked the lines' company.
 */
export async function heldForLines(client, target, scope, company, lineIds) {
    const cols = holdColumns(target);
    if (!cols)
        throw new Error('line-stock hold storage is missing');
    const { rows } = await client.query(`SELECT ${cols.line} AS line, record_id::text AS "recordId",
            ${cols.reason} AS reason, ${cols.number} AS number,
            trim_scale(${cols.quantity})::text AS quantity
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.line} = ANY($4::text[]) ${cols.own}
        AND ${cols.state} = ANY($5::text[]) AND archived_at IS NULL
      ORDER BY record_id`, [scope.tenantId, scope.environmentId, company, lineIds, cols.live]);
    const held = new Map();
    for (const { line, number, ...hold } of rows)
        held.set(line, [
            ...(held.get(line) ?? []),
            { ...hold, given: GIVEN.test(number) },
        ]);
    return held;
}
/** What a hold move would find free at each place now, without its locks. */
export async function freeOnShelves(client, target, scope, company, shelves) {
    const cols = holdColumns(target);
    if (!cols)
        throw new Error('line-stock hold storage is missing');
    return new Map((await freeAtIdentities(client, cols.binding, scope, company, shelves)).map(({ item, location, free }) => [
        lineStockHoldIdentityKey(item, location),
        free,
    ]));
}
/** The reason of a hold that a person let go on its own page. */
export const LET_GO = 'Let go before it was taken';
/**
 * PART-FOR-JOB-1: a design in which a move holds has the move that lets go;
 * without one, what arrived for a line is let go here, one hold at a time.
 */
export async function lineStockHoldLetGo(client, target, catalog, company, hostId, hold) {
    const storage = new LineStockStorage(target);
    for (const { binding } of lineStockBindings(catalog)) {
        if (binding.host.orderedOn === undefined)
            continue;
        const host = storage.entity(binding.host.entity);
        const { rowCount } = await client.query(`SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)}::text = $1 AND ${storage.company(host)} = $2::uuid`, [hostId, company]);
        if (rowCount !== 1)
            continue;
        const lets = await letGoByPerson(client, target, catalog, binding, company, hostId);
        if (lets({ reason: hold.reason, given: GIVEN.test(hold.number) }))
            return { allowed: true, reason: LET_GO };
    }
    return { allowed: false };
}
/**
 * Which holds a person lets go on their own page. Where no move of the record
 * holds: every one, for no move lets them go. Where one does: what was held of
 * free stock (WAITING-STOCK-1), for nobody asked for it; and what arrived for
 * the line while its record stands before the step that holds.
 */
export const lineStockHoldLetsGo = (binding, holding) => (hold) => binding.host.orderedOn !== undefined &&
    (!binding.host.hold?.placeMoves.length ||
        hold.given === true ||
        (hold.reason === ARRIVED && !holding));
async function letGoByPerson(client, target, catalog, binding, company, hostId) {
    return lineStockHoldLetsGo(binding, await lineStockRecordHolds(client, target, catalog, binding, company, hostId));
}
/** Whether a line's own save can make or change a hold. LINES-FOLLOW-1: also
 * where no stage always holds and the record's own hold says that it does. */
const followsItsLine = ({ host }) => host.linesFollow?.held === true ||
    host.orderedOn !== undefined ||
    (host.hold?.holdingStates?.length ?? 0) > 0;
/** Whether a change of this record can leave a line holding too much, or too
 * little (TAKEN-LINE-1). */
export const holdsArrivalsFor = (catalog, entityId) => lineStockBindings(catalog).some(({ binding }) => followsItsLine(binding) && binding.host.lineEntity === entityId);
/**
 * PART-FOR-JOB-1: after a line was changed or removed, in the same
 * transaction: it keeps held only what it still needs, of its own item at its
 * own place, as the stored line says now. The rest is free stock again. The
 * write holds the record's row (FOR SHARE), so a receipt or a slip of the
 * record runs before or after it, never beside it.
 */
export async function settleArrivedHolds(client, target, catalog, entityId, lineId, scope, company) {
    const freed = [];
    const cols = holdColumns(target);
    if (!cols)
        return freed;
    await lockHeld(client, target, 'line', lineId, scope);
    const storage = new LineStockStorage(target);
    for (const { operationId: take, binding } of holdingBindings(catalog)) {
        if (!followsItsLine(binding) || binding.host.lineEntity !== entityId)
            continue;
        const lineEntity = storage.entity(entityId);
        const host = storage.entity(binding.host.entity);
        const locked = await client.query(`SELECT h.${storage.id(host)}::text AS id FROM ${storage.table(host)} h
        WHERE h.${storage.company(host)} = $2::uuid AND h.${storage.id(host)} =
          (SELECT l.${storage.relation(lineEntity, binding.host.lines)}
             FROM ${storage.table(lineEntity)} l
            WHERE l.${storage.id(lineEntity)} = $1
              AND l.${storage.company(lineEntity)} = $2::uuid)
          FOR SHARE`, [lineId, company]);
        const hostId = locked.rows[0]?.id;
        if (hostId === undefined)
            continue;
        const mine = (await liveHolds(client, cols, scope, company, hostId))
            .filter((h) => h.line === lineId && h.state === cols.active)
            .sort(oldestFirst);
        if (!mine.length)
            continue;
        const { lines } = await readLines(client, target, storage, binding, hostId, company);
        const line = lines.find((l) => l.id === lineId);
        const taken = (await slipLinesOf(client, target, storage, catalog, take, binding, lineStockMachines(catalog, take, binding), hostId, company)).filter((s) => s.slipState === 'taken');
        const status = line
            ? lineStockPosition([
                {
                    lineId: line.id,
                    lineNumber: Number(line.number),
                    itemId: line.item,
                    stocked: line.stocked,
                    direct: line.direct,
                    quantity: line.quantity,
                },
            ], taken.filter((s) => s.hostLineId === lineId)).lines[0]?.status
            : undefined;
        let needed = status?.kind === 'toTake' ? fulfillmentQuantity(status.quantity) : 0n;
        for (const hold of mine) {
            const fits = line !== undefined &&
                hold.item === line.item &&
                hold.location === line.location;
            const keep = !fits ? 0n : needed < hold.quantity ? needed : hold.quantity;
            if (fits)
                needed -= keep;
            if (keep === hold.quantity)
                continue;
            freed.push({
                item: hold.item,
                location: hold.location,
                quantity: hold.quantity - keep,
            });
            if (keep > 0n)
                await lowerHold(client, cols, scope, company, hold, keep);
            else
                await releaseHold(client, cols, scope, company, hold, binding.host.linesFollow?.held && placedByMove(hold)
                    ? FOLLOWED
                    : 'Released when the line changed');
        }
    }
    return freed;
}
/** What a booking keeps back, found when a hold would eat into it: how many
 * too many the hold was, or null for any other error. */
function bookedBeyond(error) {
    const refused = bookedStockRefusal(error);
    const free = refused?.details.freeAfter;
    return typeof free === 'string' && free.startsWith('-')
        ? fulfillmentQuantity(free.slice(1))
        : null;
}
/**
 * TAKEN-LINE-1: whether a record holds for its lines as they are saved: it
 * stands where it holds, or a move of it holds already. LINES-FOLLOW-1: also
 * where a move held and its lines gave all of it up since. After a declined
 * approval it does not, until the approved move holds for every line again
 * (rule C): a hold made in between would keep it from that.
 */
export async function holdsForSavedLines(client, target, catalog, binding, scope, company, hostId, 
/** The live holds as a write reads them, locked; else they are only read. */
live) {
    const cols = holdColumns(target);
    if (!cols)
        return false;
    return ((await holdsByMove(client, target, catalog, binding, cols, scope, company, hostId, live)) && !(await declinePending(client, cols, scope, company, hostId)));
}
/** The question itself, whatever a declined approval says: the stage holds, or
 * a move held and no later one let go. */
async function holdsByMove(client, target, catalog, binding, cols, scope, company, hostId, live) {
    if (await lineStockRecordHolds(client, target, catalog, binding, company, hostId))
        return true;
    const at = [scope.tenantId, scope.environmentId, company, hostId];
    const from = `FROM ${cols.table}
        WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
          AND ${cols.record} = $4 ${cols.own} AND archived_at IS NULL`;
    const reasons = async () => (await client.query(`SELECT ${cols.reason} AS reason ${from} AND ${cols.state} = ANY($5::text[])`, [...at, cols.live])).rows;
    if ((await (live ?? reasons)()).some(placedByMove))
        return true;
    return (binding.host.linesFollow?.held === true &&
        (await client.query(`SELECT 1 ${from} AND ${cols.state} = $5 AND ${cols.reason} = $6 LIMIT 1`, [...at, cols.released, FOLLOWED])).rowCount === 1);
}
/**
 * TAKEN-LINE-1 (b): after a line was added, changed or brought back, in the
 * same transaction. While its record stands where it holds, or holds by a move
 * already, the line holds what it still needs beyond what is held for it, as
 * far as it is free. A save is never refused for it: what is not there waits,
 * and the page says how much is held. Not held: an item followed by lot or
 * serial number (nobody chose the number), a line in another unit, one without
 * a place, and what a booking keeps back.
 */
export async function holdSavedLine(client, target, catalog, entityId, lineId, scope, company) {
    const cols = holdColumns(target);
    if (!cols)
        return;
    const storage = new LineStockStorage(target);
    for (const { operationId: take, binding } of holdingBindings(catalog)) {
        if (binding.host.lineEntity !== entityId ||
            !binding.host.hold.placeMoves.length)
            continue;
        const [line] = await readLinesOf(client, target, storage, binding, company, { lineIds: [lineId] });
        if (!line ||
            line.archived ||
            !line.item ||
            !line.location ||
            !line.baseUnit ||
            line.followed ||
            !line.stocked ||
            (binding.host.unit && line.unit !== null && line.unit !== line.baseUnit))
            continue;
        const host = storage.entity(binding.host.entity);
        const { hostId } = line;
        // A record that holds nowhere now is not worth a wait for its stock.
        const holdsNow = () => holdsForSavedLines(client, target, catalog, binding, scope, company, hostId, () => liveHolds(client, cols, scope, company, hostId));
        if (!(await holdsNow()))
            continue;
        await lockIdentities(client, scope, company, [line]);
        await client.query(`SELECT 1 FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        FOR SHARE`, [hostId, company]);
        if (!(await holdsNow()))
            continue;
        // Again under the locks: only this line, however many the record has.
        const [mine] = await readLinesOf(client, target, storage, binding, company, { lineIds: [lineId] });
        if (!mine || mine.archived || mine.hostId !== hostId)
            continue;
        const label = await readLabel(client, storage, binding, hostId, company);
        const taken = (await slipLinesOf(client, target, storage, catalog, take, binding, lineStockMachines(catalog, take, binding), hostId, company)).filter((s) => s.slipState === 'taken' && s.hostLineId === lineId);
        const status = lineStockPosition([
            {
                lineId,
                lineNumber: Number(mine.number),
                itemId: mine.item,
                stocked: mine.stocked,
                direct: mine.direct,
                quantity: mine.quantity,
            },
        ], taken).lines[0].status;
        if (status.kind !== 'toTake')
            continue;
        const held = (await liveHolds(client, cols, scope, company, hostId))
            .filter((h) => h.line === lineId)
            .reduce((sum, h) => sum + h.quantity, 0n);
        const free = await freeAt(client, cols, scope, company, line.item, line.location);
        let quantity = fulfillmentQuantity(status.quantity) - held;
        if (free < quantity)
            quantity = free;
        // The database keeps back what is booked, and says by how many it is over.
        for (let again = false; quantity > 0n; again = true) {
            await client.query('SAVEPOINT saved_line_hold');
            try {
                await insertHold(client, cols, scope, company, hostId, {
                    label,
                    lineNumber: line.number,
                    line: lineId,
                    item: line.item,
                    location: line.location,
                    unit: line.baseUnit,
                    quantity,
                    reason: SAVED,
                });
                // Asked now and not at the commit, where it would refuse the save. The
                // module role may not name the rule; undone, the role is as before.
                await client.query(`SET LOCAL ROLE NONE;
           SET CONSTRAINTS platform.reservation_stock_keep IMMEDIATE;
           SET CONSTRAINTS platform.reservation_stock_keep DEFERRED;
           SET LOCAL ROLE north_star_module_runtime;
           RELEASE SAVEPOINT saved_line_hold`);
                break;
            }
            catch (error) {
                const over = bookedBeyond(error);
                if (over === null || again)
                    throw error;
                await client.query('ROLLBACK TO SAVEPOINT saved_line_hold; RELEASE SAVEPOINT saved_line_hold');
                quantity -= over;
            }
        }
    }
}
/**
 * LINES-FOLLOW-1: what a changed line gave up is held for the other lines of
 * its own record that still lack it, in the order of the record, before anybody
 * else gets it. Only stock that was given up, at the place it lies: the caller
 * has its keys. Each is held as its own save would hold it (`holdSavedLine`).
 */
export async function helpOwnLines(client, target, catalog, entityId, 
/** The lines this write changed; they hold what they need already. */
written, freed, scope, company) {
    if (!freed.length)
        return;
    const storage = new LineStockStorage(target);
    const shelves = new Set(freed.map((f) => lineStockHoldIdentityKey(f.item, f.location)));
    for (const { binding } of holdingBindings(catalog)) {
        if (binding.host.lineEntity !== entityId || !binding.host.linesFollow?.help)
            continue;
        const line = storage.entity(entityId);
        const { rows } = await client.query(`SELECT DISTINCT ${storage.relation(line, binding.host.lines)}::text AS host
         FROM ${storage.table(line)}
        WHERE ${storage.id(line)} = ANY($1::uuid[])
          AND ${storage.company(line)} = $2::uuid`, [written, company]);
        const own = await readLinesOf(client, target, storage, binding, company, {
            hostIds: rows.map(({ host }) => host),
        });
        for (const one of own.sort((a, b) => Number(a.number) - Number(b.number)))
            if (!written.includes(one.id) &&
                one.item &&
                one.location &&
                shelves.has(lineStockHoldIdentityKey(one.item, one.location)))
                await holdSavedLine(client, target, catalog, entityId, one.id, scope, company);
    }
}
/**
 * After the put-back's movements and its move to Returned: hold again, per
 * record line and place, what came back, no more than the line still needs
 * beyond what is held for it, and never more than is free.
 *
 * Rule C, asked under the record's row lock: after a declined approval the
 * approved move holds for every line again, and only where the record holds
 * nothing. So what comes in between is not held; it is put on `kept`, for it
 * is the record's own and is given to nobody else either.
 */
async function applyPutBackHold(client, relief, kept) {
    const { cols, scope, company, hostId } = relief;
    const { target, catalog, take, binding } = relief.putBack;
    const storage = new LineStockStorage(target);
    const { label, lines } = await readLines(client, target, storage, binding, hostId, company);
    const machines = lineStockMachines(catalog, take, binding);
    const slipLines = await slipLinesOf(client, target, storage, catalog, take, binding, machines, hostId, company);
    const position = lineStockPosition(lines.map((l) => ({
        lineId: l.id,
        lineNumber: Number(l.number),
        itemId: l.item,
        stocked: l.stocked,
        direct: l.direct,
        quantity: l.quantity,
    })), slipLines.filter((sl) => sl.slipState === 'taken'));
    const holds = await liveHolds(client, cols, scope, company, hostId);
    const declined = await declinePending(client, cols, scope, company, hostId);
    const written = [];
    for (const row of relief.rows) {
        const p = position.lines.find((l) => l.lineId === row.line);
        const line = lines.find((l) => l.id === row.line);
        if (!p || !line || p.status.kind !== 'toTake' || line.followed)
            continue;
        // PART-FOR-JOB-1: only the line's own item, where the line is taken from
        // and in the unit it counts in, can be what its record waits for.
        if (relief.putBack.arrived &&
            (row.item !== line.item ||
                row.location !== line.location ||
                row.unit !== line.baseUnit ||
                (line.unit !== null && line.unit !== line.baseUnit)))
            continue;
        const held = holds
            .filter((h) => h.line === row.line)
            .reduce((sum, h) => sum + h.quantity, 0n);
        const again = written
            .filter((w) => w.heldForLine === row.line)
            .reduce((sum, w) => sum + fulfillmentQuantity(w.quantity), 0n);
        const free = await freeAt(client, cols, scope, company, row.item, row.location);
        let need = fulfillmentQuantity(p.status.quantity) - held - again;
        if (row.relief < need)
            need = row.relief;
        if (free < need)
            need = free;
        if (need <= 0n)
            continue;
        if (declined) {
            kept.push({ item: row.item, location: row.location, quantity: need });
            continue;
        }
        const { id, number } = await insertHold(client, cols, scope, company, hostId, {
            label,
            lineNumber: line.number,
            line: row.line,
            item: row.item,
            location: row.location,
            unit: row.unit,
            quantity: need,
            reason: relief.putBack.arrived ? ARRIVED : RETURNED,
        });
        written.push({
            reservationId: id,
            number,
            state: cols.active,
            quantity: fulfillmentDecimal(need),
            remaining: fulfillmentDecimal(need),
            unit: row.unit,
            heldForRecord: hostId,
            heldForLine: row.line,
            item: row.item,
            location: row.location,
            reason: relief.putBack.arrived ? ARRIVED : RETURNED,
        });
    }
    return written;
}
/**
 * APPROVAL-COMPOSES-1 (ruling c; ruling 3 of review round 3): a declined
 * approval releases the hold of a record that waits for an approval (it is
 * at one of `hold.waitingStates`, so the hold was placed before the
 * approval) and the declined move leads toward a take step
 * (`hold.declineMoves`), in the decision's own transaction, unless the
 * record is at a step where Take can still use it. A record past its approval keeps its
 * hold when a later approval is declined. The caller holds the record's
 * row lock. Returns how many were released. The release writes no
 * transition row (see below).
 */
export async function releaseLineStockHoldsOnDecline(client, target, catalog, scope, entityId, company, hostId, 
/** The move whose approval was declined. */
operationId) {
    let released = 0;
    const storage = new LineStockStorage(target);
    for (const { binding } of holdingBindings(catalog)) {
        if (binding.host.entity !== entityId)
            continue;
        // Review round 5, ruling 3: a declined Cancel keeps the hold.
        if (!(binding.host.hold.declineMoves ?? []).includes(operationId))
            continue;
        const host = storage.entity(binding.host.entity);
        const field = recordStateField(catalog, binding);
        if (field === undefined)
            continue;
        const state = await client.query(`SELECT ${storage.column(host, field)}::text AS state
         FROM ${storage.table(host)}
        WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
        FOR UPDATE`, [hostId, company]);
        if (state.rowCount !== 1)
            continue;
        const at = String(state.rows[0].state);
        if (!(binding.host.hold.waitingStates ?? []).includes(at))
            continue;
        if (binding.host.takeIn?.states.includes(at))
            continue;
        released += (await releaseLineStockHoldsOf(client, target, scope, company, hostId, DECLINED, 
        // A decision is not a governed write: it has no trust outbox row to
        // seal a transition occurrence, so this release names none (listed in
        // the record). The reason and the decision row say what happened.
        false)).length;
    }
    return released;
}
/** The stock identity key the kernel groups movements by. */
export const lineStockHoldIdentityKey = (item, location) => `${item}\u001f${location}`;
/** The reason a relieved hold keeps, on its row and in the read-back of it. */
export const holdReliefEnds = (relief) => (relief.ended ?? `Taken on ${relief.slipName}`).slice(0, 200);
/** What the reliefs free at each stock identity, for the kernel's live-reservation check. */
export function lineStockHoldReliefAt(reliefs) {
    const out = new Map();
    for (const { putBack, rows } of reliefs) {
        // A put-back frees nothing: it brings stock back.
        if (putBack)
            continue;
        for (const row of rows) {
            const key = lineStockHoldIdentityKey(row.item, row.location);
            out.set(key, (out.get(key) ?? 0n) + row.relief);
        }
    }
    return out;
}
/**
 * UNIT-STOCK-1: the holding record's row of a slip or put-back, taken before
 * the item's. A booked unit's Hand over locks its owner record, then the unit's
 * item; a slip of that record taking the same item elsewhere shares no stock
 * identity lock with it, so both must take the two rows in the one order. It
 * locks only: the two plans below still read and check under the same lock.
 */
export async function lockLineStockHost(client, target, catalog, operationId, company, slipId, 
/** WAITING-STOCK-1: the records that wait for what a put-back frees. */
waiting = []) {
    const storage = new LineStockStorage(target);
    const found = holdingBindings(catalog).find(({ binding }) => binding.slip.issueOperation === operationId ||
        binding.return.returnOperation === operationId);
    if (!found || !holdColumns(target))
        return lockHosts(client, storage, company, waiting);
    const { operationId: take, binding } = found;
    const slip = storage.entity(lineStockMachines(catalog, take, binding).slip.entityId);
    const { rows } = await client.query(`SELECT ${storage.relation(slip, binding.slip.host)}::text AS host
       FROM ${storage.table(slip)}
      WHERE ${storage.id(slip)} = $1 AND ${storage.company(slip)} = $2::uuid`, [slipId, company]);
    return lockHosts(client, storage, company, [
        ...rows.flatMap(({ host }) => host === null ? [] : [{ entityId: binding.host.entity, recordId: host }]),
        ...waiting,
    ]);
}
/**
 * Inside the posting kernel's transaction, after its stock identity locks
 * and before its live-reservation check: the record's Active holds of the
 * lines this slip posts, each relieved by no more than the slip posts for
 * its line at the hold's own place. Null when the slip's record holds
 * nothing (or the operation is not a holding record's issue).
 */
export async function planLineStockHoldRelief(client, target, catalog, operationId, scope, company, slipId, posted) {
    const found = holdingBindings(catalog).find(({ binding }) => binding.slip.issueOperation === operationId);
    if (!found)
        return null;
    const cols = holdColumns(target);
    if (!cols)
        return null;
    const { operationId: take, binding } = found;
    const storage = new LineStockStorage(target);
    const machines = lineStockMachines(catalog, take, binding);
    const issue = (catalog.operations ?? []).find((o) => o.operationId === operationId)?.documentPosting;
    const slipLineEntityId = target.relations.find((r) => r.relationId === issue?.lines.relation)?.sourceEntityId;
    if (!issue || !slipLineEntityId)
        throw new Error(`line-stock hold catalog is malformed for ${take}`);
    const slip = storage.entity(machines.slip.entityId);
    const slipLine = storage.entity(slipLineEntityId);
    const head = await client.query(`SELECT ${storage.relation(slip, binding.slip.host)}::text AS host,
            ${storage.column(slip, machines.slip.nameFieldId)}::text AS name
       FROM ${storage.table(slip)}
      WHERE ${storage.id(slip)} = $1 AND ${storage.company(slip)} = $2::uuid`, [slipId, company]);
    const hostId = head.rows[0]?.host;
    if (!hostId)
        return null;
    // The holding record's row, after the kernel's stock identity locks and
    // the slip's own row (the hold move's order: identity locks, then the
    // record). A release move of the same record (Cancel) holds this lock
    // while it releases, so the two run one after the other and the later
    // one sees what the other wrote: a Cancel never misses the rest held again.
    await client.query(`SELECT 1 FROM ${storage.table(storage.entity(binding.host.entity))}
      WHERE ${storage.id(storage.entity(binding.host.entity))} = $1
        AND ${storage.company(storage.entity(binding.host.entity))} = $2::uuid
      FOR UPDATE`, [hostId, company]);
    const lines = await client.query(`SELECT ${storage.id(slipLine)}::text AS id,
            ${storage.relation(slipLine, binding.slip.hostLine)}::text AS host_line
       FROM ${storage.table(slipLine)}
      WHERE ${storage.relation(slipLine, issue.lines.relation)} = $1
        AND ${storage.company(slipLine)} = $2::uuid`, [slipId, company]);
    const hostLineOf = new Map(lines.rows.map((r) => [r.id, r.host_line]));
    // What the slip posts, per record line and stock identity.
    const taking = new Map();
    for (const p of posted) {
        const hostLine = hostLineOf.get(p.slipLineId);
        if (!hostLine)
            continue;
        const key = `${hostLine}\u001f${lineStockHoldIdentityKey(p.itemId, p.locationId)}`;
        taking.set(key, (taking.get(key) ?? 0n) + fulfillmentQuantity(p.quantity));
    }
    const holds = (await liveHolds(client, cols, scope, company, hostId)).filter((h) => h.state === cols.active);
    // LINES-FOLLOW-1: what the slip takes beyond its lines' own holds and what is
    // free comes from what other lines of this record hold beyond their need.
    const own = new Map();
    for (const hold of holds) {
        const key = `${hold.line}\u001f${lineStockHoldIdentityKey(hold.item, hold.location)}`;
        const left = taking.get(key) ?? 0n;
        const relief = left < hold.quantity ? left : hold.quantity;
        if (relief <= 0n)
            continue;
        own.set(hold.id, relief);
        taking.set(key, left - relief);
    }
    const helps = binding.host.linesFollow?.help
        ? await helpFromOwnLines(client, target, catalog, {
            take,
            binding,
            cols,
            scope,
            company,
            hostId,
            holds,
            own,
            wanted: taking,
            posted: posted.flatMap((p) => {
                const line = hostLineOf.get(p.slipLineId);
                return line
                    ? [{ line, quantity: fulfillmentQuantity(p.quantity) }]
                    : [];
            }),
        })
        : new Map();
    const numbers = await client.query(`SELECT ${storage.id(storage.entity(binding.host.lineEntity))}::text AS id,
            ${storage.column(storage.entity(binding.host.lineEntity), `${binding.host.lineEntity.replace(':entity.', ':field.')}_line_number`)}::text AS number
       FROM ${storage.table(storage.entity(binding.host.lineEntity))}
      WHERE ${storage.id(storage.entity(binding.host.lineEntity))} = ANY($1::uuid[])
        AND ${storage.company(storage.entity(binding.host.lineEntity))} = $2::uuid`, [[...new Set(holds.map((h) => h.line))], company]);
    const numberOf = new Map(numbers.rows.map((r) => [r.id, r.number]));
    const rows = [];
    for (const hold of holds) {
        const helped = helps.get(hold.id) ?? 0n;
        const relief = (own.get(hold.id) ?? 0n) + helped;
        if (relief <= 0n)
            continue;
        rows.push({
            holdId: hold.id,
            line: hold.line,
            lineNumber: numberOf.get(hold.line) ?? '0',
            item: hold.item,
            location: hold.location,
            unit: hold.unit,
            quantity: hold.quantity,
            relief,
            reason: hold.reason,
            given: hold.given === true,
            ...(helped > 0n && { helps: helped }),
        });
    }
    if (!rows.length)
        return null;
    const label = await client.query(`SELECT ${storage.column(storage.entity(binding.host.entity), `${binding.host.entity.replace(':entity.', ':field.')}_name`)}::text AS label
       FROM ${storage.table(storage.entity(binding.host.entity))}
      WHERE ${storage.id(storage.entity(binding.host.entity))} = $1
        AND ${storage.company(storage.entity(binding.host.entity))} = $2::uuid`, [hostId, company]);
    return {
        cols,
        scope,
        company,
        hostId,
        label: label.rows[0]?.label ?? null,
        slipName: head.rows[0].name,
        rows,
    };
}
/**
 * LINES-FOLLOW-1: how much each hold of the same record gives to lines whose own
 * hold and whose free stock do not reach. Only what its line holds beyond what
 * it needs once this slip is posted: a line never lacks for having helped.
 */
async function helpFromOwnLines(client, target, catalog, at) {
    const { binding, cols, scope, company, hostId, holds, own } = at;
    const given = new Map();
    const shelves = new Map();
    for (const [key, left] of at.wanted) {
        if (left <= 0n)
            continue;
        const shelf = key.slice(key.indexOf('\u001f') + 1);
        shelves.set(shelf, (shelves.get(shelf) ?? 0n) + left);
    }
    if (!shelves.size)
        return given;
    const storage = new LineStockStorage(target);
    const lines = await readLinesOf(client, target, storage, binding, company, {
        hostIds: [hostId],
    });
    const position = lineStockPosition(lines.map((l) => ({
        lineId: l.id,
        lineNumber: Number(l.number),
        itemId: l.item,
        stocked: l.stocked,
        direct: l.direct,
        quantity: l.quantity,
    })), (await slipLinesOf(client, target, storage, catalog, at.take, binding, lineStockMachines(catalog, at.take, binding), hostId, company)).filter((s) => s.slipState === 'taken'));
    // What each line holds beyond its need, once the slip has its goods.
    const spare = new Map();
    for (const { id } of lines) {
        const status = position.lines.find((p) => p.lineId === id)?.status;
        const takes = at.posted
            .filter((p) => p.line === id)
            .reduce((sum, p) => sum + p.quantity, 0n);
        const needs = (status?.kind === 'toTake' ? fulfillmentQuantity(status.quantity) : 0n) -
            takes;
        const keeps = holds
            .filter((h) => h.line === id)
            .reduce((sum, h) => sum + h.quantity - (own.get(h.id) ?? 0n), 0n);
        spare.set(id, keeps - (needs > 0n ? needs : 0n));
    }
    for (const [shelf, wanted] of shelves) {
        const [item, location] = shelf.split('\u001f');
        const free = await freeAt(client, cols, scope, company, item, location);
        let lacks = wanted - (free > 0n ? free : 0n);
        for (const hold of [...holds].sort(oldestFirst).reverse()) {
            if (lacks <= 0n ||
                lineStockHoldIdentityKey(hold.item, hold.location) !== shelf)
                continue;
            const left = hold.quantity - (own.get(hold.id) ?? 0n);
            const over = spare.get(hold.line) ?? 0n;
            const gives = [lacks, left, over].reduce((a, b) => (a < b ? a : b));
            if (gives <= 0n)
                continue;
            given.set(hold.id, gives);
            spare.set(hold.line, over - gives);
            lacks -= gives;
        }
    }
    return given;
}
/**
 * In the same posting transaction, after the slip's movements: each relieved
 * hold moves to Released (a transition row), and what the slip did not take
 * is held again on a new row, so the record keeps holding the rest.
 */
export async function applyLineStockHoldRelief(client, relief, 
/** What stays free for a record whose declined approval waits. */
kept) {
    if (relief.putBack)
        return applyPutBackHold(client, { ...relief, putBack: relief.putBack }, kept);
    const { cols, scope, company, hostId } = relief;
    const written = [];
    for (const row of relief.rows) {
        await releaseHold(client, cols, scope, company, {
            id: row.holdId,
            line: row.line,
            item: row.item,
            location: row.location,
            unit: row.unit,
            quantity: row.quantity,
            state: cols.active,
            reason: row.reason ?? null,
        }, holdReliefEnds(relief));
        written.push({
            reservationId: row.holdId,
            state: cols.released,
            quantity: fulfillmentDecimal(row.quantity),
            remaining: '0',
            unit: row.unit,
            heldForRecord: hostId,
            heldForLine: row.line,
        });
        const left = row.quantity - row.relief;
        if (left > 0n) {
            const { id, number } = await insertHold(client, cols, scope, company, hostId, {
                label: relief.label,
                lineNumber: row.lineNumber,
                line: row.line,
                item: row.item,
                location: row.location,
                unit: row.unit,
                quantity: left,
                reason: row.reason ?? null,
                ...(row.given && { from: givenFrom(null) }),
            });
            written.push({
                reservationId: id,
                number,
                state: cols.active,
                quantity: fulfillmentDecimal(left),
                remaining: fulfillmentDecimal(left),
                unit: row.unit,
                heldForRecord: hostId,
                heldForLine: row.line,
                reason: row.reason ?? null,
            });
        }
    }
    return written;
}
/** The physical hold columns the kernel's read-back compares. */
export function lineStockHoldReadBackColumns(relief) {
    const r = relief.cols.binding.reservation;
    return {
        number: fulfillmentColumn(r, 'reservation_number'),
        state: fulfillmentColumn(r, 'reservation_state'),
        reason: fulfillmentColumn(r, 'reservation_reason'),
        item: fulfillmentColumn(r, 'reservation_item_id'),
        location: fulfillmentColumn(r, 'reservation_location_id'),
        quantity: fulfillmentColumn(r, 'reservation_quantity'),
        unit: fulfillmentColumn(r, 'reservation_unit_id'),
        record: fulfillmentColumn(r, 'reservation_held_for_record'),
        line: fulfillmentColumn(r, 'reservation_held_for_line'),
    };
}
