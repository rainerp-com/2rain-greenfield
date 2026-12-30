"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILTIN-LINKS-2: a built-in company document is the SOURCE of a Raise, and
 * a link on it can carry a same-party rule.
 *
 * - Drop ship: "Order from supplier" on the built-in sales order raises one
 *   draft purchase order through the purchase order's own create, its lines
 *   copied (item and quantity). The shared catalog lists the pair; the screen
 *   form and the scripted AI drafter draft the same bytes; it applies and
 *   compiles. A built-in source never bills; a first-party type Customize
 *   does not extend (the payment) is still refused.
 * - The party rule: the existing validation kind compares the order's
 *   customer with its linked agreement's customer. The catalog offers the
 *   linked field on the built-in sales order; the form and the drafter draft
 *   the same rule; it compiles bound to create AND update (the witness model
 *   may give each example its own linked record, or none).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const builtin_links_fixture_js_1 = require("../helpers/builtin-links-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const bytes = (value) => JSON.stringify(value);
const appBase = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const prepared = (member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member));
const apply = (on, ...members) => (0, index_js_2.applyCustomizationPatches)(on, members.map(prepared));
function applied(on, ...members) {
    const outcome = apply(on, ...members);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome;
}
function compiled(outcome) {
    return (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
}
const compiles = (outcome) => {
    const result = compiled(outcome);
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.diagnostics));
};
const types = applied(appBase, (0, builtin_links_fixture_js_1.linkTypes)()).authored;
const withField = applied(types, (0, builtin_links_fixture_js_1.dropShipField)()).authored;
const linked = applied(types, (0, builtin_links_fixture_js_1.salesOrderAgreementLink)()).authored;
const catalog = (on) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(on));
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
    return (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        ...form,
    });
}
function scripted(kind, input) {
    const answers = [
        { tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'builtin-links-2-scripted',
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
(0, node_test_1.default)('the catalog lists the built-in sales order raising a purchase order, its lines copied, and no price', () => {
    const offered = catalog(withField).documentGenerations.find((t) => t.source === builtin_links_fixture_js_1.LINKS.salesOrder && t.entity === builtin_links_fixture_js_1.LINKS.purchaseOrder);
    strict_1.default.ok(offered, 'the sales order is a listed source');
    strict_1.default.equal(offered.builtIn, true);
    const lines = offered.lineTables.find((l) => l.from === builtin_links_fixture_js_1.DROP.salesLines && l.to === builtin_links_fixture_js_1.DROP.purchaseLines);
    strict_1.default.deepEqual(lines.copies.map((c) => c.to).sort(), [
        builtin_links_fixture_js_1.LINKS.app('purchase_order_line_item_id'),
        builtin_links_fixture_js_1.LINKS.app('purchase_order_line_ordered_quantity'),
    ], 'only the purchase order admission is offered: no unit price (cost) is ever filled');
    strict_1.default.ok(offered.header
        .find((c) => c.to === builtin_links_fixture_js_1.LINKS.app('purchase_order_supplier_party_id'))
        ?.from.some((f) => f.id === builtin_links_fixture_js_1.DROP.supplierField), 'the owner-added supplier field is a listed copy');
    // Only company-scoped documents Customize extends are sources.
    const sources = new Set(catalog(withField)
        .documentGenerations.filter((t) => !/:entity\.custom_/u.test(t.source))
        .map((t) => t.source));
    for (const source of sources)
        strict_1.default.ok([builtin_links_fixture_js_1.LINKS.salesOrder, builtin_links_fixture_js_1.LINKS.purchaseOrder].includes(source), `${source} is not a built-in source`);
});
(0, node_test_1.default)('drop ship: the screen form and the scripted AI drafter draft the same button; it applies and compiles', async () => {
    const targets = catalog(withField);
    const drafted = [];
    const submit = screen(targets, drafted);
    const choice = (0, builtin_links_fixture_js_1.dropShipChoice)();
    const form = {
        kind: 'declareDocumentGeneration',
        raiseFrom: builtin_links_fixture_js_1.LINKS.salesOrder,
        creates: builtin_links_fixture_js_1.LINKS.purchaseOrder,
        label: String(choice.label),
        backLink: '',
        repeat: 'once',
        lines: `${builtin_links_fixture_js_1.DROP.salesLines} ${builtin_links_fixture_js_1.DROP.purchaseLines}`,
    };
    for (const pair of choice.copy)
        form[`copy ${String(pair.to)}`] = String(pair.from);
    for (const pair of choice.copyLines.copy)
        form[`line ${builtin_links_fixture_js_1.DROP.salesLines} ${builtin_links_fixture_js_1.DROP.purchaseLines} ${String(pair.to)}`] =
            String(pair.from);
    const response = await submit(form);
    strict_1.default.equal(response.statusCode, 200, response.html);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('declareDocumentGeneration', choice), 'When a sales order is drop shipped, raise the purchase order to the supplier', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.equal(bytes((0, index_js_2.parseCustomizationPatch)(drafted[0])), bytes((0, index_js_2.parseCustomizationPatch)(proposal.patch)));
    const member = (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, choice);
    const outcome = applied(withField, member);
    compiles(outcome);
    const generation = outcome.authored.documentGenerations.find((g) => g.operationId === builtin_links_fixture_js_1.DROP.operation);
    strict_1.default.equal(generation.sourceEntityId, builtin_links_fixture_js_1.LINKS.salesOrder);
    // Raised into a built-in document: a person confirms every press.
    strict_1.default.equal(outcome.authored.operations.find((o) => o.operationId === builtin_links_fixture_js_1.DROP.operation).confirmation, 'humanRequired');
    // The built-in sales order definition is untouched.
    strict_1.default.deepEqual(outcome.authored.entities.find((e) => e.entityId === builtin_links_fixture_js_1.LINKS.salesOrder), withField.entities.find((e) => e.entityId === builtin_links_fixture_js_1.LINKS.salesOrder));
});
(0, node_test_1.default)('a built-in source never bills, and a first-party type Customize does not extend is no source', () => {
    const member = (0, index_js_2.draftDocumentGeneration)(catalog(withField).documentGenerations, (0, builtin_links_fixture_js_1.dropShipChoice)());
    // The shared binder (Customize apply and the compiler both call it).
    const problem = (0, index_js_1.documentGenerationProblem)((0, index_js_1.normalizeApplicationPackage)(withField), {
        schemaVersion: 'v6',
        operationId: builtin_links_fixture_js_1.DROP.operation,
        label: 'Bill sales order',
        sourceEntityId: builtin_links_fixture_js_1.LINKS.salesOrder,
        target: {
            kind: 'bill',
            documentEntityId: 'northstar.app:entity.customer_invoice',
            counterpartyRelationId: builtin_links_fixture_js_1.LINKS.salesOrderAgreement,
            currency: { code: 'CAD' },
            lines: {
                kind: 'relation',
                relationId: builtin_links_fixture_js_1.DROP.salesLines,
                amountFieldId: builtin_links_fixture_js_1.LINKS.app('sales_order_line_ordered_quantity'),
            },
            earned: { kind: 'pressDay' },
        },
    });
    strict_1.default.equal(problem, 'Sales order cannot bill onto an invoice from a button; choose a record to create.');
    const payment = apply(withField, {
        ...member,
        source: 'northstar.app:entity.customer_payment',
    });
    strict_1.default.equal(payment.status, 'refused');
    strict_1.default.match(payment.message, /Choose a company-owned record type you built as the record to raise from\./u);
});
(0, node_test_1.default)('the party rule: the catalog offers the agreement customer through the link on the built-in sales order; form and drafter agree; it compiles on create and update', async () => {
    const targets = catalog(linked);
    const target = targets.validationTargets.find((t) => t.entityId === builtin_links_fixture_js_1.LINKS.salesOrder);
    strict_1.default.ok(target.relatedFields?.some((f) => f.relationId === builtin_links_fixture_js_1.LINKS.salesOrderAgreement &&
        f.fieldId === builtin_links_fixture_js_1.LINKS.custom('agreement_customer_id')), 'the linked customer is offered');
    const drafted = [];
    const response = await screen(targets, drafted)({
        kind: 'addValidation',
        entity: builtin_links_fixture_js_1.LINKS.salesOrder,
        check: 'compareFields',
        fieldId: builtin_links_fixture_js_1.PARTY_RULE_INPUT.fieldId,
        operator: builtin_links_fixture_js_1.PARTY_RULE_INPUT.operator,
        otherField: `${builtin_links_fixture_js_1.PARTY_RULE_INPUT.relationId}/${builtin_links_fixture_js_1.PARTY_RULE_INPUT.otherFieldId}`,
        message: builtin_links_fixture_js_1.PARTY_RULE_INPUT.message,
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addValidation', {
        kind: 'addValidation',
        entity: builtin_links_fixture_js_1.LINKS.salesOrder,
        validation: { check: 'compareFields', ...builtin_links_fixture_js_1.PARTY_RULE_INPUT },
    }), "Refuse a sales order linked to another customer's agreement", targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const rule = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, builtin_links_fixture_js_1.PARTY_RULE_INPUT);
    strict_1.default.equal(bytes(drafted[0]), bytes(rule));
    strict_1.default.equal(bytes((0, index_js_2.parseCustomizationPatch)(proposal.patch)), bytes((0, index_js_2.parseCustomizationPatch)(rule)));
    strict_1.default.equal(rule.rule.ruleId, builtin_links_fixture_js_1.DROP.partyRule);
    strict_1.default.deepEqual([...rule.rule.boundOperationIds].sort(), [
        'northstar.app:operation.sales_order_create',
        'northstar.app:operation.sales_order_update',
    ], 'checked on create and on every edit of the customer');
    compiles(applied(linked, rule));
});
(0, node_test_1.default)('an equality with a linked field on an owner record compiles bound to update (it did not before: one linked record cannot witness both)', () => {
    const release = 'northstar.app:entity.custom_release';
    const on = applied(types, {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Release',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Customer', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: release,
                label: 'Agreement',
                target: builtin_links_fixture_js_1.LINKS.agreement,
                required: false,
            },
        ],
    }).authored;
    const target = catalog(on).validationTargets.find((t) => t.entityId === release);
    const rule = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: 'northstar.app:field.custom_release_customer',
        operator: 'equal',
        otherFieldId: builtin_links_fixture_js_1.LINKS.custom('agreement_customer_id'),
        relationId: 'northstar.app:relation.custom_release_agreement',
        message: 'Another customer.',
    });
    strict_1.default.equal(rule.rule.boundOperationIds.length, 2);
    compiles(applied(on, rule));
});
(0, node_test_1.default)('the payment link: a record type you built links to the built-in customer payment (optional), and the payment itself stays closed to links', () => {
    const payment = 'northstar.app:entity.customer_payment';
    const targets = catalog(types);
    strict_1.default.ok(targets.linkTargets?.some((t) => t.entityId === payment), 'the payment is a listed link target');
    const outcome = applied(types, {
        kind: 'addLink',
        entity: builtin_links_fixture_js_1.LINKS.agreement,
        label: 'Deposit',
        target: payment,
        required: false,
    });
    compiles(outcome);
    // A link ON the payment (K04's direction) would add a column to a record
    // the receivables capability writes as a whole (plan §10.6): refused.
    const on = apply(types, {
        kind: 'addLink',
        entity: payment,
        label: 'Agreement',
        target: builtin_links_fixture_js_1.LINKS.agreement,
        required: false,
    });
    strict_1.default.notEqual(on.status, 'applied');
});
/**
 * Review S1 (owner ruling 1): a button never copies a line quantity without
 * its unit. The purchase order line counts in the item's own unit, so the
 * drop-ship button carries the unit check its press runs (`lines.unit`,
 * derived from both modules, never chosen by hand); a target line that holds
 * a unit takes the unit with the quantity.
 */
(0, node_test_1.default)('a raised line keeps its unit: the drop-ship press checks each line against its item; a quantity never travels without its item or unit', () => {
    const targets = catalog(withField);
    const outcome = applied(withField, (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, (0, builtin_links_fixture_js_1.dropShipChoice)()));
    compiles(outcome);
    const generation = outcome.authored.documentGenerations.find((g) => g.operationId === builtin_links_fixture_js_1.DROP.operation);
    const target = generation.target;
    strict_1.default.deepEqual(target.lines.unit, {
        fromFieldId: builtin_links_fixture_js_1.LINKS.app('sales_order_line_unit_id'),
        itemFieldId: builtin_links_fixture_js_1.LINKS.app('sales_order_line_item_id'),
        baseUnitFieldId: builtin_links_fixture_js_1.LINKS.app('item_base_unit'),
    });
    const def = (0, index_js_1.normalizeApplicationPackage)(outcome.authored);
    const problem = (decl) => (0, index_js_1.documentGenerationProblem)(def, decl);
    const bare = Object.fromEntries(Object.entries(target.lines).filter(([key]) => key !== 'unit'));
    strict_1.default.equal(problem({ ...generation, target: { ...target, lines: bare } }), "Order from supplier must check each line's unit as Purchase order declares.", 'a hand-made declaration that copies the bare number is refused');
    strict_1.default.match(problem({
        ...generation,
        target: {
            ...target,
            lines: {
                ...target.lines,
                map: target.lines.map.filter((p) => p.from !== builtin_links_fixture_js_1.LINKS.app('sales_order_line_item_id')),
            },
        },
    }) ?? '', 
    // The purchase line requires its item, so the required-field rule names
    // it first; either way the quantity never travels without its item.
    /Item id/u, 'a quantity copied without its item is refused');
    // A target line that holds a unit takes it with the quantity (a sales
    // order raising a sales order: 2 CS stays 2 CS).
    const line = (local) => builtin_links_fixture_js_1.LINKS.app(`sales_order_line_${local}`);
    const repeat = (map) => ({
        schemaVersion: 'v6',
        operationId: builtin_links_fixture_js_1.DROP.operation,
        label: 'Repeat order',
        sourceEntityId: builtin_links_fixture_js_1.LINKS.salesOrder,
        gateStateIds: ['northstar.app:state.sales_order_released'],
        target: {
            kind: 'create',
            entityId: builtin_links_fixture_js_1.LINKS.salesOrder,
            stampFieldIds: [builtin_links_fixture_js_1.LINKS.app('sales_order_order_date')],
            header: [
                {
                    from: builtin_links_fixture_js_1.LINKS.app('sales_order_customer_party_id'),
                    to: builtin_links_fixture_js_1.LINKS.app('sales_order_customer_party_id'),
                },
                {
                    from: builtin_links_fixture_js_1.LINKS.app('sales_order_currency'),
                    to: builtin_links_fixture_js_1.LINKS.app('sales_order_currency'),
                },
            ],
            lines: {
                fromRelationId: builtin_links_fixture_js_1.DROP.salesLines,
                toRelationId: builtin_links_fixture_js_1.DROP.salesLines,
                map,
            },
            repeat: 'once',
        },
    });
    const copy = (...locals) => locals.map((l) => ({ from: line(l), to: line(l) }));
    strict_1.default.match(problem(repeat(copy('item_id', 'ordered_quantity', 'unit_price'))) ?? '', 
    // The sales line requires its unit, so the required-field rule names it.
    /\bUnit\b/u, 'a quantity copied into a line that holds a unit takes its unit');
    strict_1.default.equal(problem(repeat(copy('item_id', 'unit_id', 'ordered_quantity', 'unit_price'))), null, 'with its unit the quantity is copied as it is: no press-time conversion');
});
/** Owner ruling 4: the supplier is picked by name, never a pasted ID. */
(0, node_test_1.default)('the drop-ship supplier is chosen with the ordinary record picker; the form and the drafter draft the same field', async () => {
    const editorField = (authored) => authored.surfaces
        .flatMap((s) => s.documentEditor?.headerFields ?? [])
        .find((f) => f.fieldId === builtin_links_fixture_js_1.DROP.supplierField);
    strict_1.default.deepEqual(editorField(withField)?.reference, {
        queryId: 'northstar.app:query.party_list',
        getQueryId: 'northstar.app:query.party_get',
        labelFieldIds: ['northstar.app:field.party_name'],
    });
    compiles(applied(types, (0, builtin_links_fixture_js_1.dropShipField)()));
    const targets = catalog(types);
    const drafted = [];
    const response = await screen(targets, drafted)({
        kind: 'addField',
        entity: builtin_links_fixture_js_1.LINKS.salesOrder,
        field_1_label: 'Drop ship supplier',
        field_1_type: 'text',
        field_1_pickFrom: 'northstar.app:entity.party',
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addField', (0, builtin_links_fixture_js_1.dropShipField)()), 'Add a drop ship supplier to sales orders, chosen from my parties', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.equal(bytes((0, index_js_2.parseCustomizationPatch)(drafted[0])), bytes((0, index_js_2.parseCustomizationPatch)(proposal.patch)));
    strict_1.default.equal(bytes((0, index_js_2.parseCustomizationPatch)(drafted[0])), bytes((0, index_js_2.parseCustomizationPatch)((0, builtin_links_fixture_js_1.dropShipField)())));
    for (const [member, why] of [
        [
            {
                ...(0, builtin_links_fixture_js_1.dropShipField)(),
                field: { label: 'Supplier count', type: 'number' },
            },
            'a number',
        ],
        [
            { ...(0, builtin_links_fixture_js_1.dropShipField)(), entity: builtin_links_fixture_js_1.LINKS.agreement },
            'a record with no document editor',
        ],
    ]) {
        const refused = apply(types, member);
        strict_1.default.equal(refused.status, 'refused', why);
        strict_1.default.match(refused.message, /A record picker fills a text field on the header of a record entered in a document editor/u, why);
    }
});
