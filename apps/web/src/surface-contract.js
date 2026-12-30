import { followsRole } from '../../../packages/canonical-model/src/booking-kind.js';
import { heldForRelationId, holdsMoney, isOpenItemTargetIssue, OPEN_ITEM_CARRY_IN_CAPABILITY, } from '../../../packages/canonical-model/src/open-item.js';
import { DOCUMENT_EMAIL_CAPABILITY, DOCUMENT_SEND_CAPABILITY, } from '../../../packages/canonical-model/src/document-send.js';
import { BILL_AGAIN_CAPABILITY } from '../../../packages/canonical-model/src/open-item-void.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from '../../../packages/canonical-model/src/line-stock.js';
import { OpenItemAccountSchema } from '../../../packages/canonical-model/src/schemas.js';
import { LogicalFieldBindingSchema, } from '../../../packages/canonical-model/src/logical-field-bindings.js';
import { ReleasedRecordImportSchema, CompiledPresentationSchema, } from '../../../packages/canonical-model/src/schemas.js';
import { CompiledPopupSchema } from '../../../packages/runtime/src/popup-actions.js';
import { inspectPredicateForExecution, RecordTemplateBindingSchema, } from '@north-star/canonical-model';
import { SurfaceLayoutSchema, } from '../../../packages/canonical-model/src/layout.js';
import { withChargeAsFigure } from '../../../packages/canonical-model/src/charge-figure-source.js';
import { recordCatalogParse } from '../../../packages/runtime/src/catalog-parse-count.js';
import { BoardPresentationSchema, SurfaceBoardSchema, SurfaceCalendarSchema, SurfaceTimelineSchema, SurfaceMapSchema, ReportRevisionSchema, MeasureRevisionSchema, canonicalize, SurfaceCompositionSchema, } from '../../../packages/canonical-model/src/index.js';
import { SurfaceWorkspaceSchema, SurfaceDocumentEditorSchema, SurfaceFormSchema, SurfaceLauncherSchema, NavigationIconSchema, SurfaceListSchema, } from '../../../packages/canonical-model/src/schemas.js';
import { assertRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import { FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION, COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION, GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION, SUPPORTED_SURFACE_MANIFEST_PAYLOAD_VERSIONS, } from '../../../packages/compiler/src/protocol.js';
import { OPERATION_CATALOG_PAYLOAD_VERSION, parsePinnedOperationCatalog, } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, } from '../../../packages/runtime/src/semantic-query-gateway.js';
export { FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION, GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION, };
const archetypes = [
    'board',
    'calendar',
    'map',
    'builder',
    'home',
    'list',
    'record',
    'task',
];
const lifecycleValues = ['active', 'retired'];
const statusRoles = ['attention', 'blocked', 'inProgress', 'success'];
const disclosureTiers = ['always', 'onDemand', 'progressive'];
const surfaceRoles = ['form', 'list', 'record'];
/**
 * The canonical field-type vocabulary, verbatim. No second spelling is coined
 * here: the renderer switches on the same word `FieldTypeSchema` discriminates
 * on, so a kind the compiler can emit and this list omits is a mismatch a
 * reviewer can see by diffing two lists rather than by reasoning about a
 * mapping.
 */
export const COMPILED_FIELD_KINDS = Object.freeze([
    'addressFieldType',
    'booleanFieldType',
    'dateFieldType',
    'dateTimeFieldType',
    'enumFieldType',
    'exactDecimalFieldType',
    'integerFieldType',
    'moneyFieldType',
    'quantityFieldType',
    'textFieldType',
    'timeFieldType',
]);
const slotsByArchetype = Object.freeze({
    map: Object.freeze(['title', 'savedViews', 'mapCanvas', 'stopList']),
    calendar: Object.freeze([
        'title',
        'savedViews',
        'dateNavigator',
        'calendarEntries',
    ]),
    board: Object.freeze(['title', 'savedViews', 'stageSelector', 'columns']),
    builder: Object.freeze([
        'modeSwitch',
        'selection',
        'properties',
        'draftBanner',
        'publishDiff',
    ]),
    home: Object.freeze(['exceptions', 'setupChecklist']),
    list: Object.freeze(['title', 'savedViews', 'dataGrid', 'bulkActions']),
    record: Object.freeze([
        'breadcrumb',
        'titleStatus',
        'commandBar',
        'keyFacts',
        'sections',
        'childTables',
        'activity',
    ]),
    task: Object.freeze(['decision', 'scanInput', 'primaryAction']),
});
/** The canonical temporal kinds, and the only ones that carry `temporal`. */
const temporalFieldKinds = [
    'dateFieldType',
    'dateTimeFieldType',
    'timeFieldType',
];
const temporalPrecisions = ['millisecond', 'second'];
/**
 * **The only place a timezone spelling is written**, and now literally so.
 *
 * Each entry is exactly what that kind's canonical schema admits:
 * `dateFieldType.timezoneSemantics` and `timeFieldType.timezoneSemantics` are
 * single literals there, and `dateTimeFieldType`'s is a two-value enum.
 *
 * `satisfies` pins the KEYS to the temporal kinds, so a kind added to
 * `temporalFieldKinds` without an entry here fails to compile rather than
 * reaching the reader as an unmapped lookup.
 */
const timezoneSemanticsByKind = Object.freeze({
    dateFieldType: Object.freeze(['calendarDate']),
    dateTimeFieldType: Object.freeze(['offsetDateTime', 'utcInstant']),
    timeFieldType: Object.freeze(['localWallTime']),
});
/**
 * The accepted vocabulary, DERIVED from the table rather than declared beside
 * it.
 *
 * A review found the gap this closes: the broad list and the table were two
 * independent declarations, and nothing tied them together. Adding a spelling to
 * one kind's entry and forgetting the list would make `CompiledSurfaceField`
 * statically admit a value the parser refuses one check earlier as an
 * "unreadable temporal domain" -- not silent coercion, but exactly the
 * type-versus-runtime contradiction the single-authority claim says cannot
 * happen. The claim was false while both representations existed unchecked, and
 * deriving one from the other is what makes it true rather than restating it.
 */
const timezoneSemantics = Object.freeze([
    ...timezoneSemanticsByKind.dateFieldType,
    ...timezoneSemanticsByKind.dateTimeFieldType,
    ...timezoneSemanticsByKind.timeFieldType,
]);
/** Reads the manifest's logical field bindings, refusing any it cannot parse. */
function parseLogicalFieldBindings(payload) {
    if (!Object.hasOwn(payload, 'logicalFieldBindings'))
        return new Map();
    const parsed = LogicalFieldBindingSchema.array().safeParse(payload.logicalFieldBindings);
    if (!parsed.success)
        throw new SurfaceProjectionError('INVALID_SURFACE_MANIFEST', 'compiled surface projection has invalid logical field bindings');
    return new Map(parsed.data.map((binding) => [
        binding.fieldId,
        Object.freeze({
            ...binding,
            // A field with declared allowed values offers exactly those.
            ...(binding.allowedValues && {
                currencyCodes: Object.freeze([...(binding.allowedValues ?? [])]),
            }),
        }),
    ]));
}
/**
 * How many operations of an intent a surface may bind, and the reason is a
 * fact about the control that carries them rather than a preference.
 *
 * A submission names its operation, so dispatch no longer needs the intent to
 * be unique. What is still not general is the CONTROL: four of the five
 * intents are rendered by a single control whose identity is fixed by
 * something other than the operation -- `create` and `update` by the form
 * role's one Save button, `archive` and `restore` by whether the record is
 * archived. A second operation on any of those has nowhere to render, so it
 * stays refused BY NAME rather than binding invisibly. A family with no form
 * renders no `create` or `update` at all; there a surplus of either is left
 * unbound rather than refusing the family's read surfaces.
 *
 * `command` is the exception because each command renders its own named
 * button, which is the whole reason this limit lifted.
 *
 * **This is arity, not order.** ux-grammar's *"command bar orders the primary
 * action first; destructive actions live behind the overflow"* needs an
 * authored signal saying which command is primary, and the operation catalog
 * carries none -- `operationDefinition` has no `orderKey`. Commands therefore
 * render in a deterministic order that is not yet a meaningful one; the
 * grammar owns that gap and this constant does not paper over it.
 */
export const INTENT_RENDERED_ARITY = Object.freeze({
    archive: 1,
    command: Number.POSITIVE_INFINITY,
    create: 1,
    restore: 1,
    update: 1,
});
/**
 * The fields a Record form shows and sends: its query's fields less those it
 * declares omitted, which a declared Task of the record's page sets
 * (`surface.form.omit`, LOCATIONS), and less a price rule's stored proposal,
 * which only the price forms write (PRICE-FORMS-2). One rule for the render
 * and the reader.
 */
export function formFieldIds(surface) {
    const omitted = new Set([
        ...(surface.form?.omit ?? []),
        ...(surface.priceProposalFieldIds ?? []),
    ]);
    const may = surface.tickPress?.fieldIds;
    return omitted.size === 0 && !may
        ? surface.fieldIds
        : surface.fieldIds.filter((fieldId) => !omitted.has(fieldId) && (!may || may.has(fieldId)));
}
export class SurfaceProjectionError extends Error {
    code;
    name = 'SurfaceProjectionError';
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
/**
 * Resolves a surface's semantic read/write binding exclusively from the
 * request-pinned projections. Physical storage metadata is not part of this
 * contract.
 *
 * **Browser input selects an operation id; it does not authorize one or widen
 * the set.** Corrected 2026-08-08: this said *"Operation IDs are never
 * selected by browser input"*, which stopped being true the moment a
 * submission started naming its operation — directly above the reader that
 * produces the set it names from. The set is built here, from the pinned
 * catalog alone, and `submitSurfaceRuntimeIntent` may only pick a member of
 * it.
 */
export function readCompiledSurfaceDataBinding(view, shown) {
    assertRequestRuntimeView(view);
    const surface = compiledFrom.get(shown) ?? shown;
    // Navigation and related-surface lookups ask for many surfaces' bindings on
    // one page; each is resolved once per request view, a refusal included.
    let bindings = bindingsByView.get(view);
    if (!bindings) {
        bindings = new Map();
        bindingsByView.set(view, bindings);
    }
    const known = bindings.get(surface);
    if (known) {
        if (known.status === 'refused')
            throw known.error;
        return known.binding;
    }
    try {
        const binding = bindSurfaceData(view, surface);
        bindings.set(surface, { binding, status: 'bound' });
        return binding;
    }
    catch (error) {
        bindings.set(surface, { error, status: 'refused' });
        throw error;
    }
}
/**
 * COST-HIDDEN-1: a page with fields left out for the person is bound as the
 * release compiled it: what it may read is the gateway's to decide.
 */
const compiledFrom = new WeakMap();
export function shownInsteadOf(compiled, shown) {
    if (shown !== compiled)
        compiledFrom.set(shown, compiledFrom.get(compiled) ?? compiled);
    return shown;
}
const bindingsByView = new WeakMap();
/**
 * The entity a surface's bound query reads, or null where the surface does
 * not bind: the index navigation and related-surface lookups match on.
 */
export function surfaceSourceEntityId(view, surface) {
    try {
        // SMART-LIST-1: rows an engine gives are no list of the query's records.
        return (surface.list?.source?.sourceId ??
            readCompiledSurfaceDataBinding(view, surface).query.sourceEntityId);
    }
    catch {
        return null;
    }
}
function bindSurfaceData(view, surface) {
    recordCatalogParse('surfaceBinding');
    const query = registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId);
    if (!query) {
        throw invalidBinding('surface query is not registered in the pinned release');
    }
    if (!surfaceAcceptsQuery(surface, query.queryType)) {
        throw invalidBinding('surface role is incompatible with the pinned data-source query kind');
    }
    const queryFieldIds = query.queryType === 'aggregate'
        ? []
        : query.selections.map((selection) => selection.fieldId);
    if (queryFieldIds.length !== surface.fieldIds.length ||
        queryFieldIds.some((fieldId, index) => fieldId !== surface.fieldIds[index])) {
        throw invalidBinding('surface fields do not match the pinned data-source query selections');
    }
    if (surface.archetype === 'builder' &&
        fieldPreviewPair(readCompiledSurfaceManifest(view).surfaces, surface)
            ?.builder !== surface)
        throw invalidBinding('a preview requires one active record with the same read');
    if (query.queryType === 'aggregate' || surface.archetype === 'builder') {
        return Object.freeze({
            displayFieldId: null,
            operations: Object.freeze([]),
            query,
            relationInputs: Object.freeze({ status: 'unavailable' }),
        });
    }
    const projection = view.projections.operation;
    if (projection.payloadSchemaVersion !== OPERATION_CATALOG_PAYLOAD_VERSION) {
        throw invalidBinding('pinned operation projection has an invalid payload version');
    }
    let operationCatalog;
    try {
        operationCatalog = parsePinnedOperationCatalog(projection.payload);
    }
    catch (error) {
        throw invalidBinding(`pinned operation catalog is invalid: ${error instanceof Error ? error.message : String(error)}`);
    }
    const byOperationId = new Map();
    const intentCount = new Map();
    const surplus = new Map();
    let relationInputs = null;
    let authorityUnavailable = false;
    // Apply reads back the allocation, but the reviewed command acts on a
    // payment. Bind that action explicitly to its source record. An application
    // paired with issue is never a separate payment-form command.
    const paired = new Set();
    // The application types a target issue writes. Their correction is the
    // target's void, so their unapply is never offered on the payment either.
    const pairedApplications = new Set();
    // The apply operations of money held for a record: released here, never
    // applied here (the hold's own issue does that).
    const held = new Set();
    const holdTypes = new Map();
    const heldMoney = [];
    if (surface.surfaceRole === 'record' && query.queryType === 'get') {
        for (const op of operationCatalog) {
            if (op.lifecycle === 'active' &&
                'openItem' in op &&
                isOpenItemTargetIssue(op.openItem) &&
                // DEPOSIT-HOLD-1: a hold pays nobody. Its money goes back to the
                // credit by releasing the held amount here, then voiding the hold;
                // a refund paid cash out, so its application stays closed.
                holdsMoney(op.openItem)) {
                held.add(op.openItem.applyOperationId);
                holdTypes.set(op.openItem.issue.item.entityId, op.openItem.issue.item);
            }
            else if (op.lifecycle === 'active' &&
                'openItem' in op &&
                isOpenItemTargetIssue(op.openItem)) {
                paired.add(op.openItem.applyOperationId);
                pairedApplications.add(op.openItem.apply.application.entityId);
            }
        }
    }
    for (const value of operationCatalog) {
        // PARTS-BY-SECTION-1: a link is changed on a page of its own, which reads
        // what moves; no form or command of a record binds it.
        if (changesOneLink(value))
            continue;
        const operation = operationBinding(value);
        const item = 'openItem' in value ? value.openItem : undefined;
        const hold = operation.entityId && holdTypes.get(operation.entityId);
        if (hold && operation.intent === 'create')
            for (const relation of operation.relationInputs ?? [])
                if (relation.targetEntityId === query.sourceEntityId &&
                    // Only the hold's own "Held for": another link is not a second hold.
                    relation.relationId === heldForRelationId(hold.entityId) &&
                    !heldMoney.some(({ item }) => item.entityId === hold.entityId))
                    heldMoney.push({ item: hold, relationId: relation.relationId });
        const paymentApplication = surface.surfaceRole === 'record' &&
            query.queryType === 'get' &&
            !query.readModel &&
            query.lifecycle === 'active' &&
            query.legalEntityScope?.cardinality === 'exactlyOne' &&
            item?.bindingVersion === 'openItem.apply/v1' &&
            item.source.entityId === query.sourceEntityId &&
            operation.confirmation === 'humanRequired' &&
            // The application form has no evaluator for record predicates. Only
            // bind operations whose precondition is unconditionally true.
            inspectPredicateForExecution(operation.precondition).outcome ===
                'accepted' &&
            !paired.has(operation.operationId)
            ? Object.freeze({
                definition: value,
                item,
                ...(held.has(operation.operationId)
                    ? { holds: true }
                    : {}),
                ...paymentUnapplyFor(operationCatalog, item, pairedApplications),
            })
            : null;
        const entityId = operation.entityId ??
            registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId)
                ?.sourceEntityId;
        if (!paymentApplication && entityId !== query.sourceEntityId)
            continue;
        // Lifecycle-independent on purpose: the relations an entity carries are a
        // property of the entity, and an update form must disclose that they are
        // frozen even where the create effect has been retired.
        if (operation.intent === 'create') {
            // A create with NO contract carries no authority, so the entity's
            // authority is unavailable even though a create exists. `known` requires
            // that EVERY create declared one and that they agree.
            if (operation.relationInputs === null) {
                authorityUnavailable = true;
            }
            else if (relationInputs === null) {
                relationInputs = operation.relationInputs;
            }
            else if (!sameRelationInputs(relationInputs, operation.relationInputs)) {
                throw invalidBinding('surface entity has create operations declaring different relation inputs');
            }
        }
        if (operation.lifecycle !== 'active')
            continue;
        // REPAIR-EDGES-1: Take and Put back act on the record or slip a Task names
        // and read back the document they prepare. On that document's own page a
        // bare command could only be refused, whatever its state.
        if (operation.capabilityId === LINE_STOCK_DRAFT_CAPABILITY)
            continue;
        // MARK-SENT-1: both sending actions belong to the "Sent" panel, which
        // supplies the day, way and addressee, or the send that is taken back.
        if (operation.capabilityId === DOCUMENT_SEND_CAPABILITY)
            continue;
        // MONEY-ASKS-1: "Bill it again" belongs to the "Void" panel, which shows it
        // only where a void left the lines as not to be billed, and asks why.
        if (operation.capabilityId === BILL_AGAIN_CAPABILITY)
            continue;
        // SEND-MAIL-1: so does "Send by email", to the "Email" panel, which shows
        // it only on a document that can be sent, with its address and words.
        if (operation.capabilityId === DOCUMENT_EMAIL_CAPABILITY)
            continue;
        // MOVE-IN-1: an old bill comes in on "Open bills at the start day", which
        // supplies its number and amount; a bare "Carry in" could only be refused.
        if (operation.capabilityId === OPEN_ITEM_CARRY_IN_CAPABILITY)
            continue;
        // X17-DISPATCH-S3: an exact-set Hold, Confirm or Cancel belongs to the
        // job's Hold resources Task, which supplies the members, calendar and
        // reviewed instants and previews the operation's own grant. A bare command
        // would offer a second route without those inputs or that grant preview.
        // BOOKING-SLOT-1 review DEFECT 2: a unit Hold, Confirm or Cancel needs a
        // unit, hours or the current booking, which a bare command cannot supply.
        // BOOKING-SLOT-2: so does a unit hand-over or return (the booking).
        // It never renders as a plain record-page button; its Tasks read the
        // operation catalog, not this command list.
        if ('booking' in value &&
            (value.booking?.bindingVersion === 'booking.exactSet/v1' ||
                ((value.booking?.bindingVersion === 'booking.commitment/v1' ||
                    value.booking?.bindingVersion === 'booking.fulfilment/v1') &&
                    (value.booking.kind === 'unit' ||
                        // KIND-COUNT-1: what is asked for by kind, the same.
                        followsRole(view.projections.operation.payload, value.booking)))))
            continue;
        // The KNOWN LIMIT comment that stood here is deleted rather than moved:
        // it said an entity carrying a release AND a cancel "binds neither and
        // refuses by name", and named the rendering question as owed. That is what
        // this packet answered. `command` now admits many; the other four still
        // refuse, and INTENT_RENDERED_ARITY carries the reason.
        const bound = (intentCount.get(operation.intent) ?? 0) + 1;
        if (bound > INTENT_RENDERED_ARITY[operation.intent] &&
            !surplus.has(operation.intent))
            surplus.set(operation.intent, `surface entity has more than one active ${operation.tier} ${operation.intent} operation`);
        intentCount.set(operation.intent, bound);
        byOperationId.set(operation.operationId, Object.freeze({
            ...(paymentApplication ? { paymentApplication } : {}),
            ...(value.effect.kind === 'transitionStateEffect'
                ? { transition: value.effect }
                : capabilityStateGuard(value)),
            capabilityId: operation.capabilityId,
            confirmation: operation.confirmation,
            inputFields: operation.inputFields,
            ...(operation.derivedFields
                ? { derivedFields: operation.derivedFields }
                : {}),
            ...(operation.createOnlyFieldIds
                ? { createOnlyFieldIds: operation.createOnlyFieldIds }
                : {}),
            intent: operation.intent,
            label: operation.label ?? operationLabel(operation.operationId),
            operationId: operation.operationId,
            ...(value.excludedRoleKeys ? { roleRestricted: true } : {}),
            precondition: operation.precondition,
            systemInputArgumentKey: operation.systemInputArgumentKey,
        }));
    }
    // A surplus is refused by name wherever it could render. `create` and
    // `update` render only through the family's form; a family that declares no
    // active form has nowhere to render either, so its surplus is left unbound
    // (the operations stay governed through their own gateways) instead of making
    // its read-only List and Record unreadable.
    for (const [intent, message] of surplus) {
        if ((intent !== 'create' && intent !== 'update') ||
            familyDeclaresForm(view, query.sourceEntityId))
            throw invalidBinding(message);
        for (const [operationId, operation] of byOperationId)
            if (operation.intent === intent)
                byOperationId.delete(operationId);
    }
    return Object.freeze({
        displayFieldId: displayFieldIdFromPinnedQueries(view, query),
        ...(heldMoney.length ? { heldMoney: Object.freeze(heldMoney) } : {}),
        // Intent first so the four single-control intents keep the order every
        // existing expectation was written against, then operation id, which is
        // the only ordering signal the catalog carries -- `operationDefinition`
        // declares no `orderKey`. Deterministic, and NOT the grammar's
        // primary-action-first rule: see INTENT_RENDERED_ARITY.
        operations: Object.freeze([...byOperationId.values()].sort((left, right) => left.intent.localeCompare(right.intent) ||
            left.operationId.localeCompare(right.operationId))),
        query,
        relationInputs: authorityUnavailable || relationInputs === null
            ? Object.freeze({ status: 'unavailable' })
            : Object.freeze({ relationInputs, status: 'known' }),
    });
}
/**
 * BUILDER-UNAPPLY-FORM-1: the unapply a payment's applied amounts may offer.
 * Exactly one active unapply whose ends are the apply's own, confirmed by a
 * person and with an unconditionally true precondition (the form has no
 * record-predicate evaluator); none when there are several or the application
 * type belongs to a target issue.
 */
export function paymentUnapplyFor(catalog, apply, pairedApplications) {
    const ends = (binding) => JSON.stringify([binding.application, binding.source, binding.target]);
    const expected = ends(apply);
    const found = catalog.flatMap((value) => {
        const item = 'openItem' in value ? value.openItem : undefined;
        if (item?.bindingVersion !== 'openItem.unapply/v1')
            return [];
        const operation = operationBinding(value);
        return operation.lifecycle === 'active' &&
            ends(item) === expected &&
            !pairedApplications.has(item.application.entityId) &&
            operation.confirmation === 'humanRequired' &&
            inspectPredicateForExecution(operation.precondition).outcome ===
                'accepted'
            ? [Object.freeze({ definition: value, item })]
            : [];
    });
    return found.length === 1 ? { unapply: found[0] } : {};
}
/** Whether any active form surface in the pinned release edits this entity. */
function familyDeclaresForm(view, entityId) {
    return readCompiledSurfaceManifest(view).surfaces.some((surface) => surface.lifecycle === 'active' &&
        surface.surfaceRole === 'form' &&
        registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId)
            ?.sourceEntityId === entityId);
}
/**
 * The query a record picker enumerates a List's records through. A picker
 * needs labels only, so when the List's query computes a read model -- figures
 * per row, such as each order's total, each costing further reads -- the
 * options are read through a plain list query that presents the same records
 * instead: active, over the same entity, with the same selections, filter,
 * permission, tier and company-scope cardinality, and no read model. The
 * List's own entry authorization query is preferred (its company authority is
 * proven through that query), otherwise the first such query by id; with none
 * the List's own query is read, as before. Which List stands for the entity is
 * decided elsewhere and unchanged.
 */
export function pickerEnumerationQuery(view, surface, bound) {
    if (!bound.readModel)
        return bound;
    const payload = view.projections.query.payload;
    if (!isRecord(payload) || !Array.isArray(payload.queries))
        return bound;
    const fieldIds = (query) => query.selections.map((selection) => selection.fieldId);
    const plain = payload.queries.flatMap((entry) => {
        const queryId = isRecord(entry) ? entry.queryId : undefined;
        // Re-read through the validated catalog: only a checked definition counts.
        const candidate = typeof queryId === 'string'
            ? registeredSemanticQueryFromPinnedView(view, queryId)
            : undefined;
        return candidate &&
            candidate.queryType === 'list' &&
            candidate.lifecycle === 'active' &&
            !candidate.readModel &&
            candidate.sourceEntityId === bound.sourceEntityId &&
            candidate.tier === bound.tier &&
            candidate.permissionId === bound.permissionId &&
            candidate.legalEntityScope?.cardinality ===
                bound.legalEntityScope?.cardinality &&
            canonicalize(fieldIds(candidate)) === canonicalize(fieldIds(bound)) &&
            canonicalize(candidate.filter) === canonicalize(bound.filter)
            ? [candidate]
            : [];
    });
    const preferred = surface.workspace?.entry?.authorizationQueryId;
    return (plain.find((candidate) => candidate.queryId === preferred) ??
        plain.toSorted((left, right) => left.queryId.localeCompare(right.queryId))[0] ??
        bound);
}
/**
 * UI-GAPS-1: the one status a capability operation's own binding says it
 * moves the record from. An Issue (open-item issue, either version) leaves
 * draft; a stock document (receive, take, put back) leaves its stated from
 * state. Every other binding states no single from-status and keeps no guard.
 */
export function capabilityStateGuard(value) {
    if (value.effect.kind !== 'registeredCapabilityEffect')
        return {};
    const item = 'openItem' in value ? value.openItem : undefined;
    if (item?.bindingVersion === 'openItem.issue/v1' ||
        item?.bindingVersion === 'openItem.issue/v2')
        return {
            stateGuard: {
                stateFieldId: item.item.stateFieldId,
                fromStateId: item.item.states.draft,
            },
        };
    const posting = 'documentPosting' in value ? value.documentPosting : undefined;
    if (posting && 'state' in posting && posting.state)
        return {
            stateGuard: {
                stateFieldId: posting.state.field,
                fromStateId: posting.state.from,
            },
        };
    return {};
}
function displayFieldIdFromPinnedQueries(view, boundQuery) {
    const payload = view.projections.query.payload;
    if (!isRecord(payload) || !Array.isArray(payload.queries)) {
        throw invalidBinding('pinned query catalog has an invalid envelope');
    }
    // registeredQueryFromPinnedView validated every entry before returning the
    // bound query above. Reuse those validated definitions to select the
    // entity's declared resolve/display authority without module-specific IDs.
    const resolveQueries = payload.queries.filter((candidate) => candidate.lifecycle === 'active' &&
        candidate.queryType === 'resolve' &&
        candidate.sourceEntityId === boundQuery.sourceEntityId &&
        candidate.tier === 'q0');
    if (resolveQueries.length > 1) {
        throw invalidBinding('surface entity has more than one active Q0 resolve query');
    }
    const resolve = resolveQueries[0];
    if (!resolve)
        return null;
    const selectedFieldIds = new Set(boundQuery.selections.map((selection) => selection.fieldId));
    const keys = [...(resolve.resolveMatchKeys ?? [])]
        .filter((key) => selectedFieldIds.has(key.fieldId))
        .sort((left, right) => (left.authority === right.authority
        ? 0
        : left.authority === 'advisory'
            ? -1
            : 1) || left.orderKey - right.orderKey);
    return keys[0]?.fieldId ?? null;
}
// Contextual Builders are paired by their exact registered get, never by
// entity alone. Multiple records or multiple Builders leave no implicit owner.
export function fieldPreviewPair(surfaces, surface) {
    const active = surfaces.filter((s) => s.lifecycle === 'active' &&
        s.dataSourceQueryId === surface.dataSourceQueryId);
    const records = active.filter((s) => s.archetype === 'record' && s.surfaceRole === 'record');
    const builders = active.filter((s) => s.archetype === 'builder');
    if (records.length !== 1 || builders.length !== 1)
        return null;
    const builder = builders[0];
    const record = records[0];
    if ((surface !== record && surface !== builder) ||
        builder.surfaceRole !== null ||
        builder.workspace?.membership !== 'contextual' ||
        Object.keys(builder.workspace).length !== 1 ||
        builder.slots.map((slot) => slot.slot).join() !==
            slotsByArchetype.builder.join() ||
        builder.slots.some((slot, index) => slot.contentReferenceId !==
            builder.surfaceId.split(':')[0] +
                ':capability.standard_surface_content' ||
            (index > 0 && builder.slots[index - 1].orderKey >= slot.orderKey)) ||
        builder.documentEditor ||
        builder.form ||
        builder.list ||
        builder.layouts ||
        builder.popupActions ||
        builder.composition ||
        builder.openItemAccount ||
        builder.report ||
        builder.recordImport ||
        builder.launcher ||
        builder.recordTemplateBinding)
        return null;
    return { builder, record };
}
function surfaceAcceptsQuery(surface, queryType) {
    if (surface.archetype === 'builder')
        return queryType === 'get';
    if (surface.archetype === 'task' && surface.recordImport)
        return queryType === 'list';
    if (surface.archetype === 'map')
        return !!surface.map && queryType === 'list';
    if (surface.archetype === 'list' && surface.report)
        return (queryType === 'list' &&
            surface.dataSourceQueryId === surface.report.body.source.queryId);
    if (surface.archetype === 'calendar')
        return (!!(surface.calendar || surface.calendarResourceRows) &&
            queryType === 'list');
    if (surface.archetype === 'board')
        return !!surface.board && queryType === 'list';
    return surface.archetype === 'task' && surface.surfaceRole === null
        ? queryType === 'aggregate'
        : surface.surfaceRole === 'list'
            ? queryType === 'list' || queryType === 'search'
            : surface.surfaceRole === 'form' || surface.surfaceRole === 'record'
                ? queryType === 'get' || queryType === 'resolve'
                : false;
}
/**
 * SurfaceRuntime accepts only the surface projection from an issued Freeze D
 * view. It never accepts a release, tenant, or surface manifest separately.
 */
export function readCompiledSurfaceManifest(view) {
    assertRequestRuntimeView(view);
    const projection = view.projections.surface;
    // An issued view's payload is a deeply frozen clone of the release's, new
    // on every request. The parse is reused by content (the payload version and
    // its exact JSON), and published only once the whole manifest was admitted;
    // a refused manifest is never cached and refuses again.
    const payload = projection.payload;
    if (isRecord(payload) && Object.isFrozen(payload)) {
        const known = parsedManifestsByPayload.get(payload);
        if (known)
            return known;
        let content;
        try {
            content = `${projection.payloadSchemaVersion}\n${JSON.stringify(payload)}`;
        }
        catch {
            content = undefined;
        }
        const cached = content === undefined ? undefined : parsedManifestsByContent.get(content);
        if (cached) {
            parsedManifestsByPayload.set(payload, cached);
            return cached;
        }
        const parsed = parseCompiledSurfaceManifest(view.projections);
        if (content !== undefined) {
            if (parsedManifestsByContent.size >= PARSED_MANIFEST_LIMIT)
                parsedManifestsByContent.delete(parsedManifestsByContent.keys().next().value);
            parsedManifestsByContent.set(content, parsed);
        }
        parsedManifestsByPayload.set(payload, parsed);
        return parsed;
    }
    return parseCompiledSurfaceManifest(view.projections);
}
/** How many releases' parsed manifests are kept; the oldest goes first. */
const PARSED_MANIFEST_LIMIT = 8;
const parsedManifestsByContent = new Map();
const parsedManifestsByPayload = new WeakMap();
/**
 * The server's full catalog parses (operation catalog, query catalog,
 * surface manifest, surface bindings), counted where each parse runs.
 */
export { catalogParseCount } from '../../../packages/runtime/src/catalog-parse-count.js';
function parseCompiledSurfaceManifest({ surface: projection, query: queries, }) {
    recordCatalogParse('surfaceManifest');
    if (!SUPPORTED_SURFACE_MANIFEST_PAYLOAD_VERSIONS.some((version) => version === projection.payloadSchemaVersion)) {
        throw new SurfaceProjectionError('UNSUPPORTED_SURFACE_VERSION', `unsupported surface payload version ${projection.payloadSchemaVersion}`);
    }
    const payloadSchemaVersion = projection.payloadSchemaVersion;
    const payload = projection.payload;
    if (!isRecord(payload) ||
        payload.kind !== 'surfaceManifestPayload' ||
        payload.schemaVersion !== payloadSchemaVersion ||
        !Array.isArray(payload.surfaces)) {
        throw new SurfaceProjectionError('INVALID_SURFACE_MANIFEST', 'compiled surface projection has an invalid envelope');
    }
    const seenSurfaceIds = new Set();
    const entityOf = (queryId) => {
        const known = queries.payload;
        const found = isRecord(known) && Array.isArray(known.queries)
            ? known.queries.find((one) => isRecord(one) && one.queryId === queryId)
            : undefined;
        return isRecord(found) ? String(found.sourceEntityId) : '';
    };
    const logical = parseLogicalFieldBindings(payload);
    const proposals = new Set((Array.isArray(payload.billingPlans) ? payload.billingPlans : []).flatMap((plan) => {
        const bound = isRecord(plan) ? plan.bindings : null;
        return isRecord(bound) && typeof bound.termsFieldId === 'string'
            ? [bound.termsFieldId]
            : [];
    }));
    const surfaces = payload.surfaces.map((value, index) => {
        const parsed = parseSurface(value, index, logical, entityOf);
        const held = parsed.fieldIds.filter((id) => proposals.has(id));
        const surface = held.length
            ? Object.freeze({
                ...parsed,
                priceProposalFieldIds: Object.freeze(held),
            })
            : parsed;
        if (seenSurfaceIds.has(surface.surfaceId)) {
            throw new SurfaceProjectionError('DUPLICATE_SURFACE_ID', `compiled surface projection repeats ${surface.surfaceId}`);
        }
        seenSurfaceIds.add(surface.surfaceId);
        return surface;
    });
    if (payloadSchemaVersion === FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION &&
        payload.navigation !== undefined) {
        throw invalidNavigation('a flat v0 surface manifest cannot contain compiled navigation grouping');
    }
    if (payloadSchemaVersion === GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION &&
        payload.navigation === undefined) {
        throw invalidNavigation('a grouped v1 surface manifest is missing compiled navigation grouping');
    }
    const navigation = payload.navigation !== undefined
        ? parseNavigationTree(payload.navigation, surfaces)
        : null;
    if (payloadSchemaVersion !== COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION &&
        surfaces.some((surface) => surface.composition))
        throw new SurfaceProjectionError('UNSUPPORTED_SURFACE_VERSION', 'composition requires the v2 surface envelope');
    validateNavigationReachability(navigation, surfaces);
    return Object.freeze({
        kind: 'surfaceManifestPayload',
        navigation,
        schemaVersion: payloadSchemaVersion,
        surfaces: Object.freeze(surfaces),
    });
}
function parseNavigationTree(value, surfaces) {
    if (!isRecord(value) ||
        value.kind !== 'navigationTree' ||
        !Array.isArray(value.entries) ||
        value.entries.length === 0 ||
        value.entries.length > 5) {
        throw invalidNavigation('compiled navigation has an invalid tree');
    }
    const surfaceIds = new Set(surfaces.map((surface) => surface.surfaceId));
    const navigationIds = new Set();
    const entries = value.entries.map((entry, index) => {
        const parsed = parseNavigationEntry(entry, `navigation.entries[${String(index)}]`, 0, navigationIds, surfaceIds);
        if (parsed.kind !== 'navigationGroup') {
            throw invalidNavigation('compiled navigation top-level entries must be groups');
        }
        return parsed;
    });
    return Object.freeze({
        entries: Object.freeze(entries),
        kind: 'navigationTree',
    });
}
function parseNavigationEntry(value, path, depth, navigationIds, surfaceIds) {
    if (!isRecord(value) || depth > 2) {
        throw invalidNavigation(`${path} is invalid or nested too deeply`);
    }
    if (value.kind === 'navigationSurface') {
        if (!isNonBlank(value.surfaceId) || !surfaceIds.has(value.surfaceId)) {
            throw invalidNavigation(`${path} references an unknown surface`);
        }
        return Object.freeze({
            kind: 'navigationSurface',
            surfaceId: value.surfaceId,
        });
    }
    if (value.kind !== 'navigationGroup' ||
        !isNonBlank(value.label) ||
        !isNonBlank(value.navigationId) ||
        !Array.isArray(value.children) ||
        value.children.length === 0 ||
        navigationIds.has(value.navigationId)) {
        throw invalidNavigation(`${path} is not a valid navigation group`);
    }
    navigationIds.add(value.navigationId);
    return Object.freeze({
        children: Object.freeze(value.children.map((child, index) => parseNavigationEntry(child, `${path}.children[${String(index)}]`, depth + 1, navigationIds, surfaceIds))),
        ...(value.icon === undefined
            ? {}
            : { icon: NavigationIconSchema.parse(value.icon) }),
        kind: 'navigationGroup',
        label: value.label,
        navigationId: value.navigationId,
    });
}
function validateNavigationReachability(navigation, surfaces) {
    const expected = surfaces
        .filter((surface) => surface.lifecycle === 'active' && isNavigationSurface(surface))
        .map((surface) => surface.surfaceId)
        .sort();
    if (!navigation) {
        if (expected.length > 5) {
            throw invalidNavigation('an over-budget surface manifest is missing compiled navigation grouping');
        }
        return;
    }
    const observed = navigation.entries.flatMap(navigationSurfaceIds).sort();
    if (observed.length !== new Set(observed).size ||
        observed.length !== expected.length ||
        observed.some((surfaceId, index) => surfaceId !== expected[index])) {
        throw invalidNavigation('compiled navigation must reach every active navigation surface exactly once');
    }
}
function navigationSurfaceIds(entry) {
    return entry.kind === 'navigationSurface'
        ? [entry.surfaceId]
        : entry.children.flatMap(navigationSurfaceIds);
}
function isNavigationSurface(surface) {
    return surface.workspace
        ? surface.workspace.membership !== 'contextual'
        : surface.surfaceRole === 'list' ||
            (surface.surfaceRole === null &&
                (surface.archetype === 'list' ||
                    surface.archetype === 'home' ||
                    surface.archetype === 'task'));
}
function invalidNavigation(message) {
    return new SurfaceProjectionError('INVALID_SURFACE_NAVIGATION', message);
}
/** SMART-LIST-1: colours and widths of a column that is read by another name
 * than it is stored by (`withChargeAsFigure`). */
function ofShownColumns(compiled, stored, list) {
    const before = SurfaceListSchema.safeParse(stored).data?.columns ?? [];
    const now = new Map(before.flatMap(({ field }, at) => {
        const shown = list?.columns[at]?.field;
        return shown !== undefined && shown !== field
            ? [[field, shown]]
            : [];
    }));
    if (now.size === 0)
        return compiled;
    const { revision } = compiled;
    return {
        ...compiled,
        revision: {
            ...revision,
            toneRules: revision.toneRules.map((rule) => rule.target.kind === 'listCell'
                ? {
                    ...rule,
                    target: {
                        ...rule.target,
                        fieldId: now.get(rule.target.fieldId) ?? rule.target.fieldId,
                    },
                }
                : rule),
            sizing: revision.sizing.map((entry) => entry.kind === 'listColumn'
                ? { ...entry, fieldId: now.get(entry.fieldId) ?? entry.fieldId }
                : entry),
        },
    };
}
function parseSurface(value, index, logical = new Map(), 
/** The record type a query lists. */
entityOf = () => '') {
    if (!isRecord(value))
        invalidSurface(index);
    const archetype = value.archetype;
    const lifecycle = value.lifecycle;
    const surfaceRole = value.surfaceRole ?? null;
    if (!includes(archetypes, archetype))
        invalidSurface(index);
    if (!includes(lifecycleValues, lifecycle))
        invalidSurface(index);
    if (surfaceRole !== null && !includes(surfaceRoles, surfaceRole)) {
        invalidSurface(index);
    }
    if (!Array.isArray(value.fieldIds) || !value.fieldIds.every(isNonBlank)) {
        invalidSurface(index);
    }
    if (!Array.isArray(value.slots) || !Array.isArray(value.statusRoles)) {
        invalidSurface(index);
    }
    if (!value.statusRoles.every((role) => includes(statusRoles, role))) {
        invalidSurface(index);
    }
    if (!isNonBlank(value.dataSourceQueryId) ||
        !isNonBlank(value.label) ||
        !isNonBlank(value.surfaceId)) {
        invalidSurface(index);
    }
    const seenSlots = new Set();
    const slots = value.slots.map((slot, slotIndex) => {
        const parsed = parseSlot(slot, index, slotIndex, archetype);
        if (seenSlots.has(parsed.slot)) {
            throw new SurfaceProjectionError('INVALID_SURFACE_SLOT', `surface ${String(value.surfaceId)} repeats slot ${parsed.slot}`);
        }
        seenSlots.add(parsed.slot);
        return parsed;
    });
    const fields = parseSurfaceFields(value, index, logical);
    const list = value.list === undefined
        ? undefined
        : withChargeAsFigure(SurfaceListSchema.parse(value.list), () => entityOf(String(value.dataSourceQueryId)));
    return Object.freeze({
        ...(value.recordTemplateBinding === undefined
            ? {}
            : {
                recordTemplateBinding: RecordTemplateBindingSchema.parse(value.recordTemplateBinding),
            }),
        ...(archetype === 'map' ? { map: SurfaceMapSchema.parse(value.map) } : {}),
        ...(value.openItemAccount
            ? { openItemAccount: OpenItemAccountSchema.parse(value.openItemAccount) }
            : {}),
        ...(value.report
            ? { report: ReportRevisionSchema.parse(value.report) }
            : {}),
        // A named measure's page is its trial or approved total, read through the
        // same grouped report reader.
        ...(value.measure
            ? {
                report: ((m) => ({
                    reportId: m.measureId,
                    revisionId: m.revisionId,
                    predecessorDigest: m.predecessorDigest,
                    contractDigest: m.contractDigest,
                    body: m.body,
                }))(MeasureRevisionSchema.parse(value.measure)),
            }
            : {}),
        ...(archetype === 'calendar'
            ? value.calendarResourceRows !== undefined
                ? {
                    calendarResourceRows: SurfaceTimelineSchema.parse(value.calendarResourceRows),
                }
                : {
                    calendar: SurfaceCalendarSchema.parse(value.calendar),
                    calendarFactLabels: BoardPresentationSchema.shape.facts.parse(value.calendarFactLabels),
                }
            : {}),
        ...(archetype === 'board'
            ? {
                board: SurfaceBoardSchema.parse(value.board),
                boardPresentation: BoardPresentationSchema.parse(value.boardPresentation),
            }
            : {}),
        ...(value.composition === undefined
            ? {}
            : { composition: SurfaceCompositionSchema.parse(value.composition) }),
        ...(value.workspace === undefined
            ? {}
            : { workspace: SurfaceWorkspaceSchema.parse(value.workspace) }),
        ...(list === undefined
            ? {}
            : {
                list,
            }),
        ...(value.presentation === undefined
            ? {}
            : {
                presentation: ofShownColumns(CompiledPresentationSchema.parse(value.presentation), value.list, list),
            }),
        ...(value.popupActions === undefined
            ? {}
            : {
                popupActions: CompiledPopupSchema.array()
                    .min(1)
                    .parse(value.popupActions),
            }),
        ...(value.layouts === undefined
            ? {}
            : {
                layouts: SurfaceLayoutSchema.array()
                    .min(1)
                    .max(2)
                    .parse(value.layouts),
            }),
        ...(value.form === undefined
            ? {}
            : { form: SurfaceFormSchema.parse(value.form) }),
        ...(value.recordImport === undefined
            ? {}
            : { recordImport: ReleasedRecordImportSchema.parse(value.recordImport) }),
        ...(value.launcher === undefined
            ? {}
            : { launcher: SurfaceLauncherSchema.parse(value.launcher) }),
        ...(value.documentEditor === undefined
            ? {}
            : {
                documentEditor: SurfaceDocumentEditorSchema.parse(value.documentEditor),
            }),
        archetype,
        dataSourceQueryId: value.dataSourceQueryId,
        fieldIds: Object.freeze([...value.fieldIds]),
        ...(fields === undefined ? {} : { fields }),
        label: value.label,
        lifecycle,
        slots: Object.freeze(slots),
        statusRoles: Object.freeze([...value.statusRoles]),
        surfaceId: value.surfaceId,
        surfaceRole,
    });
}
function invalidField(message) {
    return new SurfaceProjectionError('INVALID_SURFACE_FIELD', message);
}
/**
 * Reads the per-field kinds a v2 manifest carries, and refuses rather than
 * dropping.
 *
 * `U5b`'s round-1 defect was a reader that built a fresh object from the keys
 * it recognised, so an unrecognised `disclosureTier` was silently discarded and
 * the surface rendered as though nothing had been declared. The same shape here
 * is worse: an unrecognised kind would fall back to a text box, which is
 * indistinguishable from a field the compiler never described. So an unknown
 * kind is refused **by name** -- the message says which kind, because a reader
 * one version behind its compiler needs to learn what it is missing, not that
 * something was wrong.
 *
 * The parity check is the second half. A `fields` array that is short, long, or
 * out of order against `fieldIds` means the projection and the form disagree
 * about what this surface has, and the failure that follows is a form rendering
 * some controls correctly and the rest as bare text -- the exact silent
 * degradation this packet exists to remove. Refused as one fault, named.
 */
function parseSurfaceFields(value, surfaceIndex, logical) {
    // Absence is a state, not a default. Under every profile that does not emit
    // per-field kinds the key is not there at all; `Object.hasOwn` keeps that
    // distinguishable from a surface whose field list is genuinely empty.
    if (!Object.hasOwn(value, 'fields'))
        return undefined;
    if (!Array.isArray(value.fields)) {
        throw invalidField(`compiled surface ${surfaceIndex} declares a non-array field list`);
    }
    const fields = value.fields.map((entry, fieldIndex) => {
        const field = parseSurfaceField(entry, surfaceIndex, fieldIndex);
        const binding = logical.get(field.fieldId);
        return binding ? Object.freeze({ ...field, logical: binding }) : field;
    });
    const fieldIds = value.fieldIds;
    if (fields.length !== fieldIds.length ||
        fields.some((field, fieldIndex) => field.fieldId !== fieldIds[fieldIndex])) {
        throw invalidField(`compiled surface ${surfaceIndex} declares field kinds that do not match its selected fields`);
    }
    return Object.freeze(fields);
}
function parseSurfaceField(value, surfaceIndex, fieldIndex) {
    const at = `compiled surface ${surfaceIndex} field ${fieldIndex}`;
    if (!isRecord(value) || !isNonBlank(value.fieldId)) {
        throw invalidField(`${at} is not a declared field`);
    }
    if (!includes(COMPILED_FIELD_KINDS, value.kind)) {
        throw invalidField(`${at} (${value.fieldId}) declares the unrecognised field kind ${JSON.stringify(value.kind)}`);
    }
    const kind = value.kind;
    if (typeof value.required !== 'boolean') {
        throw invalidField(`${at} (${value.fieldId}) does not declare whether it is required`);
    }
    const required = value.required;
    const common = { fieldId: value.fieldId, required };
    // Present exactly when the kind is `enumFieldType`: options on any other kind
    // mean the payload was built by something this reader does not understand,
    // and their absence on an enum would render a choice with nothing to choose.
    if (Object.hasOwn(value, 'options') !== (kind === 'enumFieldType')) {
        throw invalidField(`${at} (${value.fieldId}) carries options that do not belong to kind ${kind}`);
    }
    if (includes(temporalFieldKinds, kind)) {
        return parseTemporalField(value, kind, common, at);
    }
    if (kind !== 'enumFieldType') {
        if (Object.hasOwn(value, 'temporal')) {
            throw invalidField(`${at} (${value.fieldId}) carries temporal precision that does not belong to kind ${kind}`);
        }
        return Object.freeze({ ...common, kind });
    }
    if (Object.hasOwn(value, 'temporal')) {
        throw invalidField(`${at} (${value.fieldId}) carries temporal precision that does not belong to kind ${kind}`);
    }
    if (!Array.isArray(value.options)) {
        throw invalidField(`${at} (${value.fieldId}) declares a non-array option list`);
    }
    const options = value.options.map((option) => {
        if (!isRecord(option) ||
            !isNonBlank(option.optionId) ||
            !isNonBlank(option.label)) {
            throw invalidField(`${at} (${value.fieldId}) declares an invalid enum option`);
        }
        return Object.freeze({ label: option.label, optionId: option.optionId });
    });
    return Object.freeze({
        ...common,
        kind,
        options: Object.freeze(options),
    });
}
/**
 * `temporal` is present exactly for a temporal kind, and a temporal kind without
 * it is refused rather than rendered.
 *
 * That asymmetry with `options` is deliberate: an enum missing its options
 * renders a visibly empty choice, but a `dateTimeFieldType` missing its
 * precision and timezone semantics renders a control that looks fine and cannot
 * express the stored value. The silent one is the one that has to be refused.
 *
 * **Both discriminants are bound to the kind, and the second one was the
 * defect.** The first cut bound `precision` to the kind -- `null` for
 * `dateFieldType` alone -- and then checked `timezoneSemantics` only for
 * membership in the union of all four spellings, so `dateFieldType` +
 * `utcInstant` and `timeFieldType` + `calendarDate` were admitted while the
 * renderer picked its control from `kind`. One discriminant was checked
 * properly and the other was not, in the same function.
 */
function parseTemporalField(value, kind, common, at) {
    if (!Object.hasOwn(value, 'temporal')) {
        throw invalidField(`${at} (${String(value.fieldId)}) carries temporal precision that does not belong to kind ${kind}`);
    }
    const temporal = value.temporal;
    if (!isRecord(temporal) ||
        !includes(timezoneSemantics, temporal.timezoneSemantics) ||
        (temporal.precision !== null &&
            !includes(temporalPrecisions, temporal.precision))) {
        throw invalidField(`${at} (${String(value.fieldId)}) declares an unreadable temporal domain`);
    }
    if ((temporal.precision === null) !== (kind === 'dateFieldType')) {
        throw invalidField(`${at} (${String(value.fieldId)}) declares a temporal precision that kind ${kind} cannot carry`);
    }
    if (!includes(timezoneSemanticsByKind[kind], temporal.timezoneSemantics)) {
        throw invalidField(`${at} (${String(value.fieldId)}) declares timezone semantics ${temporal.timezoneSemantics} that kind ${kind} cannot carry`);
    }
    // The VALIDATED value, never a second spelling. Returning a hardcoded literal
    // here is how the table and the returned value could disagree: the check would
    // admit and the parser would quietly substitute. The one cast is justified by
    // the four refusals immediately above -- shape, vocabulary, precision-to-kind
    // and semantics-to-kind -- and there is no other route out of this function.
    return Object.freeze({
        ...common,
        kind,
        temporal: Object.freeze({
            precision: temporal.precision,
            timezoneSemantics: temporal.timezoneSemantics,
        }),
    });
}
/** MOVE-IN-BOOKS-1: the change of one link of a saved record is no button of a
 * form or a command bar: it has its own panel (place-change.ts). */
const changesOneLink = (value) => value.effect.kind === 'setRelationEffect';
/** An operation's binding, read once per pinned (frozen) definition. */
function operationBinding(value) {
    const known = operationBindings.get(value);
    if (known)
        return known;
    const binding = parseOperationBinding(value);
    if (Object.isFrozen(value))
        operationBindings.set(value, binding);
    return binding;
}
const operationBindings = new WeakMap();
function parseOperationBinding(value) {
    // The whole catalog was admitted before entity selection, so this reader
    // only interprets the shared authority's discriminated result. It keeps no
    // envelope, identity, or per-definition validator of its own.
    const effect = value.effect;
    const capabilityEffect = effect.kind === 'registeredCapabilityEffect';
    const intent = capabilityEffect ? 'command' : operationIntent(effect.kind);
    if (!intent) {
        throw invalidBinding('pinned operation catalog contains a destructive or unknown effect');
    }
    return {
        capabilityId: capabilityEffect ? effect.capability.targetId : null,
        confirmation: value.confirmation,
        entityId: capabilityEffect ? null : effect.entity.targetId,
        label: value.label ?? null,
        inputFields: value.inputContract === undefined
            ? null
            : Object.freeze(value.inputContract.fields
                .filter((field) => field.writable &&
                value.inputContract.writableFieldIds.includes(field.fieldId))
                .map((field) => Object.freeze({
                fieldId: field.fieldId,
                kind: field.fieldKind,
                temporal: field.temporal,
                bounds: field.bounds,
                required: field.required,
            }))),
        // ADR-0094: a derived value is shown read-only at its target's scale.
        // X7: a derived date or date-time is shown as one.
        ...(value.inputContract?.derivedFields?.length
            ? {
                derivedFields: Object.freeze(value.inputContract.derivedFields.map((field) => Object.freeze({
                    fieldId: field.fieldId,
                    kind: field.valueType === 'date'
                        ? 'dateFieldType'
                        : field.valueType === 'dateTime'
                            ? 'dateTimeFieldType'
                            : 'exactDecimalFieldType',
                    bounds: Object.freeze({
                        maximumLength: null,
                        precision: field.precision,
                        scale: field.scale,
                    }),
                    required: false,
                }))),
            }
            : {}),
        ...(value.inputContract?.createOnlyFieldIds?.length
            ? { createOnlyFieldIds: value.inputContract.createOnlyFieldIds }
            : {}),
        intent,
        lifecycle: value.lifecycle,
        operationId: value.operationId,
        precondition: value.precondition,
        readBackQueryId: value.readBackQueryId,
        relationInputs: parseRelationInputs(value.inputContract),
        systemInputArgumentKey: value.inputContract?.systemInput?.argumentKey ?? null,
        tier: value.tier,
    };
}
/**
 * Returns `null` when the operation declares NO input contract at all, which is
 * a legitimate compiled state: the projection emits `inputContract` only for the
 * current language version, so a historical create arrives without one. Reading
 * that absence as an empty relation list is a positive assertion this reader
 * cannot support, and it is what re-collapsed unknown into none once already.
 */
function parseRelationInputs(inputContract) {
    if (inputContract === undefined)
        return null;
    const carriesTargets = inputContract.schemaVersion === 'northstar.module-input-contract/v3' ||
        inputContract.schemaVersion === 'northstar.module-input-contract/v4';
    return Object.freeze(inputContract.relationInputs.map((relation) => Object.freeze({
        archiveBehavior: relation.archiveBehavior,
        relationId: relation.relationId,
        required: relation.required,
        targetEntityId: carriesTargets ? relation.targetEntityId : null,
    })));
}
function sameRelationInputs(left, right) {
    return (left.length === right.length &&
        left.every((relation, index) => relation.relationId === right[index]?.relationId &&
            relation.required === right[index]?.required &&
            relation.targetEntityId === right[index]?.targetEntityId &&
            // archiveBehavior is compared too. Dropping it made two contracts that
            // differ only on archive behaviour count as "agreement", which the
            // phrase entity relation AUTHORITY does not survive.
            relation.archiveBehavior === right[index]?.archiveBehavior));
}
function operationLabel(operationId) {
    const local = operationId.slice(operationId.lastIndexOf('.') + 1);
    const action = local.slice(local.lastIndexOf('_') + 1);
    return action.length === 0
        ? 'Run command'
        : action.slice(0, 1).toUpperCase() + action.slice(1).replaceAll('_', ' ');
}
/**
 * A record transition is a named command from a surface's point of view: the
 * record is already staged, the button names the move, and the server chooses
 * the outcome. Its posted arguments -- `recordId` and `expectedRevision` --
 * are byte-for-byte the capability command's, so it binds to the same intent
 * rather than minting one the rest of the shell does not understand.
 *
 * Returning `null` here is not a small failure: `parseOperationBinding` raises
 * `INVALID_SURFACE_BINDING` for the whole surface contract, so an unmapped
 * effect kind takes every surface in the release down, the same shape as the
 * catalog defect ADR-0050 §1 recorded one layer lower.
 */
function operationIntent(value) {
    switch (value) {
        case 'archiveRecordEffect':
            return 'archive';
        case 'createRecordEffect':
            return 'create';
        case 'restoreRecordEffect':
            return 'restore';
        case 'transitionStateEffect':
            return 'command';
        case 'updateRecordEffect':
            return 'update';
        default:
            return null;
    }
}
function invalidBinding(message) {
    return new SurfaceProjectionError('INVALID_SURFACE_BINDING', message);
}
function parseSlot(value, surfaceIndex, slotIndex, archetype) {
    if (!isRecord(value) ||
        !isNonBlank(value.contentReferenceId) ||
        !isNonBlank(value.slot) ||
        !isNonBlank(value.slotId) ||
        !Number.isSafeInteger(value.orderKey) ||
        Number(value.orderKey) < 0 ||
        !slotsByArchetype[archetype].includes(value.slot) ||
        // Refused rather than dropped. `parseSlot` builds a fresh object from the
        // keys it recognises, so an unrecognised tier would be silently discarded --
        // the adoption trap this reader previously carried.
        (value.disclosureTier !== undefined &&
            !includes(disclosureTiers, value.disclosureTier))) {
        throw new SurfaceProjectionError('INVALID_SURFACE_SLOT', `compiled surface ${surfaceIndex} has an invalid slot at ${slotIndex}`);
    }
    return Object.freeze({
        contentReferenceId: value.contentReferenceId,
        ...(value.disclosureTier === undefined
            ? {}
            : { disclosureTier: value.disclosureTier }),
        orderKey: Number(value.orderKey),
        slot: value.slot,
        slotId: value.slotId,
    });
}
function invalidSurface(index) {
    throw new SurfaceProjectionError('INVALID_SURFACE_MANIFEST', `compiled surface at index ${index} has an invalid shape`);
}
function includes(values, value) {
    return typeof value === 'string' && values.some((entry) => entry === value);
}
function isNonBlank(value) {
    return typeof value === 'string' && value.trim() !== '';
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
