import { billableCents, } from '../../canonical-model/src/document-generation.js';
import { plainDecimal, } from '../../canonical-model/src/taken-billing-words.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import { LineStockStorage, lineStockMachines } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
/** What one Take's slips hold for a record, whoever asks and at what price. */
export function takenUnits(operationPayload, storage, takeOperationId, unbound = () => new Error('The release has no such slips')) {
    const binding = lineStockBindings(operationPayload).find((b) => b.operationId === takeOperationId)?.binding;
    if (!binding)
        throw unbound();
    const at = new LineStockStorage(storage);
    const machines = lineStockMachines(operationPayload, takeOperationId, binding);
    const issue = (operationPayload
        .operations ?? []).find((o) => o.operationId === binding.slip.issueOperation)
        ?.documentPosting;
    const slipLineEntityId = storage.relations.find((r) => r.relationId === issue?.lines.relation)?.sourceEntityId;
    if (!issue || !slipLineEntityId)
        throw unbound();
    const slip = at.entity(machines.slip.entityId);
    const slipLine = at.entity(slipLineEntityId);
    return {
        binding,
        at,
        slip,
        slipLineEntityId,
        async read(client, company, sourceId) {
            const found = await withModuleRuntimeRole(client, () => client.query(`SELECT sl.${at.id(slipLine)}::text AS id,
                  sl.${at.revision(slipLine)}::text AS revision,
                  sl.${at.relation(slipLine, binding.slip.hostLine)}::text AS line,
                  s.${at.column(slip, machines.slip.nameFieldId)}::text AS slip,
                  sl.${at.column(slipLine, issue.roles.unit)}::text AS unit,
                  sl.${at.relation(slipLine, issue.roles.item)}::text AS item,
                  to_char((s.${at.column(slip, machines.slip.takenAtFieldId)} + interval '1 microsecond')
                    AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS earned
             FROM ${at.table(slip)} s
             JOIN ${at.table(slipLine)} sl
               ON sl.${at.relation(slipLine, issue.lines.relation)} = s.${at.id(slip)}
              AND sl.${at.company(slipLine)} = s.${at.company(slip)}
              AND sl.tenant_id = s.tenant_id AND sl.environment_id = s.environment_id
            WHERE s.${at.relation(slip, binding.slip.host)} = $1
              AND s.${at.company(slip)} = $2::uuid
              AND s.${at.column(slip, machines.slip.stateFieldId)} = $3
            ORDER BY s.${at.column(slip, machines.slip.takenAtFieldId)}, s.${at.id(slip)},
                     sl.${at.column(slipLine, `${slipLineEntityId.replace(':entity.', ':field.')}_line_number`)}, 1`, [sourceId, company, machines.slip.taken]));
            if (!found.rows.length)
                return [];
            const out = new Map((await client.query(`SELECT line_id::text, trim_scale(quantity_out)::text AS quantity
               FROM north_star_internal.stock_line_out($1,$2::uuid[])`, [company, found.rows.map((row) => row.id)])).rows.map((row) => [row.line_id, row.quantity]));
            return found.rows.map((row) => ({
                id: row.id,
                revision: row.revision,
                lineId: row.line,
                slipName: row.slip ?? 'its slip',
                unit: row.unit ?? '',
                itemId: row.item,
                out: out.get(row.id) ?? '0',
                earnedPeriodEnd: row.earned,
            }));
        },
    };
}
export function takenSource(operationPayload, storage, lines, 
/** The line's other amounts, compared with what is billed. */
compared, unbound) {
    const { binding, at, slip, slipLineEntityId, read } = takenUnits(operationPayload, storage, lines.takeOperationId, unbound);
    if (binding.host.lines !== lines.relationId)
        throw unbound();
    const host = at.entity(binding.host.lineEntity);
    const namespace = binding.host.entity.split(':')[0];
    // An item may belong to no one company, so it is not read through `at`.
    const item = storage.entities.find((e) => e.entityId === `${namespace}:entity.item`);
    const policy = item?.columns.find((c) => c.canonicalFieldId === `${namespace}:field.item_inventory_policy`);
    if (!item || !policy)
        throw unbound();
    return {
        slipEntityId: slip.entityId,
        slipLineEntityId,
        lineCells: [
            ['price', at.column(host, lines.priceFieldId)],
            ['item', at.relation(host, binding.host.item)],
            ['ordered', at.column(host, binding.host.quantity)],
            ...(binding.host.unit
                ? [['unit', at.column(host, binding.host.unit)]]
                : []),
            ...compared.flatMap(({ fieldId, currency }, k) => [
                [`total${String(k)}`, at.column(host, fieldId)],
                ...(currency && 'fieldId' in currency && currency.on === 'line'
                    ? [[`own${String(k)}`, at.column(host, currency.fieldId)]]
                    : []),
            ]),
        ],
        async stocked(client, itemIds) {
            if (!itemIds.length)
                return new Set();
            const found = await withModuleRuntimeRole(client, () => client.query(`SELECT i.${at.id(item)}::text AS id FROM ${at.table(item)} i
            WHERE i.${at.id(item)} = ANY($1::uuid[])
              AND i."${policy.physicalName}" = $2`, [itemIds, `${namespace}:option.item_inventory_policy_stocked`]));
            return new Set(found.rows.map((row) => row.id));
        },
        read,
    };
}
/**
 * The person must be able to read the slips a bill is built from. Without it
 * the press refuses the same way whether or not slips exist: only the
 * permission is asked, nothing is read. Asked before the press opens its
 * transaction (a press never holds two connections).
 */
export async function requireSlipRead(ctx, r, slipEntityId, company, refuse) {
    // READ-RIGHT-1: the query that reads a slip, never another one of its type.
    const read = pinnedRecordReadQuery(r.view, slipEntityId);
    const allowed = read &&
        (await ctx.queryGateway.previewEligibility(r.view, read.queryId, company));
    if (allowed !== 'eligible')
        refuse('Billing what was taken needs permission to read its stock slips. Ask whoever manages roles.');
}
/** Two stored decimals as integers of one scale. */
function aligned(a, b) {
    const parts = (value) => {
        const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
        if (!match)
            throw new RangeError(`not a decimal: ${value}`);
        const fraction = match[3] ?? '';
        const digits = BigInt(match[2] + fraction);
        return { units: match[1] ? -digits : digits, scale: fraction.length };
    };
    const x = parts(a), y = parts(b);
    const scale = Math.max(x.scale, y.scale);
    return {
        left: x.units * 10n ** BigInt(scale - x.scale),
        right: y.units * 10n ** BigInt(scale - y.scale),
        scale,
    };
}
/** Compared as numbers, whatever their scale. */
export function compareDecimal(a, b) {
    const { left, right } = aligned(a, b);
    return left < right ? -1 : left > right ? 1 : 0;
}
export const sameDecimal = (a, b) => compareDecimal(a, b) === 0;
export const addDecimal = (a, b) => combined(a, b, 1n);
export const subtractDecimal = (a, b) => combined(a, b, -1n);
function combined(a, b, sign) {
    const { left, right, scale } = aligned(a, b);
    const rest = left + sign * right;
    const digits = (rest < 0n ? -rest : rest).toString().padStart(scale + 1, '0');
    const whole = digits.slice(0, digits.length - scale);
    return `${rest < 0n ? '-' : ''}${whole}${scale ? `.${digits.slice(-scale)}` : ''}`;
}
/**
 * The amount one unit is billed at, or why it cannot be: the quantity out
 * times the source line's price as read by this press.
 */
export function takenCents(unit, price) {
    if (price === null || price.trim() === '')
        return 'noPrice';
    return billableCents(unit.out, price) ?? 'invalid';
}
/** What the bill line says: "7 EA · Order 1/1", inside the field's length. */
export function takenDescription(unit, maximumLength) {
    const quantity = [plainDecimal(unit.out), unit.unit]
        .filter(Boolean)
        .join(' ');
    return [...`${quantity} · ${unit.slipName}`].slice(0, maximumLength).join('');
}
