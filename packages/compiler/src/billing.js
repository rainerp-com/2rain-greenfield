import { BILLING_GENERATE_CAPABILITY, BILLING_QUOTE_CAPABILITY, BILLING_TERMS_CAPABILITY, billingEvidenceQuery, mayGiveTimeBack, rhythmProblem, } from '../../canonical-model/src/billing.js';
import { isOpenItemIssue, bindOpenItems, draftLinesProblem, } from '../../canonical-model/src/open-item.js';
import { documentGenerationsOf, UNUSED_TIME_NEEDS_BUTTON, } from '../../canonical-model/src/document-generation.js';
import { billedWithin, chargedOn, chargedTwiceProblem, generateReadsBack, withinResolves, } from '../../canonical-model/src/billing-family.js';
import { bindProgress } from '../../canonical-model/src/progress.js';
import { resolveEngineRoleSource } from '../../canonical-model/src/engine-role-source.js';
import { BILLING_PARENT_QUERY_KEY, billingPlanRoles, } from '../../canonical-model/src/billing-role-sources.js';
import { pricedByResolves } from '../../canonical-model/src/billing-priced-by.js';
import { rhythmResolves } from '../../canonical-model/src/billing-rhythm-resolves.js';
import { pausesUnseenBy, recordsPauses, stopsUndoneBy, } from '../../canonical-model/src/billing-pauses.js';
import { serviceUseProvider } from '../../canonical-model/src/service-evidence.js';
import { PRICED_LINES_NOT_SUPPLIED, pricedLineEntities, } from '../../canonical-model/src/line-pricing.js';
// Quote declarations can be compiled before sources attach. A live binding
// must resolve every dependency to a scoped, permissioned release member.
export function billingBindingProblem(def) {
    if (def.languageVersion !== 'v6')
        return;
    const plans = def.billingPlans ?? [];
    const owners = new Set(), publishers = new Set();
    // Every bound plan's quote query and terms writes sit inside the Billing
    // grants: several plans may share one grant pair, as the old names forced.
    const boundQuotes = new Set(), boundWrites = new Set(), boundGenerates = new Set(), generators = new Set();
    for (const { bindings } of plans)
        if (bindings) {
            boundQuotes.add(bindings.quoteQueryId);
            boundWrites
                .add(bindings.publishOperationId)
                .add(bindings.overrideOperationId)
                .add(bindings.assignmentOperationId);
            if (bindings.drafts)
                boundGenerates.add(bindings.drafts.generateOperationId);
        }
    for (const p of plans) {
        const b = p.bindings;
        if (!b)
            continue;
        const outer = def.queries.find((q) => q.queryId === b.quoteQueryId);
        const source = def.queries.find((q) => q.queryId === b.evidenceQueryId);
        const terms = def.queries.find((q) => q.queryId === b.termsQueryId);
        const writes = [
            b.publishOperationId,
            b.overrideOperationId,
            b.assignmentOperationId,
        ];
        const model = outer && 'readModel' in outer ? outer.readModel : null;
        // PAUSE-RENT-1: time that is said not to be charged is not charged.
        const billed = source?.sourceEntity.targetId;
        if (billed !== undefined &&
            recordsPauses(def, billed) &&
            pausesUnseenBy(def, billed).includes(p.id))
            return 'a record type that records when its booked record did not work is billed by the time it was out';
        if (billed !== undefined &&
            recordsPauses(def, billed, 'stops') &&
            stopsUndoneBy(def, billed).includes(p.id))
            return 'a record type whose charge can stop before the return is not charged for time after it';
        const selectedField = (q, fieldId) => q?.queryType === 'get' &&
            q.legalEntityScope?.cardinality === 'exactlyOne' &&
            !q.readModel &&
            q.lifecycle === 'active' &&
            q.selections.some((s) => s.field.targetId === fieldId)
            ? def.fields.find((f) => f.fieldId === fieldId &&
                f.entity.targetId === q.sourceEntity.targetId)
            : undefined;
        // Permissions are bound by their declared role, never by name: the quote
        // reads the billed record type under its own read grant (not the source
        // query's), and the three terms writes share one write grant on the terms
        // record type that is not a read.
        const declared = (permissionId) => def.permissions.find((a) => a.permissionId === permissionId && a.lifecycle === 'active');
        // Each grant is dedicated, as the old names forced: no active query but a
        // bound quote reads under the quote grant, and no operation but a bound
        // plan's terms writes holds the terms grant.
        const quotePermission = (permissionId) => declared(permissionId)?.action === 'read' &&
            declared(permissionId)?.resource.targetId ===
                source?.sourceEntity.targetId &&
            permissionId !== source?.permission.targetId &&
            !def.queries.some((q) => !boundQuotes.has(q.queryId) &&
                q.lifecycle === 'active' &&
                q.permission.targetId === permissionId);
        const termsPermissionId = def.operations.find((o) => o.operationId === b.publishOperationId)?.permission.targetId;
        const termsPermission = (permissionId) => permissionId === termsPermissionId &&
            ['create', 'update', 'transition'].includes(declared(permissionId)?.action ?? 'read') &&
            declared(permissionId)?.resource.targetId ===
                terms?.sourceEntity.targetId &&
            !def.operations.some((o) => !boundWrites.has(o.operationId) &&
                o.lifecycle === 'active' &&
                o.permission.targetId === permissionId);
        const arrears = b.arrearsSource;
        if (arrears?.kind === 'periodMeter') {
            const boundFields = [
                arrears.openingReadingFieldId,
                arrears.closingReadingFieldId,
                arrears.openingInstantFieldId,
                arrears.closingInstantFieldId,
            ];
            if (new Set(boundFields).size !== 4 ||
                ![arrears.openingReadingFieldId, arrears.closingReadingFieldId].every((id) => {
                    const type = selectedField(source, id)?.fieldType;
                    return (type?.kind === 'quantityFieldType' &&
                        type.baseUnit.targetId === arrears.unit &&
                        type.scale <= 9 &&
                        type.precision - type.scale <= 18);
                }) ||
                ![arrears.openingInstantFieldId, arrears.closingInstantFieldId].every((id) => selectedField(source, id)?.fieldType.kind === 'dateTimeFieldType') ||
                !p.components.some((c) => c.kind === 'meter') ||
                p.components.some((c) => c.kind === 'time' ||
                    (c.kind === 'meter' &&
                        (c.allowanceBasis.kind !== 'perCycle' ||
                            c.streamId !== arrears.streamId ||
                            c.unit !== arrears.unit))))
                return 'BILLING_METER_SOURCE_REQUIRED';
            // A meter rates readings: it has no commercial quantity to multiply by.
            if (p.components.some((c) => c.kind === 'fixed' && c.perQuantity))
                return 'BILLING_METER_SOURCE_REQUIRED';
        }
        // BILLING-G8: cumulative readings beside an interval or service-use
        // source, as reading and instant pairs on the billed record. A reading is
        // an exact quantity in its stream's unit, its instant a date-time; every
        // bound field is distinct and selected by the evidence query. The parse
        // already ties each declared stream to exactly one meter.
        const readings = b.meterReadings;
        if (readings) {
            const fields = readings.flatMap((m) => m.readings.flatMap((r) => [r.readingFieldId, r.instantFieldId]));
            // Under service use the return moves and the agreed end does not, so
            // a reading stamped with the agreed end would sit in the wrong cycle
            // (build review finding 4).
            if (arrears?.kind === 'periodMeter' ||
                (billingEvidenceQuery(arrears) !== undefined &&
                    readings.some((m) => m.readings.some((r) => r.instantFieldId === b.agreedInterval?.endFieldId))) ||
                new Set(fields).size !== fields.length ||
                readings.some((m) => m.readings.some((r) => {
                    const type = selectedField(source, r.readingFieldId)?.fieldType;
                    return (type?.kind !== 'quantityFieldType' ||
                        type.baseUnit.targetId !== m.unit ||
                        type.scale > 9 ||
                        type.precision - type.scale > 18 ||
                        selectedField(source, r.instantFieldId)?.fieldType.kind !==
                            'dateTimeFieldType');
                })))
                return 'BILLING_METER_SOURCE_REQUIRED';
        }
        const evidence = billingEvidenceQuery(arrears);
        if (evidence) {
            // Any read model that implements the declared service-use protocol can
            // supply actual use. The protocol's provider checks its own subject.
            const usage = def.queries.find((q) => q.queryId === evidence.queryId);
            const model = usage && 'readModel' in usage ? usage.readModel : null;
            const provider = serviceUseProvider(model?.binding);
            if (!usage ||
                !model ||
                !provider ||
                usage.queryType !== 'get' ||
                usage.legalEntityScope?.cardinality !== 'exactlyOne' ||
                model.queries.owner?.targetId !== source?.queryId ||
                usage.sourceEntity.targetId !== source?.sourceEntity.targetId ||
                provider.subjectProblem(def, usage, evidence.subjectId, p.serviceUnit))
                return 'BILLING_EVIDENCE_SOURCE_REQUIRED';
        }
        const interval = b.agreedInterval;
        // B7: a record quantity is read only where the agreed band is billed. An
        // evidence source rates its legs' quantity and a meter its readings, so a
        // record quantity bound beside either would be declared and never read.
        if (interval?.quantityFieldId !== undefined &&
            arrears !== undefined &&
            arrears.kind !== 'agreedInterval')
            return 'BILLING_SOURCE_FIELDS_REQUIRED';
        // The plan declares which source holds each commercial role, resolved
        // by declaration through the shared engine-role resolver, never by name:
        // a required text or a required link for the customer, one ISO 4217 code
        // for the currency, an instant (stored or logical) for each bound, on the
        // billed record or its parent. An optional free-text field such as notes
        // cannot bind.
        if (b.evidenceFieldId ||
            !interval ||
            outer?.queryType !== 'get' ||
            !billingPlanRoles(def, p) ||
            (arrears?.kind !== 'periodMeter' &&
                !readings &&
                p.components.some((c) => c.kind === 'meter')))
            return 'BILLING_SOURCE_FIELDS_REQUIRED';
        if (b.pricedBy &&
            !(source && pricedByResolves(def, p, source.sourceEntity.targetId)))
            return 'BILLING_PRICED_BY_UNRESOLVED';
        if (b.rhythm) {
            const problem = source
                ? (rhythmProblem(p) ??
                    (rhythmResolves(def, p, source.sourceEntity.targetId)
                        ? null
                        : 'the records and fields it asks are not those of the billed record and its customer'))
                : 'it has no billed record';
            if (problem)
                return `BILLING_RHYTHM_UNRESOLVED: ${problem}`;
        }
        if (owners.has(b.quoteQueryId) ||
            publishers.has(b.publishOperationId) ||
            outer.lifecycle !== 'active' ||
            outer.legalEntityScope?.cardinality !== 'exactlyOne' ||
            !quotePermission(outer.permission.targetId) ||
            model?.capability.targetId !== BILLING_QUOTE_CAPABILITY ||
            model.queries.evidence?.targetId !== b.evidenceQueryId ||
            !model.resultFields.explanation ||
            Object.keys(model.queries).some((key) => key !== 'evidence' && key !== BILLING_PARENT_QUERY_KEY) ||
            Object.keys(model.resultFields).length !== 1 ||
            outer.sourceEntity.targetId !== source?.sourceEntity.targetId ||
            selectedField(terms, b.termsFieldId)?.fieldType.kind !==
                'textFieldType' ||
            new Set(writes).size !== 3 ||
            writes.some((id) => {
                const op = def.operations.find((o) => o.operationId === id);
                return (publishers.has(id) ||
                    op?.effect.kind !== 'registeredCapabilityEffect' ||
                    op.effect.capability.targetId !== BILLING_TERMS_CAPABILITY ||
                    op.lifecycle !== 'active' ||
                    !termsPermission(op.permission.targetId) ||
                    op.readBack.targetId !== terms?.queryId);
            }))
            return 'Billing requires distinct registered operations and exact scoped source, terms and explanation queries under the Billing grants.';
        owners.add(b.quoteQueryId);
        writes.forEach((id) => publishers.add(id));
        if (b.drafts) {
            generators.add(b.drafts.generateOperationId);
            const problem = (withinResolves(def, p) ? undefined : 'BILLING_DRAFT_TARGET_INVALID') ??
                sharedGenerateProblem(def, plans, p) ??
                billingDraftProblem(def, p, boundGenerates);
            if (problem)
                return problem;
        }
        // CREDIT-AHEAD-1: money is promised back only where a button of the same
        // record can draft it, so no approved rule promises what nobody can give.
        if (mayGiveTimeBack(p) &&
            !documentGenerationsOf(def).some((g) => g.target.kind === 'unusedTime' &&
                g.sourceEntityId === source?.sourceEntity.targetId))
            return `BILLING_DRAFT_TARGET_INVALID: ${UNUSED_TIME_NEEDS_BUTTON}`;
    }
    const twice = chargedTwiceProblem(def);
    if (twice)
        return `BILLING_DRAFT_TARGET_INVALID: ${twice}`;
    for (const op of def.operations)
        if (op.effect.kind === 'registeredCapabilityEffect' &&
            op.effect.capability.targetId === BILLING_GENERATE_CAPABILITY &&
            !generators.has(op.operationId))
            return 'Unbound billing generate operation';
    for (const q of def.queries)
        if ('readModel' in q &&
            q.readModel?.capability.targetId === BILLING_QUOTE_CAPABILITY &&
            !owners.has(q.queryId))
            return 'Unbound billing quote query';
    for (const op of def.operations)
        if (op.effect.kind === 'registeredCapabilityEffect' &&
            op.effect.capability.targetId === BILLING_TERMS_CAPABILITY &&
            !publishers.has(op.operationId))
            return 'Unbound billing terms operation';
}
/**
 * BILLING-MANY-1 fix round 1 (D2): one Generate drafts every plan of one
 * record type that drafts onto one document type, all or nothing. So plans
 * share a Generate exactly when they bill the same record type onto the same
 * document type, and then for the same customer, in the same currency, each
 * under its own plan ID (coverage is kept per plan ID).
 * SEVERAL-UNITS-1: a plan of a line that says it is drafted with its record
 * (`within`) shares that record's Generate in the same way.
 */
function sharedGenerateProblem(def, plans, p) {
    const b = p.bindings;
    for (const other of plans) {
        const o = other.bindings;
        if (other === p || !o?.drafts)
            continue;
        const shared = o.drafts.generateOperationId === b.drafts.generateOperationId;
        const together = (billedWithin(p) || billedWithin(other)
            ? chargedOn(def, other) === chargedOn(def, p)
            : o.evidenceQueryId === b.evidenceQueryId) &&
            o.drafts.documentEntityId === b.drafts.documentEntityId;
        if (shared !== together ||
            (shared &&
                (other.id === p.id ||
                    other.currency !== p.currency ||
                    o.agreedInterval?.customerFieldId !==
                        b.agreedInterval?.customerFieldId)))
            return 'BILLING_DRAFT_TARGET_INVALID';
    }
    return undefined;
}
/**
 * BILLING-1 s3b: a plan's drafts bind to a declared receivable document type
 * with lines, resolved through its compiled issue binding (never by name).
 * Billing writes a draft's company, counterparty, currency and state, and a
 * line's parent and amount, nothing else, so every other required field or
 * link would refuse each draft at insert. The customer must be a required
 * link to the counterparty's record type: a typed code is never a party.
 * Generate is a registered operation of the generate capability that reads
 * back the plan's quote (or, shared, the quote of one plan it drafts),
 * under a dedicated create grant on the document type
 * that no other operation holds (a transition's grant is a holder too, R4).
 */
function billingDraftProblem(def, p, boundGenerates) {
    const invalid = 'BILLING_DRAFT_TARGET_INVALID';
    const b = p.bindings;
    const drafts = b.drafts;
    const bound = bindOpenItems(def);
    // TOTALS-KEPT-1: the reason is another block's, so its own words are passed
    // on instead of blaming the price rule. Counting first: a document that
    // reads what was received is refused only because counting is.
    if (bound.status !== 'bound') {
        const counting = bindProgress(def);
        if (counting.status !== 'refused')
            return `${invalid}: ${bound.message}`;
        const action = def.operations.find((o) => o.operationId === counting.subjectId);
        return `${invalid}: How lines are counted stands in the way, not the price rule. ${action ? `“${String(action.label)}”: ` : ''}${counting.message}`;
    }
    const item = [...bound.binding.operations.values()].find((binding) => isOpenItemIssue(binding) &&
        binding.item.entityId === drafts.documentEntityId);
    const document = isOpenItemIssue(item) ? item.item : undefined;
    if (!document ||
        document.direction !== 'receivable' ||
        document.side !== 'debit' ||
        !document.lines)
        return invalid;
    const lines = document.lines;
    // BILLING-RULES-REDO-1 fix lane: a drafted charge's amount is written as
    // supplied; a priced line type would store it without its rules.
    if (pricedLineEntities(def).has(lines.entityId))
        return `${invalid}: ${PRICED_LINES_NOT_SUPPLIED}`;
    const classified = draftLinesProblem(def, p, document, isOpenItemIssue(item) ? item.tax : undefined);
    if ('message' in classified)
        return `${invalid}: ${classified.message}`;
    const counterparty = def.relations.find((r) => r.relationId === document.counterpartyRelationId);
    const source = def.queries.find((q) => q.queryId === b.evidenceQueryId);
    const customer = source && b.agreedInterval
        ? resolveEngineRoleSource(def, source.sourceEntity.targetId, b.agreedInterval.customerFieldId)
        : undefined;
    if (!counterparty ||
        customer?.kind !== 'link' ||
        !customer.relation.required ||
        customer.relation.targetEntity.targetId !==
            counterparty.targetEntity.targetId)
        return invalid;
    const written = new Set([
        document.currencyFieldId,
        lines.amountFieldId,
        document.stateFieldId,
        ...classified.written,
    ]);
    const writtenLinks = new Set([
        document.counterpartyRelationId,
        lines.relationId,
    ]);
    const entities = new Set([document.entityId, lines.entityId]);
    if (def.fields.some((f) => entities.has(f.entity.targetId) &&
        f.lifecycle === 'active' &&
        f.presence === 'required' &&
        !written.has(f.fieldId)) ||
        def.relations.some((r) => entities.has(r.sourceEntity.targetId) &&
            r.lifecycle === 'active' &&
            r.required &&
            !writtenLinks.has(r.relationId)))
        return invalid;
    const op = def.operations.find((o) => o.operationId === drafts.generateOperationId);
    const permission = def.permissions.find((a) => a.permissionId === op?.permission.targetId && a.lifecycle === 'active');
    if (!op ||
        op.lifecycle !== 'active' ||
        op.effect.kind !== 'registeredCapabilityEffect' ||
        op.effect.capability.targetId !== BILLING_GENERATE_CAPABILITY ||
        !(def.billingPlans ?? []).some((plan) => plan.bindings?.drafts?.generateOperationId === op.operationId &&
            generateReadsBack(def, plan, op.readBack.targetId)) ||
        permission?.action !== 'create' ||
        permission.resource.targetId !== document.entityId ||
        def.operations.some((o) => o.lifecycle === 'active' &&
            !boundGenerates.has(o.operationId) &&
            o.permission.targetId === permission.permissionId))
        return invalid;
    return undefined;
}
