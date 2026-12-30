/**
 * SEND-MAIL-1: what Customize can offer for "Send by email", and the sentences
 * the author and the approver read. The binder in the canonical model
 * (`bindDocumentEmails`) stays the authority.
 */
import { bindDocumentEmails, documentEmailsOf, } from '../../canonical-model/src/document-email.js';
import { isTenantId } from './apply/shared.js';
import { relationLabels } from './relation-labels.js';
const rows = (def, key) => (Array.isArray(def[key]) ? def[key] : []);
const ref = (value) => String(value?.targetId);
const active = (row) => row.lifecycle !== 'retired';
export function documentEmailOffers(def) {
    const labels = relationLabels(def);
    const declared = new Set(documentEmailsOf(def).map((e) => e.entityId));
    const type = (id) => String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);
    const texts = (entityId) => rows(def, 'fields')
        .filter((f) => active(f) &&
        ref(f.entity) === entityId &&
        f.fieldType.kind === 'textFieldType')
        .map((f) => ({
        value: String(f.fieldId),
        label: `${type(entityId)}: ${String(f.label)}`,
    }));
    const inUse = rows(def, 'documentTemplatePointers').flatMap((p) => rows(def, 'documentTemplateRevisions').filter((r) => r.templateId === p.templateId && r.revisionId === p.activeRevisionId));
    // One offer for each type of customer whose account a statement layout states.
    const statements = new Map();
    for (const layout of inUse) {
        const surfaceId = layout.statementSource
            ?.accountSurfaceId;
        const account = rows(def, 'surfaces').find((s) => active(s) && surfaceId && s.surfaceId === surfaceId)?.openItemAccount;
        if (!account)
            continue;
        const customer = String(account.counterpartyEntityId);
        statements.set(customer, [
            ...(statements.get(customer) ?? []),
            { value: String(layout.templateId), label: String(layout.label) },
        ]);
    }
    const statementOffers = [...statements].map(([entityId, templates]) => ({
        entityId,
        label: `Customer statement of ${type(entityId)}`,
        templates,
        customers: [],
        addresses: texts(entityId),
        actions: [],
        stages: [],
        declared: declared.has(entityId),
    }));
    return rows(def, 'entities')
        .filter((e) => active(e) &&
        isTenantId(String(e.entityId)) &&
        e.companyOwnership === 'entityOwned')
        .flatMap((entity) => {
        const entityId = String(entity.entityId);
        const templates = inUse
            .filter((r) => r.entityId === entityId && r.documentKind !== 'label')
            .map((r) => ({ value: String(r.templateId), label: String(r.label) }));
        const machine = rows(def, 'stateMachines').find((m) => active(m) && ref(m.entity) === entityId);
        const item = rows(def, 'openItems').find((i) => i.entityId === entityId);
        if (!machine || !templates.length || item?.direction === 'payable')
            return [];
        const links = rows(def, 'relations').filter((r) => active(r) &&
            r.cardinality === 'manyToOne' &&
            r.ownership !== 'parentScopedChild' &&
            ref(r.sourceEntity) === entityId &&
            (!item || item.counterpartyRelationId === r.relationId));
        if (!links.length)
            return [];
        const moves = machine.transitions.filter(active);
        const cancelled = (state) => {
            const into = moves.filter((t) => ref(t.toState) === state);
            return into.length > 0 && into.every((t) => t.meaning === 'cancels');
        };
        const targets = [...new Set(links.map((r) => ref(r.targetEntity)))];
        return [
            {
                entityId,
                label: String(entity.label),
                templates,
                customers: links.map((r) => ({
                    value: String(r.relationId),
                    label: labels(String(r.relationId)),
                })),
                addresses: targets.flatMap(texts),
                actions: item
                    ? []
                    : rows(def, 'operations').flatMap((o) => {
                        const move = moves.find((t) => t.transitionId === ref(o.effect.transition) &&
                            t.meaning !== 'cancels');
                        return active(o) && move
                            ? [
                                {
                                    value: String(o.operationId),
                                    label: String(move.label ?? o.label ?? o.operationId),
                                },
                            ]
                            : [];
                    }),
                stages: item
                    ? []
                    : (machine.states ?? [])
                        .filter((s) => s.stateId !== ref(machine.initialState) &&
                        !cancelled(String(s.stateId)))
                        .map((s) => ({
                        value: String(s.stateId),
                        label: String(s.label),
                    })),
                declared: declared.has(entityId),
            },
        ];
    })
        .concat(statementOffers)
        .sort((a, b) => a.label.localeCompare(b.label));
}
/** Definitions are compared as they stand; one that does not bind says nothing. */
function bound(def) {
    try {
        return bindDocumentEmails(def);
    }
    catch {
        return [];
    }
}
/** Every "Send by email" added, changed or taken off, in plain words. */
export function documentEmailChangeSentences(from, to) {
    const before = documentEmailsOf(from);
    const after = documentEmailsOf(to);
    if (!before.length && !after.length)
        return [];
    const name = (def, key, id, value) => String(rows(def, key).find((row) => row[id] === value)?.label ?? value);
    const labels = relationLabels(to);
    const out = [];
    for (const email of bound(to)) {
        const { statementSurfaceId } = email;
        const declaredOn = statementSurfaceId
            ? email.counterpartyEntityId
            : email.entityId;
        const old = before.find((e) => e.entityId === declaredOn);
        const now = after.find((e) => e.entityId === declaredOn);
        if (old && JSON.stringify(old) === JSON.stringify(now))
            continue;
        const type = statementSurfaceId
            ? `the customer statement of ${name(to, 'entities', 'entityId', declaredOn)}`
            : name(to, 'entities', 'entityId', email.entityId);
        const machine = rows(to, 'stateMachines').find((m) => active(m) && ref(m.entity) === email.entityId);
        const state = (id) => String((machine?.states ?? []).find((s) => s.stateId === id)?.label ?? id);
        const gate = rows(to, 'operations').find((o) => o.operationId === email.operationId);
        const move = (machine?.transitions ?? []).find((t) => t.transitionId === ref(gate?.effect?.transition));
        const layout = rows(to, 'documentTemplateRevisions').find((r) => r.templateId === email.templateId &&
            rows(to, 'documentTemplatePointers').some((p) => p.activeRevisionId === r.revisionId));
        out.push(`${old ? 'Changes' : 'Adds'} “Send by email” on ${type}: the PDF “${String(layout?.label ?? email.templateId)}” leaves the company by email, to ${email.customerRelationId ? `the ${labels(email.customerRelationId)} of the document` : 'the customer whose account it states'}. ${email.addressFieldId
            ? `The address comes from “${name(to, 'fields', 'fieldId', email.addressFieldId)}” of the ${name(to, 'entities', 'entityId', email.counterpartyEntityId)}, and the person may type another.`
            : 'The person types the address each time.'}`, `Whoever may ${email.issued ? 'issue it' : `do “${String(move?.label ?? email.operationId)}”`} may send it, ${statementSurfaceId ? 'until a corrected edition is issued' : `while it is ${email.stateIds.map(state).join(' or ')}`}. A person reads the address, the subject, the words and the PDF and says yes to each email. Nothing is sent without that yes.`, `Each email starts with the subject “${email.subject}” and these words: “${email.words}”`, ...(email.reminders
            ? [
                `Unpaid ones are listed for a reminder ${email.reminders.days.join(', ')} days after they were due. A person reads and approves each reminder; none goes by itself. It starts with the subject “${email.reminders.subject}” and these words: “${email.reminders.words}”`,
            ]
            : []));
    }
    for (const email of before)
        if (!after.some((e) => e.entityId === email.entityId))
            out.push(`Takes “Send by email” off ${name(from, 'entities', 'entityId', email.entityId)}. An email that waits to be handed over is stopped. What was sent stays in the history.`);
    return out;
}
