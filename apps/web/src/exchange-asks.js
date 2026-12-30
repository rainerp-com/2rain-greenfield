import { DocumentRequestError, } from '../../../packages/runtime/src/document-gateway.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog, } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { resourceTitle, slotBinding } from './booking-task.js';
const operationOf = (view, operationId) => parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.operationId === operationId);
/** What the company wants to know of this exchange, before the yes: a refusal
 * where the two are not of one kind, or what is done to the records exchanges
 * are written down as. Null: nothing to say. */
export async function exchangeAsksWords(view, gateway, operationId, recordId, booking, company, other, words) {
    const found = await gateway.previewExchangeAsks(view, operationId, recordId, booking, company, other);
    const nameOf = (entityId, id) => words.nameOf(entityId, id).catch(() => null);
    if (found?.otherKind) {
        const { entityId, first: was, other: now } = found.otherKind;
        const type = words.typeLabel(entityId);
        const said = async (id) => {
            if (!id)
                return `has no ${type}`;
            const name = await nameOf(entityId, id);
            return name ? `is “${name}”` : `has another ${type}`;
        };
        return {
            refusal: `${words.other} ${await said(now)} and ${words.first} ${await said(was)}. Only one with the same ${type} can take its place. Choose another one.`,
        };
    }
    if (found?.makes)
        return {
            line: `This exchange is written down as one ${words.typeLabel(found.makes)} record. If it cannot be added, nothing is recorded.`,
        };
    if (!found?.undoes)
        return null;
    const { undoes } = found;
    const type = words.typeLabel(undoes.entityId);
    const action = operationOf(view, undoes.undoOperationId)?.label;
    const name = await nameOf(undoes.entityId, undoes.recordId);
    return {
        line: `This puts back what the last exchange changed, so its ${type}${name ? ` “${name}”` : ''} is called off (${action ?? 'its action'}) and no new one is written. If that exchange was carried out, finish the ${type} on its own page first: then this one gets a record of its own.`,
    };
}
/** For the page of the record that booked: each exchange with its reason. */
export async function exchangeReasonNotes(view, reasons, zone, scope, invoke, isText) {
    const notes = [];
    for (const one of reasons) {
        const binding = slotBinding(view, one.slotId);
        if (!binding)
            continue;
        const title = async (recordId) => (recordId
            ? await resourceTitle(view, binding, recordId, scope, invoke, isText).catch(() => null)
            : null) ?? 'one you cannot open';
        notes.push({
            role: binding.roleLabel,
            when: zoned(one.at, zone),
            from: await title(one.from),
            to: await title(one.to),
            reason: one.reason,
        });
    }
    return notes;
}
/** The signature places of a record that nobody signed, or whose signature was
 * voided, in one sentence, and that there is a paper this person may not open,
 * where there is one. Null: none is empty, its type has none, or this person may
 * not see its signatures. */
export async function unsignedSentence(view, documents, rootKids, record) {
    const list = (payload, key) => {
        const value = payload?.[key];
        return Array.isArray(value) ? value : [];
    };
    const places = list(view.projections.documents?.payload, 'fields').filter((field) => field.type === 'signature' &&
        field.entityId === record.entityId &&
        field.lifecycle !== 'retired');
    const page = list(view.projections.surface.payload, 'surfaces').find((one) => one.surfaceRole === 'record' &&
        one.surfaceId ===
            `${record.entityId.replace(':entity.', ':surface.')}_detail`);
    if (!places.length || !page || !record.companyId || !documents?.signatures)
        return null;
    const found = await documents
        .signatures(view, {
        surfaceId: String(page.surfaceId),
        recordId: record.recordId,
        companyId: record.companyId,
    }, rootKids)
        .catch((error) => {
        if (error instanceof DocumentRequestError &&
            (error.status === 403 || error.status === 404))
            return null;
        throw error;
    });
    if (!found)
        return null;
    const empty = places.filter((place) => !found.keptBack?.includes(String(place.fieldId)) &&
        !found.lines.some((line) => line.fieldId === place.fieldId &&
            line.outcomes.some((one) => one.kind === 'signed' &&
                !line.outcomes.some((later) => later.kind === 'voided' && later.voids === one.outcomeId))));
    // A signature that is kept from this person is not a missing one.
    const kept = places.some(({ fieldId }) => found.keptBack?.includes(String(fieldId)))
        ? 'There is a paper here that you may not open, so this page does not say whether it is signed.'
        : null;
    if (!empty.length)
        return kept && `${kept} You can still confirm.`;
    const names = empty.map(({ label }) => `“${String(label)}”`);
    return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are` : `${names[0]} is`} not signed.${kept ? ` ${kept}` : ''} You can still confirm.`;
}
