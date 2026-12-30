"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-SHARED-1: the two ticks that open a press of their own: the closed list
 * of what each may write, their words, the rights that do nothing for a role of
 * one company, and the wait where people sign in.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const ns = 'northstar.app:';
const op = (name) => `${ns}operation.${name}`;
const f = (name) => `${ns}field.${name}`;
/** The operation of that name in the release, as a tick sees it. */
const press = (name) => (0, index_js_1.pressOfOperation)(definition.operations.find(({ operationId }) => operationId === op(name)));
const right = (name) => `${ns}permission.${name}`;
const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const all = new Set(definition.permissions.map((p) => p.permissionId));
const compose = (ticks, rights = ['sales_order_read']) => {
    const made = (0, index_js_2.composeStaffRole)(definition, all, {
        label: 'Office',
        permissionIds: rights.map(right),
        ticks,
    });
    strict_1.default.ok(made.status === 'proposed', JSON.stringify(made));
    return made;
};
(0, node_test_1.default)('a tick opens exactly its own presses', () => {
    const opened = definition.operations
        .map((one) => [String(one.operationId), (0, index_js_1.pressTickOf)((0, index_js_1.pressOfOperation)(one))])
        .filter(([, tick]) => tick !== null);
    strict_1.default.deepEqual(Object.fromEntries(index_js_1.PRESS_TICK_NAMES.map((tick) => [
        tick,
        opened
            .filter(([, of]) => of === tick)
            .map(([id]) => id.split(':operation.')[1])
            .sort(),
    ])), {
        addParties: [
            'party_address_create',
            'party_address_update',
            'party_create',
            'party_role_create',
            'party_update',
        ],
        prepareMonth: [
            'bookkeeping_bank_match',
            'bookkeeping_bank_statement',
            'bookkeeping_recognition_run',
        ],
    });
});
(0, node_test_1.default)('the input of a press holds only what its tick may write', () => {
    const recordId = '71000000-0000-4000-8000-000000000001';
    const add = (values, more = {}) => (0, index_js_1.pressTickAllows)(press('party_create'), {
        recordId,
        values,
        relations: {},
        ...more,
    });
    strict_1.default.ok(add({ [f('party_number')]: 'C-1', [f('party_name')]: 'Ruben' }));
    for (const name of [
        'party_credit_limit',
        'party_credit_hold',
        'party_default_currency',
        'party_payment_terms',
        'party_default_salesperson_party_id',
        'party_default_ship_to_address_id',
        'party_default_tax_code_id',
        'custom_party_bank_account',
    ]) {
        strict_1.default.ok(!add({ [f(name)]: 'x' }), name);
        strict_1.default.ok(!(0, index_js_1.pressTickAllows)(press('party_update'), {
            recordId,
            expectedRevision: 1,
            patch: { [f(name)]: null },
        }), name);
    }
    // Not a link the company added, and nothing beside what a write has.
    strict_1.default.ok(!add({}, { relations: { [`${ns}relation.custom_x`]: recordId } }));
    strict_1.default.ok(!add({}, { legalEntityId: recordId }));
    strict_1.default.ok(!add({}, { values: null }));
    // The number is given once.
    strict_1.default.ok(!(0, index_js_1.pressTickAllows)(press('party_update'), {
        recordId,
        expectedRevision: 1,
        patch: { [f('party_number')]: 'C-2' },
    }));
    const kind = (value, status = 'active') => (0, index_js_1.pressTickAllows)(press('party_role_create'), {
        recordId,
        values: {
            [f('party_role_kind')]: `${ns}option.${value}`,
            [f('party_role_status')]: `${ns}option.${status}`,
        },
        relations: { [`${ns}relation.party_role_party`]: recordId },
    });
    strict_1.default.ok(kind('customer') && kind('supplier'));
    strict_1.default.ok(!kind('worker') && !kind('salesperson'));
    strict_1.default.ok(!kind('customer', 'inactive'));
    // A press no tick opens is never allowed by one.
    strict_1.default.ok(!(0, index_js_1.pressTickAllows)(press('party_archive'), { recordId }));
    // The list is no wider than what the tick beside it shows.
    const shown = (0, index_js_1.sharedRecordFieldIds)(`${ns}entity.party`);
    for (const name of ['party_number', 'party_name', 'party_contact_summary'])
        strict_1.default.ok(shown.has(f(name)));
});
(0, node_test_1.default)('each tick brings one right, and adding needs to see contacts', () => {
    const grants = (choices) => (0, index_js_1.roleChoiceGrants)(definition, {
        applicationPermissions: [right('sales_order_read')],
        choices,
    }).filter(([id]) => /adds_|prepares_/u.test(id));
    strict_1.default.deepEqual(grants(['addParties']), []);
    strict_1.default.deepEqual(grants(['addParties', 'customers']), [
        [
            'northstar.roles:permission.adds_parties',
            'northstar.roles:scope.adds_parties',
        ],
    ]);
    strict_1.default.deepEqual(grants(['prepareMonth']), [
        [
            'northstar.roles:permission.prepares_month',
            'northstar.roles:scope.prepares_month',
        ],
    ]);
    // The company's own page: three fields, and no tick that lists companies.
    strict_1.default.deepEqual([...(0, index_js_1.sharedRecordFieldIds)(`${ns}entity.legal_entity`)].sort(), [
        f('legal_entity_code'),
        f('legal_entity_name'),
        f('legal_entity_status'),
    ].sort());
    strict_1.default.equal((0, index_js_1.sharedRecordPermissionId)(`${ns}entity.legal_entity`), null);
});
(0, node_test_1.default)('the words say what each tick does, and what it never does', () => {
    const said = (tick, choices) => (0, index_js_2.roleChoiceOpens)(definition, tick, [], choices);
    strict_1.default.match(said('addParties', ['addParties']), /this box gives it nothing\. Tick that box too/u);
    const adds = said('addParties', ['addParties', 'customers']);
    for (const part of [
        /stands on the list of your other companies too/u,
        /only of a contact that no other company uses/u,
        /Never the credit limit, the hold, the currency, the payment terms, the tax code/u,
        /Items and locations stay with the owner/u,
    ])
        strict_1.default.match(adds, part);
    const month = said('prepareMonth', ['prepareMonth']);
    for (const part of [
        /books the months of prepaid costs that are due/u,
        /takes back a match it made itself/u,
        /lines and balances of the bank statement/u,
        /does not end a cost early, take back a booked month, book revenue or depreciate equipment/u,
        /does not complete, reopen or discard a reconciliation/u,
    ])
        strict_1.default.match(month, part);
    // The approver reads the same, and a runtime that knows no such tick refuses.
    const change = patch_js_1.CustomizationPatchSchema.parse(compose(['customers', 'prepareMonth']).change);
    const applied = (0, apply_js_1.applyCustomizationPatches)(authored, [change]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const after = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    const { text } = (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: definition,
        to: after,
        storage: [],
    });
    strict_1.default.ok(text.includes(month));
    // Adding contacts is offered last, and is known to a later reader only.
    strict_1.default.equal(index_js_2.ROLE_CHOICE_ORDER.at(-1), 'addParties');
    strict_1.default.ok(index_js_1.RoleChoicesSchema.safeParse(['addParties', 'customers']).success);
    strict_1.default.ok(!(0, index_js_1.postingOperationReaderFloors)(after).includes(index_js_1.ROLE_PARTIES_OPERATION_READER));
    const adding = (0, apply_js_1.applyCustomizationPatches)(authored, [
        patch_js_1.CustomizationPatchSchema.parse(compose(['addParties', 'customers']).change),
    ]);
    strict_1.default.ok(adding.status === 'applied', JSON.stringify(adding));
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(adding.authored)).includes(index_js_1.ROLE_PARTIES_OPERATION_READER));
    // A field the company made required on its form is said beside the tick.
    const needs = structuredClone(definition);
    needs.fields.find(({ fieldId }) => fieldId === f('party_payment_terms')).presence = 'required';
    strict_1.default.match((0, index_js_2.roleChoiceOpens)(needs, 'addParties', [], ['addParties', 'customers']), /needs “Payment terms”, which this role does not fill in, so this box gives it nothing/u);
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)(after).includes(index_js_1.PRESS_TICKS_OPERATION_READER));
    strict_1.default.ok(!(0, index_js_1.postingOperationReaderFloors)(definition).includes(index_js_1.PRESS_TICKS_OPERATION_READER));
});
(0, node_test_1.default)('the form names every right that does nothing for a role of one company', () => {
    const idle = (ticks, rights) => (compose(ticks, rights).terms.idle ?? []).map(({ permissionId }) => permissionId.split(':permission.')[1]);
    const rights = [
        'sales_order_read',
        'sales_order_create',
        'legal_entity_read',
        'party_create',
        'party_archive',
        'item_create',
        'location_update',
        'bookkeeping_recognition_run',
        'bookkeeping_books_close',
        'bookkeeping_draft_post',
    ];
    strict_1.default.deepEqual([...idle([], rights)].sort(), [
        'bookkeeping_books_close',
        'bookkeeping_recognition_run',
        'item_create',
        'location_update',
        'party_archive',
        'party_create',
    ]);
    // Beside its tick the same press works, so it is not said of that one.
    strict_1.default.deepEqual([...idle(['customers', 'prepareMonth'], rights)].sort(), [
        'bookkeeping_books_close',
        'item_create',
        'location_update',
        'party_archive',
        'party_create',
    ]);
    strict_1.default.deepEqual(idle([], ['sales_order_read']), []);
});
(0, node_test_1.default)('each of the two waits for a name of its own where people sign in', () => {
    const waits = (ticks, names) => (0, staff_review_kinds_js_1.partWaits)(patch_js_1.CustomizationPatchSchema.parse(compose(ticks).change), (0, staff_review_kinds_js_1.openedKinds)(names));
    const adding = ['addParties', 'customers'];
    for (const names of [['roleChoices'], ['roleChoices', 'roleMonthPrepare']])
        strict_1.default.equal(waits(adding, names), true, 'adding waits');
    strict_1.default.equal(waits(adding, ['roleChoices', 'rolePartiesAdd']), false);
    strict_1.default.equal(waits(['prepareMonth'], ['roleChoices']), true);
    strict_1.default.equal(waits(['prepareMonth'], ['roleChoices', 'roleMonthPrepare']), false);
    strict_1.default.equal(waits(['customers'], ['roleChoices']), false);
});
(0, node_test_1.default)('no deployed process says what else a tick may write', () => {
    // The list is the contacts' alone. A test gives a type of its own by an
    // option of the runtime; what serves people never names that option.
    const naming = (0, node_fs_1.globSync)(['apps/**/*.ts', 'packages/**/*.ts', 'scripts/**/*'], {
        exclude: (path) => path.includes('node_modules'),
    }).filter((path) => /\.(?:ts|mjs|js)$/u.test(path) &&
        (0, node_fs_1.readFileSync)(path, 'utf8').includes('sharedPressList'));
    strict_1.default.deepEqual(naming.sort(), [
        'packages/postgres-provider/src/composed-application-runtime.ts',
        'packages/postgres-provider/src/serving-gateways.ts',
    ]);
});
