"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHARED-NAMES-1: what a shared name is, and the one box on a role that opens
 * it: the change, its words for the author and the reviewer, the version it
 * makes, and the drafter's schema. The definition is the released application.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const shared_name_words_js_1 = require("../../packages/customization/src/shared-name-words.js");
const staff_role_selection_js_1 = require("../../packages/customization/src/staff-role-selection.js");
const ns = 'northstar.app:';
const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const read = (type) => `${ns}permission.${type}_read`;
const names = (type) => [...(0, index_js_1.sharedNameFieldIds)(`${ns}entity.${type}`)].map((id) => id.slice(`${ns}field.`.length));
(0, node_test_1.default)('a shared name is the name, the code and the unit, by a closed list', () => {
    strict_1.default.deepEqual(names('party'), ['party_number', 'party_name']);
    strict_1.default.deepEqual(names('item'), ['item_sku', 'item_name', 'item_base_unit']);
    strict_1.default.deepEqual(names('location'), ['location_code', 'location_name']);
    // Every one is a declared text field, never a figure or a choice.
    const kinds = new Map(definition.fields.map((f) => [f.fieldId, f.fieldType.kind]));
    for (const type of [
        'item',
        'item_alias',
        'location',
        'party',
        'price_list',
        'tax_code',
    ])
        for (const field of names(type))
            strict_1.default.equal(kinds.get(`${ns}field.${field}`), 'textFieldType', field);
    for (const type of [
        'legal_entity',
        'party_address',
        'party_role',
        'price_list_assignment',
        'price_list_entry',
        'sales_order',
    ]) {
        strict_1.default.equal((0, index_js_1.hasSharedName)(`${ns}entity.${type}`), false, type);
        strict_1.default.deepEqual(names(type), [], type);
    }
    // An owner-built type has none: its title can be anything the owner made it.
    strict_1.default.equal((0, index_js_1.hasSharedName)(`${ns}entity.custom_bay`), false);
    strict_1.default.deepEqual(names('custom_bay'), []);
});
(0, node_test_1.default)('a record type the owner built, and its line table, opens nothing, and the words say so', () => {
    const built = (0, apply_js_1.applyCustomizationPatches)(authored, [
        {
            kind: 'addRecordType',
            label: 'Job site',
            fields: [
                { label: 'Address', type: 'text', required: true },
                { label: 'Access code', type: 'text' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: `${ns}entity.custom_job_site`,
            label: 'People',
            fields: [
                { label: 'Order', type: 'number' },
                { label: 'Phone', type: 'text' },
            ],
        },
    ].map((change) => patch_js_1.CustomizationPatchSchema.parse(change)));
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built));
    const own = (0, index_js_1.normalizeApplicationPackage)(built.authored);
    const mine = [read('custom_job_site'), read('custom_job_site_lines')];
    for (const id of mine)
        strict_1.default.ok(own.permissions.some((permission) => permission.permissionId === id), id);
    strict_1.default.deepEqual((0, index_js_1.sharedNameTypes)(own, mine), []);
    const both = (0, shared_name_words_js_1.sharedNamesOpens)(own, [read('party'), ...mine]);
    strict_1.default.match(both, /Record types you built stay hidden/u);
    strict_1.default.match(both, /“Job site”/u);
    strict_1.default.match(both, /“People”/u);
    strict_1.default.doesNotMatch(both.split('Every other field')[0], /Job site|People/u);
    const alone = (0, shared_name_words_js_1.sharedNamesOpens)(own, mine);
    strict_1.default.match(alone, /it opens nothing/u);
    strict_1.default.match(alone, /Record types you built stay hidden/u);
    // Beside an unticked box: ticking it would not help either.
    const without = (0, shared_name_words_js_1.sharedReadsWithoutNames)(own, mine);
    strict_1.default.match(without, /“Job site”/u);
    strict_1.default.doesNotMatch(without, /until you tick/u);
});
(0, node_test_1.default)('what stays hidden is true for a role that opens item lists of its company', () => {
    // The read of an item opens these lists in the role's company, whole, with
    // the box or without it (test/postgres/shared-names-owner-built.test.ts).
    const item = (0, shared_name_words_js_1.sharedNamesOpens)(definition, [read('item'), read('party')]);
    strict_1.default.match(item, /except on “Buying worklist” and “Stock by item”: /u);
    strict_1.default.match(item, /with this box or without it/u);
    strict_1.default.doesNotMatch((0, shared_name_words_js_1.sharedNamesOpens)(definition, [read('party'), read('location')]), /except on/u);
});
(0, node_test_1.default)('the words name each type, other companies’ customers, and what stays hidden', () => {
    strict_1.default.deepEqual((0, index_js_1.sharedNameTypes)(definition, [
        read('party'),
        read('sales_order'),
        read('party_address'),
        `${ns}permission.item_update`,
    ]).map((type) => type.entityId), [`${ns}entity.party`]);
    const party = (0, shared_name_words_js_1.sharedNamesOpens)(definition, [read('party')]);
    strict_1.default.match(party, /also the names of your other companies' customers and suppliers/u);
    strict_1.default.match(party, /credit limits and holds, costs, prices, addresses, phone numbers and notes/u);
    const item = (0, shared_name_words_js_1.sharedNamesOpens)(definition, [read('item')]);
    strict_1.default.doesNotMatch(item, /customers/u);
    strict_1.default.match(item, /the unit of each item/u);
    strict_1.default.match((0, shared_name_words_js_1.sharedNamesOpens)(definition, [read('sales_order')]), /it opens nothing/u);
    strict_1.default.equal((0, shared_name_words_js_1.sharedReadsWithoutNames)(definition, [read('sales_order')]), null);
    strict_1.default.match((0, shared_name_words_js_1.sharedReadsWithoutNames)(definition, [read('item')]), /has no effect on the records every company shares until you tick/u);
});
(0, node_test_1.default)('the box is part of the change only when ticked, and gives and takes the names', () => {
    const held = new Set([read('item'), read('party')]);
    const compose = (from, sharedNames) => (0, staff_role_selection_js_1.composeStaffRole)(from, held, {
        label: 'Bench hand',
        permissionIds: [...held],
        ...(sharedNames === undefined ? {} : { sharedNames }),
    });
    const plain = compose(definition);
    strict_1.default.ok(plain.status === 'proposed');
    strict_1.default.ok(!('sharedNames' in plain.change.role));
    strict_1.default.deepEqual(compose(definition, false), plain);
    const marked = compose(definition, true);
    strict_1.default.ok(marked.status === 'proposed');
    strict_1.default.equal(marked.change.role.sharedNames, true);
    strict_1.default.equal(marked.terms.sharedNames?.on, true);
    const saved = (change, onto = authored) => {
        const result = (0, apply_js_1.applyCustomizationPatches)(onto, [
            patch_js_1.CustomizationPatchSchema.parse(change),
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return result.status === 'applied' ? result.authored : {};
    };
    const withBox = saved(marked.change);
    const live = (0, index_js_1.normalizeApplicationPackage)(withBox);
    const again = compose(live, true);
    strict_1.default.equal(again.status === 'refused' && again.reason, 'role.unchanged');
    const taken = compose(live);
    strict_1.default.ok(taken.status === 'proposed');
    strict_1.default.equal(taken.terms.revises?.sharedNames, 'removed');
    strict_1.default.deepEqual(taken.terms.revises?.removed, []);
    const back = (0, index_js_1.normalizeApplicationPackage)(saved(taken.change, withBox));
    strict_1.default.deepEqual(back, (0, index_js_1.normalizeApplicationPackage)(saved(plain.change)), 'a role without the box keeps no trace of it');
    strict_1.default.equal((0, index_js_1.postingOperationReaderFloors)(live)[0], Math.max(index_js_1.SHARED_NAMES_OPERATION_READER, (0, index_js_1.postingOperationReaderFloors)(back)[0] ?? 0));
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= index_js_1.SHARED_NAMES_OPERATION_READER);
});
(0, node_test_1.default)('all permissions with the box is refused, and the drafter can draft the box', () => {
    const everything = {
        ...definition,
        staffRoles: [
            {
                roleKey: 'admin',
                label: 'Admin',
                applicationPermissions: 'all',
                manageStaff: true,
                sharedNames: true,
            },
        ],
    };
    strict_1.default.equal(index_js_1.VersionedNormalizedApplicationPackageSchema.safeParse(everything).success, false);
    const change = {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'bench-hand',
            label: 'Bench hand',
            applicationPermissions: [read('item')],
            sharedNames: true,
        },
    };
    strict_1.default.ok(patch_js_1.CustomizationPatchSchema.safeParse(change).success);
    strict_1.default.ok(!patch_js_1.CustomizationPatchSchema.safeParse({
        ...change,
        role: { ...change.role, sharedNames: false },
    }).success);
    strict_1.default.match(JSON.stringify(ai_draft_kinds_js_1.DRAFTER_KINDS.saveStaffRole), /role\.sharedNames/u);
    strict_1.default.equal(index_js_1.SHARED_NAMES_PERMISSION_ID.split(':')[0], 'northstar.runtime');
    strict_1.default.equal(index_js_1.SHARED_NAMES_RESOURCE_ID.split(':')[0], 'northstar.runtime');
});
(0, node_test_1.default)('the names page says when more records exist than it lists', () => {
    const html = (page, more, total) => (0, component_registry_js_1.renderSharedNames)('Contacts', {
        kind: 'list',
        fields: [{ fieldId: 'name', shown: true }],
        rows: [{ recordId: 'a', values: ['Customer A'] }],
        search: '',
        page,
        more,
        total,
    }, new URL('http://localhost/?surface=x'), () => 'Name', () => null);
    const stops = /This list stops here\. Search to find the other records\./u;
    strict_1.default.match(html(20, false, 1001), stops);
    strict_1.default.doesNotMatch(html(20, false, 1000), stops);
    strict_1.default.doesNotMatch(html(1, true, 1001), stops);
});
