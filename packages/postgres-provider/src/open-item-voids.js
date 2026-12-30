import { BILL_AGAIN_CAPABILITY, BillAgainArguments, isLetGo, } from '../../canonical-model/src/open-item-void.js';
import { voidOf } from '../../runtime/src/bill-again-operations.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { decimalUnits, unitsDecimal, } from '../../canonical-model/src/line-stock.js';
import { laterSharesStand, voidReadsOf, } from './billed-stands.js';
import { documentPressFactory } from './document-send.js';
import { heldAboveWorth } from './held-worth.js';
import { counterpartyLockText } from './issue-locks.js';
import { OpenItemStorage } from './open-item-capability-executor.js';
import { billedTo, cell, readLines, readRecord, storedInvoiceLinks, } from './record-invoiced-read.js';
import { withTrustedRequestRead } from './request-context.js';
export const BILL_AGAIN_FACTORY = documentPressFactory({
    capabilityId: BILL_AGAIN_CAPABILITY,
    entityOf: (definition) => definition.billAgain?.entityId,
    accepts: (_definition, said) => BillAgainArguments.safeParse(said).success,
    confirmed: (input) => input,
    // BILLED-STANDS-1: it frees a share of an agreed price as a void does, so it
    // asks the same question first: shares are taken back last first.
    stands: {
        reads: voidReadsOf,
        refusal: (scope, { entityId, recordId }, mayOpen) => laterSharesStand(scope, recordId, () => inCustomersTurn(scope, entityId, recordId), { company: () => Promise.resolve(scope.company), mayOpen }, 'this is billed again'),
    },
    async write(client, grant, recordId) {
        const { rows } = await client.query('SELECT platform.open_item_bill_again($1,$2) AS result', [
            grant,
            recordId,
        ]);
        const { revision, reason } = rows[0].result;
        return { revision, metadata: {}, facts: { billAgain: reason } };
    },
});
/** The turn of the invoice's customer, before the invoice's row is locked, as
 * a void and an Issue take it. */
async function inCustomersTurn({ client, storage, view, company, }, entityId, recordId) {
    const item = voidOf(parsePinnedOperationCatalog(view.projections.operation.payload), entityId)?.item;
    if (!item)
        throw new Error(`no void is released for ${entityId}`);
    const at = new OpenItemStorage(storage).item(item);
    const scope = trustedContextForRequestRuntimeView(view);
    const { rows } = await client.query(`SELECT ${at.counterparty}::text AS party FROM ${at.table}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [scope.tenantId, scope.environmentId, recordId]);
    const party = rows[0]?.party;
    if (typeof party === 'string')
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [counterpartyLockText(scope, company, party)]);
}
const amountText = (units, scale) => {
    const [whole, fraction = ''] = unitsDecimal(units).split('.');
    return scale ? `${whole}.${fraction.padEnd(scale, '0')}` : whole;
};
export function openItemVoids(pool, queries) {
    const links = storedInvoiceLinks(pool);
    const catalogOf = (view) => parsePinnedOperationCatalog(view.projections.operation.payload);
    const said = async (view, entityId, companies, recordIds) => {
        if (!recordIds.length)
            return new Map();
        const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT * FROM platform.open_item_voids_of($1,$2::uuid[],$3::uuid[])', [entityId, companies, recordIds]));
        return new Map(rows.map((row) => [
            row.record_id,
            {
                reason: row.reason,
                again: row.bill_again ? 'bill' : 'notBilled',
                by: row.recorded_by,
                on: row.recorded_on,
                undone: row.undone_reason === null
                    ? null
                    : {
                        reason: row.undone_reason,
                        by: row.undone_by,
                        on: row.undone_on,
                    },
            },
        ]));
    };
    return {
        said,
        heldAbove: (view, company, hold) => heldAboveWorth(pool, queries, view, company, hold),
        async freed(view, company, creditId) {
            const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query(`SELECT item_id::text, line_id::text, recorded_by, recorded_on, taken_back
               FROM platform.open_item_freed_of($1::uuid[],$2::uuid[]) WHERE credit_id = $3`, [[company], [creditId], creditId]));
            const [first] = rows;
            return first
                ? {
                    by: first.recorded_by,
                    on: first.recorded_on,
                    itemId: first.item_id,
                    lineIds: rows.map((row) => row.line_id),
                    takenBack: rows.every((row) => row.taken_back),
                }
                : null;
        },
        async due(view, entityId, company, asked, only) {
            const type = voidOf(catalogOf(view), entityId);
            // Only a customer's invoice has work that is billed again.
            if (!type?.again || !type.item.lines)
                return { status: 'none' };
            const { item } = type;
            const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query(`SELECT line_id::text AS id, item_id::text AS item FROM platform.open_item_supplied_state(
                CASE WHEN $1::uuid IS NULL THEN $3::uuid[]
                  ELSE ARRAY(SELECT line_id FROM platform.open_item_supplied_of($1)) END)
              WHERE issued AND NOT released AND legal_entity_id = $2`, [asked, company, only ?? []]));
            const recordId = asked ?? rows[0]?.item;
            if (!rows.length || !recordId)
                return { status: 'none' };
            const made = new Set(rows.flatMap(({ id }) => (!only || only.includes(id) ? [id] : [])));
            if (only && made.size !== only.length)
                return { status: 'notShown' };
            try {
                const record = await readRecord(queries, view, company, {
                    entityId,
                    recordId,
                });
                const lines = await readLines(queries, view, company, item.lines.entityId, item.lines.relationId, recordId);
                const currency = record && cell(record, item.currencyFieldId);
                const mine = lines.filter((line) => made.has(line.recordId));
                // Every line or none: a list with a gap would read as the whole.
                if (!currency || mine.length !== made.size)
                    return { status: 'notShown' };
                const text = lineWordsField(view, item.lines.entityId).filter((fieldId) => fieldId !== item.posting?.counterRole.lineRoleFieldId &&
                    fieldId !== item.posting?.counterRole.lineAccountFieldId);
                return {
                    status: 'ready',
                    currency,
                    byHand: only ? 0 : lines.length - mine.length,
                    lines: mine.map((line) => {
                        const words = text
                            .map((fieldId) => line.values[fieldId])
                            .find((one) => typeof one === 'string' && one.trim() !== '');
                        return {
                            lineId: line.recordId,
                            words: typeof words === 'string' ? words.trim() : null,
                            amount: amountText(decimalUnits(cell(line, item.lines.amountFieldId) ?? '0'), item.scale),
                        };
                    }),
                };
            }
            catch {
                return { status: 'notShown' };
            }
        },
        async letGo(view, company, record) {
            const types = [...billedTo(view, record.entityId)].flatMap((entityId) => {
                const type = voidOf(catalogOf(view), entityId);
                return type?.again && type.item.lines
                    ? [{ item: type.item, lines: type.item.lines }]
                    : [];
            });
            if (!types.length)
                return [];
            const supplied = await links.linesOf(view, company, record);
            const itemIds = [...new Set(supplied.map((line) => line.itemId))];
            const found = [];
            for (const { item, lines } of types) {
                const marked = await said(view, item.entityId, [company], itemIds);
                for (const [recordId, words] of marked) {
                    if (!isLetGo(words))
                        continue;
                    try {
                        const invoice = await readRecord(queries, view, company, {
                            entityId: item.entityId,
                            recordId,
                        });
                        if (!invoice)
                            return null;
                        const wanted = new Set(supplied.flatMap((line) => line.itemId === recordId ? [line.lineId] : []));
                        const mine = (await readLines(queries, view, company, lines.entityId, lines.relationId, recordId)).filter((line) => wanted.has(line.recordId));
                        if (mine.length !== wanted.size)
                            return null;
                        found.push({
                            entityId: item.entityId,
                            recordId,
                            number: cell(invoice, item.numberFieldId) ?? '',
                            currency: cell(invoice, item.currencyFieldId) ?? '',
                            amount: amountText(mine.reduce((sum, line) => sum + decimalUnits(cell(line, lines.amountFieldId) ?? '0'), 0n), item.scale),
                            said: words,
                        });
                    }
                    catch {
                        return null;
                    }
                }
            }
            return found;
        },
    };
}
/** The text fields of a line type, required ones first: what it says. */
function lineWordsField(view, entityId) {
    const fields = catalogOfFields(view, entityId);
    return [
        ...fields.filter((field) => field.required),
        ...fields.filter((field) => !field.required),
    ].map((field) => field.fieldId);
}
function catalogOfFields(view, entityId) {
    const create = parsePinnedOperationCatalog(view.projections.operation.payload).find((one) => one.lifecycle === 'active' &&
        one.effect.kind === 'createRecordEffect' &&
        one.effect.entity.targetId === entityId);
    return (create?.inputContract?.fields ?? []).filter((field) => field.fieldKind === 'textFieldType');
}
