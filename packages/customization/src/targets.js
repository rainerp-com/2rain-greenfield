import { lineLimitOffers, } from '../../canonical-model/src/approval-lines.js';
import { knownForPages } from './known-for-page.js';
import { isCompanyRule, isDrawing, } from '../../canonical-model/src/logic-block.js';
import { companyQueries, companyQueryOffers, companyQuerySourceOffers, } from '../../canonical-model/src/company-query.js';
import { isLabel } from '../../canonical-model/src/label-paper.js';
import { recordCodesOf } from '../../canonical-model/src/record-codes.js';
import { linesEditedBy } from '../../canonical-model/src/own-lines.js';
import { noteUnreadOffer, unreadOffers } from './unread-offers.js';
import { documentTaxTies, salesTaxTargets, } from './document-tax-draft.js';
import { taxRulesTargets } from './tax-rules-draft.js';
import { collectTargets } from './collect-draft.js';
import { timeBillingTargets, } from './time-billing-draft.js';
import { POSTING_RULE_ROLES, } from '@north-star/canonical-model';
import { bookingStatesTargets, } from './booking-states.js';
import { documentMatchTargets, } from './document-match-targets.js';
import { writesOffIn } from '../../canonical-model/src/write-off.js';
import { unpostedEntrances } from '../../canonical-model/src/posting-entrances.js';
import { catalogDefinition } from './catalog-definition.js';
import { madeTotalOffers } from './made-totals-draft.js';
import { bookedTimeOffers } from './booked-time-draft.js';
import { tickedButtonOffers } from './ticked-button.js';
import { drawnListOf } from '../../canonical-model/src/drawing-design.js';
import { CHANGE_KINDS, changeKindTargets } from './change-kinds/index.js';
import { paperFieldIds, stagesOf, workedFiguresOf, workedRefusal, } from '../../canonical-model/src/linked-paper.js';
import { linkedChoices, linkedLabelOf, placeToken, recordNumberFieldIds, } from '../../canonical-model/src/linked-names.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { sourceListTargets, savedViewTargets } from './source-list-targets.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import { figureAdds } from '../../canonical-model/src/figure-columns.js';
import { chargeFigureId } from '../../canonical-model/src/charge-figure-source.js';
import { listConditionValues } from '../../canonical-model/src/list-conditions.js';
import { customerDecisionStaffOnly } from '../../canonical-model/src/line-stock.js';
import { clockedLines, lineHours } from './line-hours.js';
import { timeEntriesChange, timeEntriesTargets, } from './time-clock.js';
import { workLogTargets } from './work-log.js';
import { openedRecordRemovals, openedRecordTargets, } from './opened-record.js';
import { guardMoveTargets } from './guard-move.js';
import { activeSignatureSlots, relationLinkLabel, signatureTargets, } from './signature-slot-draft.js';
import { lineFillOffers } from './line-fill.js';
import { structureTargets } from './structure.js';
import { linkedStepRemovals, linkedStepTargets, } from './linked-step.js';
import { lineStockTargets } from './line-stock-draft.js';
import { moveKindTargets } from './move-kind.js';
import { editStageTargets } from './edit-stages.js';
import { lineStockEditTargets, } from './line-stock-edit-draft.js';
import { ratePlanBindingTargets, } from './billing-binding-draft.js';
import { wordedButtons } from './line-words-draft.js';
import { billRuleButtons, stageBillTargets, } from './bill-rules-draft.js';
import { readyButtons } from './ready-to-bill-draft.js';
import { conditionButtons, } from './button-condition-draft.js';
import { pressUndoTargets } from './press-undo-draft.js';
import { lineMoveTargets } from './line-move-draft.js';
import { lineBillingTargets, shareBillingTargets, takenBillingTargets, documentGenerationTargets, } from './document-generation-draft.js';
import { slotPeriodTargets, } from './booking-slot-period.js';
import { slotStockTargets, } from './booking-slot-stock.js';
import { lifecycleActionTargets, } from './lifecycle-action.js';
import { slotLossesTargets, } from './booking-slot-losses.js';
import { slotCorrectionsTargets, } from './booking-slot-corrections.js';
import { slotLateTargets } from './booking-slot-late.js';
import { slotDatesTargets, } from './booking-slot-dates.js';
import { slotExchangeTargets, } from './booking-slot-exchange.js';
import { slotKindTargets } from './booking-slot-kind.js';
import { slotPauseTargets, } from './booking-slot-pause.js';
import { slotMomentsTargets, } from './booking-slot-moments.js';
import { slotStopTargets } from './booking-slot-stop.js';
import { bookingSlotTasksTargets, } from './booking-slot-tasks-draft.js';
import { relationLabels } from './relation-labels.js';
import { customerUploadTargets, } from './customer-link.js';
import { LEDGER_GENERAL_LEDGER_CAPABILITY } from '../../canonical-model/src/ledger-document-posting.js';
import { namesNoRecord, tierBoundary } from './apply/shared.js';
import { postingCostObjectLinks, creditInvoiceLinks, postingRoles, targetPostingShape, } from './open-item-posting.js';
import { bookingRuleTargets, } from './booking-rules.js';
import { bookingClassTargets, } from './booking-class.js';
import { bookableResourceTargets, bookingOwnerTargets, } from './booking-slot.js';
import { mapTargets } from './map-revision.js';
import { presentationTargets, } from './presentation-revision.js';
import { reportTargets, sourceReportTargets, } from './report-revision.js';
import { recordTemplateOffers, } from '@north-star/canonical-model';
import { allPopupOptions, } from '../../canonical-model/src/popup-actions.js';
import { currentLayout } from './layout-revision.js';
import { displayTypeForField } from '../../canonical-model/src/calculated-display-bindings.js';
import { unshownTotals } from './apply/place-field.js';
import { isCustomizableRecordType, isNarrowableOperationId, } from '@north-star/canonical-model';
import { bindValidationAggregate, formulaFieldType, } from '../../canonical-model/src/formula-validation-bindings.js';
import { bindLineTotals, decimalOperandType, } from '../../canonical-model/src/line-totals.js';
import { resolveValidationPath } from '../../canonical-model/src/formula-validation-path.js';
import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import { isLineEntity, isTenantId, linkableBuiltInHeader, linkableSharedBuiltIn, linkTarget, listColumnId, } from './apply.js';
import { linkedViewChoices } from './apply/list-view.js';
import { asksMore, factOffers } from './when-then.js';
function childLifecycleOffers(definition) {
    const offers = (definition.stateMachines ?? []).flatMap((machine) => {
        const entityId = String(machine.entity.targetId);
        const entity = definition.entities.find((e) => e.entityId === entityId);
        return machine.lifecycle !== 'retired' && entity && isTenantId(entityId)
            ? [
                {
                    entityId,
                    label: String(entity.label),
                    stages: machine.states.map((s) => String(s.label)),
                },
            ]
            : [];
    });
    return offers.length ? { childLifecycles: offers } : {};
}
/** The manual journals whose lines can still name a record (X21). */
export function journalCostObjectTargets(definition) {
    return (definition.operations ?? []).flatMap((op) => {
        const binding = op.documentPosting;
        const header = binding?.header;
        if (op.lifecycle === 'retired' ||
            binding?.engine !== LEDGER_GENERAL_LEDGER_CAPABILITY ||
            !namesNoRecord(binding) ||
            !header)
            return [];
        const entity = (definition.entities ?? []).find((candidate) => candidate.entityId === header.entity);
        return [
            {
                operationId: String(op.operationId),
                label: String(entity?.label ?? header.entity),
            },
        ];
    });
}
/**
 * COST-MANY-1: the owner-built record types that can still collect costs:
 * owned by a company, opened by name, and not already collecting them. The
 * type keeps its place when another one collects costs too.
 */
export function costObjectTargets(definition) {
    const collecting = new Set((definition.costObjects ?? []).map((c) => c.entityId));
    return (definition.entities ?? []).flatMap((entity) => entity.lifecycle !== 'retired' &&
        isTenantId(String(entity.entityId)) &&
        !collecting.has(entity.entityId) &&
        !isLineEntity(definition, String(entity.entityId)) &&
        linkTarget(definition, String(entity.entityId))?.companyOwned
        ? [{ entityId: String(entity.entityId), label: String(entity.label) }]
        : []);
}
const eligible = isCustomizableRecordType;
/** Each line table's record type and the link to it. */
const lineParents = (definition) => new Map((definition.relations ?? [])
    .filter((r) => r.ownership === 'parentScopedChild' && r.lifecycle !== 'retired')
    .map((r) => [
    r.sourceEntity.targetId,
    {
        entityId: String(r.targetEntity.targetId),
        relationId: String(r.relationId),
    },
]));
/**
 * CUSTOMIZE-OPEN-1: the record types a person may change, alone. A page that
 * needs one type's label reads this and not `customizationTargets`, which
 * works out what every kind of change could be pointed at (3 s with ten
 * record types).
 */
export function customizableRecordTypes(definition) {
    const parents = lineParents(definition);
    return definition.entities
        .filter((entity) => eligible(String(entity.entityId)))
        .map((entity) => ({
        entityId: String(entity.entityId),
        label: String(entity.label),
        tenantAuthored: isTenantId(String(entity.entityId)),
        ...(parents.has(entity.entityId)
            ? { parent: parents.get(entity.entityId) }
            : {}),
    }))
        .sort((left, right) => left.label.localeCompare(right.label));
}
/** The documents, customer links and signatures alone (BATCH-258): a contract
 * drafted over a design still being changed asks for nothing else, and every
 * other list of a large design takes seconds. */
export function documentOffers(definition) {
    const entityLabel = new Map(definition.entities.map((entity) => [
        String(entity.entityId),
        String(entity.label),
    ]));
    const recordQueryIds = new Set(definition.surfaces
        .filter((surface) => surface.surfaceRole === 'record' && surface.lifecycle === 'active')
        .map((surface) => surface.dataSource?.targetId));
    const recordNumbers = recordNumberFieldIds(definition);
    const printedNow = JSON.stringify((definition.documentTemplateRevisions ?? []).map(({ layout }) => layout));
    const queryChoices = (query) => ({
        queryId: String(query.queryId),
        fields: (query.selections ?? []).flatMap(({ field }) => {
            const member = definition.fields.find(({ fieldId }) => fieldId === field?.targetId);
            return member?.lifecycle === 'active' &&
                ['public', 'internal'].includes(String(member.classification)) &&
                // PAPER-NAMES-1: another record's number says nothing on a paper; a
                // template that already prints one can still be opened.
                (!recordNumbers.has(String(member.fieldId)) ||
                    printedNow.includes(String(member.fieldId)))
                ? [
                    {
                        fieldId: String(member.fieldId),
                        label: String(member.label),
                        kind: String(member.fieldType.kind),
                    },
                ]
                : [];
        }),
    });
    const recordQueries = definition.queries.filter((query) => query.tier === 'q0' &&
        query.lifecycle === 'active' &&
        !query.readModel &&
        query.filter?.kind === 'booleanPredicate' &&
        query.filter?.value === true &&
        (query.parameters ?? []).length ===
            (query.legalEntityScope ? 1 : 0));
    // PAPER-NAMES-1: fields of the records a record of this type links to.
    const placesOf = new Map();
    const linkNames = new Map();
    const linkName = (relationId) => {
        let name = linkNames.get(relationId);
        if (name === undefined)
            linkNames.set(relationId, (name = relationLinkLabel(definition, relationId)));
        return name;
    };
    const names = (query, company) => {
        const entityId = String(query.sourceEntity.targetId);
        const key = `${entityId} ${String(company)}`;
        let found = placesOf.get(key);
        if (!found)
            placesOf.set(key, (found = linkedChoices(definition, entityId, company, linkName).map((one) => ({
                fieldId: placeToken(one),
                label: one.label,
                kind: one.kind,
                place: { fieldId: one.fieldId, via: one.via },
            }))));
        return found.length ? { names: found } : {};
    };
    // PAPERS-LINKED-1: what a get works out, offered as the compiler admits it.
    const workedChoices = (query) => {
        const v6 = definition;
        const read = query;
        const declared = [
            v6.rollups,
            v6.derivedTotals,
            v6.calculatedDisplayFields,
        ].flatMap((all) => (all ?? []).filter(({ entityId }) => entityId === read.sourceEntity.targetId));
        if (!declared.length)
            return [];
        const figures = workedFiguresOf(v6, read);
        return typeof figures === 'string'
            ? []
            : declared
                .filter(({ fieldId }) => workedRefusal(v6, read, figures, fieldId, null) === null)
                .map(({ fieldId, label }) => ({ fieldId, label, kind: 'worked' }));
    };
    const listsOf = (relation, company, name) => {
        const childId = String(relation.sourceEntity.targetId);
        const stages = stagesOf({
            stateMachines: definition.stateMachines ?? [],
        }, childId)?.states;
        return recordQueries
            .filter((query) => query.queryType === 'list' &&
            query.sourceEntity.targetId === childId &&
            (company === null || Boolean(query.legalEntityScope) === company))
            .map((query) => ({
            ...queryChoices(query),
            ...names(query, Boolean(query.legalEntityScope)),
            relationId: String(relation.relationId),
            label: name(childId),
            ...(stages && { stages }),
        }))
            .filter(({ fields }) => fields.length);
    };
    const linkedTables = (entityId) => {
        const company = recordQueries.some((query) => query.queryType === 'get' &&
            query.sourceEntity.targetId === entityId &&
            query.legalEntityScope);
        const to = (target, owned) => (definition.relations ?? []).filter((relation) => relation.lifecycle === 'active' &&
            relation.targetEntity.targetId === target &&
            (relation.ownership === 'reference' ||
                (owned && relation.ownership === 'parentScopedChild')));
        return to(entityId, false).flatMap((relation) => listsOf(relation, company, (childId) => `${entityLabel.get(childId) ?? childId} (${relationLinkLabel(definition, String(relation.relationId))})`).map((table) => ({
            ...table,
            lines: to(String(relation.sourceEntity.targetId), true).flatMap((under) => listsOf(under, company, (childId) => entityLabel.get(childId) ?? childId)),
        })));
    };
    const coded = new Set(recordCodesOf(definition).map((one) => one.entityId));
    const documentTemplateTargets = definition.languageVersion === 'v6'
        ? definition.entities.flatMap((entity) => {
            const entityId = String(entity.entityId);
            const label = String(entity.label);
            if (entity.lifecycle !== 'active' ||
                !definition.queries.some((query) => query.queryType === 'get' &&
                    query.tier === 'q0' &&
                    query.lifecycle === 'active' &&
                    recordQueryIds.has(query.queryId) &&
                    query.sourceEntity.targetId === entityId))
                return [];
            const queries = recordQueries
                .filter((query) => query.queryType === 'get' &&
                query.sourceEntity.targetId === entityId)
                .map((query) => {
                const worked = workedChoices(query);
                return {
                    ...queryChoices(query),
                    ...names(query, Boolean(query.legalEntityScope)),
                    ...(worked.length && { worked }),
                };
            })
                .filter(({ fields }) => fields.some(({ kind }) => kind === 'textFieldType' || kind === 'integerFieldType'));
            if (!queries.length)
                return [];
            const linked = linkedTables(entityId);
            const tables = (definition.relations ?? []).flatMap((relation) => {
                if (relation.ownership !== 'parentScopedChild' ||
                    relation.lifecycle !== 'active' ||
                    relation.targetEntity.targetId !== entityId)
                    return [];
                const childId = String(relation.sourceEntity.targetId);
                return recordQueries
                    .filter((query) => query.queryType === 'list' &&
                    query.sourceEntity.targetId === childId)
                    .map((query) => ({
                    ...queryChoices(query),
                    ...names(query, Boolean(query.legalEntityScope)),
                    relationId: String(relation.relationId),
                    label: entityLabel.get(childId) ?? childId,
                }))
                    .filter(({ fields }) => fields.length);
            });
            const templates = (definition.documentTemplateRevisions ?? []).filter((revision) => revision.entityId === entityId &&
                definition.documentTemplatePointers?.some(({ activeRevisionId }) => activeRevisionId === revision.revisionId));
            const linkedPublications = (definition.customerLinks ?? [])
                .flatMap((l) => l.entityId === entityId && l.purpose.revisionId !== undefined
                ? [{ ...l, revisionId: l.purpose.revisionId }]
                : [])
                .map((l) => ({
                revisionId: l.revisionId,
                definitionId: l.definitionId,
                label: l.label,
            }));
            return [
                {
                    entityId,
                    label,
                    queries,
                    tables,
                    ...(linked.length && { linked }),
                    templates,
                    ...(coded.has(entityId) && { codes: true }),
                    ...(linkedPublications.length ? { linkedPublications } : {}),
                },
            ];
        })
        : [];
    const customerLinkTargets = documentTemplateTargets.flatMap((target) => {
        const recipients = (definition.relations ?? []).flatMap((r) => r.lifecycle === 'active' &&
            r.ownership === 'reference' &&
            Boolean(r.recipientScope) &&
            r.cardinality === 'manyToOne' &&
            r.sourceEntity.targetId === target.entityId
            ? [
                {
                    relationId: String(r.relationId),
                    label: String(entityLabel.get(String(r.targetEntity.targetId)) ??
                        r.relationId),
                },
            ]
            : []);
        if (!recipients.length)
            return [];
        return target.templates
            .filter((t) => !isLabel(t) &&
            recordQueries.some((q) => q.queryId === t.headerQueryId && q.legalEntityScope))
            .map((t) => ({
            entityId: target.entityId,
            label: target.label,
            templateId: t.templateId,
            revisionId: t.revisionId,
            publication: t.label,
            recipients,
            ...(decisionMoves(definition, target.entityId).length
                ? { moves: decisionMoves(definition, target.entityId) }
                : {}),
            ...signatureSlots(definition, target.entityId, t.templateId),
            fields: paperFieldIds(definition, t).map((id) => ({
                id,
                label: String(linkedLabelOf(t, id) ??
                    definition.fields.find((f) => f.fieldId === id)?.label ??
                    target.queries
                        .flatMap(({ worked }) => worked ?? [])
                        .find(({ fieldId }) => fieldId === id)?.label ??
                    id),
            })),
        }));
    });
    return {
        ...(customerLinkTargets.length
            ? {
                customerLinkTargets,
                signatureTargets: signatureTargets(definition, customerLinkTargets),
            }
            : {}),
        ...(documentTemplateTargets.length > 0 ? { documentTemplateTargets } : {}),
    };
}
/** Every level, also below an object that is itself frozen already: the page
 * of everybody who opens Customize reads these same lists. */
function freezeWhole(value, seen) {
    if (typeof value !== 'object' || value === null || seen.has(value))
        return;
    seen.add(value);
    Object.freeze(value);
    for (const entry of Object.values(value))
        freezeWhole(entry, seen);
}
/**
 * APP-SIZE-1: what `customizationTargets` offers on one design, frozen, and
 * whether every form of it could be read. A caller that keeps the offers of a
 * live design keeps only whole ones: an error that passes must not hide a form
 * for as long as the release is live. They name nobody: who asks, and what
 * they may do, is added to them outside, at each opening.
 */
export function readOffers(definition) {
    const before = unreadOffers();
    const targets = customizationTargets(definition);
    freezeWhole(targets, new Set());
    return { targets, whole: unreadOffers() === before };
}
/** LINES-FOLLOW-1: the tables of lines of the record types a company built. */
function ownLineActions(definition, labels) {
    const found = (definition.operations ?? []).flatMap((operation) => {
        const id = String(operation.operationId);
        const table = operation.lifecycle === 'active' ? linesEditedBy(definition, id) : null;
        return table !== null && isTenantId(table)
            ? [{ id, label: labels.get(table) ?? table }]
            : [];
    });
    return found.length ? { ownLineActions: found } : {};
}
export function customizationTargets(definition) {
    const entityLabel = new Map(definition.entities.map((entity) => [
        String(entity.entityId),
        String(entity.label),
    ]));
    const parents = lineParents(definition);
    const recordTypes = customizableRecordTypes(definition);
    const recordQueryIds = new Set(definition.surfaces
        .filter((surface) => surface.surfaceRole === 'record' && surface.lifecycle === 'active')
        .map((surface) => surface.dataSource?.targetId));
    const documentEntityIds = new Set(definition.queries
        .filter((query) => query.queryType === 'get' &&
        query.tier === 'q0' &&
        query.lifecycle === 'active' &&
        !query.readModel &&
        recordQueryIds.has(query.queryId))
        .map((query) => query.sourceEntity?.targetId));
    const documentTargets = definition.entities
        .filter((entity) => entity.lifecycle === 'active' && documentEntityIds.has(entity.entityId))
        .map((entity) => ({
        entityId: String(entity.entityId),
        label: String(entity.label),
    }))
        .sort((left, right) => left.label.localeCompare(right.label));
    const documentFields = (definition.documentFields ?? [])
        .filter((field) => field.lifecycle !== 'retired' && field.type !== 'signature')
        .map((field) => ({
        entityId: String(field.entityId),
        fieldId: String(field.fieldId),
        label: String(field.label),
    }));
    const validationTargets = definition.languageVersion === 'v6'
        ? recordTypes.flatMap(({ entityId, label }) => {
            const operationIds = (definition.operations ?? []).flatMap((operation) => {
                const effect = operation.effect;
                return operation.lifecycle === 'active' &&
                    operation.tier === 'o0' &&
                    (effect?.kind === 'createRecordEffect' ||
                        effect?.kind === 'updateRecordEffect') &&
                    effect.entity?.targetId === entityId
                    ? [String(operation.operationId)]
                    : [];
            });
            if (!operationIds.length)
                return [];
            const fields = definition.fields.flatMap((field) => {
                if (field.entity?.targetId !== entityId ||
                    field.lifecycle !== 'active' ||
                    (field.classification !== 'public' &&
                        field.classification !== 'internal'))
                    return [];
                const valueType = formulaFieldType(field, definition);
                return valueType
                    ? [
                        {
                            fieldId: String(field.fieldId),
                            label: String(field.label),
                            valueType,
                        },
                    ]
                    : [];
            });
            const relatedFields = (definition.relations ?? []).flatMap((relation) => {
                if (relation.sourceEntity?.targetId !==
                    entityId)
                    return [];
                const relationId = String(relation.relationId);
                const targetId = relation.targetEntity
                    ?.targetId;
                return definition.fields.flatMap((field) => {
                    if (field.entity?.targetId !== targetId)
                        return [];
                    const path = resolveValidationPath({
                        schemaVersion: VALIDATION_NODE_VERSION,
                        kind: 'path',
                        relationIds: [relationId],
                        fieldId: String(field.fieldId),
                    }, entityId, definition);
                    const valueType = path &&
                        formulaFieldType(path.field, definition);
                    if (!path || !valueType)
                        return [];
                    const relationLabel = (relationId.split(':relation.')[1] ?? relationId).replaceAll('_', ' ');
                    return [
                        {
                            relationId,
                            fieldId: path.field.fieldId,
                            label: `${entityLabel.get(String(targetId)) ?? relationLabel} · ${path.field.label} (${relationLabel})`,
                            valueType,
                        },
                    ];
                });
            });
            // G13: the record's totals a rule can compare a field with.
            const totals = (definition.rollups ??
                []).flatMap((rollup) => {
                if (rollup.entityId !== entityId)
                    return [];
                const bound = bindValidationAggregate(definition, entityId, String(rollup.fieldId));
                return bound && typeof bound !== 'string'
                    ? [
                        {
                            fieldId: bound.fieldId,
                            label: String(rollup.label),
                            valueType: bound.valueType,
                        },
                    ]
                    : [];
            });
            // FAB-GAPS-2: what a division reads, typed as the binder types an
            // operand: stored-currency money, totals and derived totals too.
            const bound = bindLineTotals(definition);
            const totalTypes = bound.status === 'bound'
                ? bound.binding.totalTypes
                : new Map();
            const ratioOperands = [
                ...definition.fields.flatMap((field) => {
                    if (field.entity?.targetId !== entityId ||
                        field.lifecycle !== 'active' ||
                        (field.classification !== 'public' &&
                            field.classification !== 'internal'))
                        return [];
                    const type = decimalOperandType(definition, field);
                    return type
                        ? [
                            {
                                fieldId: String(field.fieldId),
                                label: String(field.label),
                                valueType: { kind: 'decimal', ...type },
                                total: false,
                            },
                        ]
                        : [];
                }),
                ...[
                    ...(definition.rollups ??
                        []),
                    ...(definition
                        .derivedTotals ?? []),
                ].flatMap((total) => {
                    const type = totalTypes.get(String(total.fieldId));
                    return total.entityId === entityId && type
                        ? [
                            {
                                fieldId: String(total.fieldId),
                                label: String(total.label),
                                valueType: { kind: 'decimal', ...type },
                                total: true,
                            },
                        ]
                        : [];
                }),
            ];
            // FACTS-OF-DATES-1: or a date of them, for a time between two dates.
            const datedField = (field) => field.fieldType?.kind === 'dateFieldType' ||
                (definition
                    .dateTimeFields ?? []).some(({ fieldId }) => fieldId === field.fieldId)
                ? true
                : undefined;
            // G16-LINKED-READS-S2: a stored value reads a number of the
            // record's own header (its parent link) and no other link.
            const computedTotals = new Set([
                ...(definition.rollups ??
                    []),
                ...(definition
                    .derivedTotals ?? []),
            ].map((total) => String(total.fieldId)));
            const headerFields = (definition.relations ?? []).flatMap((relation) => {
                if (relation.sourceEntity?.targetId !==
                    entityId ||
                    relation.ownership !== 'parentScopedChild' ||
                    relation.lifecycle !== 'active')
                    return [];
                const headerId = relation.targetEntity
                    ?.targetId;
                if (headerId === entityId)
                    return [];
                return definition.fields.flatMap((field) => {
                    if (field.entity?.targetId !== headerId ||
                        field.lifecycle !== 'active' ||
                        (field.classification !== 'public' &&
                            field.classification !== 'internal') ||
                        computedTotals.has(String(field.fieldId)))
                        return [];
                    const type = decimalOperandType(definition, field);
                    const date = datedField(field);
                    return (type && type.currency === null) || date
                        ? [
                            {
                                relationId: String(relation.relationId),
                                fieldId: String(field.fieldId),
                                label: String(field.label),
                                ...(date ? { date } : {}),
                            },
                        ]
                        : [];
                });
            });
            // UNIVERSAL-CALCULATIONS-2 (a): the numbers of each record this
            // record links to (a reference link), read by a stored formula.
            const linkLabel = relationLabels(definition);
            const linkFields = (definition.relations ?? []).flatMap((relation) => {
                if (relation.sourceEntity?.targetId !==
                    entityId ||
                    relation.ownership !== 'reference' ||
                    relation.cardinality !== 'manyToOne' ||
                    relation.lifecycle !== 'active')
                    return [];
                const linkedId = relation.targetEntity
                    ?.targetId;
                const link = linkLabel(String(relation.relationId));
                return definition.fields.flatMap((field) => {
                    if (field.entity?.targetId !== linkedId ||
                        field.lifecycle !== 'active' ||
                        (field.classification !== 'public' &&
                            field.classification !== 'internal') ||
                        computedTotals.has(String(field.fieldId)))
                        return [];
                    const type = decimalOperandType(definition, field);
                    const date = datedField(field);
                    return (type && type.currency === null) || date
                        ? [
                            {
                                relationId: String(relation.relationId),
                                link,
                                fieldId: String(field.fieldId),
                                label: String(field.label),
                                ...(date ? { date } : {}),
                            },
                        ]
                        : [];
                });
            });
            // UNIVERSAL-CALCULATIONS-2 (b): the numbers of the records each
            // collection of this record holds (a line table, or the records
            // linking to it), totalled inside a formula.
            const workedOut = new Set((definition
                .derivedDecimals ?? []).map((entry) => entry.fieldId));
            const collections = (definition.relations ?? []).flatMap((relation) => {
                if (relation.targetEntity?.targetId !==
                    entityId ||
                    relation.cardinality !== 'manyToOne' ||
                    relation.lifecycle !== 'active' ||
                    (relation.ownership !== 'parentScopedChild' &&
                        relation.ownership !== 'reference'))
                    return [];
                const sourceId = String(relation.sourceEntity?.targetId);
                if (sourceId === entityId)
                    return [];
                const collection = entityLabel.get(sourceId) ?? sourceId;
                return definition.fields.flatMap((field) => {
                    if (field.entity?.targetId !== sourceId ||
                        field.lifecycle !== 'active' ||
                        (field.classification !== 'public' &&
                            field.classification !== 'internal'))
                        return [];
                    const type = decimalOperandType(definition, field);
                    return type
                        ? [
                            {
                                relationId: String(relation.relationId),
                                collection,
                                fieldId: String(field.fieldId),
                                label: String(field.label),
                                // A total adds up a value every row has.
                                ...(field.presence === 'required' ||
                                    workedOut.has(field.fieldId)
                                    ? {}
                                    : { optional: true }),
                            },
                        ]
                        : [];
                });
            });
            const facts = factOffers(definition, entityId, linkLabel);
            return fields.length || asksMore(facts)
                ? [
                    {
                        ...(collections.length ? { collections } : {}),
                        entityId,
                        label,
                        operationIds,
                        fields,
                        ratioOperands,
                        ...(relatedFields.length ? { relatedFields } : {}),
                        ...(headerFields.length ? { headerFields } : {}),
                        ...(linkFields.length ? { linkFields } : {}),
                        ...(totals.length ? { totals } : {}),
                        ...(asksMore(facts) ? { facts } : {}),
                    },
                ]
                : [];
        })
        : [];
    const unshown = unshownTotals(definition).map((total) => ({
        ...total,
        recordType: entityLabel.get(total.entityId) ?? total.entityId,
    }));
    const calculatedDisplayTargets = [];
    if (definition.languageVersion === 'v6') {
        const surfaces = definition.surfaces.flatMap((surface) => {
            const kind = surface.surfaceRole;
            if ((kind !== 'list' && kind !== 'record') ||
                surface.lifecycle !== 'active')
                return [];
            const query = definition.queries.find((query) => query.lifecycle === 'active' &&
                query.queryId ===
                    surface.dataSource?.targetId &&
                !query.readModel &&
                query.tier === 'q0' &&
                query.queryType === (kind === 'record' ? 'get' : 'list'));
            if (!query)
                return [];
            const entityId = String(query.sourceEntity.targetId);
            const declared = kind === 'list'
                ? surface.list?.columns
                : surface.composition?.fields;
            const columns = declared ??
                (isTenantId(entityId) && parents.has(entityId)
                    ? query.selections
                    : undefined);
            if (!Array.isArray(columns))
                return [];
            const surfaceId = String(surface.surfaceId);
            const used = (definition.calculatedDisplayFields ?? []).filter(({ displaySinks }) => displaySinks.some((sink) => sink.surfaceId === surfaceId)).length;
            if (columns.length + used >= (kind === 'list' ? 16 : 48) ||
                columns.some(({ orderKey }) => Number(orderKey) + used >= 1_000_000))
                return [];
            const fields = query.selections.map(({ field }) => field.targetId);
            return [
                {
                    kind,
                    surfaceId,
                    label: String(surface.label),
                    entityId: String(query.sourceEntity.targetId),
                    fields,
                },
            ];
        });
        for (const record of surfaces.filter(({ kind }) => kind === 'record')) {
            const fields = definition.fields.flatMap((field) => {
                if (!record.fields.includes(String(field.fieldId)) ||
                    field.lifecycle !== 'active')
                    return [];
                const valueType = displayTypeForField(field, definition);
                return valueType
                    ? [
                        {
                            fieldId: String(field.fieldId),
                            label: String(field.label),
                            valueType,
                        },
                    ]
                    : [];
            });
            if (fields.length)
                calculatedDisplayTargets.push({
                    entityId: record.entityId,
                    label: record.label,
                    recordSurfaceId: record.surfaceId,
                    fields,
                    lists: surfaces.filter(({ kind, entityId, fields: listFields }) => kind === 'list' &&
                        entityId === record.entityId &&
                        fields.some(({ fieldId }) => listFields.includes(fieldId))),
                });
        }
    }
    const choiceFields = definition.fields
        .filter((field) => isTenantId(String(field.fieldId)) &&
        field.fieldType.kind === 'enumFieldType')
        .map((field) => ({
        fieldId: String(field.fieldId),
        label: `${entityLabel.get(String(field.entity.targetId)) ?? ''} — ${String(field.label)}`,
        options: field.fieldType.options
            .slice()
            .sort((left, right) => Number(left.orderKey) - Number(right.orderKey))
            .map((option) => String(option.label)),
    }))
        .sort((left, right) => left.label.localeCompare(right.label));
    const queryEntity = new Map(definition.queries.map((query) => [
        String(query.queryId),
        String(query.sourceEntity?.targetId ?? ''),
    ]));
    const forms = definition.surfaces
        .filter((surface) => surface.surfaceRole === 'form' && !surface.layouts)
        .map((surface) => {
        const fields = (surface.documentEditor
            ?.headerFields ??
            surface.form?.fields ??
            []);
        return {
            surfaceId: String(surface.surfaceId),
            label: String(surface.label),
            fields: fields
                .filter((field) => isTenantId(String(field.fieldId)))
                .map((field) => ({
                fieldId: String(field.fieldId),
                label: String(field.label),
                upFront: field.disclosure !== 'more',
            })),
        };
    })
        .filter((form) => form.fields.length > 0);
    // Once for the whole design (`engine-sources.ts`), not once for each list.
    const catalogue = engineCatalogue(definition);
    const figuresOffered = (query, entityId, list) => query?.legalEntityScope?.cardinality === 'exactlyOne'
        ? (catalogue.figuresOf.get(entityId) ?? []).filter(
        // Once: the older spelling of a figure is that figure.
        ({ figureId }) => figureId !== chargeFigureId(entityId) ||
            !(list?.columns ?? []).some(({ charge }) => charge))
        : [];
    const availableColumns = (surface) => {
        const query = definition.queries.find((q) => q.queryId === surface.dataSource.targetId);
        const entityId = query?.sourceEntity?.targetId;
        const columns = (surface.list?.columns ??
            (query?.selections ?? []).map((selection) => {
                const fieldId = selection.field.targetId;
                return {
                    field: fieldId,
                    label: definition.fields.find((field) => field.fieldId === fieldId)
                        ?.label,
                    orderKey: selection.orderKey,
                };
            }))
            .slice()
            .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
            .map((c) => ({ fieldId: String(c.field), label: String(c.label) }));
        return [
            ...columns,
            // SMART-LIST-1: figures an engine declares of these records.
            ...figuresOffered(query, String(entityId), surface.list)
                .filter(({ figureId }) => !columns.some((c) => c.fieldId === figureId))
                .map(({ figureId, label }) => ({
                fieldId: figureId,
                label,
                hidden: true,
            })),
            ...definition.fields
                .filter((f) => f.entity.targetId === entityId &&
                !columns.some((c) => c.fieldId === f.fieldId))
                .map((f) => ({
                fieldId: String(f.fieldId),
                label: String(f.label),
                hidden: true,
            })),
        ];
    };
    const lists = definition.surfaces
        .filter((surface) => surface.surfaceRole === 'list' &&
        !hasSource(surface.list) &&
        eligible(queryEntity.get(String(surface.dataSource.targetId)) ?? ''))
        .map((surface) => {
        const surfaceId = String(surface.surfaceId);
        const columns = availableColumns(surface);
        const declared = surface.list;
        const entity = queryEntity.get(String(surface.dataSource.targetId));
        const [namespace, entityName] = entity.split(':');
        const declaredColumns = declared?.columns;
        const visible = declaredColumns
            ? declaredColumns
                .slice()
                .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
                .map((column) => ({
                columnId: String(column.columnId),
                label: String(column.label),
                title: column.role === 'title',
                sortable: column.sortable === true,
            }))
            : columns
                .filter((column) => !('hidden' in column))
                .map((column, index) => ({
                columnId: listColumnId(namespace, entityName.slice('entity.'.length), column.fieldId),
                label: column.label,
                title: index === 0,
                sortable: true,
            }));
        const own = new Set(visible.map(({ columnId }) => columnId));
        const figures = figuresOffered(definition.queries.find((q) => q.queryId === surface.dataSource.targetId), entity, declared);
        const addable = new Set(figures.filter(figureAdds).map(({ figureId }) => figureId));
        const filters = (declared?.filters ?? []);
        // LIST-FILTERS: what a view may pin beyond the declared List filters.
        const machine = (definition.stateMachines ?? []).find((m) => m.entity.targetId === entity);
        // A field the list already declares a filter for is offered once, as that filter.
        const declaredFilterFields = new Set(filters.map((filter) => filter.field));
        const choices = [
            ...(machine
                ? [
                    {
                        field: `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`,
                        label: 'Status',
                        status: true,
                        options: machine.states.map((state) => ({
                            value: String(state.stateId),
                            label: String(state.label),
                        })),
                    },
                ]
                : []),
            ...definition.fields.flatMap((f) => {
                const type = f.fieldType;
                // A normalized package also lists the lifecycle's state field.
                const statusId = machine
                    ? `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`
                    : null;
                return f.entity.targetId === entity &&
                    f.fieldId !== statusId &&
                    type?.kind === 'enumFieldType'
                    ? [
                        {
                            field: String(f.fieldId),
                            label: String(f.label),
                            status: false,
                            options: type.options.map((option) => ({
                                value: String(option.optionId),
                                label: String(option.label),
                            })),
                        },
                    ]
                    : [];
            }),
        ].filter((choice) => !declaredFilterFields.has(choice.field));
        const mine = (declaredColumns ?? []).flatMap((column) => {
            const relation = (definition.relations ?? []).find((r) => r.relationId === column.field);
            const target = relation
                ? definition.entities.find((e) => e.entityId === relation.targetEntity.targetId)
                : undefined;
            return column.relation === true &&
                relation &&
                relation.sourceEntity.targetId === entity &&
                relation.cardinality === 'manyToOne' &&
                target?.accountLinkTarget
                ? [{ field: String(column.field), label: String(column.label) }]
                : [];
        });
        const linked = linkedViewChoices(definition, String(entity), (declaredColumns ?? []));
        const ofCompany = definition.queries.find((q) => q.queryId === surface.dataSource.targetId)?.legalEntityScope !== undefined;
        const compared = listConditionValues(definition, String(entity), (declaredColumns ?? []), catalogue, (linked) => tierBoundary(linked) === null);
        return {
            columns,
            label: String(surface.label),
            surfaceId,
            ...savedViewTargets(surface),
            ...((declared?.views?.filter((view) => view.layout).length ?? 0) < 8 && visible.length > 0
                ? {
                    savedView: {
                        columns: [
                            ...visible.map((column) => ({
                                ...column,
                                ...(addable.has(column.columnId) && {
                                    adds: true,
                                }),
                            })),
                            ...figures
                                .filter(({ figureId }) => !own.has(figureId))
                                .map((figure) => ({
                                columnId: figure.figureId,
                                label: figure.label,
                                title: false,
                                sortable: figure.known === 'every',
                                ...(figureAdds(figure) && { adds: true }),
                                extra: true,
                            })),
                        ],
                        filters,
                        choices,
                        mine,
                        ...(linked.length && { linked }),
                        ...(compared.length && { compared }),
                        ...(ofCompany && { ofCompany: true }),
                    },
                }
                : {}),
        };
    })
        .concat(sourceListTargets(definition, catalogue))
        .sort((left, right) => left.label.localeCompare(right.label));
    const builtInLinkSources = definition.entities
        .flatMap((entity) => {
        const entityId = String(entity.entityId);
        const shared = linkableSharedBuiltIn(definition, entityId);
        return shared || linkableBuiltInHeader(definition, entityId)
            ? [
                {
                    entityId,
                    label: String(entity.label),
                    ...(shared ? { sharedTargetsOnly: true } : {}),
                },
            ]
            : [];
    })
        .sort((left, right) => left.label.localeCompare(right.label));
    const knownOf = knownForPages(definition, catalogue);
    const linkTargets = definition.entities
        .flatMap((entity) => {
        const entityId = String(entity.entityId);
        const target = linkTarget(definition, entityId);
        return target
            ? [
                {
                    entityId,
                    label: String(entity.label),
                    companyOwned: target.companyOwned,
                },
            ]
            : [];
    })
        .sort((left, right) => left.label.localeCompare(right.label));
    const metricLists = definition.surfaces.some((surface) => String(surface.surfaceId).endsWith(':surface.inventory_today') &&
        surface.launcher)
        ? definition.surfaces
            .flatMap((surface) => {
            const list = surface.list;
            if (!list ||
                surface.surfaceRole !== 'list' ||
                surface.lifecycle !== 'active')
                return [];
            const query = definition.queries.find((candidate) => candidate.queryId === surface.dataSource.targetId);
            if (!query ||
                query.queryType !== 'list' ||
                query.tier !== 'q0' ||
                query.lifecycle !== 'active' ||
                query.readModel)
                return [];
            return [
                {
                    surfaceId: String(surface.surfaceId),
                    label: String(surface.label),
                    views: list.views.map((view) => ({
                        viewId: String(view.viewId),
                        label: String(view.label),
                    })),
                    measures: (list.progress || list.figures
                        ? []
                        : (query.listSumFields ?? [])).map((fieldId) => ({
                        fieldId,
                        label: String(definition.fields.find((field) => field.fieldId === fieldId)
                            ?.label),
                    })),
                },
            ];
        })
            .sort((left, right) => left.label.localeCompare(right.label))
        : [];
    const journalTargets = journalCostObjectTargets(definition);
    const costTargets = costObjectTargets(definition);
    const approvedMoves = (definition.stateMachines ?? []).flatMap((machine) => {
        if (machine.lifecycle === 'retired')
            return [];
        const entityId = String(machine.entity.targetId);
        return machine.transitions.flatMap((transition) => {
            const approval = transition.approval;
            if (!approval)
                return [];
            const roleKey = approval.approver?.roleKey;
            return [
                {
                    entityId,
                    label: entityLabel.get(entityId) ?? entityId,
                    action: String(transition.label),
                    ...(roleKey !== undefined && { roleKey: String(roleKey) }),
                    ...(approval.steps !== undefined && { byAmount: true }),
                    ...(approval.lines !== undefined && { byLines: true }),
                    requesterMayDecide: approval.requesterMayDecide === true,
                },
            ];
        });
    });
    const comparedLines = (definition.stateMachines ?? []).flatMap((machine) => {
        if (machine.lifecycle === 'retired')
            return [];
        const entityId = String(machine.entity.targetId);
        return lineLimitOffers(definition, entityId).map((offer) => ({
            entityId,
            ...offer,
        }));
    });
    const postingTargets = (definition.openItems ?? []).flatMap((item) => {
        const shape = targetPostingShape(definition, item.entityId);
        if (!shape ||
            !eligible(item.entityId) ||
            !definition.entities.some((e) => e.entityId === item.entityId && e.lifecycle !== 'retired') ||
            definition.openItemPostings?.some((p) => p.openItemEntityId === item.entityId) ||
            definition.operations?.some((o) => o.documentPosting?.header
                ?.entity === item.entityId))
            return [];
        return [
            {
                entityId: item.entityId,
                label: entityLabel.get(item.entityId) ?? item.entityId,
                lined: shape.lineEntityId !== null,
                roleIds: postingRoles(shape),
                ...(() => {
                    const links = postingCostObjectLinks(definition, shape.lineEntityId).map((l) => ({
                        relationId: l.relationId,
                        label: entityLabel.get(l.targetEntityId) ?? l.targetEntityId,
                    }));
                    return links.length ? { costObjectLinks: links } : {};
                })(),
                ...(shape.direction === 'receivable' &&
                    shape.side === 'debit' &&
                    shape.lineEntityId !== null
                    ? { recognizable: true }
                    : {}),
                ...(shape.direction === 'payable' &&
                    shape.side === 'debit' &&
                    shape.lineEntityId !== null
                    ? { spreadable: true }
                    : {}),
                ...(creditInvoiceLinks(definition, item.entityId).length
                    ? { creditLinks: creditInvoiceLinks(definition, item.entityId) }
                    : {}),
            },
        ];
    });
    const lineAccountTargets = (definition.openItemPostings ?? []).flatMap((rule) => {
        const entityId = rule.openItemEntityId;
        const { counterRole } = rule;
        const item = definition.openItems?.find((i) => i.entityId === entityId);
        return !item?.lines ||
            item.credits ||
            item.returned ||
            counterRole.lineAccountFieldId ||
            !eligible(entityId) ||
            !definition.entities.some((e) => e.entityId === entityId && e.lifecycle !== 'retired')
            ? []
            : [
                {
                    entityId,
                    label: entityLabel.get(entityId) ?? entityId,
                    defaultRoleId: counterRole.defaultRoleId,
                    roleIds: counterRole.allowedRoleIds,
                    chosen: counterRole.lineRoleFieldId !== undefined,
                },
            ];
    });
    const taxed = new Set((definition.documentTaxes ?? []).map((tax) => String(tax.entityId)));
    const documentTaxTargets = (definition.openItems ?? [])
        .filter((item) => item.lines !== undefined &&
        item.documentDateFieldId !== undefined &&
        !taxed.has(String(item.entityId)) &&
        !writesOffIn(definition, String(item.entityId)) &&
        definition.entities.some((entity) => entity.entityId === item.entityId && entity.lifecycle !== 'retired'))
        .map((item) => ({
        entityId: String(item.entityId),
        label: entityLabel.get(String(item.entityId)) ?? String(item.entityId),
        side: item.side === 'credit' ? 'credit' : 'debit',
        direction: item.direction === 'payable'
            ? 'payable'
            : 'receivable',
        ...documentTaxTies(definition, item),
    }))
        .sort((left, right) => left.label.localeCompare(right.label));
    const matchTargets = documentMatchTargets(definition);
    const postingRuleTargets = postingRuleTargetsOf(definition, entityLabel);
    const unpostedActions = unpostedEntrances(definition).map(({ stands }) => stands);
    const postingRuleForms = postingRuleFormsOf(definition, postingRuleTargets);
    return Object.freeze({
        ...(postingRuleTargets.length ? { postingRuleTargets } : {}),
        ...(unpostedActions.length ? { unpostedActions } : {}),
        ...(postingRuleForms.length ? { postingRuleForms } : {}),
        ...(journalTargets.length
            ? { journalCostObjectTargets: journalTargets }
            : {}),
        ...(costTargets.length ? { costObjectTargets: costTargets } : {}),
        ...(postingTargets.length ? { postingTargets } : {}),
        ...(lineAccountTargets.length ? { lineAccountTargets } : {}),
        bookingRules: bookingRuleTargets(definition),
        bookingClasses: bookingClassTargets(definition),
        bookableResources: bookableResourceTargets(definition),
        bookingOwners: bookingOwnerTargets(definition),
        ...bookingStatesOffers(definition),
        ...(documentTaxTargets.length ? { documentTaxTargets } : {}),
        ...(matchTargets.length ? { documentMatchTargets: matchTargets } : {}),
        ...(validationTargets.length ? { validationTargets } : {}),
        ...(calculatedDisplayTargets.length ? { calculatedDisplayTargets } : {}),
        ...(unshown.length ? { unshownTotals: unshown } : {}),
        ...(definition.operationRoleNarrowings && {
            permissionRestrictions: definition.operationRoleNarrowings,
        }),
        ...ownLineActions(definition, entityLabel),
        ...(definition.operations && {
            permissionActions: definition.operations
                .filter((operation) => operation.lifecycle === 'active' &&
                isNarrowableOperationId(String(operation.operationId)))
                .map((operation) => ({
                id: String(operation.operationId),
                label: String(operation.label ??
                    String(operation.operationId)
                        .split(':operation.')
                        .at(-1)
                        .replaceAll('_', ' ')),
            }))
                .sort((left, right) => left.label.localeCompare(right.label)),
        }),
        templateBindings: recordTemplateOffers(definition),
        maps: mapTargets(definition),
        presentation: presentationTargets(definition, () => catalogue),
        tickedButtons: tickedButtonOffers(definition),
        popupActions: allPopupOptions(definition),
        // CHANGE-KIND-SCAFFOLD-1: the offers of every descriptor kind.
        ...changeKindTargets(CHANGE_KINDS, definition),
        reports: reportTargets(definition),
        sourceReports: sourceReportTargets(definition),
        layouts: definition.surfaces.flatMap((s) => ['create', 'edit', 'detail'].flatMap((mode) => {
            const target = currentLayout(definition, s, mode);
            return target
                ? [
                    mode === 'detail'
                        ? {
                            ...target,
                            known: knownOf(s),
                            composed: s.composition !== undefined,
                        }
                        : target,
                ]
                : [];
        })),
        choiceFields,
        forms,
        linkTargets,
        ...(builtInLinkSources.length ? { builtInLinkSources } : {}),
        ...(definition.staffRoles?.length
            ? {
                approverRoles: definition.staffRoles.map((role) => ({
                    roleKey: String(role.roleKey),
                    label: String(role.label),
                    permissions: role.applicationPermissions === 'all'
                        ? 'all'
                        : role.applicationPermissions,
                    ...(role.sharedNames === true && { sharedNames: true }),
                    ...(Array.isArray(role.choices) && {
                        choices: role.choices,
                    }),
                })),
            }
            : {}),
        ...(approvedMoves.length ? { approvedMoves } : {}),
        ...(comparedLines.length ? { comparedLines } : {}),
        lists,
        ...drawingsOf(definition),
        recordTypes,
        ...childLifecycleOffers(definition),
        ...(documentTargets.length > 0 ? { documentTargets } : {}),
        ...(documentFields.length > 0 ? { documentFields } : {}),
        ...documentOffers(definition),
        ...activeSignatureSlots(definition),
        ...timeClockOffers(definition),
        ...workLogOffers(definition),
        ...guardMoveOffers(definition),
        ...lineFillTargets(definition),
        ...structureOffers(definition),
        ...formOffers(definition, catalogue),
        ...uploadTargets(definition),
        ...(metricLists.length ? { metricLists } : {}),
    });
}
function uploadTargets(definition) {
    const targets = customerUploadTargets(definition);
    return targets.length ? { customerUploadTargets: targets } : {};
}
/**
 * X14 Decide: the moves a customer decision may designate, offered once the
 * record type has a lifecycle. Only ordinary moves without a staff approval
 * block or review fields are listed; the compiler admits the final pair.
 */
function decisionMoves(definition, entityId) {
    const machine = (definition.stateMachines ?? []).find((m) => m.lifecycle === 'active' &&
        m.entity.targetId === entityId);
    if (!machine)
        return [];
    const states = machine.states;
    const stateLabel = (id) => String(states.find((state) => state.stateId === id)?.label ?? id);
    return (definition.operations ?? []).flatMap((value) => {
        const operation = value;
        const effect = operation.effect;
        const move = machine.transitions.find((t) => effect?.kind === 'transitionStateEffect' &&
            t.transitionId === effect.transition.targetId);
        return operation.lifecycle === 'active' &&
            move &&
            !move.approval &&
            !move.argumentFields &&
            // HOLD-WRITERS-1 (review H1): a move only staff may press is not offered.
            !customerDecisionStaffOnly(definition, entityId, String(operation.operationId))
            ? [
                {
                    operationId: String(operation.operationId),
                    label: String(move.label),
                    from: stateLabel(move.fromState.targetId),
                    to: stateLabel(move.toState.targetId),
                },
            ]
            : [];
    });
}
/**
 * X14 Sign: the signature slots a link for this publication may ask for, the
 * slots of the record type that sign this template. Omitted when there are
 * none, so a target without slots keeps its bytes.
 */
function signatureSlots(definition, entityId, templateId) {
    const slots = (definition.documentFields ?? []).flatMap((field) => field.type === 'signature' &&
        // SIGN-SLOT-CUSTOMIZE S1: a retired slot is never offered to a link.
        field.lifecycle !== 'retired' &&
        field.entityId === entityId &&
        field.source?.templateId === templateId
        ? [{ fieldId: String(field.fieldId), label: String(field.label) }]
        : []);
    return slots.length ? { signatureSlots: slots } : {};
}
/** TIME-CLOCK §5.4: the Customize entries for time, from the definition. */
function timeClockOffers(definition) {
    const source = definition;
    let offered;
    try {
        offered = timeEntriesTargets(source);
    }
    catch {
        noteUnreadOffer();
        return {};
    }
    if (!offered.length)
        return {};
    const rules = definition
        .timeClockRules;
    const lines = clockedLines(source);
    return {
        ...(lines.length ? { clockedLines: lines } : {}),
        timeEntries: offered.map((target) => {
            let change = null;
            if (!target.declared && !target.counted)
                try {
                    change = timeEntriesChange(source, { entityId: target.entityId });
                }
                catch {
                    noteUnreadOffer();
                    change = null;
                }
            const own = target.lineOf === undefined ? null : lineHours(source, target.entityId);
            return { ...target, ...(own && { lines: own }), change };
        }),
        timeClockRules: rules
            ? {
                overlap: rules.overlap,
                flagOpenAfterHours: rules.flagOpenAfterHours,
                selfCorrect: rules.selfCorrect,
            }
            : null,
    };
}
/** BOM-3a: the record types "Lines can contain another list" offers. */
function structureOffers(definition) {
    const offered = structureTargets(definition);
    return offered.length ? { structures: offered } : {};
}
/**
 * CUSTOMIZE-FORMS-1: the catalogs of linked steps, line stock and rate plan
 * bindings, each omitted when it offers nothing so other targets keep their
 * bytes.
 */
function formOffers(definition, catalogue) {
    // A catalog that cannot be read hides only its own forms, so the rest of
    // Customize still opens; the failure is logged, never silent, and the
    // catalogs are tested directly over their fixtures (customize-forms test).
    const safe = (name, read, fallback) => {
        try {
            return read();
        }
        catch (error) {
            noteUnreadOffer();
            console.error(`Customize could not read the ${name} catalog; its form is hidden.`, error);
            return fallback;
        }
    };
    /** A design that is still being drafted lacks what the compiler adds, such as
     * the stage field of a list that got its stages in the same set. */
    let whole;
    const asCompiled = () => (whole ??= catalogDefinition(definition));
    const linkedSteps = safe('linked step', () => linkedStepTargets(definition), []);
    const removals = safe('linked step removal', () => linkedStepRemovals(definition), []);
    const openedRecords = safe('opened record', () => openedRecordTargets(asCompiled()), []);
    const openedRemovals = safe('opened record removal', () => openedRecordRemovals(definition), []);
    const lineStock = safe('line stock', () => lineStockTargets(definition), []);
    const moveKinds = safe('move meaning', () => moveKindTargets(definition), []);
    const editStages = safe('stages for editing', () => editStageTargets(definition), []);
    const lineStockEdits = safe('line stock edit', () => lineStockEditTargets(definition), []);
    const ratePlanBindings = safe('rate plan binding', () => ratePlanBindingTargets(definition), {
        plans: [],
        billedTypes: [],
        invoices: [],
    });
    const queryLists = safe('query lists', () => companyQueryOffers(definition, relationLabels(definition), catalogue), []);
    const querySources = safe('query sources', () => companyQuerySourceOffers(catalogue), []);
    const programs = safe('programs', () => (definition
        .logicBlocks ?? [])
        .filter((block) => !isCompanyRule(block) && !isDrawing(block))
        .map(({ compiled, ...block }) => {
        void compiled;
        return block;
    }), []);
    const idlePrograms = safe('idle programs', () => {
        const queries = companyQueries(definition);
        return queries.ids.filter((id) => typeof queries.of(id) === 'string');
    }, []);
    const lineBilling = safe('line billing', () => [
        ...lineBillingTargets(definition),
        ...takenBillingTargets(definition),
    ], []);
    const shareBilling = safe('billing in shares', () => shareBillingTargets(definition), []);
    const readied = safe('what is ready to bill', () => readyButtons(definition), []);
    const conditioned = safe('when a button is there', () => conditionButtons(definition), []);
    const billRules = safe('what the lines of a bill are', () => billRuleButtons(definition), []);
    const stageBills = safe('stages that prepare a bill', () => stageBillTargets(definition), []);
    const worded = safe('words of billing buttons', () => wordedButtons(definition), []);
    const bookedTimes = safe('the time of a booking', () => bookedTimeOffers(definition), []);
    const madeTotals = safe('totals of what a button made', () => madeTotalOffers(asCompiled()), []);
    const timeBilling = safe('clocked time billing', () => timeBillingTargets(definition), []);
    const collect = safe('collect', () => collectTargets(definition), []);
    const salesTax = safe('sales tax', () => salesTaxTargets(definition), []);
    const taxRules = safe('tax rules', () => taxRulesTargets(definition), []);
    const documentGenerations = safe('document generation', () => documentGenerationTargets(definition), []);
    const pressUndos = safe('press undo', () => pressUndoTargets(definition), []);
    const lineMoves = safe('line move', () => lineMoveTargets(definition), []);
    const bookingSlotTasks = safe('booking role Tasks', () => bookingSlotTasksTargets(definition), []);
    const bookingSlotStock = safe('booking role stock', () => slotStockTargets(definition), []);
    const bookingSlotPeriods = safe('booking role dates', () => slotPeriodTargets(definition), []);
    const bookingSlotExchange = safe('booking role exchange', () => slotExchangeTargets(definition), []);
    const bookingSlotLate = safe('booking role late hand-over', () => slotLateTargets(definition), []);
    const bookingSlotCorrections = safe('booking role corrections', () => slotCorrectionsTargets(definition), []);
    const lifecycleActions = safe('more actions', () => lifecycleActionTargets(definition), []);
    const bookingSlotLosses = safe('booking role losses', () => slotLossesTargets(definition), []);
    const bookingSlotDates = safe('booking role change of dates', () => slotDatesTargets(definition), []);
    const bookingSlotDownTime = safe('booking role down time', () => slotPauseTargets(definition), []);
    const bookingSlotKinds = safe('booking role down time', () => slotKindTargets(definition), []);
    const bookingSlotChargeStop = safe('booking role charge stop', () => slotStopTargets(definition), []);
    const bookingSlotMoments = safe('booking role collection', () => slotMomentsTargets(definition), []);
    return {
        ...(lineBilling.length ? { lineBilling } : {}),
        ...(shareBilling.length ? { shareBilling } : {}),
        ...(worded.length ? { wordedButtons: worded } : {}),
        ...(readied.length ? { readyButtons: readied } : {}),
        ...(conditioned.length ? { conditionButtons: conditioned } : {}),
        ...(billRules.length ? { billRules } : {}),
        ...(stageBills.length ? { stageBills } : {}),
        ...(timeBilling.length ? { timeBilling } : {}),
        ...(madeTotals.length ? { madeTotals } : {}),
        ...(bookedTimes.length ? { bookedTimes } : {}),
        ...(collect.length ? { collect } : {}),
        ...(salesTax.length ? { salesTax } : {}),
        ...(taxRules.length ? { taxRules } : {}),
        ...(documentGenerations.length ? { documentGenerations } : {}),
        ...(pressUndos.length ? { pressUndos } : {}),
        ...(lineMoves.length ? { lineMoves } : {}),
        ...(bookingSlotTasks.length ? { bookingSlotTasks } : {}),
        ...(bookingSlotStock.length ? { bookingSlotStock } : {}),
        ...(bookingSlotPeriods.length ? { bookingSlotPeriods } : {}),
        ...(bookingSlotExchange.length ? { bookingSlotExchange } : {}),
        ...(bookingSlotDates.length ? { bookingSlotDates } : {}),
        ...(bookingSlotCorrections.length ? { bookingSlotCorrections } : {}),
        ...(bookingSlotLate.length ? { bookingSlotLate } : {}),
        ...(bookingSlotLosses.length ? { bookingSlotLosses } : {}),
        ...(lifecycleActions.length ? { lifecycleActions } : {}),
        ...(bookingSlotDownTime.length ? { bookingSlotDownTime } : {}),
        ...(bookingSlotKinds.length ? { bookingSlotKinds } : {}),
        ...(bookingSlotChargeStop.length ? { bookingSlotChargeStop } : {}),
        ...(bookingSlotMoments.length ? { bookingSlotMoments } : {}),
        ...(linkedSteps.length ? { linkedSteps } : {}),
        ...(removals.length ? { linkedStepRemovals: removals } : {}),
        ...(openedRecords.length ? { openedRecords } : {}),
        ...(openedRemovals.length ? { openedRecordRemovals: openedRemovals } : {}),
        ...(lineStock.length ? { lineStock } : {}),
        ...(moveKinds.length ? { moveKinds } : {}),
        ...(editStages.length ? { editStages } : {}),
        ...(lineStockEdits.length ? { lineStockEdits } : {}),
        ...(ratePlanBindings.plans.length && ratePlanBindings.billedTypes.length
            ? { ratePlanBindings }
            : {}),
        ...(queryLists.length ? { queryLists } : {}),
        ...(querySources.length ? { querySources } : {}),
        ...(programs.length ? { programs } : {}),
        ...(idlePrograms.length ? { idlePrograms } : {}),
    };
}
/** CROSS-RECORD-RULES §2.4: the moves that can wait, from the definition. */
function guardMoveOffers(definition) {
    try {
        const offered = guardMoveTargets(definition);
        return offered.length ? { guardMoves: offered } : {};
    }
    catch {
        noteUnreadOffer();
        return {};
    }
}
/** BOOKING-SLOT-UI slice 3: the roles a state limit may be set on. */
function bookingStatesOffers(definition) {
    try {
        const offered = bookingStatesTargets(definition);
        return offered.length ? { bookingStates: offered } : {};
    }
    catch {
        noteUnreadOffer();
        return {};
    }
}
/** WORK-LOG §5.3: the Customize entries for a work log, from the definition. */
function workLogOffers(definition) {
    try {
        const offered = workLogTargets(definition);
        return offered.length ? { workLogs: offered } : {};
    }
    catch {
        noteUnreadOffer();
        return {};
    }
}
/** BOM-1: the Customize offers for "Fill lines from a linked record". */
function lineFillTargets(definition) {
    try {
        const offered = lineFillOffers(definition);
        return offered.length ? { lineFills: offered } : {};
    }
    catch {
        noteUnreadOffer();
        return {};
    }
}
function postingRuleFormsOf(definition, targets) {
    const fieldLabel = (id) => String(definition.fields.find((f) => f.fieldId === id)?.label ?? id);
    const relations = (definition.relations ?? []).filter((r) => r.lifecycle !== 'retired');
    const relationLabel = (id) => String(relations.find((r) => r.relationId === id)?.label ?? id);
    const dimensionTargets = new Set([
        ...(definition.costObjects ?? []).map((c) => c.entityId),
        // SHOP-RESULT-1A: a posting rule gets the company's own kinds in a later
        // slice, with its undo.
        ...(definition.ledgerDimensions ?? [])
            .filter((d) => d.label === undefined)
            .map((d) => d.entityId),
    ]);
    const dimensionLinks = (owner, scope, suffix) => relations
        .filter((r) => r.sourceEntity?.targetId === owner &&
        r.cardinality === 'manyToOne' &&
        r.ownership === 'reference' &&
        dimensionTargets.has(String(r.targetEntity?.targetId)))
        .map((r) => ({
        value: `${scope} ${String(r.relationId)}`,
        label: `${String(r.label)}${suffix}`,
    }));
    const choice = (id) => ({ value: id, label: fieldLabel(id) });
    const roleLabel = (id) => {
        const name = id.split('.').at(-1).replaceAll('_', ' ');
        return name.charAt(0).toUpperCase() + name.slice(1);
    };
    return targets.map((target) => {
        const tables = target.lineTables.map((table) => ({
            ...table,
            label: relationLabel(table.relationId),
            lineEntityId: String(relations.find((r) => r.relationId === table.relationId)
                ?.sourceEntity?.targetId ?? ''),
        }));
        const rule = (definition.postingRules ?? []).find((r) => r.sourceTypeId === target.entityId);
        return {
            entityId: target.entityId,
            label: target.label,
            hasRule: target.hasRule,
            ...(rule?.postStepId === undefined
                ? {}
                : {
                    rule: {
                        postStep: rule.postStepId,
                        ...(rule.reverseStepId === undefined
                            ? {}
                            : { reverseStep: rule.reverseStepId }),
                        ended: rule.retired === true,
                    },
                }),
            steps: target.steps.map((step) => ({
                value: step.transitionId,
                label: step.label,
            })),
            dates: target.dateFields.map(choice),
            currencies: target.currencyFields.map(choice),
            amounts: [
                ...target.amountFields.map((id) => ({
                    value: `field ${id}`,
                    label: fieldLabel(id),
                })),
                ...tables.flatMap((table) => table.amountFields.flatMap((id) => [
                    {
                        value: `lineSum ${table.relationId} ${id}`,
                        label: `Total of ${fieldLabel(id)} on the ${table.label}`,
                    },
                    {
                        value: `line ${table.relationId} ${id}`,
                        label: `Each line's ${fieldLabel(id)} (${table.label}, one line each)`,
                    },
                ])),
                { value: 'balance', label: 'What the other lines leave' },
            ],
            dimensions: [
                ...dimensionLinks(target.entityId, 'header', ''),
                ...tables.flatMap((table) => dimensionLinks(table.lineEntityId, table.relationId, ` (on each of the ${table.label})`)),
            ],
            roles: target.roleIds.map((id) => ({ value: id, label: roleLabel(id) })),
            labels: Object.fromEntries([
                ...[
                    ...target.dateFields,
                    ...target.currencyFields,
                    ...target.amountFields,
                    ...tables.flatMap((table) => table.amountFields),
                ].map((id) => [id, fieldLabel(id)]),
                ...relations.map((r) => [
                    String(r.relationId),
                    relationLabel(String(r.relationId)),
                ]),
            ]),
        };
    });
}
function postingRuleTargetsOf(definition, entityLabel) {
    const live = (x) => x.lifecycle !== 'retired';
    const fieldsOf = (entityId, kind, extra) => definition.fields
        .filter((f) => live(f) &&
        f.entity?.targetId === entityId &&
        f.fieldType?.kind === kind &&
        (!extra || extra(f)))
        .map((f) => String(f.fieldId))
        .sort();
    const posted = new Set((definition.operations ?? []).flatMap((op) => {
        const header = op.documentPosting?.header;
        return header ? [String(header.entity)] : [];
    }));
    return definition.entities
        .filter((e) => live(e) &&
        isTenantId(String(e.entityId)) &&
        e.companyOwnership === 'entityOwned' &&
        !posted.has(String(e.entityId)))
        .flatMap((e) => {
        const entityId = String(e.entityId);
        const machines = (definition.stateMachines ?? []).filter((m) => live(m) && m.entity?.targetId === entityId);
        if (machines.length !== 1)
            return [];
        const steps = (machines[0].transitions ?? []).map((t) => ({
            transitionId: String(t.transitionId),
            label: String(t.label),
        }));
        const dateFields = fieldsOf(entityId, 'dateFieldType', (f) => f.presence === 'required');
        const currencyFields = fieldsOf(entityId, 'textFieldType', (f) => f.presence === 'required' &&
            f.fieldType.maximumLength === 3);
        if (!steps.length || !dateFields.length || !currencyFields.length)
            return [];
        const lineTables = (definition.relations ?? [])
            .filter((r) => live(r) &&
            r.ownership === 'parentScopedChild' &&
            r.targetEntity?.targetId === entityId)
            .map((r) => ({
            relationId: String(r.relationId),
            amountFields: fieldsOf(String(r.sourceEntity.targetId), 'exactDecimalFieldType'),
        }));
        return [
            {
                entityId,
                label: entityLabel.get(entityId) ?? entityId,
                hasRule: (definition.postingRules ?? []).some((r) => r.sourceTypeId === entityId && r.retired !== true),
                steps,
                dateFields,
                currencyFields,
                amountFields: fieldsOf(entityId, 'exactDecimalFieldType'),
                lineTables,
                roleIds: Object.keys(POSTING_RULE_ROLES).sort(),
            },
        ];
    })
        .sort((left, right) => left.label.localeCompare(right.label));
}
/** CODE-SCREEN-1: nothing at all for a design without a drawing. */
function drawingsOf(definition) {
    const { logicBlocks = [] } = definition;
    const drawings = logicBlocks.filter(isDrawing).map((block) => {
        const list = drawnListOf(definition, block);
        return typeof list === 'string' ? { ...block, idle: list } : block;
    });
    return drawings.length ? { drawings } : {};
}
