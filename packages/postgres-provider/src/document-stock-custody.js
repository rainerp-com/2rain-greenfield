import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { escapeIdentifier } from 'pg';
import { unavailable } from './document-stock.js';
const q = escapeIdentifier;
const table = (e) => 'north_star_module.' + q(e.physicalTableName);
/** The booking engine refused inside the posting: both halves roll back. */
export class CustodyBookingRefused extends Error {
    reason;
    name = 'CustodyBookingRefused';
    constructor(reason) {
        super(reason);
        this.reason = reason;
    }
}
/** The unit moved, or its booking did, between the read and the locks. */
export class CustodyImageChanged extends Error {
    name = 'CustodyImageChanged';
}
export function custodyBinding(storage, operationId) {
    const declared = storage.documentStock?.operations.find((o) => o.operationId === operationId);
    if (!declared ||
        declared.block.effect !== 'transfer' ||
        declared.reads.some((r) => !r.permissionId || !r.resourceId))
        return unavailable();
    const block = declared.block;
    const entity = (id) => storage.entities.find((e) => e.entityId === id) ?? unavailable();
    const header = entity(block.header.entity);
    const link = (id) => {
        const relation = storage.relations.find((r) => r.relationId === id && r.sourceEntityId === header.entityId);
        return relation
            ? {
                entity: entity(relation.targetEntityId),
                column: relation.relationColumn.physicalName,
            }
            : unavailable();
    };
    const item = link(block.roles.item);
    const movement = storage.entities.filter((e) => e.factStorage);
    if (!header.legalEntity || movement.length !== 1)
        return unavailable();
    return {
        block,
        operationId,
        reads: declared.reads,
        header,
        item,
        baseUnit: item.entity.columns.find((c) => c.canonicalFieldId?.endsWith(':field.item_base_unit'))?.physicalName ?? unavailable(),
        location: link(block.roles.location),
        outLocation: link(block.roles.outLocation),
        itemTracking: item.entity.columns.find((c) => c.canonicalFieldId?.endsWith(':field.item_tracking'))?.physicalName ?? null,
        number: block.roles.trackingNumber === undefined
            ? null
            : (header.columns.find((c) => c.canonicalFieldId === block.roles.trackingNumber)?.physicalName ?? unavailable()),
        movement: movement[0],
        movementNumber: movement[0].columns.find((c) => c.canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'))?.physicalName ?? null,
    };
}
/** One posted transfer, from the append-only movements themselves. */
async function storedTransfer(client, ctx, b, subject, transactionId) {
    const c = b.movement.factStorage.fieldColumns;
    const col = (name) => q(name ?? unavailable());
    const { rows } = await client.query(`SELECT m.${col(c.itemId)}::text AS item, m.${col(c.locationId)}::text AS location, m.${col(c.unitId)} AS unit,
            trim_scale(abs(m.${col(c.quantityDelta)}))::text AS quantity, m.${col(c.quantityDelta)}>0 AS incoming,
            m.${col(c.sourceRevision)}::text AS revision,
            ${b.movementNumber ? `m.${q(b.movementNumber)}` : 'NULL::text'} AS number
       FROM ${table(b.movement)} m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
        AND m.${col(c.sourceType)}='documentStock' AND m.${col(c.sourceId)}::text=$4
      ORDER BY incoming`, [ctx.tenantId, ctx.environmentId, subject.company, transactionId]);
    if (!rows.length)
        return null;
    const [out, into] = rows;
    if (rows.length !== 2 ||
        !out ||
        !into ||
        out.incoming ||
        !into.incoming ||
        out.number !== into.number)
        return unavailable();
    return {
        revision: Number(out.revision),
        line: {
            id: subject.unitId,
            itemId: out.item,
            unitId: out.unit,
            quantity: out.quantity,
            fromLocationId: out.location,
            toLocationId: into.location,
            ...(out.number !== null && { trackingNumber: out.number }),
        },
    };
}
/**
 * UNIT-EXCHANGE-1: the last of these legs that took a unit out of stock, from
 * the movements themselves, and whether it came back; undefined when none did. The caller lists the legs
 * up to the revision a request names, so a retry finds the same one.
 */
export async function lastStockedLeg(client, ctx, b, company, legs) {
    const c = b.movement.factStorage.fieldColumns;
    const col = (name) => q(name ?? unavailable());
    const { rows } = await client.query(`SELECT DISTINCT m.${col(c.sourceId)}::text AS out FROM ${table(b.movement)} m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
        AND m.${col(c.sourceType)}='documentStock' AND m.${col(c.sourceId)}::text=ANY($4::text[])`, [
        ctx.tenantId,
        ctx.environmentId,
        company,
        legs.flatMap((l) => [l.out, l.back]),
    ]);
    const stocked = new Set(rows.map((r) => r.out));
    const last = legs.findLast((l) => stocked.has(l.out));
    return last && { leg: last.leg, back: stocked.has(last.back) };
}
/** The unit's own current declaration (its row is not locked here). */
async function currentUnit(client, ctx, b, subject) {
    // A missing, archived or other company's target leaves a null: refused below.
    // An empty link is told apart from those, because the person can fill it in.
    const target = (alias, link) => `LEFT JOIN ${table(link.entity)} ${alias} ON (${alias}.tenant_id,${alias}.environment_id,${alias}.record_id)=
         (u.tenant_id,u.environment_id,u.${q(link.column)}) AND ${alias}.archived_at IS NULL
         ${link.entity.legalEntity ? `AND ${alias}.legal_entity_id=u.legal_entity_id` : ''}`;
    const { rows } = await client.query(`SELECT u.revision::text, i.record_id::text AS item, i.${q(b.baseUnit)} AS unit,
            p.record_id::text AS location, o.record_id::text AS out,
            u.${q(b.item.column)} IS NULL AS item_empty, u.${q(b.location.column)} IS NULL AS location_empty,
            u.${q(b.outLocation.column)} IS NULL AS out_empty,
            ${b.itemTracking ? `i.${q(b.itemTracking)}` : 'NULL::text'} AS tracking,
            ${b.number ? `u.${q(b.number)}` : 'NULL::text'} AS number
       FROM ${table(b.header)} u
       ${target('i', b.item)}
       ${target('p', b.location)}
       ${target('o', b.outLocation)}
      WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4) AND u.archived_at IS NULL`, [ctx.tenantId, ctx.environmentId, subject.company, subject.unitId]);
    const row = rows[0];
    // UNIT-LINK-LATER-1: never handed over without its stock, silently or not.
    if (row?.item_empty)
        throw new CustodyBookingRefused('booking.stockItemEmpty');
    if (row?.location_empty)
        throw new CustodyBookingRefused('booking.stockLocationEmpty');
    if (row?.out_empty)
        throw new CustodyBookingRefused('booking.stockOutLocationEmpty');
    if (!row?.item || !row.unit || !row.location || !row.out)
        return unavailable();
    if (row.location === row.out)
        throw new CustodyBookingRefused('booking.stockSameLocation');
    // MOVE-IN-BOOKS-1: moved by a transfer, and its place not put right yet. It
    // would leave from the old place, and take the piece of another unit there.
    const { rows: told } = await client.query('SELECT north_star_internal.unit_place_moved($1,$2,$3) AS moved', [b.block.roles.location, subject.company, subject.unitId]);
    if (told[0].moved)
        throw new CustodyBookingRefused('booking.stockMovedElsewhere');
    // LOT-SERIAL-2: the item is followed by number, so its unit leaves under its
    // own number. Never "not tracked" without a word, never typed a second time.
    const followed = row.tracking?.endsWith(':option.item_tracking_batch') === true ||
        row.tracking?.endsWith(':option.item_tracking_unit') === true;
    if (followed && !b.number)
        throw new CustodyBookingRefused('booking.stockNumberNotLinked');
    if (followed && !row.number?.trim())
        throw new CustodyBookingRefused('booking.stockNumberEmpty');
    return {
        revision: Number(row.revision),
        line: {
            id: subject.unitId,
            itemId: row.item,
            unitId: row.unit,
            quantity: '1',
            fromLocationId: row.location,
            toLocationId: row.out,
            ...(followed && { trackingNumber: row.number }),
        },
    };
}
async function requireStillKept(client, ctx, b, subject, line) {
    const { rows } = await client.query(`SELECT u.${q(b.location.column)} IS NULL OR u.${q(b.location.column)}=$5 AS kept FROM ${table(b.header)} u
      WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4)`, [
        ctx.tenantId,
        ctx.environmentId,
        subject.company,
        subject.unitId,
        line.fromLocationId,
    ]);
    if (rows[0]?.kept === false)
        throw new CustodyBookingRefused('booking.stockKeptElsewhere');
}
/**
 * What this press moves, read under the module role. A phase that is already
 * posted reads back its own movements, so a retry signs the same bytes even
 * after the unit was edited. A Return reads the stored hand-over, never the
 * unit's current locations. Null: a Return of a unit whose hand-over moved no
 * stock (it left before its role was linked), so there is none to bring back;
 * and the way out of a unit that is own equipment.
 */
export async function readCustodyImage(client, ctx, b, subject) {
    // MADE-COST-1: own equipment is in no stock, so nothing leaves it.
    if (subject.phase === 'out' && subject.repeats === undefined) {
        const { rows } = await client.query('SELECT north_star_internal.own_equipment_stands($1,$2) AS stands', [b.header.entityId, subject.unitId]);
        if (rows[0].stands)
            return null;
    }
    let image = await storedTransfer(client, ctx, b, subject, subject.transactions[subject.phase]);
    if (!image && subject.phase === 'out') {
        image =
            subject.repeats === undefined
                ? await currentUnit(client, ctx, b, subject)
                : await storedTransfer(client, ctx, b, subject, subject.repeats);
        // MOVE-IN-BOOKS-1: a return that is taken back sends the unit out from
        // where it left. Kept elsewhere since, its piece is not there any more.
        if (image && subject.corrects === 'return')
            await requireStillKept(client, ctx, b, subject, image.line);
    }
    if (!image) {
        const sent = await storedTransfer(client, ctx, b, subject, subject.repeats ?? subject.transactions.out);
        if (!sent)
            return null;
        image = {
            revision: sent.revision,
            line: {
                ...sent.line,
                fromLocationId: sent.line.toLocationId,
                toLocationId: sent.line.fromLocationId,
            },
        };
    }
    return {
        ...image,
        digest: createHash('sha256')
            .update(canonicalize({
            bookingId: subject.bookingId,
            company: subject.company,
            effect: 'transfer',
            effectiveAt: subject.effectiveAt,
            line: { ...image.line },
            ...(subject.corrects && { corrects: subject.corrects }),
            ...(subject.leg !== null && { leg: subject.leg }),
            phase: subject.phase,
            revision: image.revision,
            unitEntity: b.header.entityId,
        }))
            .digest('hex'),
    };
}
