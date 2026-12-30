import { noteUnreadOffer } from './unread-offers.js';
import { catalogDefinition } from './document-generation-draft.js';
import { bindOpenItems, isOpenItemIssue } from '@north-star/canonical-model';
import { isDeepStrictEqual } from 'node:util';
import { BILLING_LINE_WORDS_LIMIT } from '../../canonical-model/src/billing.js';
import { canonicalZone } from '../../canonical-model/src/date-time-field.js';
import { TAX_CODE_PATTERN, taxLineFieldIds, } from '../../canonical-model/src/document-tax.js';
import { linkTarget } from './apply/editor.js';
import { pricedByKey } from './priced-by-words.js';
import { isTenantId, localOf } from './apply/shared.js';
import { BindRatePlanSchema, billedTwiceProblem, billedWork, bindingNameOf, otherCurrency, } from './billing-binding.js';
import { chargeStagesFor } from './charge-stages.js';
import { bookingSetTargets } from './booking-set.js';
import { postingRoleLabel } from './open-item-posting.js';
import { relationLabels } from './relation-labels.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const targetOf = (value) => value && typeof value === 'object'
    ? value.targetId
    : undefined;
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
/** What prices may go by on one record type: what each tracked role hands
 * over and each link of the type, alone or with a link of that thing. */
function pricedByOffers(source, entityId, slots, relations, linkLabel) {
    const linksOf = (from) => relations.filter((r) => targetOf(r.sourceEntity) === from &&
        r.cardinality === 'manyToOne' &&
        r.ownership !== 'parentScopedChild' &&
        linkTarget(source, String(targetOf(r.targetEntity))) !== null);
    const resourceOf = (slotId) => rows(source, 'operations')
        .map((op) => op.booking)
        .find((b) => b?.slotId === slotId && b.kind === 'unit')?.resourceEntity;
    const offers = (label, item, entity) => [
        {
            id: pricedByKey({ item }),
            label: `each ${label}`,
            by: { item },
            reads: [entity],
        },
        ...linksOf(entity).map((r) => {
            const group = String(r.relationId);
            return {
                id: pricedByKey({ item, group }),
                label: `each ${label}, and each ${linkLabel(group)} of ${label}`,
                by: { item, group },
                reads: [entity, String(targetOf(r.targetEntity))],
            };
        }),
    ];
    return [
        ...slots.flatMap((slot) => {
            const resource = resourceOf(slot.id);
            return typeof resource === 'string' &&
                linkTarget(source, resource) !== null
                ? offers(slot.label, { slotId: slot.id }, resource)
                : [];
        }),
        ...linksOf(entityId).flatMap((r) => {
            const link = String(r.relationId);
            const label = linkLabel(link);
            // By the linked record alone: the group of the billed record itself.
            const target = String(targetOf(r.targetEntity));
            const [, ...withGroup] = offers(label, { link }, target);
            return [
                {
                    id: link,
                    label: `each ${label}`,
                    by: { group: link },
                    reads: [target],
                },
                ...withGroup,
            ];
        }),
    ];
}
/** Which parts of a plan take a billing time: its time and recurring fees. */
function partKinds(plan) {
    const parts = rows(plan, 'components');
    if (parts.every((c) => c.kind === 'time'))
        return {};
    return {
        kinds: Object.fromEntries(parts.map((c) => [
            String(c.id),
            c.kind === 'time'
                ? 'time'
                : c.kind === 'fixed' &&
                    c.occurrence?.kind === 'recurring'
                    ? 'fee'
                    : 'other',
        ])),
    };
}
/** The drafted choice: the member without `schemaVersion` and `ids`. */
export const BindRatePlanDraft = BindRatePlanSchema.omit({
    schemaVersion: true,
    stages: true,
    within: true,
    ids: true,
});
export function ratePlanBindingTargets(source) {
    const empty = { plans: [], billedTypes: [], invoices: [] };
    const plans = rows(source, 'billingPlans');
    if (!plans.length)
        return empty;
    const entities = new Map(rows(source, 'entities').map((e) => [String(e.entityId), e]));
    const label = (id) => String(entities.get(id)?.label ?? id);
    const has = (key, idKey, value) => rows(source, key).some((r) => r[idKey] === value);
    // R3: one binding per plan id; BILLING-MANY-1: several per billed record
    // type, each under its own name.
    const boundPlanIds = new Set(plans.filter((p) => p.bindings).map((p) => String(p.id)));
    const billed = new Map();
    for (const p of plans) {
        const b = p.bindings;
        if (!b)
            continue;
        const queryId = String(b.evidenceQueryId ?? b.quoteQueryId);
        const query = rows(source, 'queries').find((q) => q.queryId === queryId);
        if (!query)
            continue;
        const entityId = String(targetOf(query.sourceEntity));
        const entry = billed.get(entityId) ?? { names: [], work: [] };
        entry.names.push(bindingNameOf(entityId, String(b.quoteQueryId)));
        entry.work.push(billedWork(p));
        const interval = b.agreedInterval;
        if (interval)
            entry.customer = String(interval.customerFieldId);
        const drafts = b.drafts;
        if (drafts) {
            entry.invoice = String(drafts.documentEntityId);
            entry.currency = String(p.currency);
        }
        billed.set(entityId, entry);
    }
    const relations = rows(source, 'relations').filter(active);
    const fields = rows(source, 'fields').filter(active);
    const linkLabel = relationLabels(source);
    /** Record types a person can bill: built here, one company's, with a page. */
    const billable = (e) => {
        const entityId = String(e?.entityId);
        const [namespace] = entityId.split(':');
        const generated = (kind, suffix) => `${namespace}:${kind}.${localOf(entityId)}_${suffix}`;
        return (active(e) &&
            isTenantId(entityId) &&
            e.companyOwnership === 'entityOwned' &&
            has('queries', 'queryId', generated('query', 'get')) &&
            has('permissions', 'permissionId', generated('permission', 'read')) &&
            has('permissions', 'permissionId', generated('permission', 'update')) &&
            has('operations', 'operationId', generated('operation', 'update')));
    };
    // SEVERAL-UNITS-1: a line is billed with the one record it belongs to.
    /** Undefined: no line. Null: a line that cannot be billed with its record. */
    const recordOf = (id) => {
        const owners = relations.filter((r) => r.ownership === 'parentScopedChild' && targetOf(r.sourceEntity) === id);
        const [owner] = owners;
        if (!owner)
            return undefined;
        const record = String(targetOf(owner.targetEntity));
        return owners.length === 1 &&
            owner.required === true &&
            owner.cardinality === 'manyToOne' &&
            billable(entities.get(record)) &&
            !relations.some((r) => r.ownership === 'parentScopedChild' &&
                targetOf(r.sourceEntity) === record)
            ? { record, relation: String(owner.relationId) }
            : null;
    };
    /** One Generate drafts a record and its lines: one customer, invoice and
     * currency for all of them. */
    const together = (entityId) => {
        const record = recordOf(entityId)?.record ?? entityId;
        return [...billed]
            .filter(([id]) => (recordOf(id)?.record ?? id) === record)
            .map(([, entry]) => entry);
    };
    const slots = bookingSetTargets(source);
    const trackedOf = (entityId) => (slots.find((s) => s.entityId === entityId)?.roles ?? [])
        .filter((r) => r.fulfilment === 'tracked')
        .map((r) => ({ id: r.slotId, label: r.roleLabel }));
    const billedTypes = [...entities.values()]
        .filter((e) => {
        return billable(e) && recordOf(String(e.entityId)) !== null;
    })
        .map((e) => {
        const entityId = String(e.entityId);
        const bound = billed.get(entityId);
        const record = recordOf(entityId);
        const family = together(entityId);
        const customer = family.find((b) => b.customer !== undefined)?.customer;
        const invoice = family.find((b) => b.invoice !== undefined);
        const recordStages = record && chargeStagesFor(source, record.record);
        const chargeStages = chargeStagesFor(source, entityId);
        const pricedBy = pricedByOffers(source, entityId, trackedOf(entityId), relations, linkLabel);
        const own = fields.filter((f) => targetOf(f.entity) === entityId);
        const choose = (keep, of = own) => of
            .filter((f) => keep(f, (f.fieldType ?? {})))
            .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
        /** Who pays, in what currency: the record's, also for its lines. */
        const payer = record?.record ?? entityId;
        const from = (choices) => record
            ? choices.map((c) => ({
                ...c,
                label: `${c.label} (of ${label(payer)})`,
            }))
            : choices;
        const ofPayer = record
            ? fields.filter((f) => targetOf(f.entity) === payer)
            : own;
        const required = (f) => f.presence === 'required';
        return {
            entityId,
            label: String(e.label),
            customers: from([
                ...relations
                    .filter((r) => targetOf(r.sourceEntity) === payer &&
                    r.cardinality === 'manyToOne' &&
                    r.required === true &&
                    r.ownership !== 'parentScopedChild')
                    .map((r) => ({
                    id: String(r.relationId),
                    label: linkLabel(String(r.relationId)),
                    targetEntityId: String(targetOf(r.targetEntity)),
                })),
                ...(record
                    ? []
                    : choose((f, type) => required(f) && type.kind === 'textFieldType')),
            ]),
            currencies: from(choose((f, type) => required(f) &&
                type.kind === 'textFieldType' &&
                type.maximumLength === 3, ofPayer)),
            dateTimes: choose((_, type) => type.kind === 'dateTimeFieldType'),
            quantities: choose((f, type) => required(f) &&
                (type.kind === 'integerFieldType' ||
                    type.kind === 'exactDecimalFieldType' ||
                    type.kind === 'quantityFieldType')),
            texts: choose((_, type) => type.kind === 'textFieldType'),
            slots: trackedOf(entityId),
            ...(pricedBy.length && { pricedBy }),
            ...(bound && { boundAs: [...bound.names].sort() }),
            ...(customer !== undefined && { boundCustomer: customer }),
            ...(invoice && {
                boundInvoice: invoice.invoice,
                boundCurrency: invoice.currency,
            }),
            ...(bound && { bound: bound.work }),
            ...(chargeStages && { chargeStages }),
            ...(record && {
                within: {
                    ...record,
                    ...(recordStages && { stages: recordStages }),
                    label: label(record.record),
                },
            }),
        };
    })
        // A customer and a currency read different fields: a type whose only
        // required text is its currency offers no customer (FORMS-2 review).
        .filter((t) => t.customers.some((c) => t.currencies.some((currency) => currency.id !== c.id)) &&
        t.currencies.length &&
        t.dateTimes.length >= 2)
        .sort((a, b) => a.label.localeCompare(b.label));
    let invoices = [];
    try {
        const bound = bindOpenItems(catalogDefinition(source));
        const creditOf = (invoiceId) => {
            if (bound.status !== 'bound')
                return undefined;
            const item = [...bound.binding.operations.values()]
                .flatMap((b) => (isOpenItemIssue(b) ? [b.item] : []))
                .filter((i) => i.credits?.invoice.entityId === invoiceId && i.lines)
                .sort((a, b) => a.entityId.localeCompare(b.entityId))[0];
            if (!item)
                return undefined;
            const describe = `${item.lines.entityId.replace(':entity.', ':field.')}_item`;
            return {
                entityId: item.entityId,
                ...(fields.some((f) => f.fieldId === describe &&
                    f.fieldType?.kind === 'textFieldType') && { describe }),
                unusedFor: rows(source, 'documentGenerations').flatMap((g) => {
                    const target = g.target;
                    return target.kind === 'unusedTime' &&
                        target.documentEntityId === item.entityId
                        ? [String(g.sourceEntityId)]
                        : [];
                }),
            };
        };
        if (bound.status === 'bound')
            invoices = [...bound.binding.operations.values()]
                .flatMap((binding) => {
                if (!isOpenItemIssue(binding))
                    return [];
                const item = binding.item;
                const relation = relations.find((r) => r.relationId === item.counterpartyRelationId);
                const create = item.entityId.replace(':entity.', ':permission.');
                if (item.direction !== 'receivable' ||
                    item.side !== 'debit' ||
                    !item.lines ||
                    !relation ||
                    !has('permissions', 'permissionId', `${create}_create`))
                    return [];
                const counterRole = item.posting?.counterRole;
                const classifying = [
                    counterRole?.lineRoleFieldId,
                    counterRole?.lineAccountFieldId,
                    ...taxLineFieldIds(binding.tax),
                ];
                const lineTexts = fields
                    .filter((f) => targetOf(f.entity) === item.lines.entityId &&
                    f.fieldType?.kind === 'textFieldType' &&
                    Number(f.fieldType.maximumLength) >=
                        BILLING_LINE_WORDS_LIMIT &&
                    f.presence === 'optional' &&
                    !classifying.includes(String(f.fieldId)))
                    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
                    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
                return [
                    {
                        entityId: item.entityId,
                        label: label(item.entityId),
                        counterpartyEntityId: String(targetOf(relation.targetEntity)),
                        roleIds: counterRole?.lineRoleFieldId !== undefined
                            ? [...counterRole.allowedRoleIds]
                            : [],
                        taxed: binding.tax?.lineTaxCodeFieldId !== undefined,
                        ...(lineTexts.length && { lineTexts }),
                        ...(creditOf(item.entityId) && {
                            credit: creditOf(item.entityId),
                        }),
                    },
                ];
            })
                .filter((item, index, all) => all.findIndex((other) => other.entityId === item.entityId) ===
                index)
                .sort((a, b) => a.label.localeCompare(b.label));
    }
    catch {
        noteUnreadOffer();
        invoices = [];
    }
    return {
        plans: plans
            .filter((p) => !p.bindings && !boundPlanIds.has(String(p.id)))
            .map((p) => ({
            id: String(p.id),
            version: String(p.version),
            serviceUnit: String(p.serviceUnit),
            components: rows(p, 'components').map((c) => String(c.id)),
            ...partKinds(p),
            ...(billed.size && {
                bills: billedWork(p),
                currency: String(p.currency),
            }),
        })),
        billedTypes,
        invoices,
    };
}
/**
 * The `bindRatePlan` member for a listed choice, in the member's own key
 * order. Anything not listed is refused here, before apply.
 */
export function draftRatePlanBinding(targets, input) {
    const choice = BindRatePlanDraft.parse(input);
    const plan = targets.plans.find((p) => p.id === choice.plan.id && p.version === choice.plan.version);
    if (!plan)
        throw new Error(`Choose a listed rate plan version that is not bound yet${targets.plans.length ? `: ${targets.plans.map((p) => `${p.id} version ${p.version}`).join(', ')}` : ''}.`);
    const type = targets.billedTypes.find((t) => t.entityId === choice.billedType);
    if (!type)
        throw new Error('Choose a listed company-owned record type you built.');
    // BILLING-MANY-1: a billed type takes another binding only for other work
    // than its bindings bill already (apply's own check, before the advice to
    // name it), under a new name, on the same customer and invoice type.
    const nameUsed = type.boundAs?.includes(choice.binding ?? '');
    if (nameUsed && choice.binding !== undefined)
        throw new Error(`${type.label} already has a binding named "${choice.binding}"; choose another name.`);
    const twice = type.bound &&
        plan.bills &&
        billedTwiceProblem(type.label, plan.bills, type.bound);
    if (twice)
        throw new Error(twice);
    if (nameUsed)
        throw new Error(`${type.label} is billed already; name this binding, such as "fees", to bill it a second way.`);
    if (type.boundCustomer !== undefined &&
        choice.roles.customer !== type.boundCustomer)
        throw new Error(`Every binding on ${type.label} bills the same customer; choose the customer its other binding reads.`);
    if (type.boundInvoice !== undefined &&
        choice.drafts !== undefined &&
        choice.drafts.documentType !== type.boundInvoice)
        throw new Error(`Every binding on ${type.label} drafts onto one invoice type; choose the one its other binding drafts onto.`);
    if (choice.drafts !== undefined &&
        type.boundCurrency !== undefined &&
        plan.currency !== undefined &&
        plan.currency !== type.boundCurrency)
        throw new Error(otherCurrency(type.label, type.boundCurrency));
    const listed = (choices, value) => choices.some((c) => c.id === value);
    const customer = type.customers.find((c) => c.id === choice.roles.customer);
    if (!customer)
        throw new Error(`Choose a required customer link or required text field on ${type.label}.`);
    if (!listed(type.currencies, choice.roles.currency) ||
        !listed(type.dateTimes, choice.roles.start) ||
        !listed(type.dateTimes, choice.roles.end) ||
        choice.roles.start === choice.roles.end)
        throw new Error(`Choose a currency field and a different start and end date-time on ${type.label}.`);
    if (choice.roles.quantity !== undefined &&
        (choice.source.kind !== 'agreedInterval' ||
            !listed(type.quantities, choice.roles.quantity)))
        throw new Error(`Choose a required number field on ${type.label} for the quantity, only when billing by the agreed dates.`);
    // Each role reads its own field: the billing engine refuses one field in two roles.
    const named = [
        choice.roles.customer,
        choice.roles.currency,
        choice.roles.start,
        choice.roles.end,
        ...(choice.roles.quantity !== undefined ? [choice.roles.quantity] : []),
    ];
    if (new Set(named).size !== named.length)
        throw new Error(`Choose a different field on ${type.label} for each of customer, currency, start, end and quantity.`);
    if (canonicalZone(choice.roles.zone) !== choice.roles.zone)
        throw new Error('Choose a time zone by its full name, such as America/Edmonton.');
    if (choice.source.kind === 'bookingPossession' &&
        !listed(type.slots, choice.source.slotId))
        throw new Error(`Choose a tracked booking role ${type.label} owns${type.slots.length ? `: ${type.slots.map((s) => s.label).join(', ')}` : ''}.`);
    if (choice.pricedBy) {
        const { item, group } = choice.pricedBy;
        const offer = type.pricedBy?.find((o) => isDeepStrictEqual(o.by, {
            ...(item && { item }),
            ...(group !== undefined && { group }),
        }));
        if (!offer || group === choice.roles.customer)
            throw new Error(`Choose what the prices of ${type.label} go by${type.pricedBy ? `: ${type.pricedBy.map((o) => o.label).join('; ')}` : ''}.`);
        if (item &&
            'slotId' in item &&
            (choice.source.kind !== 'bookingPossession' ||
                choice.source.slotId !== item.slotId))
            throw new Error('Prices that go by what is booked need a rule that bills the actual time of that same booking, hand-over to return.');
        // The invoice says which price was used, whenever it has room for words.
        const texts = targets.invoices.find((i) => i.entityId === choice.drafts?.documentType)?.lineTexts;
        if (texts?.length && choice.drafts?.wordsField === undefined)
            throw new Error(`Name a text field of the invoice’s lines for the words that say which price was used: ${texts.map((t) => t.label).join(', ')}.`);
    }
    for (const componentId of Object.keys(choice.timing ?? {}))
        if (!plan.components.includes(componentId))
            throw new Error(`Rate plan ${plan.id} has no component ${componentId}; choose from ${plan.components.join(', ')}.`);
    if (choice.drafts) {
        const invoice = targets.invoices.find((i) => i.entityId === choice.drafts.documentType);
        if (!invoice)
            throw new Error('Choose a listed invoice type: a receivable with lines.');
        if (customer.targetEntityId !== invoice.counterpartyEntityId)
            throw new Error(`Choose a required customer link to the record the ${invoice.label} is addressed to.`);
        const { wordsField } = choice.drafts;
        if (wordsField !== undefined &&
            !listed(invoice.lineTexts ?? [], wordsField))
            throw new Error(`Choose a listed text field on the lines of ${invoice.label} for the reason of each amount.`);
        const lines = choice.drafts.lines ?? [];
        const seen = new Set();
        for (const line of lines) {
            if (!plan.components.includes(line.componentId))
                throw new Error(`Rate plan ${plan.id} has no component ${line.componentId}.`);
            if (seen.has(line.componentId))
                throw new Error(`Draft one line for component ${line.componentId}, not two.`);
            seen.add(line.componentId);
            if (line.taxCode !== undefined && !invoice.taxed)
                throw new Error(`${invoice.label} is not taxed: leave the tax code out.`);
            if (line.roleId !== undefined && !invoice.roleIds.includes(line.roleId))
                throw new Error(`Choose a posting role ${invoice.label} allows${invoice.roleIds.length ? `: ${invoice.roleIds.map(postingRoleLabel).join(', ')}` : ' (it names none)'}.`);
            const code = line.taxCode;
            if (code &&
                ('code' in code
                    ? !TAX_CODE_PATTERN.test(code.code)
                    : !listed(type.texts, code.fieldId)))
                throw new Error(`Choose a tax code of the catalog or a listed text field on ${type.label}.`);
        }
        // What the guidance promises, as apply checks it (draftLinesProblem):
        // every component names a posting role when the invoice lists roles. A tax
        // code may be left out (SALES-TAX-T3A): Issue asks for it, by the line.
        for (const componentId of plan.components) {
            const line = lines.find((l) => l.componentId === componentId);
            if (invoice.roleIds.length && line?.roleId === undefined)
                throw new Error(`${invoice.label} posts each charge to a role: choose one for ${componentId} (${invoice.roleIds.map(postingRoleLabel).join(', ')}).`);
        }
    }
    for (const [label, stages] of [
        [type.label, type.chargeStages],
        [type.within?.label, type.within?.stages],
    ])
        if (choice.drafts && stages?.states.length === 0)
            throw new Error(`The bookings of ${String(label)} are limited to stages that lead to no common one, so there is no stage to bill it in. Change those limits first.`);
    // SEVERAL-UNITS-1: several lines stand on one invoice, so each says which.
    if (type.within && choice.drafts && choice.drafts.wordsField === undefined) {
        const invoice = targets.invoices.find((i) => i.entityId === choice.drafts.documentType);
        throw new Error(invoice.lineTexts?.length
            ? `Name a text field of the invoice’s lines that says which of the ${type.label} each amount is for: ${invoice.lineTexts.map((t) => t.label).join(', ')}.`
            : `The lines of ${invoice.label} have no text that could say which of the ${type.label} an amount is for. Add an optional text field of at least ${String(BILLING_LINE_WORDS_LIMIT)} letters to them first.`);
    }
    const { quantity } = choice.roles;
    return {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        ...(choice.binding !== undefined && { binding: choice.binding }),
        plan: { id: plan.id, version: plan.version },
        billedType: type.entityId,
        roles: {
            customer: choice.roles.customer,
            currency: choice.roles.currency,
            start: choice.roles.start,
            end: choice.roles.end,
            ...(quantity !== undefined && { quantity }),
            zone: choice.roles.zone,
        },
        source: choice.source,
        ...(choice.pricedBy && { pricedBy: choice.pricedBy }),
        ...(choice.rhythm && { rhythm: choice.rhythm }),
        ...(choice.timing && { timing: choice.timing }),
        ...(choice.drafts && {
            drafts: {
                documentType: choice.drafts.documentType,
                ...(choice.drafts.lines && { lines: choice.drafts.lines }),
                ...(choice.drafts.wordsField && {
                    wordsField: choice.drafts.wordsField,
                }),
            },
        }),
        ...(choice.drafts && type.chargeStages && { stages: type.chargeStages }),
        ...(type.within && {
            within: {
                record: type.within.record,
                relation: type.within.relation,
                ...(choice.drafts &&
                    type.within.stages && { stages: type.within.stages }),
            },
        }),
    };
}
