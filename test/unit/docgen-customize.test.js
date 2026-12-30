"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X5-DOCGEN slice 1 (Raise) through Customize, without PostgreSQL
 * (`docs/design-notes/X5-DOCGEN.md` §2, §6, §7; acceptance D3, D11, D12):
 * what the member writes (a dedicated grant copied from the target's create
 * grant, an action reading back the source, a record Task), each refusal in
 * its plain sentence, the preview, apply-accepted implies compiled, and the
 * recorded IDs replaying verbatim. Inspections and repair orders are a test
 * case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const f = docgen_fixture_js_1.DOCGEN.field;
const typesApplied = customization.applyCustomizationPatches(base, [
    customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, docgen_fixture_js_1.docgenTypes)())),
]);
strict_1.default.ok(typesApplied.status === 'applied', JSON.stringify(typesApplied));
const types = typesApplied.authored;
function apply(member, on = types) {
    return customization.applyCustomizationPatches(on, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member)),
    ]);
}
function refusal(member, on = types) {
    const outcome = apply(member, on);
    return outcome.status === 'refused'
        ? `${outcome.code}: ${outcome.message}`
        : outcome.status;
}
const raise = (target) => (0, docgen_fixture_js_1.raiseRepairOrder)({
    target: {
        ...(0, docgen_fixture_js_1.raiseRepairOrder)().target,
        ...target,
    },
});
const rows = (authored, key) => authored[key];
(0, node_test_1.default)('D3: Raise writes a dedicated grant copied from the target create grant, and an action reading back the source', () => {
    const outcome = apply((0, docgen_fixture_js_1.raiseRepairOrder)());
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const authored = outcome.authored;
    const grant = rows(authored, 'permissions').find((p) => p.permissionId === docgen_fixture_js_1.DOCGEN.permission);
    const create = rows(authored, 'permissions').find((p) => p.permissionId === 'northstar.app:permission.custom_repair_order_create');
    strict_1.default.ok(grant && create, 'the dedicated generation grant exists');
    strict_1.default.deepEqual({ ...grant, permissionId: create.permissionId }, create, "the generation grant is a copy of the repair order's create grant");
    const action = rows(authored, 'operations').find((o) => o.operationId === docgen_fixture_js_1.DOCGEN.operation);
    strict_1.default.equal(action.permission.targetId, docgen_fixture_js_1.DOCGEN.permission, 'the action checks its own grant, never _create itself');
    strict_1.default.equal(action.readBack.targetId, 'northstar.app:query.custom_inspection_get', "the gateway checks the inspection's read grant through the read-back");
    strict_1.default.deepEqual(action.effect, {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: {
            kind: 'capabilityReference',
            schemaVersion: 'v6',
            targetId: document_generation_js_1.DOCGEN_CAPABILITY,
        },
    });
    strict_1.default.equal(action.confirmation, rows(authored, 'operations').find((o) => o.operationId === 'northstar.app:operation.custom_repair_order_create').confirmation, "Raise is confirmed as the repair order's own create is (Q4)");
    const detail = rows(authored, 'surfaces').find((s) => s.surfaceId === 'northstar.app:surface.custom_inspection_detail');
    const task = detail.composition.actions.find((a) => a.actionId === docgen_fixture_js_1.DOCGEN.action);
    strict_1.default.equal(task?.label, 'Raise repair order', 'the inspection page offers the button');
    strict_1.default.deepEqual(authored.documentGenerations.map((g) => g.operationId), [docgen_fixture_js_1.DOCGEN.operation]);
});
(0, node_test_1.default)('D11: every accepted generation compiles', () => {
    for (const member of [
        (0, docgen_fixture_js_1.raiseRepairOrder)(),
        raise({ lines: undefined }),
        raise({ repeat: 'eachPress' }),
    ]) {
        const outcome = apply(member);
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    }
});
(0, node_test_1.default)('D11: each refusal in its plain sentence', () => {
    const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
    const cases = [
        [
            // Re-recorded (BUILTIN-LINKS-2): the sales order is now a built-in
            // source by shape; a first-party type Customize does not extend (the
            // payment) is still refused with the same sentence.
            'a first-party source',
            (0, docgen_fixture_js_1.raiseRepairOrder)({ source: 'northstar.app:entity.customer_payment' }),
            `${code}: Choose a company-owned record type you built as the record to raise from.`,
        ],
        [
            'a built-in sales order source raising an owner record with no link back to it',
            (0, docgen_fixture_js_1.raiseRepairOrder)({ source: 'northstar.app:entity.sales_order' }),
            `${code}: Choose a link on Repair order to Sales order, so the new record points back.`,
        ],
        [
            'a source that raises itself',
            raise({ entity: docgen_fixture_js_1.DOCGEN.inspection }),
            `${code}: Raise repair order makes another Inspection from this one; limit the button to states a new Inspection does not start in, so a record just raised cannot raise again by itself.`,
        ],
        [
            'a back link that is not a link to the source',
            raise({ backLink: docgen_fixture_js_1.DOCGEN.repairLinesParent }),
            `${code}: Choose a link on Repair order to Inspection, so the new record points back.`,
        ],
        [
            'a text copied into a decimal',
            raise({
                lines: {
                    from: docgen_fixture_js_1.DOCGEN.findingsParent,
                    to: docgen_fixture_js_1.DOCGEN.repairLinesParent,
                    map: [
                        {
                            from: f('inspection_lines_part'),
                            to: f('repair_order_lines_hours'),
                        },
                    ],
                },
            }),
            `${code}: Part cannot be copied into Hours: they hold different kinds of value.`,
        ],
        [
            'a calculated target field',
            raise({
                lines: {
                    from: docgen_fixture_js_1.DOCGEN.findingsParent,
                    to: docgen_fixture_js_1.DOCGEN.repairLinesParent,
                    map: [
                        {
                            from: f('inspection_lines_hours'),
                            to: f('repair_order_lines_amount'),
                        },
                    ],
                },
            }),
            `${code}: Amount is calculated or assigned on Lines; it cannot be copied.`,
        ],
        [
            'a required target field left unmapped',
            raise({ header: [] }),
            `${code}: Copy a value into Name: it is required on Repair order.`,
        ],
        [
            'the back link mapped as well',
            raise({
                header: [
                    { from: f('inspection_name'), to: f('repair_order_name') },
                    { from: f('inspection_name'), to: docgen_fixture_js_1.DOCGEN.backLink },
                ],
            }),
            `${code}: Repair order: that field is filled by the button itself.`,
        ],
        [
            'lines from a table that is not the source’s',
            raise({
                lines: {
                    from: docgen_fixture_js_1.DOCGEN.repairLinesParent,
                    to: docgen_fixture_js_1.DOCGEN.repairLinesParent,
                    map: [
                        {
                            from: f('repair_order_lines_part'),
                            to: f('repair_order_lines_part'),
                        },
                    ],
                },
            }),
            `${code}: Choose a line table of Inspection to copy.`,
        ],
        [
            'a gate state the source does not have',
            (0, docgen_fixture_js_1.raiseRepairOrder)({
                gate: { states: ['northstar.app:state.custom_inspection_done'] },
            }),
            `${code}: Choose states of Inspection for when the button can be used.`,
        ],
        [
            'a bill target onto a record type that is not an invoice',
            (0, docgen_fixture_js_1.raiseRepairOrder)({
                target: {
                    kind: 'bill',
                    document: docgen_fixture_js_1.DOCGEN.repair,
                    counterparty: docgen_fixture_js_1.DOCGEN.backLink,
                    currency: { code: 'CAD' },
                    lines: {
                        kind: 'relation',
                        relation: docgen_fixture_js_1.DOCGEN.repairLinesParent,
                        amount: f('repair_order_lines_amount'),
                    },
                    earned: { kind: 'pressDay' },
                },
            }),
            `${code}: Choose an invoice type: a receivable with lines.`,
        ],
    ];
    for (const [name, member, expected] of cases)
        strict_1.default.equal(refusal(member), expected, name);
    // A second Raise from the same source to the same target.
    const once = apply((0, docgen_fixture_js_1.raiseRepairOrder)());
    strict_1.default.ok(once.status === 'applied');
    strict_1.default.match(refusal((0, docgen_fixture_js_1.raiseRepairOrder)(), once.authored), /^CUSTOMIZE_DUPLICATE_LABEL: .*Inspection already has a button that creates a Repair order\.$/u);
});
(0, node_test_1.default)('fix round 1 (P3, P6): a quantity keeps its unit and an amount keeps its currency', () => {
    const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
    const jobTypes = apply((0, docgen_fixture_js_1.docgenJobTypes)());
    strict_1.default.ok(jobTypes.status === 'applied', JSON.stringify(jobTypes));
    const on = jobTypes.authored;
    const J = docgen_fixture_js_1.DOCGEN_JOB;
    const lines = (map) => ({
        lines: { from: J.surveyLinesParent, to: J.jobLinesParent, map },
    });
    // Accepted: Budget with its Currency, Qty in h into Qty in h, CAD into CAD,
    // and the line and header links.
    const accepted = apply((0, docgen_fixture_js_1.raiseJob)(), on);
    strict_1.default.ok(accepted.status === 'applied', JSON.stringify(accepted));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(accepted.authored, accepted.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', 'the accepted job raise compiles');
    const cases = [
        [
            'a quantity copied into a quantity of another unit',
            (0, docgen_fixture_js_1.raiseJob)(lines([{ from: f('survey_lines_qty'), to: f('job_lines_minutes') }])),
            `${code}: Qty cannot be copied into Minutes: they are counted in different units.`,
        ],
        [
            'an amount copied into an amount of another fixed currency',
            (0, docgen_fixture_js_1.raiseJob)(lines([{ from: f('survey_lines_fee'), to: f('job_lines_fee_usd') }])),
            `${code}: Fee cannot be copied into Fee USD: they are amounts in different currencies.`,
        ],
        [
            'an amount copied into a plain decimal',
            (0, docgen_fixture_js_1.raiseJob)(lines([{ from: f('survey_lines_fee'), to: f('job_lines_hours') }])),
            `${code}: Fee cannot be copied into Hours: Fee is an amount in a currency and Hours is not.`,
        ],
        [
            'a stored-currency amount copied without its currency',
            (0, docgen_fixture_js_1.raiseJob)({
                header: [
                    { from: f('survey_name'), to: f('job_name') },
                    { from: f('survey_budget'), to: f('job_budget') },
                ],
            }),
            `${code}: Copy Currency into Currency as well: Budget is an amount in that currency.`,
        ],
    ];
    for (const [name, member, expected] of cases)
        strict_1.default.equal(refusal(member, on), expected, name);
});
(0, node_test_1.default)('R16: an authored member never carries IDs', () => {
    strict_1.default.equal(customization.authoredGenerationIdsProblem(customization.recordGenerationIds(customization.DeclareDocumentGenerationSchema.parse((0, docgen_fixture_js_1.raiseRepairOrder)()))), 'Button IDs are assigned when the change is saved.');
    strict_1.default.equal(customization.authoredGenerationIdsProblem(customization.DeclareDocumentGenerationSchema.parse((0, docgen_fixture_js_1.raiseRepairOrder)())), null);
});
(0, node_test_1.default)('D12: the recorded IDs replay verbatim, never re-derived', () => {
    const recorded = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, docgen_fixture_js_1.raiseRepairOrder)({ label: 'Raise repair order' })));
    const moved = {
        ...recorded,
        ids: {
            stem: 'kept_stem',
            operationId: 'northstar.app:operation.custom_kept_stem_generate',
            permissionId: 'northstar.app:permission.custom_kept_stem_generate',
        },
    };
    const outcome = customization.applyCustomizationPatches(types, [
        customization.CustomizationPatchSchema.parse(moved),
    ]);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    strict_1.default.deepEqual(outcome.authored.documentGenerations.map((g) => g.operationId), ['northstar.app:operation.custom_kept_stem_generate'], 'replay writes the recorded operation ID, never a re-derived one');
});
(0, node_test_1.default)('preview: the Raise button in plain words', () => {
    const outcome = apply((0, docgen_fixture_js_1.raiseRepairOrder)());
    strict_1.default.ok(outcome.status === 'applied');
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(types),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.ok(text.includes('“Raise repair order” on “Inspection”: creates one “Repair order” linked back to it, copying “Name”, and up to 100 “Findings” lines into “Lines” (copying “Part”, “Hours” and “Rate”), each calculated and checked as if a person added it. Pressing it again names the “Repair order” it made; once that is archived, or cancelled for good, it makes another. Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.'), text);
});
(0, node_test_1.default)('the owner examples are the fixture, byte for byte in meaning', () => {
    const read = (name) => JSON.parse((0, node_fs_1.readFileSync)(`apps/api/scripts/examples/${name}.json`, 'utf8'));
    strict_1.default.deepEqual(read('inspection-repair'), (0, docgen_fixture_js_1.docgenTypes)());
    strict_1.default.deepEqual(read('raise-repair-order'), (0, docgen_fixture_js_1.raiseRepairOrder)());
});
(0, node_test_1.default)('CUSTOMIZE-LINK-LATER: the back link added to a published repair order type, then Raise, compiles', () => {
    const types = (0, docgen_fixture_js_1.docgenTypes)();
    const withoutLink = {
        ...types,
        patches: types.patches.filter((p) => p.kind !== 'addLink'),
    };
    const linked = customization.applyCustomizationPatches(base, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(withoutLink)),
        customization.CustomizationPatchSchema.parse({
            kind: 'addLink',
            entity: docgen_fixture_js_1.DOCGEN.repair,
            label: 'Inspection',
            target: docgen_fixture_js_1.DOCGEN.inspection,
        }),
    ], [], true);
    strict_1.default.ok(linked.status === 'applied', JSON.stringify(linked));
    const raised = apply((0, docgen_fixture_js_1.raiseRepairOrder)(), linked.authored);
    strict_1.default.ok(raised.status === 'applied', JSON.stringify(raised));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(raised.authored, raised.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
});
// X5-DOCGEN-3a (docs/design-notes/X5-DOCGEN-3-DESIGN.md §Stored shape, §Cap):
// one record per source line.
const ticketTypes = (() => {
    const outcome = apply((0, docgen_fixture_js_1.docgenTicketTypes)());
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
})();
const perLine = (target) => (0, docgen_fixture_js_1.raiseTicketPerFinding)({
    target: { ...(0, docgen_fixture_js_1.raiseTicketPerFinding)().target, ...target },
});
(0, node_test_1.default)('X5-DOCGEN-3a: a per-line Raise applies, compiles under the per-line reader rung, and records its line table', () => {
    const outcome = apply((0, docgen_fixture_js_1.raiseTicketPerFinding)(), ticketTypes);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const generation = outcome.authored.documentGenerations.find((g) => g.operationId === docgen_fixture_js_1.DOCGEN_TICKET.operation);
    strict_1.default.deepEqual(generation.target.perLine, {
        relationId: docgen_fixture_js_1.DOCGEN.findingsParent,
    });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status));
    strict_1.default.ok(document_generation_js_1.DOCGEN_PER_LINE_SURFACE_READER > document_generation_js_1.DOCGEN_BILL_SURFACE_READER);
    strict_1.default.ok(compiled.bundle.releaseManifest.projections.some((p) => p.familyId ===
        'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
            document_generation_js_1.DOCGEN_PER_LINE_SURFACE_READER), 'a runtime that cannot parse perLine refuses the release');
});
(0, node_test_1.default)('X5-DOCGEN-3a: each per-line refusal in its plain sentence', () => {
    const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
    const cases = [
        [
            'perLine beside lines',
            perLine({
                lines: (0, docgen_fixture_js_1.raiseRepairOrder)().target.lines,
            }),
            `${code}: Raise work tickets raises one record per line and copies line values into it; it cannot also copy lines into a line table.`,
        ],
        [
            'perLine on every press',
            perLine({ repeat: 'eachPress' }),
            `${code}: Raise work tickets raises one record per line once; a line is never raised twice.`,
        ],
        [
            'perLine naming a line table of another record type',
            perLine({ perLine: { relation: docgen_fixture_js_1.DOCGEN.repairLinesParent } }),
            `${code}: Choose a line table of Inspection to raise one record per line from.`,
        ],
        [
            'a header map reading a line field without perLine',
            perLine({ perLine: undefined }),
            `${code}: Choose a field or link of Inspection to copy from.`,
        ],
        [
            "a header map reading another table's line field",
            perLine({
                header: [
                    { from: f('repair_order_lines_part'), to: f('work_ticket_name') },
                ],
            }),
            `${code}: Choose a field or link of Inspection to copy from.`,
        ],
    ];
    for (const [name, member, expected] of cases)
        strict_1.default.equal(refusal(member, ticketTypes), expected, name);
});
(0, node_test_1.default)('X5-DOCGEN-3a: a per-line Raise replays verbatim (recorded IDs and perLine)', () => {
    const recorded = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, docgen_fixture_js_1.raiseTicketPerFinding)()));
    const first = customization.applyCustomizationPatches(ticketTypes, [
        customization.CustomizationPatchSchema.parse(recorded),
    ]);
    const replayed = customization.applyCustomizationPatches(ticketTypes, [
        customization.CustomizationPatchSchema.parse(JSON.parse(JSON.stringify(recorded))),
    ]);
    strict_1.default.ok(first.status === 'applied' && replayed.status === 'applied');
    strict_1.default.deepEqual(replayed.authored.documentGenerations, first.authored.documentGenerations);
    strict_1.default.deepEqual(recorded.target.perLine, {
        relation: docgen_fixture_js_1.DOCGEN.findingsParent,
    });
});
(0, node_test_1.default)('X5-DOCGEN-3a preview: one record per line, the cap, and pressing again', () => {
    const outcome = apply((0, docgen_fixture_js_1.raiseTicketPerFinding)(), ticketTypes);
    strict_1.default.ok(outcome.status === 'applied');
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(ticketTypes),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.ok(text.includes('“Raise work tickets” on “Inspection”: creates one “Work ticket” for each line of “Findings”, linked back to it, copying “Part”, “Hours” and “Name”. A press raises up to 25 lines in line order, all or none; pressing again raises only lines not raised yet and says how many are left. A line is raised once while its “Work ticket” is live and not cancelled for good.'), text);
});
// X5-DOCGEN-3b (docs/design-notes/X5-DOCGEN-3-DESIGN.md §3b): the built-in
// purchase order, admitted by its module's `generationTarget`.
const poTypes = (() => {
    const outcome = apply((0, docgen_fixture_js_1.docgenPoTypes)());
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
})();
(0, node_test_1.default)('X5-DOCGEN-3b: a Raise into the built-in purchase order applies without a back link, is confirmed by a person, stamps the order date, and compiles under the built-in rung', () => {
    const outcome = apply((0, docgen_fixture_js_1.raisePurchaseOrder)(), poTypes);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const generation = outcome.authored.documentGenerations.find((g) => g.operationId === docgen_fixture_js_1.DOCGEN_PO.operation);
    const target = generation.target;
    strict_1.default.equal(target.backLinkRelationId, undefined);
    strict_1.default.deepEqual(target.stampFieldIds, [
        docgen_fixture_js_1.DOCGEN_PO.field('purchase_order_order_date'),
    ]);
    const action = rows(outcome.authored, 'operations').find((o) => o.operationId === docgen_fixture_js_1.DOCGEN_PO.operation);
    strict_1.default.equal(action.confirmation, 'humanRequired');
    const grant = rows(outcome.authored, 'permissions').find((p) => p.permissionId === docgen_fixture_js_1.DOCGEN_PO.permission);
    strict_1.default.equal(grant.resource.targetId, docgen_fixture_js_1.DOCGEN_PO.order, "the button's grant is a copy of the purchase order's create grant");
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status));
    strict_1.default.ok(compiled.bundle.releaseManifest.projections.some((p) => p.familyId ===
        'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
            document_generation_js_1.DOCGEN_BUILT_IN_SURFACE_READER));
});
(0, node_test_1.default)('X5-DOCGEN-3b: each built-in target refusal in its plain sentence', () => {
    const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
    const p = docgen_fixture_js_1.DOCGEN_PO.field;
    const f2 = docgen_fixture_js_1.DOCGEN.field;
    const withCost = (0, docgen_fixture_js_1.raisePurchaseOrder)({
        lines: {
            ...(0, docgen_fixture_js_1.raisePurchaseOrder)().target.lines,
            map: [
                ...(0, docgen_fixture_js_1.raisePurchaseOrder)().target.lines
                    .map,
                {
                    from: f2('material_request_lines_cost'),
                    to: p('purchase_order_line_unit_price'),
                },
            ],
        },
    });
    // A tenant type whose create carries the admission (a patch cannot write
    // it; the binder refuses it wherever it comes from).
    const forged = structuredClone(ticketTypes);
    const ticketCreate = rows(forged, 'operations').find((o) => o.operationId === 'northstar.app:operation.custom_work_ticket_create');
    ticketCreate.generationTarget = {
        fields: [f2('work_ticket_name')],
    };
    const cases = [
        [
            'a cost field outside the allow-list',
            withCost,
            `${code}: Unit price cannot be filled by a button on Purchase order.`,
            poTypes,
        ],
        [
            'a header field outside the allow-list',
            (0, docgen_fixture_js_1.raisePurchaseOrder)({
                header: [
                    ...(0, docgen_fixture_js_1.raisePurchaseOrder)().target.header,
                    {
                        from: f2('material_request_name'),
                        to: p('purchase_order_payment_terms'),
                    },
                ],
            }),
            `${code}: Payment terms cannot be filled by a button on Purchase order.`,
            poTypes,
        ],
        [
            'the stamped order date mapped',
            (0, docgen_fixture_js_1.raisePurchaseOrder)({
                header: [
                    ...(0, docgen_fixture_js_1.raisePurchaseOrder)().target.header,
                    {
                        from: f2('material_request_name'),
                        to: p('purchase_order_order_date'),
                    },
                ],
            }),
            `${code}: Purchase order: that field is filled by the button itself.`,
            poTypes,
        ],
        [
            'a built-in target on every press',
            (0, docgen_fixture_js_1.raisePurchaseOrder)({ repeat: 'eachPress' }),
            `${code}: Raise purchase order raises a Purchase order once per record; it cannot raise one on every press.`,
            poTypes,
        ],
        [
            'a built-in type its module does not admit',
            (0, docgen_fixture_js_1.raisePurchaseOrder)({
                // DOCUMENT-FROM-SOURCE-1 admits the sales order; a shipment is not.
                entity: 'northstar.app:entity.shipment',
                header: [],
                lines: undefined,
            }),
            `${code}: Choose a company-owned record type you built as the record to create.`,
            poTypes,
        ],
        [
            'a tenant type carrying the admission',
            perLine({}),
            `${code}: Only a built-in record type's own module can offer it to a button.`,
            forged,
        ],
    ];
    for (const [name, member, expected, on] of cases)
        strict_1.default.equal(refusal(member, on), expected, name);
});
(0, node_test_1.default)('X5-DOCGEN-3b: the compiler refuses an admission on a tenant create no button targets, and on a built-in type that is not company-owned', () => {
    const rule = "Only a built-in, company-owned record type's own create can be offered to a button.";
    const ruleOf = (authored, bindings) => {
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        return compiled.status === 'compiled'
            ? 'compiled'
            : (compiled.diagnostics ?? []).map((d) => d.rule).join(' | ');
    };
    // (a) generationTarget forged onto a tenant create that no button targets,
    // so the binder never runs.
    const tickets = apply((0, docgen_fixture_js_1.docgenTicketTypes)());
    strict_1.default.ok(tickets.status === 'applied', JSON.stringify(tickets));
    const tenant = structuredClone(tickets.authored);
    rows(tenant, 'operations').find((o) => o.operationId === 'northstar.app:operation.custom_work_ticket_create').generationTarget = { fields: [f('work_ticket_name')] };
    // (b) generationTarget on a built-in type that is shared, not company-owned.
    const shared = structuredClone(base);
    rows(shared, 'operations').find((o) => o.operationId === 'northstar.app:operation.item_create').generationTarget = { fields: ['northstar.app:field.item_description'] };
    strict_1.default.deepEqual({
        tenant: ruleOf(tenant, tickets.permissionBindings),
        shared: ruleOf(shared, []),
    }, { tenant: rule, shared: rule }, 'the compiler refuses an admission the binder never sees');
});
