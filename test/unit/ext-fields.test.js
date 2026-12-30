"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EXT-FIELDS-1: an owner adds decimal, quantity, currency, money and
 * long-text fields to the built-in item, location, party, purchase order and
 * sales order, as to a record type they built. The fields are optional and
 * the owner's own: no built-in field changes meaning, and posting records and
 * built-in lines stay refused. The shared item and location also take an
 * optional link to a shared record type the owner built.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logical_fields_js_1 = require("../../packages/compiler/src/logical-fields.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const builtin_extension_kinds_js_1 = require("../helpers/builtin-extension-kinds.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const apply = (on, ...members) => (0, index_js_2.applyCustomizationPatches)(on, members.map((member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member))));
function applied(on, ...members) {
    const outcome = apply(on, ...members);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome;
}
const every = () => builtin_extension_kinds_js_1.builtins.map((local) => ({
    kind: 'changeSet',
    patches: (0, builtin_extension_kinds_js_1.extensionPatches)(local),
}));
(0, node_test_1.default)('the five built-in records an owner may extend take every logical field kind, optional, and compile', () => {
    strict_1.default.deepEqual([...index_js_1.CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS], [...builtin_extension_kinds_js_1.builtins]);
    const outcome = applied(base, ...every());
    const added = outcome.authored.fields.filter((f) => builtin_extension_kinds_js_1.builtins.some((local) => String(f.fieldId).startsWith(`${NS}:field.custom_${local}_`)));
    strict_1.default.equal(added.length, builtin_extension_kinds_js_1.builtins.length * builtin_extension_kinds_js_1.extensionFields.length);
    strict_1.default.ok(added.every((f) => f.presence === 'optional' && f.defaultSemantics === 'nullable'));
    // Nothing built in changed: only fields the owner added are declared.
    const own = new Set(added.map((f) => f.fieldId));
    for (const f of base.fields)
        strict_1.default.deepEqual(outcome.authored.fields.find((g) => g.fieldId === f.fieldId), f);
    const declared = outcome.authored.logicalFields.filter((d) => builtin_extension_kinds_js_1.builtins.some((local) => d.entityId === entity(local)));
    strict_1.default.equal(declared.length, own.size);
    strict_1.default.ok(declared.every((d) => own.has(d.fieldId)));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 2000));
});
(0, node_test_1.default)('a field marked required on a built-in record is still optional, so the built-in forms and engines keep creating it', () => {
    const [thickness] = (0, builtin_extension_kinds_js_1.extensionPatches)('item');
    const outcome = applied(base, {
        ...thickness,
        field: { ...thickness.field, required: true },
    });
    const field = outcome.authored.fields.find((f) => f.fieldId === `${NS}:field.custom_item_thickness`);
    strict_1.default.equal(field.presence, 'optional');
});
(0, node_test_1.default)('posting records and built-in lines stay refused, for every field kind', () => {
    const targets = (0, index_js_2.customizationTargets)(base).recordTypes.map((t) => t.entityId);
    for (const local of [
        'inventory_movement',
        'inventory_transaction',
        'reservation',
        'customer_invoice',
        'goods_receipt',
        'goods_receipt_line',
        'shipment',
        'shipment_line',
        'purchase_order_line',
        'sales_order_line',
    ]) {
        if (!base.entities.some((e) => e.entityId === entity(local)))
            continue;
        strict_1.default.ok(!targets.includes(entity(local)), local);
        for (const field of builtin_extension_kinds_js_1.extensionFields) {
            const outcome = apply(base, {
                kind: 'addField',
                entity: entity(local),
                field,
            });
            strict_1.default.equal(outcome.status === 'refused' && outcome.code, 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET', `a posting record took a field: ${local} ${field.label}`);
        }
    }
});
(0, node_test_1.default)('the compiler refuses a forged declaration on a posting record, on a built-in field, or on a required field', () => {
    const outcome = applied(base, ...(0, builtin_extension_kinds_js_1.extensionPatches)('item'));
    const forge = (change) => {
        const def = structuredClone((0, index_js_1.normalizeApplicationPackage)(outcome.authored));
        change(def);
        const result = (0, logical_fields_js_1.compileLogicalFields)(def);
        return result && 'message' in result ? result.message : 'admitted';
    };
    const thickness = `${NS}:field.custom_item_thickness`;
    const own = (def, id = thickness) => def.logicalFields.find((d) => d.fieldId === id);
    const only = /only when Customize may extend it and the field is an optional one the owner added/u;
    strict_1.default.match(forge((def) => {
        own(def).entityId = entity('customer_invoice');
    }), only, 'the compiler let a posting record hold an owner field');
    strict_1.default.match(forge((def) => {
        own(def).fieldId = `${NS}:field.item_standard_cost_cad`;
    }), only, 'the compiler let a built-in field change meaning');
    strict_1.default.match(forge((def) => {
        def.fields.find((f) => f.fieldId === thickness).presence =
            'required';
    }), only, 'the compiler let a required field onto a built-in record');
    // Stored money never reads a built-in currency an engine writes.
    strict_1.default.match(forge((def) => {
        def.logicalFields = def.logicalFields.filter((d) => d.fieldId !== `${NS}:field.custom_item_quote_currency`);
    }), /reads a currency field the owner added to that record/u, 'the compiler let money read a currency that is not the owner’s');
});
// ---- slice 3: links from the shared item and location ----
const category = (companyOwnership) => ({
    kind: 'addRecordType',
    label: 'Category',
    ...(companyOwnership ? { companyOwnership } : {}),
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const categoryLink = (local) => ({
    kind: 'addLink',
    entity: entity(local),
    label: 'Group',
    target: entity('custom_category'),
});
(0, node_test_1.default)('an item, a location and both orders link to a shared owner record: compiled with no company in the key', () => {
    const sources = ['item', 'location', 'purchase_order', 'sales_order'];
    const typed = applied(base, category()).authored;
    const outcome = applied(typed, ...sources.map(categoryLink));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 2000));
    const storage = compiled.bundle.artifacts
        .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)))
        .find((a) => a.kind === 'storageTargetPayload');
    for (const local of sources) {
        const relation = storage.relations.find((r) => r.relationId === `${NS}:relation.custom_${local}_group`);
        strict_1.default.equal(relation.relationColumn.nullable, true);
        strict_1.default.deepEqual(relation.foreignKey.targetColumns, [
            'tenant_id',
            'environment_id',
            'record_id',
        ]);
    }
});
(0, node_test_1.default)('a shared record never links to a company record, a built-in record, or as required', () => {
    const owned = applied(base, category('entityOwned')).authored;
    const shared = applied(base, category()).authored;
    for (const local of ['item', 'location']) {
        const outcome = apply(owned, categoryLink(local));
        strict_1.default.equal(outcome.status === 'unsupported' && outcome.missingCapability, 'a link from a shared record to a company record', 'a shared record linked to one company’s record');
        for (const change of [{ target: entity('party') }, { required: true }]) {
            const refused = apply(shared, { ...categoryLink(local), ...change });
            strict_1.default.equal(refused.status === 'unsupported' && refused.missingCapability, 'this link on a built-in record type');
        }
    }
});
(0, node_test_1.default)('the compiler refuses a forged link from a shared record to a company record', () => {
    const outcome = applied(applied(base, category()).authored, categoryLink('item'));
    const forged = structuredClone(outcome.authored);
    forged.entities.find((e) => e.entityId === entity('custom_category')).companyOwnership = 'entityOwned';
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(forged, outcome.permissionBindings);
    strict_1.default.notEqual(compiled.status, 'compiled', 'a shared record compiled a link into one company');
    strict_1.default.match(JSON.stringify(compiled), /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u);
});
(0, node_test_1.default)('the compiler refuses a forged link from a posting record, and a built-in record as lines of an owner type', () => {
    const outcome = applied(applied(base, category()).authored, categoryLink('item'));
    const compiled = (change) => {
        const forged = structuredClone(outcome.authored);
        const relations = forged.relations;
        const extra = structuredClone(relations.find((r) => r.relationId === `${NS}:relation.custom_item_group`));
        extra.relationId = `${NS}:relation.custom_item_forged`;
        extra.orderKey = 900_001;
        change(extra);
        relations.push(extra);
        return JSON.stringify((0, open_item_fixture_js_1.compileOpenItems)(forged, outcome.permissionBindings));
    };
    const undeclared = /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u;
    strict_1.default.match(compiled((relation) => {
        relation.sourceEntity.targetId = entity('goods_receipt');
    }), undeclared, 'a posting record took an owner link');
    // The canonical model refuses this one before the compiler sees it.
    strict_1.default.throws(() => compiled((relation) => {
        relation.ownership = 'parentScopedChild';
        relation.required = true;
    }), /CANON_RELATION_PARENT_TOPOLOGY_INVALID/u);
});
(0, node_test_1.default)('the approver reads who will see an added field and what going live does to the table', () => {
    const typed = applied(base, category()).authored;
    const diff = (...members) => (0, index_js_2.renderReleaseDiff)({
        diff: {
            changes: (0, index_js_1.normalizeApplicationPackage)(applied(typed, ...members).authored).fields
                .filter((f) => !typed.fields.some((g) => g.fieldId === f.fieldId))
                .map((f) => ({
                changeKind: 'added',
                subjectId: f.fieldId,
                constructKind: 'fieldDefinition',
            })),
        },
        from: (0, index_js_1.normalizeApplicationPackage)(typed),
        to: (0, index_js_1.normalizeApplicationPackage)(applied(typed, ...members).authored),
        storage: [],
    }).text;
    const field = (local, rest) => ({
        kind: 'addField',
        entity: entity(local),
        field: rest,
    });
    const rate = {
        label: 'Own hourly rate',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
    };
    const money = diff(field('party', rate));
    strict_1.default.match(money, /Only people who may read price lists see it, and what formulas and totals work out from it or a button copies onto a record of yours\. Whoever may open an invoice or an order sees the prices on it, and a value that a calculation of your own writes is seen by whoever opens that record\./u);
    strict_1.default.doesNotMatch(money, /rewrite the whole/u);
    strict_1.default.doesNotMatch(diff(field('sales_order', rate)), /Only people who may read price lists/u, 'an order shows its amounts to whoever reads it');
    strict_1.default.match(diff(field('item', { label: 'Handling', type: 'longText' })), /Everybody who may open a .+ sees it, in every company\. It is searched, so going live may rewrite the whole .+ table of every company while nobody can use it\. That is refused above 10,000 records/u);
    strict_1.default.match(diff(categoryLink('item')), /Going live checks the whole .+ table of every company, however many records it has/u);
});
// ---- the Customize form and the AI drafter draft the same change ----
function screen(targets, drafted) {
    const service = {
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve(targets),
    };
    return (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', form && { action: 'draft', ...form });
}
function scripted(kind, input) {
    const answers = [
        { tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'ext-fields-scripted',
        next() {
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: `c${String(index)}`,
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    };
}
(0, node_test_1.default)('the Customize form offers every kind and drafts the same bytes as the AI drafter', async () => {
    const targets = (0, index_js_2.customizationTargets)(base);
    const drafted = [];
    const page = screen(targets, drafted);
    const { html } = await page(null);
    for (const { type } of builtin_extension_kinds_js_1.extensionFields)
        strict_1.default.match(html, new RegExp(`<select name="field_1_type"[^>]*>(?:(?!</select>).)*value="${type}"`, 'su'));
    strict_1.default.match(html, /shown only to people who may read price lists/u);
    const form = {
        kind: 'addField',
        entity: entity('item'),
    };
    builtin_extension_kinds_js_1.extensionFields.forEach((field, index) => {
        const key = `field_${String(index + 1)}`;
        form[`${key}_label`] = field.label;
        form[`${key}_type`] = field.type;
        if (field.scale !== undefined)
            form[`${key}_scale`] = String(field.scale);
        if (field.unit)
            form[`${key}_unit`] = field.unit;
        if (field.currency) {
            form[`${key}_currency`] = field.currency.code ?? 'stored';
            form[`${key}_currencyField`] = field.currency.fieldLabel ?? '';
        }
    });
    const response = await page(form);
    strict_1.default.equal(response.statusCode, 200, response.html);
    const change = { kind: 'changeSet', patches: (0, builtin_extension_kinds_js_1.extensionPatches)('item') };
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addField', change), 'Record thickness, tolerance, a quoted fee, a deposit and handling notes on items', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual((0, index_js_2.parseCustomizationPatch)(drafted[0]), (0, index_js_2.parseCustomizationPatch)(proposal.patch));
    applied(base, drafted[0]);
    // Money without a currency is refused, never given a guessed one.
    await page({
        kind: 'addField',
        entity: entity('item'),
        field_1_label: 'Fee',
        field_1_type: 'money',
    });
    const blank = (0, index_js_2.parseCustomizationPatch)(drafted[1]);
    strict_1.default.equal(blank.status, 'invalid');
    strict_1.default.match(JSON.stringify(blank), /a money field declares its currency/u);
});
