"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * On the FROZEN design of before the built-in orders went; the census of the
 * application as it ships is in `shipped-design-censuses`.
 *
 * AI-UNDO-1 slice 2: the reversibility declaration derived from the release. The compiler emits it in the agent-discovery chunk
 * (reader floor 5) under the cut, unadopted compiler-semantic profile v3
 * (ADR-0047); the assistant routes record types no capability owns through
 * it, and a release without it asks. This census
 * is what the act-at-once set is reviewed from.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const normalize_js_1 = require("../../packages/canonical-model/src/normalize.js");
const reversibility_js_1 = require("../../packages/canonical-model/src/reversibility.js");
const reversibility_js_2 = require("../../packages/compiler/src/reversibility.js");
const compiled_view_js_1 = require("../agent/compiled-view.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const reversibility_js_3 = require("../../packages/canonical-model/src/reversibility.js");
const reversibility_js_4 = require("../../packages/compiler/src/reversibility.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
function firstPartyDeclaration(extra = {}, editOperations = (operations) => operations) {
    const view = (0, compiled_view_js_1.compiledAppView)();
    const release = {
        ...(0, normalize_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))),
        ...extra,
    };
    const agent = view.projections.agent.payload;
    return (0, reversibility_js_2.deriveReversibility)(editOperations(view.projections.operation.payload.operations), release, new Set(agent.confirmationRequiredFor ?? []));
}
const local = (id) => id.split(/[.:]/u).pop();
(0, node_test_1.default)('every operation of the frozen design carries a declaration, and the canonical reader parses it', () => {
    const declaration = firstPartyDeclaration();
    // DOCUMENT-POSTING: Books' journal draft and lines (eight record
    // operations), Mark ready, Reopen and the post (none/outward).
    // Purchase amendments now use the declared receiving capability. The three
    // retired purchase-approval entities and their operations leave the census.
    // CLOSE-1 (TRAIN-8): Books close and reopen, two capability operations,
    // join as none/outward (a capability declares nothing yet).
    // INTERCOMPANY-2: Set intercompany accounts, Post and Reverse intercompany
    // step, three capability operations, join as none/outward the same way.
    // Batch 245: STOCK-ACCOUNT-SETUP-1's stock setup, DEFERRED-REVENUE-1's
    // recognition run and reverse and BANK-RECONCILIATION-1's eight bank steps,
    // eleven capability operations, join as none/outward the same way.
    // Batch 247: FIXED-ASSETS-WIRING-1's four fixed-asset Tasks, four capability
    // operations, join as none/outward the same way.
    // SUPPLIER-RETURN-1: goods sent back to the supplier, one capability
    // operation, joins as none/outward the same way.
    strict_1.default.equal(declaration.operations.length, 195);
    const amendment = declaration.operations.find((entry) => local(entry.operationId) === 'purchase_order_line_apply_amendment');
    strict_1.default.equal(amendment?.undo, 'none');
    strict_1.default.equal(amendment.reach, 'outward');
    strict_1.default.deepEqual((0, reversibility_js_1.parseReversibilityDeclaration)(declaration), declaration);
    const classes = {};
    for (const operation of declaration.operations) {
        const key = `${operation.undo}/${operation.reach}`;
        classes[key] = (classes[key] ?? 0) + 1;
    }
    strict_1.default.deepEqual(classes, {
        'exact/internal': 37,
        'exact/record': 69,
        'none/internal': 3,
        'none/outward': 52,
        'residue/record': 34,
    });
    // A capability declares nothing yet, so it is the worst case.
    for (const operation of declaration.operations)
        if (operation.because.includes('capabilityUndeclared'))
            strict_1.default.equal(`${operation.undo}/${operation.reach}`, 'none/outward');
});
(0, node_test_1.default)('the lifecycle an edit depends on comes from the release, not from a name', () => {
    const byOperation = new Map(firstPartyDeclaration().operations.map((entry) => [
        local(entry.operationId),
        entry,
    ]));
    const state = (id) => {
        const condition = byOperation.get(id)?.holdsWhile;
        return [
            condition?.state
                ? `${local(condition.state.stateFieldId)}=${condition.state.stateIds.map(local).join('|')}`
                : '',
            ...(condition?.parents ?? []).map((parent) => `${local(parent.relationId)}:${local(parent.stateFieldId)}=${parent.stateIds.map(local).join('|')}`),
        ].join(' ');
    };
    // A state machine's derived state field (no `_state` suffix) and its
    // initial state.
    strict_1.default.equal(state('sales_order_update'), 'sales_order_lifecycle=sales_order_draft');
    strict_1.default.equal(state('sales_order_line_update'), ' sales_order_line_order:sales_order_lifecycle=sales_order_draft');
    // An enum the update's own precondition compares at its top level, rather
    // than one nested under a disjunction (shipment kind).
    strict_1.default.equal(state('shipment_update'), 'shipment_state=shipment_state_draft');
    // The parent a count line belongs to (replaces parentEditApprovals).
    strict_1.default.equal(state('stock_count_line_update'), ' stock_count_line_session:stock_count_state=stock_count_state_draft');
    strict_1.default.equal(state('party_update'), '');
});
(0, node_test_1.default)('a field a rule or calculated field reads is consumed, so it is not record-only', () => {
    const name = `${NS}:field.party_name`;
    const summary = `${NS}:field.party_contact_summary`;
    const classOf = (declaration, id) => declaration.operations
        .find((entry) => entry.operationId === `${NS}:operation.party_update`)
        .fields.find((field) => field.fieldId === id);
    strict_1.default.equal(classOf(firstPartyDeclaration(), name).reach, 'record');
    for (const extra of [
        // A rule or calculated field names it as a reference.
        { formulaRules: [{ reads: { kind: 'fieldReference', targetId: name } }] },
        {
            calculatedDisplayFields: [
                { operand: { kind: 'fieldReference', targetId: name } },
            ],
        },
    ]) {
        const declaration = firstPartyDeclaration(extra);
        strict_1.default.equal(classOf(declaration, name).reach, 'internal');
        strict_1.default.ok(classOf(declaration, name).because.includes('readByConsumer'));
        strict_1.default.equal(classOf(declaration, summary).reach, 'record');
    }
});
const agentCapability = (manifest) => manifest.projections.find((projection) => projection.familyId ===
    'northstar.compiler:projection-family.agent-discovery')?.requiredRuntimeCapability;
(0, node_test_1.default)('a release compiled under the cut v3 profile emits the declaration the release derives, behind agent-discovery floor 5', () => {
    const { view, compiled } = (0, compiled_view_js_1.compiledAppViewV3)();
    const emitted = (0, reversibility_js_1.parseReversibilityDeclaration)(view.projections.agent.payload
        .reversibility);
    // The same declaration the authored release derives: gates and lifecycles
    // come from the authored preconditions, not the dispatch alias's.
    strict_1.default.deepEqual(emitted, firstPartyDeclaration());
    strict_1.default.deepEqual(agentCapability(compiled.bundle.releaseManifest), {
        capabilityId: 'northstar.runtime:capability.agent-discovery',
        minimumVersion: reversibility_js_3.REVERSIBILITY_AGENT_READER,
    });
    strict_1.default.equal(reversibility_js_3.REVERSIBILITY_AGENT_READER, 5);
});
(0, node_test_1.default)('profile v3 is v2 plus the reversibility key and nothing else', () => {
    const { view, compiled } = (0, compiled_view_js_1.compiledAppViewV3)();
    // The head compiled under v2, the profile before the cut (the checked-in
    // head is v4 since LIST-SEARCH-1, which adds the search key on top of v3).
    const v2 = (0, compiled_view_js_1.compileHeadAt)(index_js_1.COMPILER_SEMANTIC_PROFILE_V2_VERSION).result.bundle;
    const agentFamily = 'northstar.compiler:projection-family.agent-discovery';
    const roots = (projections) => Object.fromEntries(projections
        .filter((projection) => projection.familyId !== agentFamily)
        .map((projection) => [projection.familyId, projection.artifactRoot]));
    strict_1.default.deepEqual(roots(compiled.bundle.releaseManifest.projections), roots(v2.releaseManifest.projections));
    const { reversibility, ...rest } = view.projections.agent.payload;
    strict_1.default.ok(reversibility);
    const { reversibility: headReversibility, ...headRest } = (0, compiled_view_js_1.compiledAppView)()
        .projections.agent.payload;
    strict_1.default.deepEqual(headReversibility, reversibility);
    strict_1.default.deepEqual(rest, headRest);
});
(0, node_test_1.default)('profile v4 is v3 plus the stored search key and nothing else', () => {
    const { compiled } = (0, compiled_view_js_1.compiledAppViewV3)();
    const file = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const head = file.applications?.at(-1) ?? file.application;
    strict_1.default.equal(head.releaseManifest.compilerSemanticProfileVersion, index_js_1.COMPILER_SEMANTIC_PROFILE_V4_VERSION);
    const storage = new Set([
        'northstar.compiler:projection-family.storage-target',
        'northstar.compiler:projection-family.storage-transition',
    ]);
    const roots = (projections, changed) => Object.fromEntries(projections
        .filter((projection) => storage.has(projection.familyId) === changed)
        .map((projection) => [projection.familyId, projection.artifactRoot]));
    strict_1.default.deepEqual(roots(head.releaseManifest.projections, false), roots(compiled.bundle.releaseManifest.projections, false));
    const v3Storage = roots(compiled.bundle.releaseManifest.projections, true);
    for (const [family, root] of Object.entries(roots(head.releaseManifest.projections, true)))
        strict_1.default.notEqual(root, v3Storage[family], family);
});
(0, node_test_1.default)('the adopted v4 head carries the declaration at floor 5; the v2 entries before it keep floor 2', () => {
    strict_1.default.equal(index_js_1.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION, index_js_1.COMPILER_SEMANTIC_PROFILE_V4_VERSION);
    strict_1.default.ok(Object.hasOwn((0, compiled_view_js_1.compiledAppView)().projections.agent.payload, 'reversibility'));
    const file = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    // One entry after a pre-tenant re-baseline (ADR-0066), more after it.
    const entries = file.applications ?? [file.application];
    strict_1.default.ok(entries.length > 0);
    for (const entry of entries)
        strict_1.default.deepEqual(agentCapability(entry.releaseManifest), {
            capabilityId: 'northstar.runtime:capability.agent-discovery',
            minimumVersion: entry.attestation.compilerSemanticProfileVersion ===
                index_js_1.COMPILER_SEMANTIC_PROFILE_V4_VERSION
                ? reversibility_js_3.REVERSIBILITY_AGENT_READER
                : 2,
        });
});
(0, node_test_1.default)('every release member not known to be passive is a consumer, including one a later language adds', () => {
    const name = `${NS}:field.party_name`;
    const classOf = (declaration) => declaration.operations
        .find((entry) => entry.operationId === `${NS}:operation.party_update`)
        .fields.find((field) => field.fieldId === name);
    for (const extra of [
        { billingPlans: [{ quantityField: name }] },
        { documentTemplateRevisions: [{ body: { fieldId: name } }] },
        { connectorBindings: [{ fields: [name] }] },
        // A member no language has today counts until it is reviewed passive.
        { laterLanguageMember: [{ reads: name }] },
    ]) {
        const field = classOf(firstPartyDeclaration(extra));
        strict_1.default.equal(field.reach, 'internal', Object.keys(extra)[0]);
        strict_1.default.ok(field.because.includes('readByConsumer'));
    }
    // A passive member that names the field (a surface showing it) does not.
    strict_1.default.ok(reversibility_js_4.PASSIVE_RELEASE_MEMBERS.has('surfaces'));
    strict_1.default.equal(classOf(firstPartyDeclaration({ mapPlacements: [{ label: name }] })).reach, 'record');
});
(0, node_test_1.default)('a workflow reads through its granted queries: every field a granted query names is consumed', () => {
    // A schema-valid release workflow: it names operations and queries, never
    // fields, and its body reads through the queries it is granted.
    const workflow = schemas_js_1.WorkflowDefinitionSchema.parse({
        schemaVersion: 'v6',
        workflowId: 'after-receipt',
        trigger: 'goodsReceiptPosted',
        bodyDigest: 'a'.repeat(64),
        grants: { operations: [], queries: [`${NS}:query.party_get`] },
    });
    const declaration = firstPartyDeclaration({ workflows: [workflow] });
    const classOf = (operation, field) => declaration.operations
        .find((entry) => entry.operationId === `${NS}:operation.${operation}`)
        .fields.find((entry) => entry.fieldId === `${NS}:field.${field}`);
    strict_1.default.equal(classOf('party_update', 'party_name').reach, 'internal');
    strict_1.default.ok(classOf('party_update', 'party_name').because.includes('readByConsumer'));
    // A field of a type no granted query reads stays record-only.
    strict_1.default.equal(classOf('location_update', 'location_name').reach, 'record');
    strict_1.default.equal(firstPartyDeclaration()
        .operations.find((entry) => entry.operationId === `${NS}:operation.party_update`)
        .fields.find((entry) => entry.fieldId === `${NS}:field.party_name`)
        .reach, 'record');
});
(0, node_test_1.default)('a parent with a lifecycle but no read-back query holds in no state', () => {
    const parent = `${NS}:entity.stock_count`;
    const declaration = firstPartyDeclaration({}, (operations) => operations.map((operation) => operation.effect.entity?.targetId === parent &&
        (operation.effect.kind === 'updateRecordEffect' ||
            operation.effect.kind === 'createRecordEffect')
        ? (() => {
            const { readBackQueryId: _dropped, ...rest } = operation;
            void _dropped;
            return rest;
        })()
        : operation));
    const line = declaration.operations.find((entry) => entry.operationId === `${NS}:operation.stock_count_line_update`);
    strict_1.default.deepEqual(line.holdsWhile?.parents, [
        {
            relationId: `${NS}:relation.stock_count_line_session`,
            stateFieldId: `${NS}:field.stock_count_state`,
            stateIds: [],
            stateLabels: [],
        },
    ]);
    strict_1.default.deepEqual((0, reversibility_js_1.parseReversibilityDeclaration)(declaration), declaration);
});
(0, node_test_1.default)('the head compiled under the v2 profile carries no declaration', () => {
    const { result } = (0, compiled_view_js_1.compileHeadAt)(index_js_1.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    const reference = result.bundle.releaseManifest.projections.find((projection) => projection.familyId ===
        'northstar.compiler:projection-family.agent-discovery');
    const decode = (hash) => JSON.parse(new TextDecoder().decode(result.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const payload = decode(decode(reference.artifactRoot)
        .chunks[0].contentHash);
    strict_1.default.ok(!Object.hasOwn(payload, 'reversibility'));
    strict_1.default.equal(reference.requiredRuntimeCapability
        .minimumVersion, 2);
});
// For record types no capability owns (tenant-built), the derivation decides.
// First-party types are capability-owned, so their fields ask unless the
// owner declares them (packages/domain/src/app/immediate-edits.ts); this
// census measures what the derivation alone would allow, for the record.
(0, node_test_1.default)('census of the frozen design: the plain edits the derivation alone would let act at once, per operation', () => {
    const declaration = firstPartyDeclaration();
    const act = new Map();
    for (const operation of declaration.operations)
        for (const field of operation.fields ?? [])
            if (operation.undo === 'exact' &&
                operation.reach === 'record' &&
                field.undo === 'exact' &&
                field.reach === 'record')
                act.set(local(operation.operationId), [
                    ...(act.get(local(operation.operationId)) ?? []),
                    local(field.fieldId),
                ]);
    const total = [...act.values()].reduce((sum, list) => sum + list.length, 0);
    // G15 consumes 17 formerly record-only fields and the order date that fixes
    // line prices. X26 adds the draft supplier total. BOM-6a adds the item's
    // lead time and preferred supplier. REVERSE-1 adds the Books journal reverse-on date.
    // CUSTOM-RESERVATION-SOURCE-1 adds the reservation's held-for record and line.
    // SUPPLIER-RETURN-1: Return to supplier depends on a receipt's kind, so that
    // field no longer changes at once.
    // LOT-SERIAL-2: an item's Tracking and the lot or serial number of a receipt,
    // shipment, stock document and count line and of a hold (six fields).
    strict_1.default.equal(total, 228);
    strict_1.default.ok(act.get('vendor_bill_update')?.includes('vendor_bill_supplier_total'));
    // All eleven owner-declared edits have record-only reach.
    for (const [operation, field] of [
        ['item_update', 'item_description'],
        ['item_update', 'item_name'],
        ['legal_entity_update', 'legal_entity_name'],
        ['location_update', 'location_name'],
        ['party_update', 'party_contact_summary'],
        ['party_update', 'party_name'],
        ['party_update', 'party_payment_terms'],
        ['purchase_order_update', 'purchase_order_notes'],
        ['sales_order_update', 'sales_order_notes'],
        ['stock_count_line_update', 'stock_count_line_counted_quantity'],
        ['tax_code_update', 'tax_code_name'],
    ])
        strict_1.default.ok(act.get(operation)?.includes(field), `${operation} ${field}`);
    // The declared gates stay out (slice 1, AGENT-5).
    for (const field of [
        'party_credit_hold',
        'sales_order_order_date',
        'tax_code_rate_percent',
        'legal_entity_is_default',
    ])
        strict_1.default.ok(![...act.values()].some((list) => list.includes(field)), field);
    // G15 uses the record ID to select the item and reads its price for the currency.
    const item = declaration.operations.find((entry) => entry.operationId === `${NS}:operation.item_update`);
    for (const name of ['item_price_cad', 'item_price_usd', 'item_price_eur']) {
        const field = item.fields.find((entry) => entry.fieldId === `${NS}:field.${name}`);
        strict_1.default.equal(field.reach, 'internal', name);
        strict_1.default.ok(field.because.includes('readByConsumer'), name);
    }
    // These are still read by capability code alone (A2 in the record).
    strict_1.default.ok(act.get('item_update')?.includes('item_base_unit'));
    strict_1.default.ok(act.get('party_update')?.includes('party_credit_limit'));
});
