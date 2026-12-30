"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-CHOICES-1: the ticks on a role of the company: what each one is, the
 * change that sets it, its words for the author and the approver, the version
 * it makes, and the wall it waits behind. The definition is the released
 * application.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const ns = 'northstar.app:';
const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const read = (type) => `${ns}permission.${type}_read`;
const all = new Set(definition.permissions.map((p) => p.permissionId));
const compose = (ticks, permissionIds = [read('sales_order')]) => (0, index_js_2.composeStaffRole)(definition, all, { label: 'Counter', permissionIds, ticks });
const changeOf = (composed) => {
    strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
    return patch_js_1.CustomizationPatchSchema.parse(composed.change);
};
const rendered = (from, to) => (0, render_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    from,
    to,
    storage: [],
}).text;
(0, node_test_1.default)('a shared record shows the release’s own fields and never a cost', () => {
    for (const type of ['party', 'party_address', 'party_role', 'location'])
        strict_1.default.deepEqual([...(0, index_js_1.sharedRecordFieldIds)(`${ns}entity.${type}`)].sort(), definition.fields
            .filter((f) => f.entity.targetId === `${ns}entity.${type}`)
            .map((f) => f.fieldId)
            .sort(), type);
    // A new field of the release starts hidden, and this test asks about it.
    strict_1.default.deepEqual(definition.fields
        .filter((f) => f.entity.targetId === `${ns}entity.item`)
        .map((f) => String(f.fieldId))
        .filter((id) => !(0, index_js_1.sharedRecordFieldIds)(`${ns}entity.item`).has(id))
        .sort(), [...(0, index_js_1.standardCostFieldIds)(`${ns}entity.item`)].sort());
    // The same of its links: only those the release itself put on the type.
    for (const type of [
        'item',
        'item_alias',
        'location',
        'party',
        'party_address',
        'party_role',
    ])
        strict_1.default.deepEqual([...(0, index_js_1.sharedRecordRelationIds)(`${ns}entity.${type}`)].sort(), definition.relations
            .filter((r) => r.sourceEntity.targetId === `${ns}entity.${type}`)
            .map((r) => String(r.relationId))
            .sort(), type);
    for (const type of ['legal_entity', 'tax_code', 'price_list', 'custom_bay'])
        strict_1.default.equal((0, index_js_1.sharedRecordPermissionId)(`${ns}entity.${type}`), null, type);
});
(0, node_test_1.default)('a tick brings only its own grants, over what the same role reads', () => {
    const grants = (choices, reads) => (0, index_js_1.roleChoiceGrants)(definition, {
        applicationPermissions: reads,
        choices,
    }).map(([permission]) => permission);
    strict_1.default.deepEqual(grants(['items'], []), [
        'northstar.roles:permission.sees_item',
        'northstar.roles:permission.sees_item_alias',
    ]);
    strict_1.default.deepEqual(grants(['openFiles'], [read('sales_order')]), [
        'northstar.documents:permission.download',
        'northstar.documents:permission.view',
    ]);
    strict_1.default.deepEqual(grants(['addFiles', 'openFiles'], [read('sales_order')]).filter((id) => id.includes('document_attach_')), [`${ns}permission.document_attach_sales_order`], 'files are added on a type the role may not read');
    strict_1.default.deepEqual(grants(['makePapers'], [read('sales_order')]), [`${ns}permission.document_paper_sales_order`], 'the tick for papers brings more than papers of what the role reads');
    strict_1.default.deepEqual(grants(['makePapers', 'sendPapers'], [read('sales_order')]).filter((id) => !id.includes(':permission.document_paper_')), [`${ns}permission.document_send_sales_order`], 'the tick for sending brings more than papers of what the role reads');
    const figures = grants(['reportFigures'], [read('item'), read('shipment')]);
    strict_1.default.ok(figures.length > 5);
    for (const id of figures) {
        strict_1.default.match(id, /custom_report_field_(?:item|shipment)_/u);
        strict_1.default.doesNotMatch(id, /standard_cost/u);
    }
    strict_1.default.ok(!grants(['reportFigures', 'openFiles'], [read('item')]).some((id) => /report_export|void-signature/u.test(id)));
    strict_1.default.deepEqual((0, index_js_1.roleChoiceGrants)(definition, {
        applicationPermissions: 'all',
        choices: index_js_1.ROLE_CHOICES,
    }), [], 'all rights take a tick');
});
(0, node_test_1.default)('no two grants of one role name one permission', () => {
    // The database keeps one resource for a permission of a role.
    const ids = (0, index_js_1.roleChoiceGrants)(definition, {
        applicationPermissions: [...all],
        choices: index_js_1.ROLE_CHOICES,
    }).map(([permission]) => permission);
    strict_1.default.equal(new Set(ids).size, ids.length);
    strict_1.default.ok(ids.every((id) => !all.has(id)));
});
(0, node_test_1.default)('a role stores its ticks sorted, and a role without them keeps its bytes', () => {
    const change = changeOf(compose(['items', 'customers']));
    strict_1.default.deepEqual(change, {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'counter',
            label: 'Counter',
            applicationPermissions: [read('sales_order')],
            choices: ['customers', 'items'],
        },
    });
    strict_1.default.ok(!('choices' in changeOf(compose([])).role));
    strict_1.default.equal(compose(['addFiles']).status, 'refused', 'files unopened');
    for (const choices of [[], ['items', 'customers'], ['items', 'items'], ['x']])
        strict_1.default.equal(patch_js_1.CustomizationPatchSchema.safeParse({
            kind: 'saveStaffRole',
            role: {
                roleKey: 'counter',
                label: 'Counter',
                applicationPermissions: [read('item')],
                choices,
            },
        }).success, false, JSON.stringify(choices));
    const applied = (0, apply_js_1.applyCustomizationPatches)(authored, [change]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const next = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.equal((0, index_js_1.postingOperationReaderFloors)(next)[0], index_js_1.ROLE_CHOICES_OPERATION_READER);
    strict_1.default.ok(((0, index_js_1.postingOperationReaderFloors)(definition)[0] ?? 0) <
        index_js_1.ROLE_CHOICES_OPERATION_READER);
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= index_js_1.ROLE_CHOICES_OPERATION_READER);
    const papers = (0, apply_js_1.applyCustomizationPatches)(authored, [
        changeOf(compose(['makePapers'])),
    ]);
    strict_1.default.ok(papers.status === 'applied', JSON.stringify(papers));
    strict_1.default.equal((0, index_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(papers.authored))[0], index_js_1.ROLE_PAPERS_OPERATION_READER);
    const sends = (0, apply_js_1.applyCustomizationPatches)(authored, [
        changeOf(compose(['makePapers', 'sendPapers'])),
    ]);
    strict_1.default.ok(sends.status === 'applied', JSON.stringify(sends));
    strict_1.default.equal((0, index_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(sends.authored))[0], index_js_1.ROLE_SENDS_OPERATION_READER);
    // Said again, it is no change; "all rights" cannot carry one.
    strict_1.default.equal((0, apply_js_1.applyCustomizationPatches)(applied.authored, [change]).status, 'refused');
    const everything = structuredClone(definition);
    everything.staffRoles[0].choices = ['items'];
    strict_1.default.equal(index_js_1.VersionedNormalizedApplicationPackageSchema.safeParse(everything).success, false);
});
(0, node_test_1.default)('the approver reads who will see and do what, and which own fields stay hidden', () => {
    const own = (0, apply_js_1.applyCustomizationPatches)(authored, [
        patch_js_1.CustomizationPatchSchema.parse({
            kind: 'addField',
            entity: `${ns}entity.party`,
            field: { label: 'IBAN', type: 'text' },
        }),
        patch_js_1.CustomizationPatchSchema.parse({
            kind: 'addRecordType',
            label: 'Risk class',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
        patch_js_1.CustomizationPatchSchema.parse({
            kind: 'addLink',
            entity: `${ns}entity.party`,
            target: `${ns}entity.custom_risk_class`,
            label: 'Supply rule',
            required: false,
        }),
    ]);
    strict_1.default.ok(own.status === 'applied', JSON.stringify(own));
    const before = (0, index_js_1.normalizeApplicationPackage)(own.authored);
    const added = (0, apply_js_1.applyCustomizationPatches)(own.authored, [
        changeOf(compose(index_js_1.ROLE_CHOICES)),
    ]);
    strict_1.default.ok(added.status === 'applied', JSON.stringify(added));
    const after = (0, index_js_1.normalizeApplicationPackage)(added.authored);
    const text = rendered(before, after);
    strict_1.default.match(text, /Access change: Sees every customer and supplier/u);
    strict_1.default.match(text, /those of your other companies too/u);
    strict_1.default.match(text, /Fields and links your company added stay hidden, because they could hold bank details: “IBAN”, “Supply rule”\./u);
    strict_1.default.match(text, /Never the standard cost/u);
    // The box is not the button: a role that names none is told so.
    strict_1.default.match(text, /names no permission to take stock.*gives it nothing/u);
    const withButton = {
        ...definition,
        operations: [
            {
                documentPosting: { effect: 'issue' },
                permission: { targetId: `${ns}permission.take` },
            },
        ],
    };
    strict_1.default.match((0, index_js_2.roleChoiceOpens)(withButton, 'takeStock', [`${ns}permission.take`]), /is told that a cost is recorded, never how much/u);
    strict_1.default.match((0, index_js_2.roleChoiceOpens)(withButton, 'takeStock', []), /gives it nothing/u);
    strict_1.default.equal((0, index_js_2.ownFieldsNotShown)(before), 'Own fields and links of customers are not shown: “IBAN”, “Supply rule”.');
    strict_1.default.equal((0, index_js_2.ownFieldsNotShown)(definition), null);
    strict_1.default.match(text, /Not the export to a file/u);
    // Said as it is: files bring no paper made here, papers have a tick of their
    // own, and what a stock button does.
    strict_1.default.match(text, /Not a PDF made here, signed or not: that needs a right of its own/u);
    strict_1.default.match(text, /only a paper on which this person may read everything: every field, line, amount and name\. Otherwise it is not made and does not open/u);
    strict_1.default.match(text, /shows the name of your company, and this role sees nothing else of the company’s own record/u);
    strict_1.default.match(text, /who signed it only where this role may see that contact/u);
    strict_1.default.doesNotMatch(text, /makes the PDF/u);
    strict_1.default.match(text, /a stock button this role may press/u);
    strict_1.default.match(text, /given again after each new field or report/u);
    for (const tick of index_js_1.ROLE_CHOICES)
        strict_1.default.ok(text.includes((0, index_js_2.roleChoiceOpens)(after, tick, [read('sales_order')], index_js_1.ROLE_CHOICES)), tick);
    // Taken away again: named, and nothing opened is claimed.
    const fewer = (0, apply_js_1.applyCustomizationPatches)(added.authored, [
        changeOf(compose(['customers'])),
    ]);
    strict_1.default.ok(fewer.status === 'applied', JSON.stringify(fewer));
    const less = rendered(after, (0, index_js_1.normalizeApplicationPackage)(fewer.authored));
    strict_1.default.match(less, /removes “Sees items, the whole record without costs”/u);
    strict_1.default.doesNotMatch(less, /Access change: .*Sees every item/u);
});
(0, node_test_1.default)('a role with ticks waits for its own yes where people sign in', () => {
    const change = changeOf(compose(['items']));
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)([])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)(['pricedBy'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)(['roleChoices'])), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(changeOf(compose([])), (0, staff_review_kinds_js_1.openedKinds)([])), false);
    // ROLE-PDF-1: papers wait for a yes of their own, also beside the others.
    const papers = changeOf(compose(['items', 'makePapers']));
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(papers, (0, staff_review_kinds_js_1.openedKinds)(['roleChoices'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(papers, (0, staff_review_kinds_js_1.openedKinds)(['rolePapers'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(papers, (0, staff_review_kinds_js_1.openedKinds)(['roleChoices', 'rolePapers'])), false);
    // ROLE-SEND-1: and so does sending them.
    const sends = changeOf(compose(['makePapers', 'sendPapers']));
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(sends, (0, staff_review_kinds_js_1.openedKinds)(['roleChoices', 'rolePapers'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(sends, (0, staff_review_kinds_js_1.openedKinds)(['roleChoices', 'rolePapers', 'roleSends'])), false);
});
