"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILT-IN-OUT-1: the application ships no sales order, purchase order,
 * shipment, receipt, invoice, bill, payment or credit of its own. A company
 * makes them from blocks, or takes a ready-made set made of the same blocks.
 * This test keeps them out, and proves that every step of a company works on
 * the application as it ships.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const workflow_start_words_js_1 = require("../../packages/customization/src/workflow-start-words.js");
const workflow_trigger_events_js_1 = require("../../packages/canonical-model/src/workflow-trigger-events.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const frozen_design_users_js_1 = require("../helpers/frozen-design-users.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** What the application ships: shared lists, stock and the books. */
const SHIPPED_RECORDS = [
    'bookkeeping_draft',
    'bookkeeping_draft_line',
    'inventory_movement',
    'inventory_period_lock',
    'inventory_transaction',
    'inventory_transaction_line',
    'item',
    'item_alias',
    'legal_entity',
    'location',
    'party',
    'party_address',
    'party_role',
    'posted_stock_balance',
    'price_list',
    'price_list_assignment',
    'price_list_entry',
    'reservation',
    'reservation_balance',
    'stock_count',
    'stock_count_line',
    'tax_code',
];
(0, node_test_1.default)('BUILT-IN-OUT-1: the application ships no order, slip, invoice, bill or payment', () => {
    const records = shipped.entities.map((one) => String(one.entityId).replace('northstar.app:entity.', ''));
    // This list MAY ONLY BECOME SHORTER: a new record type is made of blocks.
    strict_1.default.deepEqual(records.sort(), SHIPPED_RECORDS);
    strict_1.default.doesNotMatch(JSON.stringify(shipped), /northstar\.app:(?!metric)[a-z_]+\.(?:sales_order|purchase_order|shipment|goods_receipt|customer_(?:invoice|payment|credit)|vendor_)/u);
});
(0, node_test_1.default)('BUILT-IN-OUT-1: every step of a company works on the application as it ships, and it compiles', () => {
    const { authored, failed } = (0, three_in_one_setup_js_1.tryStepsOn)(shipped);
    strict_1.default.deepEqual(failed, []);
    const compiled = (0, line_totals_fixture_js_1.compileRental)(authored, (0, index_js_1.customPermissionBindings)(authored));
    strict_1.default.equal(compiled.status, 'compiled', compiled.status === 'compiled' ? '' : JSON.stringify(compiled.diagnostics));
});
(0, node_test_1.default)('BUILT-IN-OUT-1: lines are priced from the price lists of the catalog', () => {
    const tried = (0, index_js_1.applyCustomizationPatches)(shipped, [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addRecordType',
            label: 'Priced sheets',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
            pricedLines: { label: 'Entries', quantityLabel: 'Count' },
        }),
    ], undefined, true);
    strict_1.default.equal(tried.status, 'applied', JSON.stringify(tried));
});
(0, node_test_1.default)('BUILT-IN-OUT-1: every right the shipped application declares is bound by its exact action, id and resource', () => {
    const declared = shipped.permissions;
    const ids = new Set(declared.map(({ permissionId }) => permissionId));
    const { entries, evaluatorBindings } = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application');
    strict_1.default.deepEqual(entries, []);
    const told = (one, resource) => `${one.permissionId} ${one.action} ${resource}`;
    strict_1.default.deepEqual(evaluatorBindings
        .filter((one) => one.availability !== 'compatibleExtension' ||
        ids.has(one.permissionId))
        .map((one) => told(one, one.resource))
        .sort(), declared.map((one) => told(one, one.resource.targetId)).sort(), 'a binding differs from the right the application declares');
});
(0, node_test_1.default)('BUILT-IN-OUT-1: a workflow cannot start on a goods receipt the application does not have', () => {
    const starting = (trigger, workflowId = 'after-receipt') => index_js_1.CustomizationPatchSchema.parse({
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId,
            trigger,
            bodyDigest: 'a'.repeat(64),
            grants: { queries: [], operations: [] },
        },
    });
    const apply = (changes, recorded = false) => (0, index_js_1.applyCustomizationPatches)(shipped, changes, undefined, true, undefined, undefined, undefined, recorded);
    const old = starting('goodsReceiptPosted');
    const own = starting({
        kind: 'recordCreated',
        triggerVersion: 'v1',
        recordTypeId: 'northstar.app:entity.item',
    }, 'after-item');
    const refused = apply([old]);
    strict_1.default.equal(refused.status, 'refused', 'it is accepted and never starts');
    strict_1.default.match(JSON.stringify(refused), /Start it on one of your own record types/u);
    strict_1.default.equal(apply([own]).status, 'applied');
    // A company that has one keeps it, idle: its history is read again, its next
    // change is saved, and it moves to the new version.
    strict_1.default.equal(apply([old], true).status, 'applied');
    strict_1.default.equal(apply([old, own]).status, 'applied');
    strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(shipped, [old]).status, 'applied');
    strict_1.default.match((0, workflow_start_words_js_1.workflowStartWords)('goodsReceiptPosted', shipped), /^Nothing here starts it/u);
    // The assistant is not told of it either, in the events or in the rules.
    strict_1.default.equal((0, workflow_trigger_events_js_1.givesOldStart)(shipped), false);
    const told = [
        ...(0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([]),
        ...(0, workflow_compile_js_1.workflowAuthoringRules)(),
    ];
    strict_1.default.doesNotMatch(told.join('\n'), /goodsReceiptPosted|ReceiptEvent/u);
});
(0, node_test_1.default)('BUILT-IN-OUT-1: the prices of the catalog do not take Undo from a rename', () => {
    // A price follows from a customer's currency, never from their name.
    const { application } = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const undo = application.artifacts
        .map(({ canonicalBytesBase64 }) => JSON.parse(Buffer.from(canonicalBytesBase64, 'base64').toString()))
        .flatMap(({ reversibility }) => reversibility?.operations ?? [])
        .flatMap(({ fields }) => fields ?? []);
    const because = (field) => undo.find(({ fieldId }) => fieldId === 'northstar.app:field.' + field)
        ?.because;
    for (const name of ['party_name', 'party_contact_summary', 'item_name'])
        strict_1.default.deepEqual(because(name), [], name + ' asks before it is changed');
    strict_1.default.deepEqual(because('party_default_currency'), ['readByConsumer']);
});
/** Tests, by themselves or through a helper or a server they start, of posting
 * code that still recognises the old records. */
const STILL_ON_THE_OLD_DESIGN = 'test/architecture/frozen-design-users.json';
(0, node_test_1.default)('BUILT-IN-OUT-1: fewer and fewer tests need the frozen design', () => {
    const told = JSON.parse((0, node_fs_1.readFileSync)(STILL_ON_THE_OLD_DESIGN, 'utf8'));
    const found = (0, frozen_design_users_js_1.frozenDesignUsers)();
    // MAY ONLY LOSE LINES: a new test runs on the application as it ships.
    strict_1.default.deepEqual(found.filter((file) => !told.tests.includes(file)), [], `${STILL_ON_THE_OLD_DESIGN} may only lose lines: make this test run on a company's own records`);
    strict_1.default.deepEqual(told.tests.filter((file) => !found.includes(file)), [], `take these lines out of ${STILL_ON_THE_OLD_DESIGN}: they no longer need the frozen design`);
    strict_1.default.deepEqual(told.tests, [...new Set(told.tests)].sort());
});
(0, node_test_1.default)('BUILT-IN-OUT-1: a test is found through its helpers and the servers it starts', () => {
    // Not written out, or this very test would be found.
    const design = ['use', 'orders', 'design.js'].join('-');
    const files = {
        'test/helpers/a-suite.ts': `import './${design}';`,
        'test/helpers/a-server.ts': "import * as suite from './a-suite.js';",
        'test/helpers/a-later.ts': "await import('./a-suite.js');",
        'test/unit/by-itself.test.ts': `import { x } from '../helpers/${design}';`,
        'test/unit/by-helper.test.ts': "export * from '../helpers/a-suite.js';",
        'test/unit/by-later.test.ts': "import '../helpers/a-later.js';",
        'apps/web/test/browser/by-server.spec.ts': "spawn('node', [\n  'test/helpers/a-server.ts',\n]);",
        'test/unit/by-type.test.ts': "import type { x } from '../helpers/a-suite.js';",
        'test/unit/by-word.test.ts': '// see use-orders-design\nconst x = 1;',
    };
    strict_1.default.deepEqual((0, frozen_design_users_js_1.frozenDesignUsers)((file) => files[file] ?? null, Object.keys(files).filter((file) => /\.(?:test|spec)\.ts$/u.test(file))), [
        'apps/web/test/browser/by-server.spec.ts',
        'test/unit/by-helper.test.ts',
        'test/unit/by-itself.test.ts',
        'test/unit/by-later.test.ts',
    ]);
});
