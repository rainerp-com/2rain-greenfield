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
 * MANY-MAKERS-1 (a) through Customize, without PostgreSQL: a second button
 * between the same two record types has a name, a right and lines of its own;
 * the first keeps its IDs to the byte; one that reads the same lines, or none,
 * is refused in words. What the presses do is `test/postgres/many-makers*`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const b = docgen_fixture_js_1.DOCGEN_BILL;
/** Recorded as the service records it: against the definition it changes. */
function apply(member, on) {
    return customization.applyCustomizationPatches(on, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member), on),
    ]);
}
function applied(on, ...members) {
    let authored = on;
    for (const member of members) {
        const outcome = apply(member, authored);
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        authored = outcome.authored;
    }
    return authored;
}
const refusal = (member, on) => {
    const outcome = apply(member, on);
    return outcome.status === 'refused'
        ? `${outcome.code}: ${outcome.message}`
        : outcome.status;
};
const types = applied(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), {
    kind: 'changeSet',
    patches: [...(0, docgen_fixture_js_1.docgenBillTypes)().patches, ...(0, docgen_fixture_js_1.docgenBillPosting)()],
}, (0, many_makers_fixture_js_1.costsTable)());
const buttons = (authored) => authored.documentGenerations.map(({ operationId }) => operationId);
(0, node_test_1.default)('a record bills two of its tables onto one type of invoice, each button with its own right', () => {
    const first = applied(types, (0, docgen_fixture_js_1.billWorkOrder)());
    const both = applied(first, (0, many_makers_fixture_js_1.billCosts)());
    strict_1.default.deepEqual(buttons(both).sort(), [many_makers_fixture_js_1.COSTS.operation, b.operation].sort());
    const rows = (key, id) => both[key].filter((row) => String(row[id]).includes('work_order_invoice'));
    strict_1.default.deepEqual(rows('permissions', 'permissionId')
        .map((p) => p.permissionId)
        .sort(), [
        b.permission,
        many_makers_fixture_js_1.COSTS.operation.replace(':operation.', ':permission.'),
    ].sort());
    // The first button keeps its bytes.
    const own = (authored, key, id, value) => (0, index_js_1.canonicalize)(authored[key].find((row) => row[id] === value));
    for (const [key, id, value] of [
        ['documentGenerations', 'operationId', b.operation],
        ['operations', 'operationId', b.operation],
        ['permissions', 'permissionId', b.permission],
    ])
        strict_1.default.equal(own(both, key, id, value), own(first, key, id, value));
    const outcome = apply((0, many_makers_fixture_js_1.billCosts)(), first);
    strict_1.default.ok(outcome.status === 'applied');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(both, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});
(0, node_test_1.default)('both buttons in one change, in either order', () => {
    for (const [one, two] of [
        [(0, docgen_fixture_js_1.billWorkOrder)(), (0, many_makers_fixture_js_1.billCosts)()],
        [(0, many_makers_fixture_js_1.billCosts)(), (0, docgen_fixture_js_1.billWorkOrder)()],
    ]) {
        const authored = applied(types, {
            kind: 'changeSet',
            patches: [one, two],
        });
        strict_1.default.equal(new Set(buttons(authored)).size, 2);
        (0, index_js_1.normalizeApplicationPackage)(authored);
    }
});
(0, node_test_1.default)('the same lines, or the name of the first button, are refused in words', () => {
    const first = applied(types, (0, docgen_fixture_js_1.billWorkOrder)());
    strict_1.default.match(refusal((0, docgen_fixture_js_1.billWorkOrder)({ label: 'Bill it again' }), first), /^CUSTOMIZE_DUPLICATE_LABEL: .* already exists\. Work order already has a button that creates a Invoice\.$/u);
    strict_1.default.equal(refusal((0, many_makers_fixture_js_1.billCosts)({ label: ' bill WORK order ' }), first), 'CUSTOMIZE_DUPLICATE_LABEL: Work order already has a button called Bill work order that creates a Invoice. Give this one a name of its own, so people can tell them apart.');
    const both = applied(first, (0, many_makers_fixture_js_1.billCosts)());
    strict_1.default.match(refusal((0, many_makers_fixture_js_1.billCosts)({ label: 'Bill costs again' }), both), /already has a button that creates a Invoice\.$/u);
});
(0, node_test_1.default)('a recorded change replays to the same IDs; the first ID alone is as before', () => {
    const alone = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, many_makers_fixture_js_1.billCosts)()), types);
    strict_1.default.equal(alone.ids.operationId, b.operation);
    const first = applied(types, (0, docgen_fixture_js_1.billWorkOrder)());
    const recorded = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, many_makers_fixture_js_1.billCosts)()), first);
    strict_1.default.equal((0, index_js_1.canonicalize)(customization.preparePatchForRecording(recorded, types)), (0, index_js_1.canonicalize)(recorded));
});
(0, node_test_1.default)('a long name keeps its difference in the ID', () => {
    const long = 'a'.repeat(40);
    const at = (table) => customization.deriveGenerationIds(customization.DeclareDocumentGenerationSchema.parse((0, many_makers_fixture_js_1.billCosts)({ source: `northstar.app:entity.custom_${long}` }, { relation: `northstar.app:relation.custom_${table}_parent` })), () => true);
    const [one, two] = [at(`${long}_one`), at(`${long}_two`)];
    strict_1.default.notEqual(one.operationId, two.operationId);
    strict_1.default.ok(one.stem.length <= 64 && two.stem.length <= 64);
});
const linked = applied(types, { kind: 'changeSet', patches: (0, many_makers_fixture_js_1.linkedTypes)() });
const offers = (on) => customization.customizationTargets(on).documentGenerations ?? [];
(0, node_test_1.default)('(b) one for each linked record: every accepted one compiles, at its own reader', () => {
    const outcome = apply((0, many_makers_fixture_js_1.makeJobs)(), linked);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const [press] = outcome.authored.operations.filter((o) => o.operationId === many_makers_fixture_js_1.LINKED.operation);
    strict_1.default.equal(press.confirmation, 'humanRequired');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const reader = (of) => of.bundle.releaseManifest.projections.find((p) => p.familyId.endsWith('surface-manifest')).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(reader(compiled), document_generation_js_1.DOCGEN_PER_LINKED_SURFACE_READER);
    // Two plain buttons ask for no reader of their own.
    const two = apply((0, many_makers_fixture_js_1.billCosts)(), applied(types, (0, docgen_fixture_js_1.billWorkOrder)()));
    strict_1.default.ok(two.status === 'applied');
    const plain = (0, open_item_fixture_js_1.compileOpenItems)(two.authored, two.permissionBindings);
    strict_1.default.ok(plain.status === 'compiled');
    strict_1.default.ok(reader(plain) < document_generation_js_1.DOCGEN_PER_LINKED_SURFACE_READER);
});
(0, node_test_1.default)('(b) what cannot be kept safe is refused in words', () => {
    const invalid = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: ';
    for (const [member, said] of [
        [
            (0, many_makers_fixture_js_1.makeJobs)({ backLink: many_makers_fixture_js_1.LINKED.jobProject }),
            'Choose a link on Job to Phase, so the new record points back.',
        ],
        [
            (0, many_makers_fixture_js_1.makeJobs)({ repeat: 'eachPress' }),
            'Make jobs makes one record for each linked record once; it never makes a second one for the same record.',
        ],
        [
            (0, many_makers_fixture_js_1.makeJobs)({
                perLinked: {
                    link: many_makers_fixture_js_1.LINKED.phaseProject,
                    states: ['northstar.app:state.custom_phase_gone'],
                },
            }),
            'Choose the stages of Phase in which it gets a Job.',
        ],
        [
            (0, many_makers_fixture_js_1.makeJobs)({
                perLinked: { link: many_makers_fixture_js_1.LINKED.jobProject, states: [many_makers_fixture_js_1.LINKED.approved] },
            }),
            'Make jobs makes a Job for each record that names a Project; choose three different record types.',
        ],
    ])
        strict_1.default.equal(refusal(member, linked), invalid + said);
});
(0, node_test_1.default)('(b) the form and the assistant draft the same change, and read the same words', () => {
    const targets = offers(linked);
    const offer = customization.generationTargetFor(targets, many_makers_fixture_js_1.LINKED.project, many_makers_fixture_js_1.LINKED.job, many_makers_fixture_js_1.LINKED.phaseProject);
    strict_1.default.deepEqual(offer.forEach.states.map(({ label }) => label), ['Planned', 'Approved', 'Dropped']);
    const choice = {
        kind: 'declareDocumentGeneration',
        label: 'Make jobs',
        raiseFrom: many_makers_fixture_js_1.LINKED.project,
        creates: many_makers_fixture_js_1.LINKED.job,
        backLink: many_makers_fixture_js_1.LINKED.jobPhase,
        copy: (0, many_makers_fixture_js_1.makeJobs)().target.header,
        forEachLinked: { link: many_makers_fixture_js_1.LINKED.phaseProject, states: [many_makers_fixture_js_1.LINKED.approved] },
    };
    const drafted = customization.draftDocumentGenerationFromInput({ documentGenerations: targets }, choice);
    strict_1.default.deepEqual(drafted, customization.DeclareDocumentGenerationSchema.parse((0, many_makers_fixture_js_1.makeJobs)()));
    strict_1.default.match(customization.documentGenerationSentence(offer, drafted), /creates a Job for each Phase that names it through Project, is Approved and has none yet, linked back to that Phase/u);
    for (const [change, said] of [
        [
            { forEachLinked: { link: many_makers_fixture_js_1.LINKED.phaseProject, states: [] } },
            /Choose the stages of Phase in which it gets a Job: Planned, Approved, Dropped\./u,
        ],
        [{ repeat: 'eachPress' }, /makes one only where there is none yet/u],
    ])
        strict_1.default.throws(() => customization.draftDocumentGeneration(targets, {
            ...choice,
            ...change,
        }), said);
    const live = applied(linked, drafted);
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(linked),
        to: (0, index_js_1.normalizeApplicationPackage)(live),
        storage: [],
    }).text;
    strict_1.default.match(text, /“Make jobs” on “Project”: creates one “Job” for each “Phase” that names it through “Project”, is “Approved” and has none yet, linked back to that “Phase”, copying .*more than 50 is refused\..*A “Phase” the person may not see is counted, never named, and gets none\./u);
    // There already: the same one is not offered again.
    strict_1.default.equal(customization.generationTargetFor(offers(live), many_makers_fixture_js_1.LINKED.project, many_makers_fixture_js_1.LINKED.job, many_makers_fixture_js_1.LINKED.phaseProject), undefined);
});
(0, node_test_1.default)('(a) the forms offer a second button with the lines that are free', () => {
    const requests = (0, many_makers_fixture_js_1.designed)((0, many_makers_fixture_js_1.manyMakersDesign)().slice(0, 3));
    const between = (on) => customization.generationTargetFor(offers(on), b.order, many_makers_fixture_js_1.REQUEST.entity);
    strict_1.default.equal(between(requests).beside, undefined);
    const first = applied(requests, (0, many_makers_fixture_js_1.raiseRequest)('Request help', 'hours', 'work'));
    const second = between(first);
    strict_1.default.equal(second.beside, 'Request help');
    const free = second.lineTables.map(({ fromLabel }) => fromLabel);
    strict_1.default.ok(free.includes('Costs') && !free.includes('Hours'));
    const choice = {
        kind: 'declareDocumentGeneration',
        label: 'Request goods',
        raiseFrom: b.order,
        creates: many_makers_fixture_js_1.REQUEST.entity,
        backLink: many_makers_fixture_js_1.REQUEST.backLink,
        copy: [
            {
                from: 'northstar.app:field.custom_work_order_name',
                to: 'northstar.app:field.custom_supply_request_name',
            },
        ],
    };
    strict_1.default.throws(() => customization.draftDocumentGeneration([second], choice), /“Request help” makes a Supply request from a Work order already\. Choose lines of its own/u);
    const goods = (0, many_makers_fixture_js_1.raiseRequest)('Request goods', 'costs', 'what');
    const { from, to, map } = goods.target.lines;
    strict_1.default.deepEqual(customization.draftDocumentGeneration([second], {
        ...choice,
        copyLines: { from, to, copy: map },
    }), customization.DeclareDocumentGenerationSchema.parse(goods));
});
(0, node_test_1.default)('(a) a button that copies no lines stands alone, in either order', () => {
    const requests = (0, many_makers_fixture_js_1.designed)((0, many_makers_fixture_js_1.manyMakersDesign)().slice(0, 3));
    const plain = (label) => {
        const member = (0, many_makers_fixture_js_1.raiseRequest)(label, 'hours', 'work');
        const { lines: _lines, ...target } = member.target;
        void _lines;
        return { ...member, target };
    };
    const said = /already has a button that creates a Supply request\.$/u;
    strict_1.default.match(refusal((0, many_makers_fixture_js_1.raiseRequest)('Request help', 'hours', 'work'), applied(requests, plain('Request'))), said);
    strict_1.default.match(refusal(plain('Request'), applied(requests, (0, many_makers_fixture_js_1.raiseRequest)('Request help', 'hours', 'work'))), said);
});
(0, node_test_1.default)('(a) a line table is not given a second type of invoice, also in one change; what is live stays', () => {
    const [record, more] = [(0, many_makers_fixture_js_1.designed)((0, many_makers_fixture_js_1.manyMakersDesign)().slice(0, 3)), 'Bill it'];
    const saved = (on, member) => {
        const outcome = customization.applyCustomizationPatches(on, [
            customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member), on),
        ], undefined, true);
        return outcome.status === 'refused' ? outcome.message : outcome.status;
    };
    const one = (0, many_makers_fixture_js_1.bill)('Bill hours', 'hours', 'work');
    const two = (0, many_makers_fixture_js_1.bill)(more, 'hours', 'work', 'final_invoice');
    const said = 'Hours are billed by Bill hours already, onto another type of invoice, and a line is billed once. Choose lines of another table.';
    const first = applied(record, one);
    strict_1.default.equal(saved(first, two), said);
    strict_1.default.match(saved(record, { kind: 'changeSet', patches: [one, two] }), /and a line is billed once/u);
    // A change recorded before the rule is applied as it was accepted.
    strict_1.default.equal(buttons(applied(first, two)).length, 2);
});
