import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { ofEarlierBooking, } from '../../canonical-model/src/billing-charge-set.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as quoted, } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
/** The credit lines that take some invoice lines back, each with the number of
 * its note: the issued ones, or those that stand on a draft. */
export async function creditLinesOn(client, { storage, operations, scope }, invoiceEntityId, lineIds, drafts = false) {
    const notes = [];
    if (!lineIds.length)
        return notes;
    const creditors = new Map();
    /** The stage in which a credit of each type is a draft. */
    const draftStage = new Map();
    for (const operation of operations) {
        const { credits, entityId, states } = operation.openItem?.item ?? {};
        if (entityId && states)
            draftStage.set(entityId, states.draft);
        if (credits?.invoice.entityId === invoiceEntityId)
            for (const one of credits.creditors)
                creditors.set(one.entityId, one);
    }
    const missing = () => new Error('A credit note has no storage');
    const entity = (id) => {
        const found = storage.entities.find((e) => e.entityId === id);
        if (!found?.legalEntity)
            throw missing();
        return found;
    };
    const column = (id, field) => {
        const found = entity(id).columns.find((c) => c.canonicalFieldId === field);
        if (!found)
            throw missing();
        return quoted(found.physicalName);
    };
    const link = (id) => {
        const found = storage.relations.find((r) => r.relationId === id);
        if (!found)
            throw missing();
        return quoted(found.relationColumn.physicalName);
    };
    for (const one of creditors.values()) {
        const draft = draftStage.get(one.entityId);
        const stages = drafts ? (draft === undefined ? [] : [draft]) : one.live;
        if (!stages.length)
            continue;
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT l.record_id::text AS id, h.record_id::text AS record, h.${column(one.entityId, one.numberFieldId)}::text AS number, l.${link(one.lineRelationId)}::text AS line,
                coalesce(round(l.${column(one.lines.entityId, one.lines.amountFieldId)}*100),0)::text AS cents
           FROM ${fulfillmentTable(entity(one.entityId))} h JOIN ${fulfillmentTable(entity(one.lines.entityId))} l
             ON (l.tenant_id,l.environment_id,l.${link(one.lines.relationId)})=(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${quoted(entity(one.entityId).legalEntity.column)}=$3
            AND l.${link(one.lineRelationId)}=ANY($4::uuid[]) AND h.${column(one.entityId, one.stateFieldId)}=ANY($5)
            AND h.archived_at IS NULL AND l.archived_at IS NULL ORDER BY 2,3,1`, [
            scope.tenantId,
            scope.environmentId,
            scope.company,
            [...lineIds],
            stages,
        ]));
        for (const row of rows)
            notes.push({
                entityId: one.entityId,
                recordId: row.record,
                number: row.number ?? 'A credit note',
                creditLineId: row.id,
                lineId: row.line,
                cents: BigInt(row.cents),
            });
    }
    return notes;
}
/**
 * BATCH-258 (CREDIT-PART-1 beside BILL-AT-CAP-1): what issued credit notes took
 * back of some invoice lines, in cents. A credit names the line it takes back
 * and stands from its issue until it is voided; what limits it stays the
 * database's own count (0241).
 */
export async function creditedOnLines(client, storage, operations, scope, invoiceEntityId, lineIds) {
    const notes = await creditLinesOn(client, { storage, operations, scope }, invoiceEntityId, lineIds);
    return notes.reduce((sum, { cents }) => sum + cents, 0n);
}
/** HIRE-CORRECT-1: what of other credit notes was used on some invoices. They
 * name no line, so nobody can tell what of an invoice they were for. */
export async function looseCreditsOn(client, { storage, operations, scope }, invoiceEntityId, invoiceIds) {
    const bindings = operations.flatMap(({ openItem }) => openItem?.item?.credits?.invoice.entityId === invoiceEntityId
        ? [openItem.item.credits]
        : []);
    const byLine = new Set(bindings.flatMap(({ creditors }) => creditors.map((one) => one.entityId)));
    const uses = new Map(bindings.flatMap((one) => one.uses
        .filter(({ credit }) => !byLine.has(credit.entityId))
        .map((use) => [use.application.entityId, use])));
    const missing = () => new Error('A credit note has no storage');
    const entity = (id) => storage.entities.find((e) => e.entityId === id) ?? missingEntity();
    const missingEntity = () => {
        throw missing();
    };
    const column = (id, field) => quoted((entity(id).columns.find((c) => c.canonicalFieldId === field) ??
        missingEntity()).physicalName);
    const link = (id) => quoted((storage.relations.find((r) => r.relationId === id) ?? missingEntity())
        .relationColumn.physicalName);
    const found = [];
    for (const { application, credit } of uses.values()) {
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT c.${column(credit.entityId, credit.numberFieldId)}::text AS number, round(sum(a.${column(application.entityId, application.amountFieldId)})*100)::text AS cents
           FROM ${fulfillmentTable(entity(application.entityId))} a JOIN ${fulfillmentTable(entity(credit.entityId))} c
             ON (c.tenant_id,c.environment_id,c.record_id)=(a.tenant_id,a.environment_id,a.${link(application.sourceRelationId)})
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND c.${quoted((entity(credit.entityId).legalEntity ?? missingEntity()).column)}=$3
            AND a.${link(application.targetRelationId)}=ANY($4::uuid[]) AND a.archived_at IS NULL
          GROUP BY 1 ORDER BY 1`, [scope.tenantId, scope.environmentId, scope.company, [...invoiceIds]]));
        for (const row of rows)
            found.push({ number: row.number ?? 'A credit note', cents: row.cents });
    }
    return found;
}
/** CREDIT-AHEAD-1: the supplied key of one credit line for time not used:
 * record first, so a record's own are one prefix; then the invoice line and
 * how many such credits it had, so two presses never write the same twice. */
export const unusedTimeKey = (entityId, recordId, ...line) => JSON.stringify(['$unused', entityId, recordId, ...line]);
/** The credit lines the button for time not used made for one record, not
 * voided: those issued, and those that stand on a draft or stood on one that
 * was removed. */
export async function unusedTimeCreditLines(client, company, entityId, recordId) {
    const { rows } = await client.query(`SELECT s.line_id::text AS credit_line, s.supply_key::jsonb->>3 AS invoice_line,
            (s.supply_key::jsonb->>4)::int AS count, s.issued
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s WHERE NOT s.released`, [
        DOCGEN_CAPABILITY,
        company,
        `${unusedTimeKey(entityId, recordId).slice(0, -1)},`,
    ]);
    return rows.map((row) => ({
        creditLineId: row.credit_line,
        invoiceLineId: row.invoice_line,
        count: row.count,
        issued: row.issued,
    }));
}
/**
 * CREDIT-AHEAD-1 and HIRE-CORRECT-1: which credits the charges bill again. Under a
 * rule that gives time back (`givesBack`) those of its own button; and under every
 * rule all of them on a line that billed a hand-over which was taken back
 * (`again`): such a line was too much as a whole, whoever credited it.
 */
export async function creditsByLine(client, reads, of, lines) {
    const { scope } = reads;
    const undone = new Set(lines.flatMap((line) => ofEarlierBooking(line, of.again) ? [line.lineId] : []));
    const own = new Set(of.givesBack
        ? (await unusedTimeCreditLines(client, scope.company, of.entityId, of.recordId)).map((line) => line.creditLineId)
        : []);
    const found = new Map();
    for (const credit of await creditLinesOn(client, reads, of.invoiceEntityId, lines.flatMap((line) => line.issued && !line.released ? [line.lineId] : []))) {
        const had = found.get(credit.lineId) ?? { own: 0n, other: 0n };
        had[undone.has(credit.lineId) || own.has(credit.creditLineId)
            ? 'own'
            : 'other'] += credit.cents;
        found.set(credit.lineId, had);
    }
    return found;
}
/** PAUSE-RENT-1: the same while time goes on. Later bills take off the running
 * time themselves; `credited` is what was given back of the rest (`ended`). */
export function endedStillTooMuch(over, credited) {
    const ended = BigInt(over.ended ?? '0');
    const left = credited < ended ? ended - credited : 0n;
    const cents = BigInt(over.cents) - ended + left;
    return cents > 0n
        ? { ...over, cents: String(cents), ended: String(left) }
        : null;
}
/** What is still too much once credits were given; null when they cover it. */
export function stillTooMuch(over, credited) {
    const left = BigInt(over.cents) - credited;
    return left > 0n ? { ...over, cents: String(left) } : null;
}
