import { parseCalculatedDisplayProjection, } from '../../canonical-model/src/calculated-display-projection.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import { parseReversibilityDeclaration, } from '../../canonical-model/src/reversibility.js';
import { stockBesideMove } from '../../canonical-model/src/stock-beside-move.js';
import { letsGoOfOthers, parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { returnedUnitBooking } from '../../canonical-model/src/opened-record.js';
import { BOOKING_AVAILABILITY_CAPABILITY } from '../../canonical-model/src/booking.js';
/** A get whose answer is booking availability (BOOKING-2) takes a window. */
export function isAvailabilityQuery(query) {
    return (query.queryType === 'get' &&
        query.readModel?.capability.targetId === BOOKING_AVAILABILITY_CAPABILITY);
}
const catalogs = new WeakMap();
/** One parsed catalog per pinned release content, cached by payload identity. */
export function pinnedCatalog(view) {
    const key = view.projections;
    const cached = catalogs.get(key);
    if (cached)
        return cached;
    const agent = view.projections.agent
        .payload;
    const discovered = new Set(agent.operations.map((entry) => entry.operationId));
    const discoveredQueries = new Set(agent.queries.map((entry) => entry.queryId));
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload).filter((operation) => operation.lifecycle === 'active' &&
        // MOVE-IN-BOOKS-1: a link of a saved record is changed on its own page,
        // which says what rests on it before the yes; a plan card cannot
        // (LINK-SET-LATER, B3).
        operation.effect.kind !== 'setRelationEffect' &&
        // MARK-SENT-1: known to the assistant exactly when its Issue is.
        discovered.has('documentSend' in operation && operation.documentSend
            ? operation.documentSend.issueOperationId
            : // MONEY-ASKS-1: and "Bill it again" exactly when its Void is.
                'billAgain' in operation && operation.billAgain
                    ? operation.billAgain.voidOperationId
                    : operation.operationId));
    const queries = (view.projections.query.payload.queries ?? []).filter((query) => query.lifecycle === 'active' && discoveredQueries.has(query.queryId));
    const operationById = new Map(operations.map((op) => [op.operationId, op]));
    const queryById = new Map(queries.map((query) => [query.queryId, query]));
    const presetById = new Map((agent.listPresets ?? []).flatMap((preset) => preset.source === undefined ? [[preset.queryId, preset]] : []));
    // Older releases have no field declarations. Require confirmation for their setup records.
    const surfaces = view.projections.surface.payload.surfaces ?? [];
    const confirmationRequiredFor = new Set(agent.confirmationRequiredFor ??
        surfaces.flatMap((s) => {
            const entity = s.workspace?.membership === 'setup' &&
                queryById.get(s.dataSourceQueryId ?? '')?.sourceEntityId;
            return entity ? [entity] : [];
        }));
    const formulaPayload = view.projections.formulaRule?.payload;
    const declaration = parseReversibilityDeclaration(agent.reversibility);
    const catalog = {
        reversibility: new Map((declaration?.operations ?? []).map((entry) => [
            entry.operationId,
            entry,
        ])),
        ...(isRecord(formulaPayload) &&
            Object.hasOwn(formulaPayload, 'calculatedFields')
            ? { calculatedDisplays: parseCalculatedDisplayProjection(formulaPayload) }
            : {}),
        confirmationRequiredFor,
        operations,
        queries,
        presets: agent.listPresets ?? [],
        ...(agent.metricCards ? { metricCards: agent.metricCards } : {}),
        ...(view.projections.formulaRule
            ? {
                validationRules: parseFormulaValidationBindings(view.projections.formulaRule.payload).map(({ rule }) => rule),
            }
            : {}),
        operation: (id) => operationById.get(id) ??
            operationById.get(matchId(id, operationById.keys()) ?? ''),
        query: (id) => queryById.get(id) ?? queryById.get(matchId(id, queryById.keys()) ?? ''),
        preset: (id) => presetById.get(id),
        relationLabels: (id) => {
            const surfaceId = presetById.get(id)?.surfaceId;
            if (!surfaceId)
                return [];
            return (surfaces
                .find((surface) => surface.surfaceId === surfaceId)
                ?.list?.columns.flatMap((column) => column.relation && column.reference
                ? [
                    {
                        fieldId: column.reference.labelField.targetId,
                        queryId: column.reference.query.targetId,
                        relationId: column.field,
                    },
                ]
                : []) ?? []);
        },
        operationEntity: (operation) => 'entity' in operation.effect
            ? operation.effect.entity.targetId
            : (queryById.get(operation.readBackQueryId)?.sourceEntityId ?? ''),
    };
    catalogs.set(key, catalog);
    return catalog;
}
export function effectKind(operation) {
    const effect = operation
        .effect;
    return effect?.kind ?? 'unknown';
}
/** Does the owner want a person warned of something before this move? */
export const warnsBeforeMove = (catalog, operation) => letsGoOfOthers(catalog, operation) ||
    // SELL-HOME-1: which slip its stock still needs.
    stockBesideMove(catalog, operation.effect) !== null ||
    (operation.effect.kind === 'transitionStateEffect' &&
        operation.effect.conditions?.some((c) => c.otherwise === 'warn' ||
            // SELL-HOME-1: who has it is said before the yes, a refusal too.
            (c.kind === 'notBooked' && c.nobodyHas === true)) === true);
/** Plain words for what an operation does, from its compiled effect. */
export function describeEffect(operation, entity) {
    const effect = operation
        .effect;
    const name = localName(entity);
    if ('documentSend' in operation && operation.documentSend)
        return operation.documentSend.action === 'sent'
            ? `records that a person has already sent one issued ${name} (it sends nothing and posts nothing)`
            : `takes back the record that one ${name} was sent (it sends nothing and posts nothing)`;
    if ('lineFill' in operation && operation.lineFill)
        return `adds the reviewed template lines to one ${name} record`;
    switch (effect?.kind) {
        case 'createRecordEffect':
            return `creates one ${name} record (a draft unless its state says otherwise)`;
        case 'updateRecordEffect':
            return `changes fields of one ${name} record`;
        case 'archiveRecordEffect':
            return `archives one ${name} record (hidden from lists; never deleted)`;
        case 'restoreRecordEffect':
            return `restores one archived ${name} record`;
        case 'transitionStateEffect':
            return `moves one ${name} from ${localName(String(effect.fromStateId))} to ${localName(String(effect.toStateId))}`;
        case 'registeredCapabilityEffect': {
            const capability = isRecord(effect.capability)
                ? String(effect.capability.targetId)
                : 'a registered capability';
            return `runs ${capability} on one ${name}; it may post stock, money or document state, and it re-checks availability and state itself`;
        }
        default:
            return `acts on one ${name}`;
    }
}
/** Search text for an id: its local words, plus the declared label. */
export function searchableText(id, label) {
    return `${localName(id).replaceAll('_', ' ')} ${label ?? ''}`.toLowerCase();
}
export function localName(id) {
    const afterColon = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
    const dot = afterColon.indexOf('.');
    return dot >= 0 ? afterColon.slice(dot + 1) : afterColon;
}
/** The compact, model-facing contract of one operation. */
export function operationContract(catalog, operation) {
    const entity = catalog.operationEntity(operation);
    const input = operation.inputContract;
    const argumentKeys = input?.closedArgumentKeys ?? [];
    const booking = 'booking' in operation ? operation.booking : null;
    const assigned = new Set(input?.assignedFields?.map((field) => field.fieldId) ?? []);
    const fields = (input?.fields ?? [])
        .filter((field) => field.writable && !assigned.has(field.fieldId))
        .map((field) => compactField(field));
    const relations = (input?.relationInputs ?? []).map((relation) => ({
        relationId: relation.relationId,
        required: relation.required,
        target: relation.targetEntityId ?? null,
        findWith: relation.targetEntityId
            ? findQueryFor(catalog, relation.targetEntityId)
            : null,
    }));
    const usesPatch = argumentKeys.includes('patch');
    const validationRules = catalog.validationRules
        ?.filter((rule) => rule.boundOperationIds.includes(operation.operationId))
        .map((rule) => ({
        ruleId: rule.ruleId,
        predicate: rule.predicate,
        fieldIds: rule.fieldAnchors,
        message: rule.message,
        existingRecords: rule.existingRecords,
    }));
    return {
        operationId: operation.operationId,
        ...(operation.label ? { label: operation.label } : {}),
        entity,
        effect: describeEffect(operation, entity),
        confirmation: operation.confirmation === 'humanRequired'
            ? 'the person must approve it (every plan is shown for approval anyway)'
            : 'none beyond plan approval',
        precondition: describePredicate(operation.precondition),
        ...(validationRules?.length ? { validationRules } : {}),
        readBackQueryId: operation.readBackQueryId,
        target: argumentKeys.includes('expectedRevision')
            ? 'required: the recordId of an existing record (or {"fromStep": n})'
            : 'none: the host mints the new recordId',
        ...(fields.length > 0
            ? { [usesPatch ? 'patchFields' : 'valueFields']: fields }
            : {}),
        ...(relations.length > 0 ? { relations } : {}),
        ...(booking?.bindingVersion === 'booking.exactSet/v1'
            ? {
                bookingSet: {
                    operation: booking.operation,
                    owner: booking.ownerEntity,
                    setRevision: booking.setRevision,
                    positions: booking.slots.map((slotId, i) => ({
                        slotId,
                        operationId: booking.memberOperations[i],
                    })),
                },
            }
            : {}),
        ...(argumentKeys.includes('arguments')
            ? {
                arguments: returnedUnitBooking(operation)
                    ? 'none: the host reads which unit is out on the record'
                    : 'documentSend' in operation && operation.documentSend
                        ? operation.documentSend.action === 'sent'
                            ? 'required: {"sentOn": "YYYY-MM-DD", "way": "email" | "post" | "byHand" | "other", "sentTo": "to whom, in words"}; ask the person for what they did not say'
                            : 'required: {"reason": "why it was not sent after all"}; the host adds which recorded send is taken back and shows it to the person'
                        : 'operation-specific arguments object (optional)',
            }
            : {}),
        ...(assigned.size > 0 ? { assignedByServer: [...assigned] } : {}),
        hostSupplies: 'recordId for creates, the company (legalEntityId), expectedRevision, the idempotency key and any confirmation grant',
    };
}
function compactField(field) {
    const kind = field.fieldKind.replace(/FieldType$/u, '');
    return {
        fieldId: field.fieldId,
        kind: kind === 'exactDecimal'
            ? 'decimal as a string, e.g. "12.5"'
            : kind === 'integer'
                ? 'integer as a string, e.g. "1"'
                : kind === 'dateTime'
                    ? 'ISO-8601 UTC instant; a business date is its midnight-UTC instant (see erp_discover context today)'
                    : kind === 'text' && field.bounds.maximumLength !== null
                        ? `text (max ${String(field.bounds.maximumLength)})`
                        : kind,
        required: field.required,
        ...(field.enumOptionIds.length > 0
            ? { options: [...field.enumOptionIds] }
            : {}),
    };
}
function findQueryFor(catalog, entityId) {
    const name = localName(entityId);
    for (const suffix of ['_list', '_resolve', '_search']) {
        const match = catalog.queries.find((query) => query.sourceEntityId === entityId &&
            localName(query.queryId) === `${name}${suffix}`);
        if (match)
            return match.queryId;
    }
    return null;
}
/** The compact, model-facing contract of one query. */
export function queryContract(catalog, query) {
    const scopeParameter = query.legalEntityScope?.operand.parameterId;
    const preset = catalog.preset(query.queryId);
    const calculatedFields = catalog.calculatedDisplays?.filter(({ readSinks }) => readSinks.some(({ queryId }) => queryId === query.queryId));
    const metrics = catalog.metricCards?.filter((card) => card.queryId === query.queryId);
    const argumentsHelp = {
        get: '{"recordId": "<uuid>"}',
        list: metrics?.length
            ? '{"metric": "<Today metric id>"} or {"search"?: text, "view"?: viewId, "filters"?: [{"fieldId", "value"}], "parent"?: {"relationId", "recordId"}}'
            : '{"search"?: text, "view"?: viewId, "filters"?: [{"fieldId", "value"}] (exact match on a selected field, max 4), "parent"?: {"relationId", "recordId"} (rows belonging to that record)}',
        search: '{"text": "<words>"}',
        resolve: '{"text": "<number or name>"}',
        aggregate: '{} (or the declared parameters)',
    };
    return {
        queryId: query.queryId,
        type: query.queryType,
        entity: query.sourceEntityId,
        arguments: isAvailabilityQuery(query)
            ? '{"recordId": "<uuid>", "availability": {"from": "<ISO instant>", "until": "<ISO instant>", "quantity"?: "<decimal, default 1>", "work"?: {"operationId": "<hold operation>", "recordId": "<work record UUID>", "companyId"?: "<work read scope UUID>"}, "among"?: ["<uuid of another record of this type>", ... up to 15]}} — answers which of these records are free, or how much of a pool remains, for [from, until); a snapshot, not a promise. Include work when the slot declares eligibility.'
            : (argumentsHelp[query.queryType] ?? '{}'),
        fields: query.selections.map((selection) => selection.fieldId),
        ...(calculatedFields?.length
            ? {
                calculatedDisplayFields: calculatedFields.map(({ declaration }) => ({
                    fieldId: declaration.fieldId,
                    label: declaration.label,
                    currency: declaration.resultType.currency,
                    scale: declaration.resultType.scale,
                    readOnly: true,
                })),
            }
            : {}),
        ...(metrics?.length
            ? {
                todayMetrics: metrics.map(({ metricId, label, sumField, view }) => ({
                    metricId,
                    label,
                    ...(sumField ? { sumField } : { measure: 'count' }),
                    ...(view ? { view } : {}),
                })),
            }
            : {}),
        ...(query.resolveMatchKeys && query.resolveMatchKeys.length > 0
            ? {
                matchesOn: query.resolveMatchKeys.map((key) => `${key.fieldId} (${key.authority})`),
            }
            : {}),
        ...((query.parameters ?? []).some((parameter) => parameter.parameterId !== scopeParameter)
            ? {
                parameters: (query.parameters ?? [])
                    .filter((parameter) => parameter.parameterId !== scopeParameter)
                    .map((parameter) => parameter.parameterId),
            }
            : {}),
        ...(preset?.views && preset.views.length > 0
            ? {
                views: preset.views.map((view) => ({
                    viewId: view.viewId,
                    label: view.label,
                    ...(view.columns ? { columns: view.columns } : {}),
                    ...(view.sort
                        ? { sort: view.sort }
                        : {}),
                    ...(view.fieldFilters.length > 0
                        ? { filters: view.fieldFilters }
                        : {}),
                })),
            }
            : {}),
        ...(scopeParameter ? { company: 'supplied by the host' } : {}),
    };
}
/** A compiled precondition in short words: `field equals value`. */
export function describePredicate(predicate) {
    if (predicate.kind === 'booleanPredicate')
        return predicate.value === true ? 'none declared' : 'never holds';
    if (predicate.kind === 'fieldComparisonPredicate') {
        const field = isRecord(predicate.field)
            ? String(predicate.field.targetId)
            : '?';
        const value = isRecord(predicate.value)
            ? String(predicate.value.value)
            : String(predicate.value);
        return `${field} ${String(predicate.operator)} ${value}`;
    }
    return `declared (${String(predicate.kind)})`;
}
export function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/**
 * The full id a model-written name stands for, among `candidates`: the id
 * itself, else the one candidate whose local name is the text, else the one
 * whose local name is `<prefix>_<text>` (the business map writes field ids
 * without their record type's prefix). Anything else is undefined: a name
 * that is not exactly one candidate is never guessed.
 */
export function matchId(text, candidates, prefix) {
    const all = [...candidates];
    if (all.includes(text))
        return text;
    if (text.includes(':'))
        return undefined;
    for (const wanted of prefix ? [text, `${prefix}_${text}`] : [text]) {
        const found = all.filter((id) => localName(id) === wanted);
        if (found.length === 1)
            return found[0];
        if (found.length > 1)
            return undefined;
    }
    return undefined;
}
