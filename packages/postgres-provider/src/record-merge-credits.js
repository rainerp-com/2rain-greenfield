import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { readsInvoices } from './docgen-credit.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { centsText, planReturnCredit, returnCreditBindings, } from './return-credit-plan.js';
import { withTrustedRequestTransaction } from './request-context.js';
/** Records with goods back that one look works out; more are only counted. */
const ASKED = 100;
/**
 * RETURN-CREDIT-1 with MERGE-RECORDS-1: what the customer that would be merged
 * away is still to be credited for goods that came back, on records that are
 * finished by their own stage. It is told, never refused: the goods may have
 * been settled by a credit that names no invoice line, or kept by agreement,
 * and nothing stored could ever say so. An open record blocks by itself.
 */
export async function creditsOwed(pool, queries, view, storage, duplicate, finished) {
    const context = trustedContextForRequestRuntimeView(view);
    const owed = [];
    for (const binding of returnCreditBindings(view.projections)) {
        const { credit, machines, stock } = binding;
        const party = storage.relations.find((r) => r.relationId === credit.counterpartyRelationId)?.targetEntityId;
        if (party !== duplicate.entityId)
            continue;
        const companyOf = new Map(finished.flatMap(({ entityId, recordId, holder }) => entityId === stock.host.entity && holder.company
            ? [[recordId, holder.company]]
            : []));
        if (!companyOf.size)
            continue;
        const at = new LineStockStorage(storage);
        const back = at.entity(machines.back.entityId);
        const found = await withTrustedRequestTransaction(pool, context, async (client) => {
            const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT DISTINCT ${at.relation(back, stock.return.host)}::text AS id FROM ${at.table(back)}
              WHERE ${at.relation(back, stock.return.host)} = ANY($1::uuid[])
                AND ${at.column(back, machines.back.stateFieldId)} = $2 AND ${at.archived(back)} IS NULL
              ORDER BY 1`, [[...companyOf.keys()], machines.back.returned]));
            const plans = [];
            for (const { id } of rows.slice(0, ASKED)) {
                const plan = await planReturnCredit({
                    client,
                    storage,
                    context,
                    binding,
                    company: companyOf.get(id),
                    recordId: id,
                });
                const own = plan.owed.filter((o) => o.partyId === duplicate.recordId);
                if (own.length)
                    plans.push({ id, own, invoices: plan.invoices });
            }
            return { plans, more: rows.slice(ASKED).map(({ id }) => id) };
        }, 'read committed');
        const named = async (recordId, told, amount) => {
            const label = (await readRecordLabels(queries, view, stock.host.entity, [recordId], companyOf.get(recordId))).get(recordId);
            owed.push({
                recordId,
                label: label === UNOPENABLE_RECORD ? null : label,
                told,
                amount,
            });
        };
        const reads = (id, invoices) => readsInvoices(queries, view, companyOf.get(id), binding, invoices);
        let withheld = false;
        for (const { id, own, invoices } of found.plans) {
            const told = await reads(id, invoices);
            withheld ||= !told;
            await named(id, told, told
                ? own
                    .map(({ currency, cents }) => `${currency} ${centsText(cents)}`)
                    .join(' and ')
                : null);
        }
        for (const id of found.more)
            await named(id, !withheld && (await reads(id, [])), null);
    }
    return owed;
}
