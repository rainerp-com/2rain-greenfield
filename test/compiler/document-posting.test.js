"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const stock_accounting_js_1 = require("../../packages/canonical-model/src/stock-accounting.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const node_test_1 = __importDefault(require("node:test"));
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("./helpers.js");
const NS = 'northstar.app';
const id = (kind, local) => `${NS}:${kind}.${local}`;
const POST = id('operation', 'bookkeeping_draft_post');
function source() {
    // X30 (X17): the post's floor is measured without the purchase order's
    // declared capability moves, whose reader tops the ladder.
    return (0, without_capability_moves_js_1.withoutCapabilityMoves)(structuredClone((0, use_orders_design_js_1.ordersDesign)()));
}
const post = (app) => app.operations.find((o) => o.operationId === POST);
const block = (app) => post(app).documentPosting;
const machine = (app) => app.stateMachines.find((m) => m.machineId === id('machine', 'bookkeeping_draft_lifecycle'));
/** `memo equals "x"`: true for some stored rows whatever the state. */
const memoEqualsX = {
    field: {
        kind: 'fieldReference',
        schemaVersion: 'v6',
        targetId: id('field', 'bookkeeping_draft_memo'),
    },
    kind: 'fieldComparisonPredicate',
    operator: 'equals',
    schemaVersion: 'v6',
    value: { kind: 'textValue', schemaVersion: 'v6', value: 'x' },
};
const context = (companyScoped = true) => ({
    engines: document_posting_engines_js_1.DOCUMENT_POSTING_ENGINES,
    companyOwnedEntity: () => companyScoped,
    storedLink: () => true,
    companyScopedRelation: () => companyScoped,
    targetFamily: () => null,
});
function problem(mutate, companyScoped = true) {
    const app = source();
    // The journal's document editor names the line relation; the binding's
    // own refusals are measured without it.
    for (const surface of app.surfaces)
        delete surface.documentEditor;
    mutate(app);
    let normalized;
    try {
        normalized = (0, index_js_1.normalizeApplicationPackage)(app);
    }
    catch (error) {
        // Refused before the binding is checked: the language's own rule.
        if (!(error instanceof index_js_1.CanonicalModelError))
            throw error;
        return `canonical.${error.diagnostics[0]?.code}`;
    }
    return (0, document_posting_js_1.documentPostingDeclarationProblem)(normalized, context(companyScoped))
        ?.reason;
}
(0, node_test_1.default)('DOCUMENT-POSTING: the product post compiles, its catalog carries the block and the release needs reader 11', () => {
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)((0, without_stated_total_js_1.withoutCommerceReaders)(source()))));
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const payload = (0, helpers_js_1.projectionPayload)(compiled, family);
    const declared = payload.operations.find((o) => o.operationId === POST);
    strict_1.default.deepEqual(declared.documentPosting, block(source()));
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(declared);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family).requiredRuntimeCapability.minimumVersion, document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER);
    // A block on a record effect is refused by the runtime's catalog parser.
    const update = payload.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update'));
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
        ...update,
        documentPosting: declared.documentPosting,
    }), /document-posting operation requires its engine capability/u);
});
const transferBinding = {
    bindingVersion: 'stockAccounting/v1',
    familyId: id('entity', 'inventory_transaction'),
    effect: 'transfer',
    assetRole: 'northstar.ledger:role.inventory_asset',
    counterRole: 'northstar.ledger:role.inventory_asset',
};
(0, node_test_1.default)('X22 refuses a journal operation carrying a second stock binding', () => {
    const app = source();
    post(app).stockBinding = transferBinding;
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
    strict_1.default.ok(result.status === 'failed' &&
        result.diagnostics.some((d) => d.rule === 'exclusivePostingBinding'), 'dual binding escaped its explicit exclusivity check');
});
(0, node_test_1.default)('a declared transfer carries its binding and requires the stock accounting reader', () => {
    const app = (0, without_stated_total_js_1.withoutCommerceReaders)(source());
    app.operations.find((o) => o.operationId === id('operation', 'inventory_transaction_post')).stockBinding = transferBinding;
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const catalog = (0, helpers_js_1.projectionPayload)(compiled, family);
    const transfer = catalog.operations.find((o) => o.stockBinding);
    strict_1.default.deepEqual(transfer.stockBinding, transferBinding);
    strict_1.default.deepEqual(transfer.inputContract.closedArgumentKeys, [
        'arguments',
        'expectedRevision',
        'recordId',
    ]);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(transfer);
    const journal = catalog.operations.find((o) => o.operationId === POST);
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
        ...journal,
        stockBinding: transferBinding,
    }), /exclusivePostingBinding/u);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family).requiredRuntimeCapability.minimumVersion, stock_accounting_js_1.STOCK_ACCOUNTING_OPERATION_READER);
});
(0, node_test_1.default)('DOCUMENT-POSTING: Customize cannot unfreeze a posted document; the compiler refuses by name', () => {
    // Retiring the header's update operation removes the guard the lines
    // inherit; a transition into Posted lets anyone but the engine post.
    for (const [label, mutate, reason] of [
        [
            'a header update guard that leaves Ready editable',
            (app) => {
                const update = app.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update'));
                const guard = update.precondition;
                update.precondition = { ...guard, terms: guard.terms.slice(1) };
            },
            'freeze',
        ],
        [
            'a transition into Posted',
            (app) => {
                machine(app).transitions.push({
                    ...machine(app).transitions[0],
                    transitionId: id('transition', 'bookkeeping_draft_force'),
                    orderKey: 30,
                    toState: {
                        kind: 'stateReference',
                        schemaVersion: 'v6',
                        targetId: id('state', 'bookkeeping_draft_state_posted'),
                    },
                    fromState: {
                        kind: 'stateReference',
                        schemaVersion: 'v6',
                        targetId: id('state', 'bookkeeping_draft_state_ready'),
                    },
                });
            },
            'postedReachable',
        ],
    ]) {
        const app = source();
        mutate(app);
        const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
        const refusal = result.status === 'failed'
            ? result.diagnostics.find((d) => d.code === 'COMPILER_DOCUMENT_POSTING_INVALID')
            : undefined;
        strict_1.default.equal(refusal?.rule, reason, `a customized package with ${label} compiled: ${result.status}`);
    }
    // Retiring the header's update operation is refused before the binding is
    // checked: every company-owned entity needs its update projection.
    const retired = source();
    retired.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update')).lifecycle = 'retired';
    strict_1.default.equal((0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(retired))).status, 'failed', 'a customized package with the header update retired compiled');
});
(0, node_test_1.default)('DOCUMENT-POSTING: each misbound block is refused with its reason', () => {
    const cases = [
        [
            'an unregistered engine',
            (app) => {
                block(app).engine = 'northstar.ledger:capability.other_engine';
            },
            'engineUnregistered',
        ],
        [
            'an engine other than the effect capability',
            (app) => {
                post(app).effect.capability = {
                    kind: 'capabilityReference',
                    schemaVersion: 'v6',
                    targetId: 'northstar.ledger:capability.ledger_books_start',
                };
            },
            'effect',
        ],
        [
            'a missing role',
            (app) => {
                delete block(app).roles.memo;
            },
            'roles',
        ],
        [
            'a reverse-on date bound to a text field',
            (app) => {
                block(app).roles.reverseOn = id('field', 'bookkeeping_draft_memo');
            },
            'role.reverseOn',
        ],
        [
            'an extra role',
            (app) => {
                block(app).roles.extra = id('field', 'bookkeeping_draft_memo');
            },
            'roles',
        ],
        [
            'an amount of scale 2',
            (app) => {
                const amount = app.fields.find((f) => f.fieldId === id('field', 'bookkeeping_draft_line_amount'));
                amount.fieldType = { ...amount.fieldType, scale: 2 };
            },
            'role.amount',
        ],
        [
            'an amount stored as text',
            (app) => {
                block(app).roles.amount = id('field', 'bookkeeping_draft_line_account_code');
            },
            'role.amount',
        ],
        [
            'an unbound option',
            (app) => {
                delete block(app).options.credit;
            },
            'option.credit',
        ],
        [
            'a reference relation',
            (app) => {
                app.relations.find((r) => r.relationId === id('relation', 'bookkeeping_draft_line_draft')).ownership = 'reference';
            },
            /^(lines|canonical\.CANON_RELATION_PARENT_SCOPE_INVALID)$/u,
        ],
        [
            'an optional relation',
            (app) => {
                app.relations.find((r) => r.relationId === id('relation', 'bookkeeping_draft_line_draft')).required = false;
            },
            /^(lines|canonical\.CANON_RELATION_PARENT_SCOPE_INVALID)$/u,
        ],
        [
            'a Posted state that is not terminal',
            (app) => {
                machine(app).states.find((s) => s.stateId === id('state', 'bookkeeping_draft_state_posted')).terminal = false;
            },
            'state',
        ],
        [
            'a header guard that leaves Ready editable',
            (app) => {
                const update = app.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update'));
                const guard = update.precondition;
                update.precondition = { ...guard, terms: guard.terms.slice(1) };
            },
            'freeze',
        ],
        [
            'a header guard on another field (memo equals x)',
            (app) => {
                app.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update')).precondition = memoEqualsX;
            },
            'freeze',
        ],
        [
            'a header guard that another field can open (any(Draft-only, memo equals x))',
            (app) => {
                const update = app.operations.find((o) => o.operationId === id('operation', 'bookkeeping_draft_update'));
                update.precondition = {
                    kind: 'anyPredicate',
                    schemaVersion: 'v6',
                    terms: [update.precondition, memoEqualsX],
                };
            },
            'freeze',
        ],
        [
            'no confirmation',
            (app) => {
                post(app).confirmation = 'none';
            },
            'confirmation',
        ],
    ];
    strict_1.default.equal(problem(() => undefined), undefined);
    // REVERSE-1: only an omittable role may be left out; an earlier binding
    // without `reverseOn` stays valid, a missing required role never does.
    strict_1.default.equal(problem((app) => {
        delete block(app).roles.reverseOn;
    }), undefined, 'a binding without the omittable reverse-on role was refused');
    strict_1.default.equal(problem((app) => {
        delete block(app).roles.amount;
    }), 'roles', 'a binding without its required amount role was admitted');
    for (const [label, mutate, reason] of cases)
        if (typeof reason === 'string')
            strict_1.default.equal(problem(mutate), reason, `${label} was not refused`);
        else
            strict_1.default.match(problem(mutate) ?? '', reason, `${label} was not refused`);
    strict_1.default.equal(problem(() => undefined, false), 'lines', 'a relation whose key does not carry the company was not refused');
});
(0, node_test_1.default)('both the generic and posting edges of a subscribed document need the engine writer rung', () => {
    const app = source();
    delete app.staffRoles;
    const draft = id('entity', 'bookkeeping_draft');
    const ready = id('state', 'bookkeeping_draft_state_ready');
    const posted = id('state', 'bookkeeping_draft_state_posted');
    const trigger = {
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: draft,
        toStateId: ready,
    };
    app.workflows = [
        {
            schemaVersion: 'v6',
            workflowId: 'after-ready',
            trigger,
            bodyDigest: 'a'.repeat(64),
            grants: { queries: [], operations: [] },
        },
    ];
    for (const to of [ready, posted]) {
        trigger.toStateId = to;
        // LOT-SERIAL-2: without the later rung its number inputs need.
        const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)((0, without_line_numbers_js_1.withoutNumberInputs)(app))));
        strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((ref) => ref.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, workflows_js_1.ENGINE_TRANSITION_TRIGGER_READER);
    }
    post(app).lifecycle = 'retired';
    const retired = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
    strict_1.default.equal(retired.status, 'failed');
    strict_1.default.match(JSON.stringify(retired.diagnostics), new RegExp(posted, 'u'));
});
(0, node_test_1.default)('G12 binds one untaxed posting to a dated receivable and fences its catalog', () => {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)(fixture.authored));
    const { bindings } = fixture;
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, index_js_1.MAPPED_POSTING_OPERATION_READER);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const checks = [
        [
            'duplicate type',
            (v) => v.openItemPostings.push(v.openItemPostings.find((p) => p.openItemEntityId === open_item_fixture_js_1.NOTE)),
        ],
        [
            'foreign field',
            (v) => (v.openItemPostings.find((p) => p.openItemEntityId === open_item_fixture_js_1.NOTE).counterRole.lineRoleFieldId = (0, open_item_fixture_js_1.note)('name')),
        ],
        [
            'non-text field',
            (v) => (v.openItemPostings.find((p) => p.openItemEntityId === open_item_fixture_js_1.NOTE).counterRole.lineRoleFieldId = (0, open_item_fixture_js_1.line)('amount')),
        ],
        [
            'unknown role',
            (v) => v.openItemPostings[0].counterRole.allowedRoleIds.push('example.test:role.foreign'),
        ],
        [
            'control role',
            (v) => v.openItemPostings[0].counterRole.allowedRoleIds.push('northstar.ledger:role.customer_credit'),
        ],
        [
            'tax role',
            (v) => v.openItemPostings[0].counterRole.allowedRoleIds.push('northstar.ledger:role.tax_payable'),
        ],
        [
            'missing date',
            (v) => delete v.openItems.find((i) => i.entityId === open_item_fixture_js_1.NOTE)
                .documentDateFieldId,
        ],
        [
            'documentPosting',
            (v) => (v.operations.find((op) => op.documentPosting).documentPosting.header.entity = open_item_fixture_js_1.NOTE),
        ],
    ];
    for (const [name, mutate] of checks) {
        const changed = structuredClone(normalized);
        mutate(changed);
        strict_1.default.equal((0, index_js_1.bindOpenItems)(changed).status, 'refused', name);
    }
    // POSTING-RULES-1 fix round (orchestrator brief): a type with a posting
    // rule keeps its open-item posting (the rule posts other named steps and
    // may not touch a subledger role), where this check refused it before.
    const withRule = structuredClone(normalized);
    withRule.postingRules = [{ sourceTypeId: open_item_fixture_js_1.NOTE }];
    strict_1.default.equal((0, index_js_1.bindOpenItems)(withRule).status, 'bound', 'a posting rule disabled the type’s open-item posting');
});
(0, node_test_1.default)('G12-S2 admission binds the legacy issue and the confirmed map to their released floors', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    for (const [floor, other] of [
        [index_js_1.OPEN_ITEM_POSTING_READER, index_js_1.MAPPED_POSTING_OPERATION_READER],
        [index_js_1.MAPPED_POSTING_OPERATION_READER, index_js_1.OPEN_ITEM_POSTING_READER],
    ]) {
        const bound = (0, index_js_1.bindOpenItems)(definition, floor);
        strict_1.default.ok(bound.status === 'bound');
        const catalog = {
            operations: [...bound.binding.operations].map(([operationId, openItem]) => ({ operationId, openItem })),
        };
        strict_1.default.equal((0, index_js_1.openItemPostingCatalogMatches)(definition, catalog, floor), true);
        strict_1.default.equal((0, index_js_1.openItemPostingCatalogMatches)(definition, catalog, other), false);
    }
    const taxed = (0, index_js_1.normalizeApplicationPackage)((0, open_item_fixture_js_1.openItemAuthored)({ posting: true, tax: 'receivable' }).authored);
    strict_1.default.equal((0, index_js_1.bindOpenItems)(taxed, index_js_1.OPEN_ITEM_POSTING_READER).status, 'refused');
    // A legacy catalog can also carry date maths without supporting taxed posting.
    strict_1.default.equal((0, index_js_1.bindOpenItems)(taxed, index_js_1.DATE_MATHS_OPERATION_READER).status, 'refused');
    strict_1.default.equal((0, index_js_1.bindOpenItems)(taxed, index_js_1.MAPPED_POSTING_OPERATION_READER).status, 'bound');
    const payable = (0, index_js_1.normalizeApplicationPackage)((0, open_item_fixture_js_1.openItemAuthored)({ posting: true, tax: 'payable' }).authored);
    strict_1.default.equal((0, index_js_1.bindOpenItems)(payable, index_js_1.MAPPED_POSTING_OPERATION_READER).status, 'refused');
});
(0, node_test_1.default)('G12-S3 posting a payable requires the input-tax operation floor', () => {
    const { authored: composed, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        tax: 'payable',
    });
    const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)(composed);
    const result = (0, open_item_fixture_js_1.compileOpenItems)((0, without_stated_total_js_1.withoutCommerceReaders)(authored), bindings);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics));
    strict_1.default.equal(result.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, index_js_1.PAYABLE_POSTING_OPERATION_READER);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const bound = (0, index_js_1.bindOpenItems)(normalized, index_js_1.PAYABLE_POSTING_OPERATION_READER);
    strict_1.default.ok(bound.status === 'bound');
    const catalog = {
        operations: [...bound.binding.operations].map(([operationId, openItem]) => ({ operationId, openItem })),
    };
    strict_1.default.ok((0, index_js_1.openItemPostingCatalogMatches)(normalized, catalog, index_js_1.PAYABLE_POSTING_OPERATION_READER));
    strict_1.default.equal((0, index_js_1.openItemPostingCatalogMatches)(normalized, catalog, index_js_1.MAPPED_POSTING_OPERATION_READER), false);
});
(0, node_test_1.default)('G12-S3 payable declarations refuse both inventory counter roles', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        tax: 'payable',
    });
    for (const name of ['cost_of_sales', 'inventory_asset']) {
        const changed = structuredClone(authored);
        const roleId = 'northstar.ledger:role.' + name;
        changed.openItemPostings[0].counterRole.allowedRoleIds.push(roleId);
        const result = (0, open_item_fixture_js_1.compileOpenItems)(changed, bindings);
        strict_1.default.ok(result.status !== 'compiled', 'a payable declaration admitted an inventory counter role');
        strict_1.default.ok(result.diagnostics.some((d) => d.code === 'COMPILER_TYPE_INVALID' && d.rule?.includes(roleId)));
    }
});
(0, node_test_1.default)('receivable posting refuses both protected stock counter roles', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    for (const name of ['inventory_asset', 'cost_of_sales']) {
        const changed = structuredClone(authored);
        const role = 'northstar.ledger:role.' + name;
        changed.openItemPostings[0].counterRole.allowedRoleIds.push(role);
        const result = (0, open_item_fixture_js_1.compileOpenItems)(changed, bindings);
        strict_1.default.ok(result.status === 'failed' &&
            result.diagnostics.some((d) => d.rule ===
                `Receivable counter role ${role} requires inventory posting.`));
    }
});
