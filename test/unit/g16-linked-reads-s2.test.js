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
 * G16-LINKED-READS-S2: a line's stored value reads a number of its own
 * header, one hop through the line table's parent link, and nothing else.
 * Compile and apply refuse with one sentence from one binder; the header's
 * edit names the lines it re-derives; a release that reads a header takes
 * rung 114. Each discriminating test names the check whose removal reds it
 * (test/evidence/G16-LINKED-READS-S2.expected-red.json).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const header_reads_js_1 = require("../../packages/canonical-model/src/header-reads.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const derived_value_js_1 = require("../../packages/customization/src/apply/derived-value.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const work_log_js_1 = require("../../packages/customization/src/work-log.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const progress_quantity_js_1 = require("../fixtures/progress-quantity.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const f = (fieldId) => ({ kind: 'field', fieldId });
const required = (expression) => (0, linked_reads_s2_fixture_js_1.derived)(linked_reads_s2_fixture_js_1.LINES, linked_reads_s2_fixture_js_1.REQUIRED, expression);
/** Apply one more member: its refusal text, or null when it is placed. */
function applyRefusal(member, authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)()) {
    const result = (0, linked_reads_s2_fixture_js_1.applyMembers)([member], authored);
    return result.status === 'refused' ? result.message : null;
}
/** The same declaration placed without the member's check: the compile's text. */
function compileRefusal(member, authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)()) {
    const candidate = structuredClone(authored);
    candidate.derivedDecimals = [
        ...(candidate.derivedDecimals ?? []),
        {
            schemaVersion: 'v6',
            fieldId: member.value.fieldId,
            entityId: linked_reads_s2_fixture_js_1.LINES,
            expression: member.value.expression,
            rounding: 'halfAwayFromZero',
        },
    ];
    const result = bind(candidate);
    return result.status === 'refused' ? result.message : null;
}
/** A second, non-parent link from the lines to the same header type. */
function withReferenceLink() {
    const result = customization.applyCustomizationPatches((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), [
        {
            kind: 'addLink',
            entity: linked_reads_s2_fixture_js_1.LINES,
            label: 'Template contract',
            target: linked_reads_s2_fixture_js_1.CONTRACT,
            required: false,
        },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    const relation = authored.relations.find((entry) => entry.sourceEntity.targetId === linked_reads_s2_fixture_js_1.LINES &&
        entry.relationId !== linked_reads_s2_fixture_js_1.PARENT);
    strict_1.default.ok(relation, 'the reference link was not added');
    return { authored, relationId: String(relation.relationId) };
}
(0, node_test_1.default)('G16-S2 binder: a line value reads its own header through the parent link; the header edit names its dependents and the line its header lock', () => {
    const result = bind((0, linked_reads_s2_fixture_js_1.linkedReadsAuthored)());
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    strict_1.default.deepEqual(result.binding.headerDependents?.get(linked_reads_s2_fixture_js_1.CONTRACT), [
        {
            lineEntityId: linked_reads_s2_fixture_js_1.LINES,
            relationId: linked_reads_s2_fixture_js_1.PARENT,
            fieldIds: [linked_reads_s2_fixture_js_1.PLANNED, linked_reads_s2_fixture_js_1.QUANTITY].sort(),
        },
    ]);
    // Amendment 1: the line takes the header lock and the line maximum.
    strict_1.default.deepEqual(result.binding.totalled.get(linked_reads_s2_fixture_js_1.LINES), [
        { relationId: linked_reads_s2_fixture_js_1.PARENT, maximumLines: 1_000 },
    ]);
    strict_1.default.equal(result.binding.headerDependents?.has(linked_reads_s2_fixture_js_1.LINES), false);
});
(0, node_test_1.default)('G16-S2 C4: a path through any link but the parent is refused at apply with the compile sentence', () => {
    // UNIVERSAL-CALCULATIONS-2 (a): a reference link of the line is now read
    // as a linked record (in its company, fixed once created), never as the
    // header: a path through it to a field the linked record does not have is
    // refused with the compile sentence, at apply too.
    const { authored, relationId } = withReferenceLink();
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY_PER, relationId)));
    const sentence = 'Quantity per is not a field of the record this link points to.';
    strict_1.default.equal(compileRefusal(member, authored), sentence);
    strict_1.default.equal(applyRefusal(member, authored), sentence, 'a header read through a non-parent link was accepted at save');
    // The same parent path is placed; so is the linked record's own number.
    strict_1.default.equal(applyRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)))), null);
    strict_1.default.equal(applyRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY, relationId))), authored), null);
});
(0, node_test_1.default)('G16-S2 fix round 2, item 1: one member applied alone (the upgrade replay) refuses a header read with the compile sentence', () => {
    // The upgrade replay applies members one by one through applyOne, with no
    // save re-check after them, so the member keeps its own check.
    const { authored, relationId } = withReferenceLink();
    const member = customization.CustomizationPatchSchema.parse(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY_PER, relationId))));
    strict_1.default.ok(member.kind === 'addDerivedValue');
    const outcome = customization.applyOne(structuredClone(authored), member, []);
    strict_1.default.equal(outcome && 'message' in outcome ? outcome.message : null, 'Quantity per is not a field of the record this link points to.', 'a header read applied alone was accepted without the compile sentence');
});
(0, node_test_1.default)('G16-S2 C5: a header field classified above the stored value is refused (I6)', () => {
    // Custom fields are internal; the stored copy is made public.
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    authored.fields.find((field) => field.fieldId === linked_reads_s2_fixture_js_1.REQUIRED).classification = 'public';
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    const sentence = 'Required would show Quantity, which is internal; classify Required as internal too.';
    strict_1.default.equal(compileRefusal(member, authored), sentence);
    strict_1.default.equal(applyRefusal(member, authored), sentence, 'a public value copying an internal header field was accepted');
});
(0, node_test_1.default)('G16-S2 amendment 4: a header total, money or restricted field is never read through the hop', () => {
    // A total of the header's lines: the X12 staleness refusal, across the hop.
    const totalled = (0, linked_reads_s2_fixture_js_1.applyMembers)([
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            value: {
                kind: 'total',
                label: 'Total per',
                relationId: linked_reads_s2_fixture_js_1.PARENT,
                aggregandFieldId: linked_reads_s2_fixture_js_1.QUANTITY_PER,
            },
        },
    ]);
    strict_1.default.ok(totalled.status === 'applied', JSON.stringify(totalled));
    const total = `${line_totals_fixture_js_1.NS}:field.custom_rental_contract_total_per`;
    strict_1.default.equal(applyRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(total))), totalled.authored), 'A stored derived value cannot read a total; compute it as a derived total of the record instead.', 'a header total was read through the hop');
    strict_1.default.equal(applyRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.COST_RATE)))), 'A stored value cannot read money from its header yet; Cost rate is money. Show it as a column instead.');
    const restricted = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    restricted.fields.find((field) => field.fieldId === linked_reads_s2_fixture_js_1.QUANTITY).classification = 'confidential';
    strict_1.default.equal(applyRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY))), restricted), 'Quantity is restricted, so a stored value cannot read it.');
    // A derived total names no header (its terms read numbers of its record).
    strict_1.default.equal(customization.CustomizationPatchSchema.safeParse({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: linked_reads_s2_fixture_js_1.CONTRACT,
        value: {
            kind: 'derivedTotal',
            label: 'Nope',
            scale: 2,
            expression: (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY),
        },
    }).success, true);
});
// A work log adds entries to its own stream. A Create button, by contrast,
// inserts the target record directly. Exercise both with the same header.
const request = `${line_totals_fixture_js_1.NS}:entity.custom_request`;
function contractWithRequest() {
    const result = (0, linked_reads_s2_fixture_js_1.applyMembers)([
        {
            kind: 'addRecordType',
            label: 'Request',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
            ],
        },
        {
            kind: 'addLink',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            label: 'Request',
            target: request,
            required: false,
        },
    ]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
const createContract = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Create contract',
    source: request,
    target: {
        kind: 'create',
        entity: linked_reads_s2_fixture_js_1.CONTRACT,
        backLink: `${line_totals_fixture_js_1.NS}:relation.custom_rental_contract_request`,
        header: [
            { from: `${line_totals_fixture_js_1.NS}:field.custom_request_name`, to: (0, line_totals_fixture_js_1.h)('name') },
            { from: `${line_totals_fixture_js_1.NS}:field.custom_request_currency`, to: (0, line_totals_fixture_js_1.h)('currency') },
        ],
    },
};
(0, node_test_1.default)('G16-S2 amendment 3: a header inserted by document generation refuses the header read', () => {
    const generated = (0, linked_reads_s2_fixture_js_1.applyMembers)([createContract], contractWithRequest());
    strict_1.default.ok(generated.status === 'applied', JSON.stringify(generated));
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    const sentence = 'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.';
    strict_1.default.equal(compileRefusal(member, generated.authored), sentence);
    strict_1.default.equal(applyRefusal(member, generated.authored), sentence, 'a header the server writes directly was admitted as a header read');
});
(0, node_test_1.default)('LABOUR-COST-1: an "all" role does not read a header whose read is given by name only, so the stored copy is refused', () => {
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    const header = authored.permissions.find((p) => p.permissionId === `${line_totals_fixture_js_1.NS}:permission.custom_rental_contract_read`);
    header.byNameOnly = true;
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    strict_1.default.equal(applyRefusal(member, authored), 'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.', 'line-totals assumed "all" holds a read given by name only');
});
(0, node_test_1.default)('G16-S2: a work log writes separate entries and preserves a stored header read', () => {
    const placed = withRequired(contractWithRequest());
    const logged = customization.applyCustomizationPatches(placed, [
        (0, work_log_js_1.draftWorkLog)((0, index_js_1.normalizeApplicationPackage)(placed), {
            entityId: linked_reads_s2_fixture_js_1.CONTRACT,
            ...work_log_js_1.SUGGESTED_WORK_LOG_CHOICES,
        }),
    ]);
    strict_1.default.ok(logged.status === 'applied', JSON.stringify(logged));
    strict_1.default.equal(bind(logged.authored).status, 'bound');
});
(0, node_test_1.default)('G16-S2 amendment 6: a role that reads the lines but not the header refuses the stored copy', () => {
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    authored.staffRoles.push({
        roleKey: 'line-reader',
        label: 'Line reader',
        applicationPermissions: [
            `${line_totals_fixture_js_1.NS}:permission.custom_rental_contract_lines_read`,
        ],
        manageStaff: false,
    });
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    const sentence = 'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
    strict_1.default.equal(compileRefusal(member, authored), sentence);
    strict_1.default.equal(applyRefusal(member, authored), sentence);
    // The same role with the header's read is admitted.
    const both = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    both.staffRoles.push({
        roleKey: 'line-reader',
        label: 'Line reader',
        applicationPermissions: [
            `${line_totals_fixture_js_1.NS}:permission.custom_rental_contract_lines_read`,
            `${line_totals_fixture_js_1.NS}:permission.custom_rental_contract_read`,
        ],
        manageStaff: false,
    });
    strict_1.default.equal(applyRefusal(member, both), null);
});
(0, node_test_1.default)('G16-S2 amendment 9: an empty header field leaves the value absent; the header value is read by its link and field ID', () => {
    const field = {
        expression: times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)),
        precision: 18,
        scale: 2,
    };
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field, {
        [linked_reads_s2_fixture_js_1.QUANTITY_PER]: '2.5',
        [(0, line_totals_js_1.pathOperandKey)(linked_reads_s2_fixture_js_1.PARENT, linked_reads_s2_fixture_js_1.QUANTITY)]: '4',
    }), { kind: 'value', value: '10', coefficient: 1000n });
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field, {
        [linked_reads_s2_fixture_js_1.QUANTITY_PER]: '2.5',
        [(0, line_totals_js_1.pathOperandKey)(linked_reads_s2_fixture_js_1.PARENT, linked_reads_s2_fixture_js_1.QUANTITY)]: null,
        // UNIVERSAL-CALCULATIONS-2 fix (S1): a line field of the same ID is
        // never read as the header's.
        [linked_reads_s2_fixture_js_1.QUANTITY]: '4',
    }), { kind: 'absent' });
});
(0, node_test_1.default)('G16-S2 drafter: a line table is offered the numbers of its own header only; the header is offered none', () => {
    const { authored } = withReferenceLink();
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authored));
    const line = targets.validationTargets?.find((t) => t.entityId === linked_reads_s2_fixture_js_1.LINES);
    strict_1.default.deepEqual(line?.headerFields?.map(({ relationId, fieldId }) => [relationId, fieldId]), [
        [linked_reads_s2_fixture_js_1.PARENT, linked_reads_s2_fixture_js_1.QUANTITY],
        [linked_reads_s2_fixture_js_1.PARENT, linked_reads_s2_fixture_js_1.PLANNED],
    ], 'the drafter offered a field outside the parent link, money or a total');
    const header = targets.validationTargets?.find((t) => t.entityId === linked_reads_s2_fixture_js_1.CONTRACT);
    strict_1.default.equal(header?.headerFields, undefined);
    strict_1.default.match(customization.DERIVED_VALUE_DRAFTER_GUIDANCE, /relationIds: \[the line table's parent link\]/u);
});
function compiled(authored) {
    const result = (0, line_totals_fixture_js_1.compileRental)(authored);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    return result;
}
function catalog(release, familyId, key) {
    const reference = release.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    const decode = (hash) => JSON.parse(new TextDecoder().decode(release.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    const parts = chunks.length
        ? chunks.map(({ contentHash }) => decode(contentHash))
        : [manifest];
    return {
        entries: parts.flatMap((part) => part[key] ?? []),
        whole: { [key]: parts.flatMap((part) => part[key] ?? []) },
    };
}
(0, node_test_1.default)('G16-S2 compiler: the header edit carries its dependents, the line its header read and lock, and the release takes rung 114', () => {
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsAuthored)();
    const release = compiled((0, application_before_stock_count_workflow_js_1.withoutBooks)(authored));
    const { entries: operations, whole } = catalog(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog, 'operations');
    const contract = (local) => operations.find((entry) => entry.operationId === (0, line_totals_fixture_js_1.op)(local))
        .inputContract;
    strict_1.default.deepEqual(contract('update').headerDependents, [
        {
            lineEntityId: linked_reads_s2_fixture_js_1.LINES,
            relationId: linked_reads_s2_fixture_js_1.PARENT,
            fieldIds: [linked_reads_s2_fixture_js_1.PLANNED, linked_reads_s2_fixture_js_1.QUANTITY].sort(),
        },
    ]);
    strict_1.default.equal(contract('create').headerDependents, undefined);
    const lineCreate = contract('lines_create');
    strict_1.default.ok((0, line_totals_js_1.parseCompiledDerivedFields)(lineCreate.derivedFields));
    strict_1.default.deepEqual(lineCreate.totalledRelations, [
        { relationId: linked_reads_s2_fixture_js_1.PARENT, maximumLines: 1_000 },
    ]);
    strict_1.default.deepEqual(contract('lines_update').totalledRelations, [
        { relationId: linked_reads_s2_fixture_js_1.PARENT, maximumLines: 1_000 },
    ]);
    strict_1.default.equal((0, header_reads_js_1.declaresHeaderReads)(authored), true);
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(authored), [
        header_reads_js_1.HEADER_READ_OPERATION_READER,
    ]);
    strict_1.default.equal(release.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog).requiredRuntimeCapability.minimumVersion, header_reads_js_1.HEADER_READ_OPERATION_READER);
    // Release integrity: catalog bytes that drop a dependent are refused.
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, release_repository_js_1.derivedPinsMismatch)(definition, whole, undefined), null);
    const dropped = structuredClone(whole);
    delete dropped.operations.find((entry) => entry.operationId === (0, line_totals_fixture_js_1.op)('update')).inputContract.headerDependents;
    strict_1.default.equal((0, release_repository_js_1.derivedPinsMismatch)(definition, dropped, undefined), (0, line_totals_fixture_js_1.op)('update'), 'catalog bytes without the header dependents were accepted');
});
(0, node_test_1.default)('G16-S2 pinned readers: a path term and the dependents key are read exactly', () => {
    const path = {
        kind: 'path',
        relationIds: [linked_reads_s2_fixture_js_1.PARENT],
        fieldId: linked_reads_s2_fixture_js_1.QUANTITY,
    };
    const field = {
        classification: 'PUBLIC',
        fieldId: linked_reads_s2_fixture_js_1.REQUIRED,
        precision: 18,
        scale: 2,
        rounding: 'halfAwayFromZero',
        expression: times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), path),
    };
    strict_1.default.ok((0, line_totals_js_1.parseCompiledDerivedFields)([field]));
    for (const bad of [
        { ...path, relationIds: [linked_reads_s2_fixture_js_1.PARENT, linked_reads_s2_fixture_js_1.PARENT] },
        { ...path, relationIds: [] },
        { ...path, extra: true },
    ])
        strict_1.default.equal((0, line_totals_js_1.parseCompiledDerivedFields)([
            { ...field, expression: times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), bad) },
        ]), null);
    const dependent = {
        lineEntityId: linked_reads_s2_fixture_js_1.LINES,
        relationId: linked_reads_s2_fixture_js_1.PARENT,
        fieldIds: [linked_reads_s2_fixture_js_1.QUANTITY],
    };
    strict_1.default.ok((0, line_totals_js_1.parseCompiledHeaderDependents)([dependent]));
    strict_1.default.equal((0, line_totals_js_1.parseCompiledHeaderDependents)([]), null);
    strict_1.default.equal((0, line_totals_js_1.parseCompiledHeaderDependents)([{ ...dependent, fieldIds: [] }]), null);
    strict_1.default.equal((0, line_totals_js_1.parseCompiledHeaderDependents)([dependent, dependent]), null);
});
(0, node_test_1.default)('G16-S2 MFG C05: quantity required = quantity per x the header quantity is accepted and compiles', () => {
    const result = (0, linked_reads_s2_fixture_js_1.applyMembers)(linked_reads_s2_fixture_js_1.MEMBERS);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    compiled(result.authored);
    // Not read: the planned required value (the second line value) is placed
    // after the header value it reads.
    strict_1.default.equal((result.status === 'applied' &&
        result.authored.derivedDecimals.map((entry) => entry.fieldId)).toString(), [linked_reads_s2_fixture_js_1.PLANNED, linked_reads_s2_fixture_js_1.REQUIRED, linked_reads_s2_fixture_js_1.PLANNED_REQUIRED].toString());
});
// ---------------------------------------------------------------------------
// Fix round (docs/execution/reviews/G16-LINKED-READS-S2-review.md, 1-7).
// ---------------------------------------------------------------------------
const one = { kind: 'decimalLiteral', value: '1' };
const fieldOf = (authored, fieldId) => authored.fields.find((field) => field.fieldId === fieldId);
/** The package with the line value that reads the header quantity placed. */
function withRequired(authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)()) {
    const result = (0, linked_reads_s2_fixture_js_1.applyMembers)([required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)))], authored);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
/** A copy of the header-reading value: Planned required = Required x 1. */
const copied = (0, linked_reads_s2_fixture_js_1.derived)(linked_reads_s2_fixture_js_1.LINES, linked_reads_s2_fixture_js_1.PLANNED_REQUIRED, times(f(linked_reads_s2_fixture_js_1.REQUIRED), one));
/** A role whose only grant is one new query of the lines. */
function withLineQuery(authored, query) {
    const permission = `${line_totals_fixture_js_1.NS}:permission.custom_rental_contract_lines_narrow_read`;
    const queryId = `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_narrow`;
    const reference = (targetId) => ({
        kind: 'fieldReference',
        schemaVersion: 'v6',
        targetId,
    });
    const list = authored.queries.find((entry) => entry.queryId === `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`);
    authored.permissions.push({
        action: 'read',
        kind: 'permissionDefinition',
        label: 'Narrow lines read',
        permissionId: permission,
        resource: { kind: 'entityReference', schemaVersion: 'v6', targetId: linked_reads_s2_fixture_js_1.LINES },
        schemaVersion: 'v6',
    });
    authored.queries.push('selections' in query
        ? {
            ...structuredClone(list),
            queryId,
            permission: { ...list.permission, targetId: permission },
            ...(query.filterOn
                ? {
                    filter: {
                        field: reference(query.filterOn),
                        kind: 'fieldComparisonPredicate',
                        operator: 'greaterThanOrEqual',
                        schemaVersion: 'v6',
                        value: {
                            kind: 'exactDecimalValue',
                            schemaVersion: 'v6',
                            value: '10',
                        },
                    },
                }
                : {}),
            selections: query.selections.map((fieldId, index) => ({
                field: reference(fieldId),
                kind: 'querySelection',
                orderKey: 10 * (index + 1),
                schemaVersion: 'v6',
                selectionId: `${line_totals_fixture_js_1.NS}:selection.custom_rental_contract_lines_narrow_${String(index + 1)}`,
            })),
        }
        : {
            aggregate: {
                field: reference(query.sum),
                kind: 'queryAggregateSelection',
                operator: 'sum',
                schemaVersion: 'v6',
                selectionId: `${line_totals_fixture_js_1.NS}:selection.custom_rental_contract_lines_narrow_sum`,
            },
            kind: 'queryDefinition',
            maximumResultCount: 1,
            module: list.module,
            parameters: [],
            permission: { ...list.permission, targetId: permission },
            queryId,
            queryType: 'aggregate',
            schemaVersion: 'v6',
            sourceEntity: list.sourceEntity,
            tier: 'q1',
        });
    authored.staffRoles.push({
        roleKey: 'narrow-reader',
        label: 'Narrow reader',
        applicationPermissions: [permission],
        manageStaff: false,
    });
    return authored;
}
(0, node_test_1.default)('G16-S2 fix round 1: a public value copying a header-reading value is refused (I6 through the row)', () => {
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsPatched)();
    fieldOf(authored, linked_reads_s2_fixture_js_1.PLANNED_REQUIRED).classification = 'public';
    const placed = withRequired(authored);
    const sentence = 'Planned required would show Quantity, which is internal; classify Planned required as internal too.';
    strict_1.default.equal(compileRefusal(copied, placed), sentence, 'the compile admitted a public copy of a header-reading value');
    strict_1.default.equal(applyRefusal(copied, placed), sentence, 'a public value copying the header through another line value was accepted');
    // Classified internal, the same copy is placed.
    strict_1.default.equal(applyRefusal(copied, withRequired()), null);
});
(0, node_test_1.default)('G16-S2 fix round 1: a role reading only the copy of a header-reading value must read the header', () => {
    const placed = withRequired(withLineQuery((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), {
        selections: [linked_reads_s2_fixture_js_1.QUANTITY_PER, linked_reads_s2_fixture_js_1.PLANNED_REQUIRED],
    }));
    const sentence = 'Everyone who can see Planned required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
    strict_1.default.equal(compileRefusal(copied, placed), sentence, 'the compile admitted a reader of the copy without the header read');
    strict_1.default.equal(applyRefusal(copied, placed), sentence, 'a reader of the copy, without the header read, was admitted');
});
(0, node_test_1.default)('G16-S2 fix round 2: a sum of the value is never a read (a stored value is optional); a filter on it is a read', () => {
    // A derived value is optional, and an aggregate query sums only a
    // required field, so no role can hold a sum of the value at all.
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(withLineQuery((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), { sum: linked_reads_s2_fixture_js_1.REQUIRED })), /CANON_QUERY_AGGREGATE_OPTIONAL_UNSUPPORTED/u, 'an aggregate query summed an optional (derived) value');
    // A role whose query selects only the line's inputs but keeps the lines
    // whose value passes a bound learns the value's range: that is a read.
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    const authored = withLineQuery((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), {
        selections: [linked_reads_s2_fixture_js_1.QUANTITY_PER],
        filterOn: linked_reads_s2_fixture_js_1.REQUIRED,
    });
    const sentence = 'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
    strict_1.default.equal(compileRefusal(member, authored), sentence, 'the compile admitted a role filtering on the value without the header read');
    strict_1.default.equal(applyRefusal(member, authored), sentence, 'a role filtering on the value, without the header read, was admitted');
});
(0, node_test_1.default)('G16-S2 fix round 2: a total of the value on any record but its header, over its own lines, is refused', () => {
    const { authored, relationId } = withReferenceLink();
    const total = (relation, aggregand = linked_reads_s2_fixture_js_1.REQUIRED) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: linked_reads_s2_fixture_js_1.CONTRACT,
        value: {
            kind: 'total',
            label: 'Required total',
            relationId: relation,
            aggregandFieldId: aggregand,
        },
    });
    const sentence = "A total of a value that shows Rental contract's numbers can only be shown on Rental contract, over its own lines.";
    const placed = withRequired(authored);
    // At save, after the value is placed.
    strict_1.default.equal(applyRefusal(total(relationId), placed), sentence, "a total over another link showed the header's number to that record's readers");
    // At save and at compile, when a total of a copy was there first.
    const first = (0, linked_reads_s2_fixture_js_1.applyMembers)([copied, total(relationId, linked_reads_s2_fixture_js_1.PLANNED_REQUIRED)], authored);
    strict_1.default.ok(first.status === 'applied', JSON.stringify(first));
    const member = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    strict_1.default.equal(compileRefusal(member, first.authored), sentence, 'the compile admitted a total that shows the header elsewhere');
    strict_1.default.equal(applyRefusal(member, first.authored), sentence, 'a header read was accepted under a total that shows it elsewhere');
    // On the header, over its own lines, the total is placed.
    strict_1.default.equal(applyRefusal(total(linked_reads_s2_fixture_js_1.PARENT), placed), null);
});
(0, node_test_1.default)('G16-S2 fix round 6: a later change that breaks a bound header read is refused at save', () => {
    const placed = withRequired(contractWithRequest());
    const generated = (0, linked_reads_s2_fixture_js_1.applyMembers)([createContract], placed);
    strict_1.default.deepEqual(generated.status === 'refused' ? generated.message : generated.status, 'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.', 'a generator writing a header its lines read was accepted at save');
    // A change that keeps the read bound is accepted.
    strict_1.default.equal((0, linked_reads_s2_fixture_js_1.applyMembers)([
        {
            kind: 'addField',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            field: { label: 'Notes', type: 'text' },
        },
    ], placed).status, 'applied');
});
(0, node_test_1.default)('G16-S2 fix round 2, item 1: the save re-check binds once per save, whatever the number of changes before it, under the sandbox limit', () => {
    // Every save replays the whole chain. After the header read, 300 plain
    // changes follow; the re-check must bind the final candidate once, not
    // once per change (one bind is ~0.3 s: 300 of them is the 90 s limit).
    const header = required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY)));
    const chain = (changes) => [
        header,
        ...Array.from({ length: changes }, (_, index) => ({
            kind: 'addField',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            field: { label: `Note ${String(index)}`, type: 'text' },
        })),
    ].map((member) => customization.CustomizationPatchSchema.parse(member));
    const save = (changes) => {
        let binds = 0;
        const started = performance.now();
        const result = customization.applyCustomizationPatches((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), chain(changes), undefined, true, (authored) => {
            binds += 1;
            return (0, derived_value_js_1.headerReadsStatus)(authored);
        });
        return { result, binds, elapsed: performance.now() - started };
    };
    const few = save(10);
    const many = save(300);
    strict_1.default.equal(few.result.status, 'applied', JSON.stringify(few.result));
    strict_1.default.equal(many.result.status, 'applied', JSON.stringify(many.result));
    strict_1.default.deepEqual([few.binds, many.binds], [1, 1], 'the save re-check bound the package once per change');
    strict_1.default.ok(many.elapsed <
        customization.SANDBOX_DEFAULT_LIMITS.wallClockLimitMilliseconds, `a save after 300 changes took ${String(many.elapsed)} ms`);
});
(0, node_test_1.default)('G16-S2 fix round 2, item 1: a change set is judged whole; a set that breaks a bound read is refused as the last change', () => {
    const placed = withRequired(contractWithRequest());
    const result = customization.applyCustomizationPatches(placed, [
        customization.CustomizationPatchSchema.parse({
            kind: 'addField',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            field: { label: 'Notes', type: 'text' },
        }),
        customization.CustomizationPatchSchema.parse(createContract),
    ]);
    strict_1.default.deepEqual(result.status === 'refused'
        ? [result.patchIndex, result.message]
        : result.status, [
        1,
        'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.',
    ], 'a generator writing the header after another change was accepted');
});
/**
 * Fix round 2, item 5: the progress fixture (a repair approval whose lines
 * authorize hours) with a header Quantity its lines read. `cap` makes the
 * measure's cap (Hours) the header-reading value; otherwise a new value,
 * Planned hours, reads it.
 */
function progressWithHeaderRead(cap, through = false) {
    const source = `${line_totals_fixture_js_1.NS}:entity.custom_repair_approval`;
    const sourceLines = `${source}_lines`;
    const field = (local) => `${line_totals_fixture_js_1.NS}:field.custom_repair_approval_${local}`;
    const result = customization.applyCustomizationPatches((0, progress_quantity_js_1.progressFixture)(), [
        {
            kind: 'addField',
            entity: source,
            field: { label: 'Quantity', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addField',
            entity: sourceLines,
            field: { label: 'Hours per', type: 'decimal', scale: 2 },
        },
        ...(cap && !through
            ? []
            : [
                {
                    kind: 'addField',
                    entity: sourceLines,
                    field: { label: 'Planned hours', type: 'decimal', scale: 2 },
                },
            ]),
        (0, linked_reads_s2_fixture_js_1.derived)(sourceLines, field(cap && !through ? 'lines_hours' : 'lines_planned_hours'), times(f(field('lines_hours_per')), {
            kind: 'path',
            relationIds: [`${line_totals_fixture_js_1.NS}:relation.custom_repair_approval_lines_parent`],
            fieldId: field('quantity'),
        })),
        // Fix round 3, item 1: the cap reads the header through another value.
        ...(through
            ? [
                (0, linked_reads_s2_fixture_js_1.derived)(sourceLines, field('lines_hours'), times(f(field('lines_planned_hours')), one)),
            ]
            : []),
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
const compileProgress = (authored) => (0, line_totals_fixture_js_1.compileRental)(authored, customization.customPermissionBindings(authored));
(0, node_test_1.default)('G16-S2 fix round 2, item 5: a progress cap never reads its header (a header edit would lower it under its done quantity with no floor)', () => {
    const capped = compileProgress(progressWithHeaderRead(true));
    strict_1.default.deepEqual(capped.status === 'compiled'
        ? 'compiled'
        : capped.diagnostics.map((entry) => [entry.path, entry.rule]), [
        [
            '$.progressMeasures',
            'A measure requires a stored exact quantity and a stored unit identity on its source line.',
        ],
    ], 'a progress cap that reads its header compiled');
    // Another value of the source line may read the header.
    strict_1.default.equal(compileProgress(progressWithHeaderRead(false)).status, 'compiled');
});
(0, node_test_1.default)('G16-S2 fix round 3, item 1: a progress cap never reads its header through another value of its line', () => {
    // Hours = Planned hours x 1, Planned hours = Hours per x header Quantity:
    // a header edit re-derives Planned hours, then Hours, with no floor.
    const through = compileProgress(progressWithHeaderRead(true, true));
    strict_1.default.deepEqual(through.status === 'compiled'
        ? 'compiled'
        : through.diagnostics.map((entry) => [entry.path, entry.rule]), [
        [
            '$.progressMeasures',
            'A measure requires a stored exact quantity and a stored unit identity on its source line.',
        ],
    ], 'a progress cap reading its header through another value compiled');
});
(0, node_test_1.default)('G16-S2 fix round 2, item 5: no progress edit carries header dependents, so its runtime refusal is a backstop', () => {
    // A floor edit is an update of a source line, which is a parent-scoped
    // child (bindProgress), and a child owns no lines (normalize), so no
    // floor edit has lines that read it. The header edit that does is no
    // progress edit.
    const release = compileProgress(progressWithHeaderRead(false));
    strict_1.default.ok(release.status === 'compiled');
    const { entries: operations } = catalog(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog, 'operations');
    const floors = operations.filter((entry) => entry.progress?.action === 'floor');
    const dependents = operations.filter((entry) => entry.inputContract?.headerDependents);
    strict_1.default.ok(floors.length > 0 && dependents.length > 0);
    strict_1.default.deepEqual(floors.filter((entry) => dependents.includes(entry)), [], 'a progress edit carries header dependents');
    const nested = customization.applyCustomizationPatches((0, progress_quantity_js_1.progressFixture)(), [
        {
            kind: 'addLineTable',
            entity: `${line_totals_fixture_js_1.NS}:entity.custom_repair_approval_lines`,
            label: 'Parts',
            fields: [{ label: 'Part', type: 'text' }],
        },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.notEqual(nested.status, 'applied', 'a line table owned lines');
});
(0, node_test_1.default)('G16-S2 I4: a header value never reads its lines, so no line -> header -> line circle can form', () => {
    strict_1.default.equal(applyRefusal((0, linked_reads_s2_fixture_js_1.derived)(linked_reads_s2_fixture_js_1.CONTRACT, linked_reads_s2_fixture_js_1.PLANNED, times(f(linked_reads_s2_fixture_js_1.QUANTITY), (0, linked_reads_s2_fixture_js_1.headerPath)(linked_reads_s2_fixture_js_1.QUANTITY_PER)))), "Show Quantity per as a column instead; a stored value can only read this record's own header.", 'a header value read its own lines');
});
(0, node_test_1.default)('G16-S2 I5: a header field named as a bare field (no link) stays refused at compile', () => {
    strict_1.default.equal(compileRefusal(required(times(f(linked_reads_s2_fixture_js_1.QUANTITY_PER), f(linked_reads_s2_fixture_js_1.QUANTITY)))), 'An operand is a decimal, money or quantity field of the same record with a declared currency.');
});
(0, node_test_1.default)('G16-S2 fix round 4: a progress edit refuses only when it holds a field its lines read', () => {
    const dependents = [{ fieldIds: [linked_reads_s2_fixture_js_1.QUANTITY] }];
    strict_1.default.equal((0, module_runtime_interpreter_js_1.progressEditTouchesHeaderRead)(dependents, { [`${line_totals_fixture_js_1.NS}:field.notes`]: 'x' }), false, 'a progress edit of a field no line reads was refused');
    strict_1.default.equal((0, module_runtime_interpreter_js_1.progressEditTouchesHeaderRead)(dependents, { [linked_reads_s2_fixture_js_1.QUANTITY]: '3' }), true);
    strict_1.default.equal((0, module_runtime_interpreter_js_1.progressEditTouchesHeaderRead)(undefined, { [linked_reads_s2_fixture_js_1.QUANTITY]: '3' }), false);
});
(0, node_test_1.default)('G16-S2 fix round 7: no reader of a change document reads its values but the workflow condition reader, by declared field', () => {
    // Re-derived line values ride on the header's change document as
    // `line.<id>.<field>`. The TypeScript readers of that table take only its
    // keys and principal; the one function that returns values
    // (workflow_condition_documents) keeps the fields a condition declares,
    // and is granted to the workflow worker alone.
    const files = (0, node_child_process_1.execFileSync)('git', ['grep', '-l', 'trust_business_change_documents', '--', 'packages', 'apps'], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .filter((file) => /^(?:packages|apps)\/[^/]+\/src\//u.test(file))
        .sort();
    strict_1.default.deepEqual(files, [
        // HIRE-CORRECT-1: whether two agreed dates were ever changed, yes or no.
        'packages/postgres-provider/src/billing-corrected.ts',
        // LAST-RULES-1: whether a line stood on a record when a bill was written; see below.
        'packages/postgres-provider/src/bought-cost-read.ts',
        // BUY-FROM-LIST-1: when an order was made, beside its last price.
        'packages/postgres-provider/src/buying-orders.ts',
        // CANCELLED-CHARGES-1: when a record was cancelled; see below.
        'packages/postgres-provider/src/called-off-times.ts',
        'packages/postgres-provider/src/docgen-time.ts',
        // PAPER-NAMES-1: what a linked record said when a bill was issued; see below.
        'packages/postgres-provider/src/document-linked-names.ts',
        // EXCEL-IN-1: which changes one press wrote, by their type and ID only.
        'packages/postgres-provider/src/file-import-jobs.ts',
        // EXCEL-IN-1: which record went when its import was taken back, by revision.
        'packages/postgres-provider/src/file-row-records.ts',
        // NUMBER-OWN-1: when a record was made, for “the oldest first”.
        'packages/postgres-provider/src/give-numbers.ts',
        // MONEY-ASKS-1: which action issued a hold; see below.
        'packages/postgres-provider/src/held-worth.ts',
        'packages/postgres-provider/src/inventory-posting-service.ts',
        // PRICE-LIST-ANY-1: which order was made last, for the last price paid.
        'packages/postgres-provider/src/last-paid-price.ts',
        // LINES-FOLLOW-1: whether a person made a line, yes or no; see below.
        'packages/postgres-provider/src/line-maker.ts',
        // SMALL-GAPS-275: the highest number of a series that was written over.
        'packages/postgres-provider/src/module-runtime-interpreter.ts',
        // FIND-AND-NOTICE-1: when what a view goes by last changed; see below.
        'packages/postgres-provider/src/notice-read.ts',
        'packages/postgres-provider/src/open-accounts.ts',
        // LOST-UNIT-1B: which press an undo takes back, and what was credited since,
        // by their operation, key and time only.
        'packages/postgres-provider/src/press-steps.ts',
        // LOST-UNIT-2: who pressed first, and when, no value.
        'packages/postgres-provider/src/press-told.ts',
        // HISTORY-1: the list of changes itself; see below.
        'packages/postgres-provider/src/record-changes-read.ts',
        'packages/postgres-provider/src/record-merge-state.ts',
        // LINES-AT-ONCE-1: which record a request made, by its IDs only; see below.
        'packages/postgres-provider/src/record-with-lines.ts',
        'packages/postgres-provider/src/return-credit-plan.ts',
        // FIRST-PAGE-1: on which day a record came into its stage; see below.
        'packages/postgres-provider/src/step-due-read.ts',
        'packages/postgres-provider/src/step-notes.ts',
        // STEPS-2: which presses posted, by their operation and key only.
        'packages/postgres-provider/src/step-postings.ts',
        'packages/postgres-provider/src/stock-count-route.ts',
        'packages/postgres-provider/src/stock-number-trace.ts',
        'packages/postgres-provider/src/supplied-line-words.ts',
        'packages/postgres-provider/src/trust/postgres-trust-service.ts',
        // SMALL-GAPS-275: when a record came into the stages that mean done.
        'packages/postgres-provider/src/unbilled-lines-read.ts',
        'packages/postgres-provider/src/verification-leftovers.ts',
        // WAITING-STOCK-1: when a line was made, for “the one that waits longest”.
        'packages/postgres-provider/src/waiting-stock.ts',
        // SHOP-PLAN-2: whether the plan's own press left a date; see below.
        'packages/postgres-provider/src/work-plan-dates.ts',
        'packages/postgres-provider/src/workflow-consumer.ts',
        'packages/postgres-provider/src/workflow-execution.ts',
    ]);
    // By name, so a new reader moves none of the questions below.
    const source = (name) => {
        const file = `packages/postgres-provider/src/${name}.ts`;
        strict_1.default.ok(files.includes(file), `${name} reads no change document`);
        return (0, node_fs_1.readFileSync)(file, 'utf8');
    };
    // EXCEL-IN-1: what belongs to the press that made a record, before that is
    // taken back: presses, types and IDs, and no value.
    strict_1.default.doesNotMatch(source('file-import-jobs'), /\bd\.changes\b/u, 'an import reads a change document’s values');
    // LINES-AT-ONCE-1: whether a request of its own made a record: it returns the
    // record's ID and the request's, and no value.
    const withLines = source('record-with-lines');
    strict_1.default.doesNotMatch(withLines, /\bchanges\b/u, 'a record with its lines reads a change document’s values');
    strict_1.default.deepEqual(withLines.match(/`SELECT [^`]*?FROM platform\.\w+/gu)?.length, 3, 'a record with its lines asks the database something new');
    // PAPER-NAMES-1: it returns old values, of the fields given to it and no
    // other, and is given only fields and links the person may read now.
    const names = source('document-linked-names');
    strict_1.default.deepEqual([
        names.match(/\bd\.changes\b[^\n]*/gu),
        names.match(/AND c->>'fieldId'[^\n]*/gu),
    ], [['d.changes) c'], ["AND c->>'fieldId' = ANY($6::text[])"]], 'a paper reads a change document’s values elsewhere');
    strict_1.default.match(names, /!farAccess\.field\(column\.fieldId\)\n\s+\) \{\n\s+unseen\.add\(placeToken\(column\)\);\n\s+continue;/u, 'a paper asks for the old words of a field before asking for the right');
    // HIRE-CORRECT-1: it answers whether one of the declared date fields, chosen
    // by a parameter, was changed. It selects a constant, and no value.
    const corrected = source('billing-corrected');
    strict_1.default.deepEqual(corrected.match(/\bd\.changes\b[^\n]*/gu), ["d.changes) c WHERE c->>'fieldId'=ANY($5::text[])"], 'the correction of a bill reads a change document’s values elsewhere');
    strict_1.default.match(corrected, /`SELECT 1 FROM platform\.trust_business_change_documents d\n/u, 'the correction of a bill returns something of a change document');
    // LAST-RULES-1: it compares the record a line stood on, by the link chosen by a
    // parameter, with the one a bill names, and answers with the two IDs asked of.
    const bought = source('bought-cost-read');
    strict_1.default.deepEqual([
        bought.match(/\bd\.changes\b[^\n]*/gu),
        bought.match(/AND c->>'fieldId'[^\n]*/gu),
        bought.match(/c #>>[^\n]*/gu),
        bought.match(/WHERE s\.record[^\n]*/gu),
    ], [
        ["d.changes) c WHERE c->>'fieldId' = a.field)),", 'd.changes) c'],
        ["AND c->>'fieldId' = $5"],
        ["c #>> '{newState,value}'", "c #>> '{oldState,value}' END AS record"],
        ['WHERE s.record = a.record`,'],
    ], 'what a bill cost reads a change document’s values elsewhere');
    strict_1.default.match(bought, /`SELECT a\.line, a\.bill\n\s+FROM jsonb_to_recordset/u, 'what a bill cost returns something of a change document');
    // SHOP-PLAN-2: it compares the last value of a date with the one the person's
    // own plan read, and answers with the revision and the ID of that change.
    const planned = source('work-plan-dates');
    strict_1.default.deepEqual([planned.match(/\bt\.changes\b[^\n]*/gu), planned.match(/\bc->[^\n]*/gu)], [
        ['t.changes) c'],
        [
            "c->'newState'->>'value' = asked.date AS stands",
            "c->>'fieldId' = asked.field",
            "c->'oldState' IS DISTINCT FROM c->'newState'",
        ],
    ], 'the dates of a plan read a change document’s values elsewhere');
    strict_1.default.match(planned, /`SELECT asked\.at::text AS at, d\.revision::text AS revision,\n\s+d\.change_document_id::text AS document\n\s+FROM unnest/u, 'the dates of a plan return something of a change document but its number');
    // FIRST-PAGE-1: it compares the stage field, chosen by a parameter, with the
    // stage the record is in now, and answers with a day and the record's ID.
    const late = source('step-due-read');
    strict_1.default.deepEqual([late.match(/\bd\.changes\b[^\n]*/gu), late.match(/c->>'fieldId'[^\n]*/gu)], [['d.changes) c'], ["c->>'fieldId' = $8"]], 'Late reads a change document’s values elsewhere');
    strict_1.default.match(late, /`SELECT asked\.id,\n\s+to_char\(\(\(CASE WHEN moved\.state = \$5 THEN moved\.at\n[\s\S]{0,160}'YYYY-MM-DD'\) AS day\n\s+FROM unnest/u, 'Late returns something of a change document but a day');
    // FIND-AND-NOTICE-1: it asks whether a field the view goes by was changed, of
    // records this person's own read has just listed, and answers with a record's
    // ID and an instant. A view that goes by a field kept from them lists none.
    const notice = source('notice-read');
    strict_1.default.deepEqual([notice.match(/\bd\.changes\b[^\n]*/gu), notice.match(/\bc->[^\n]*/gu)], [
        ['d.changes) c'],
        [
            "c->>'fieldId' = ANY($5::text[])",
            "c->'newState' IS DISTINCT FROM c->'oldState'))",
        ],
    ], 'a notice reads a change document’s values elsewhere');
    strict_1.default.match(notice, /`SELECT d\.record_id AS id, max\(d\.recorded_at\) AS at\n\s+FROM platform\.trust_business_change_documents d\n/u, 'a notice returns something of a change document but a time');
    strict_1.default.ok(notice.indexOf('await recordsOf(at, queryId, telling)') <
        notice.indexOf('await lastChanged(at, told)'), 'a notice asks when a record changed before reading it as the person');
    // MONEY-ASKS-1: it finds the action that issued a hold and takes the
    // sentence that action wrote, no value of the document; the figures in it
    // only for one who may read every list they come from.
    const held = source('held-worth');
    strict_1.default.doesNotMatch(held, /\bchanges\b|\b(?:oldState|newState)\b/u);
    strict_1.default.deepEqual(held.match(/SELECT [^\n]*trust_business_change_documents[^\n]*/gu), [
        "SELECT i.metadata->$3->>'value' AS said FROM platform.trust_business_change_documents d",
    ], 'what a hold says reads more of a change document than its action');
    strict_1.default.match(held, /about\.length && about\.every\(\(one\) => told\.has\(one\)\)\n\s+\? rows\[0\]\.said/u, 'what a hold says is told before asking for the right');
    // LINES-FOLLOW-1: it asks whether a document is there and selects nothing.
    const maker = source('line-maker');
    strict_1.default.deepEqual([
        maker.match(/\bd\.changes\b|\b(?:oldState|newState)\b/gu),
        maker.match(/SELECT[^\n]*/gu),
    ], [null, ['SELECT FROM platform.trust_business_change_documents d']], 'who made a line is told as more than yes or no');
    // WAITING-STOCK-1: the day and hour a line or its record was made, no more.
    const waiting = source('waiting-stock');
    strict_1.default.deepEqual([
        waiting.match(/\bd\.changes\b|\b(?:oldState|newState)\b/gu),
        waiting.match(/SELECT (?:min\()?d\.[^\n]*/gu),
    ], [
        null,
        [
            'SELECT min(d.recorded_at) AS made',
            'SELECT min(d.recorded_at) AS made',
        ],
    ], 'the order of waiting lines reads more of a change document than its time');
    // HISTORY-1: the one reader that shows values. It takes them out in one
    // place, and only after asking whether this person's own read of the record,
    // or of the line, answers with that very field. A line's value on its
    // header's document is asked of the line; record-changes.test.ts and
    // change-history.test.ts prove both, and two controls remove the question.
    const listed = source('record-changes-read');
    strict_1.default.equal(listed.match(/\b(?:oldState|newState)\.value \?\? null/gu)?.length, 2, 'the list of changes takes values out in a second place');
    strict_1.default.ok(listed.indexOf('!subject.readable.has(fieldId) ||') <
        listed.indexOf('from: oldState.value ?? null') &&
        listed.includes('!subject.readable.has(fieldId) ||'), 'the list of changes takes a value out before asking for the right');
    // BUY-FROM-LIST-1: an order's ID and the instant of its first document.
    strict_1.default.doesNotMatch(source('buying-orders'), /\bchanges\b/u);
    // NUMBER-OWN-1: the instant of a record's first document, no value.
    const given = source('give-numbers');
    strict_1.default.doesNotMatch(given, /\bchanges\b/u);
    strict_1.default.match(given, /SELECT min\(d\.recorded_at\) AS made\n\s+FROM platform\.trust_business_change_documents d\n/u);
    // LOT-SERIAL-2: which document moved a number: its type and ID, no value.
    strict_1.default.doesNotMatch(source('stock-number-trace'), /\bchanges\b/u);
    // STEPS-2: which documents a press posted: their operation, no value.
    strict_1.default.doesNotMatch(source('step-postings'), /\bchanges\b/u);
    // LOST-UNIT-1B: which press, its key, person and moment, no value.
    strict_1.default.doesNotMatch(source('press-steps'), /\bchanges\b/u);
    // LOST-UNIT-2: which press was faster, its person and moment, no value, and
    // only after this person's own read of the record answered.
    const told = source('press-told');
    strict_1.default.doesNotMatch(told, /\bchanges\b/u);
    const since = told.slice(told.indexOf('async changedSince('));
    const asks = 'if (!(await recordSeen(view, company, record))) return null;\n      const context';
    strict_1.default.ok(since.includes(asks) &&
        since.indexOf(asks) <
            since.indexOf('FROM platform.trust_business_change_documents') &&
        told.includes('({ recordId }) => recordId === record.recordId) ?? null'), 'who pressed first is told before asking for the right to the record');
    // RETURN-CREDIT-1: when a credit was issued, and whether a line has a first
    // document of its own: its keys and the instant, no value.
    strict_1.default.doesNotMatch(source('return-credit-plan'), /\bchanges\b/u);
    // PUBLISH-SPEED-3-CLEANUP, moved by PUBLISH-RETRY-1 out of release
    // verification into verification-leftovers.ts (BATCH-249): the probe
    // leftover check takes from a change document only whether it archives the
    // record (one fixed containment) and the legalEntityId it sets; the raw
    // `changes` column never comes back.
    const verification = source('verification-leftovers');
    strict_1.default.match(verification, /const ARCHIVES = `'\[\{"fieldId": "archiveStatus", "newState": \{"state": "VALUE", "value": true\}\}\]'::jsonb`;/u);
    strict_1.default.deepEqual(verification.match(/\bd\.changes\b[^\n]*/gu), ['d.changes @> ${ARCHIVES} AS archives,', 'd.changes) AS c'], 'release verification reads a change document’s values elsewhere');
    strict_1.default.match(verification, /FROM jsonb_array_elements\(d\.changes\) AS c\n\s+WHERE c->>'fieldId' = 'legalEntityId'\n\s+LIMIT 1\) AS legal_entity_id,/u, 'release verification returns more than a probe record’s archive flag and legal entity');
    strict_1.default.equal(verification.match(/\bchanges\b(?=\s*(?:,|FROM|$))/gmu), null, 'release verification returns a change document’s raw changes');
    // AGEING-STATEMENTS-1 (BATCH-253): the open accounts page takes one value
    // from a change document, the new state of the item's own lifecycle field,
    // chosen by a parameter; the raw `changes` never come back.
    const accounts = source('open-accounts');
    strict_1.default.deepEqual(accounts.match(/\.changes\b[^\n]*/gu), ['.changes) c'], 'the open accounts page reads a change document’s values elsewhere');
    strict_1.default.match(accounts, /\(SELECT c#>>'\{newState,value\}' FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c->>'fieldId'=\$5 LIMIT 1\) AS state,/u, 'the open accounts page returns more than one declared field');
    strict_1.default.match(accounts, /^\s+auditFieldId\(stateFieldId\),$/mu);
    // MERGE-RECORDS-1: a merge reads back only the two values it wrote itself,
    // from the documents that carry them: where the duplicate leads and its
    // stock posting. The raw `changes` never come back.
    const merges = source('record-merge-state');
    strict_1.default.deepEqual(merges.match(/\.changes\b[^\n]*/gu), [
        '.changes) c) merged',
        `.changes @> '[{"fieldId":"mergedInto"}]'::jsonb`,
        // Whether a record was merged at all: no value comes back.
        `.changes @> '[{"fieldId":"mergedInto"}]'::jsonb`,
        // Whether goods that came back went on from it: no value comes back.
        '.changes @> $4::jsonb LIMIT 1`,',
    ], 'a merge reads a change document’s values elsewhere');
    strict_1.default.deepEqual([...merges.matchAll(/c->>'fieldId'='(\w+)'/gu)].map((m) => m[1]), ['mergedInto', 'mergedStock'], 'a merge returns more than where a duplicate leads');
    // INVOICE-WORDS-1: the issue fence asks which fields of a drafted line
    // changed since it was billed. The database compares the values; only the
    // names of the changed fields come back.
    const words = source('supplied-line-words');
    strict_1.default.deepEqual(words.match(/\.changes\b[^\n]*/gu), ['.changes) c', '.changes) c', '.changes) c', '.changes) c'], 'the issue fence reads a change document’s values elsewhere');
    // SALES-TAX-T3A: the fourth asks which fields were blank before the change
    // (a tax code a person had to type). Names of fields too, never a value.
    strict_1.default.match(words, /AS fields,\n\s+array\(SELECT c->>'fieldId' FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c#>>'\{oldState,state\}' IN \('CLEARED','ABSENT'\)\n\s+OR c#>>'\{oldState,state\}' = 'VALUE' AND c#>>'\{oldState,value\}' = ''\) AS blank\n\s+FROM platform\.trust_business_change_documents d\n/u, 'the issue fence returns more than the names of fields that were blank');
    // Its two comparisons answer with a line’s ID, and with a count and a yes.
    strict_1.default.deepEqual(words.match(/client\.query<\{ (?:line_id|told)[^}]*\}>/gu), [
        'client.query<{ line_id: string }>',
        'client.query<{ told: string; moved: boolean }>',
    ]);
    strict_1.default.match(words, /`SELECT DISTINCT a\.line_id\n\s+FROM jsonb_to_recordset\(/u);
    strict_1.default.match(words, /`SELECT count\(DISTINCT d\.revision\)::text AS told,\n\s+coalesce\(bool_or\(EXISTS \(\n/u);
    strict_1.default.match(words, /`SELECT d\.record_id, d\.revision::text,\n\s+array\(SELECT c->>'fieldId' FROM jsonb_array_elements\(d\.changes\) c\n/u, 'the issue fence returns more than the names of changed fields');
    // HOURS-TO-BILL-1: billing approved time asks when a record entered its
    // approved state: the new state of its own lifecycle field, chosen by a
    // parameter, and the second it was recorded; nothing else comes back.
    const billed = source('docgen-time');
    strict_1.default.deepEqual(billed.match(/\.changes\b[^\n]*/gu), ['.changes) c'], 'billing time reads a change document’s values elsewhere');
    strict_1.default.match(billed, /`SELECT c#>>'\{newState,value\}' AS state,\n\s+floor\(extract\(epoch FROM d\.recorded_at\)\)::text AS second\n\s+FROM platform\.trust_business_change_documents d\n/u, 'billing time returns more than one declared field');
    strict_1.default.match(billed, / AND c->>'fieldId'=\$5\n/u);
    strict_1.default.match(billed, /auditFieldId\(stateFieldId\)\]/u);
    // SMALL-GAPS-275: “Ready to bill” compares the stage field, chosen by a
    // parameter, with the stages the owner named, and answers with the record's
    // ID and an instant.
    const ready = source('unbilled-lines-read');
    strict_1.default.deepEqual([
        ready.match(/\bd\.changes\b[^\n]*/gu),
        ready.match(/c->>'fieldId'[^\n]*/gu),
    ], [['d.changes) c'], ["c->>'fieldId'=$5"]], 'Ready to bill reads a change document’s values elsewhere');
    strict_1.default.match(ready, /`SELECT r\.id, to_char\(coalesce\(came\.at, made\.at\) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS\.US"Z"'\) AS since\n\s+FROM unnest/u, 'Ready to bill returns something of a change document but an instant');
    // CANCELLED-CHARGES-1: of the one field that is the stage it answers with the
    // moment of a change and what kind of stage it led to, never the value; of
    // the link of a line, which record it left and when, for its own reads only.
    const calledOff = source('called-off-times');
    strict_1.default.deepEqual([
        calledOff.match(/\bd\.changes\b[^\n]*/gu),
        calledOff.match(/c->>'fieldId'[^\n]*/gu),
        calledOff.match(/\b(?:oldState|newState)\b[^\n]*/gu),
    ], [
        ['d.changes) c', 'd.changes) c'],
        ["c->>'fieldId'=$5", "c->>'fieldId'=$5"],
        [
            "newState,value}'=ANY($6::text[]) THEN 'off'",
            "newState,value}'=ANY($7::text[]) THEN 'closed' ELSE 'on' END AS \"to\"",
            "oldState,value}' AS was",
            "oldState,value}' IS NOT NULL",
        ],
    ], 'when a record was cancelled says more of a change document');
    // SMALL-GAPS-275: the next number of a series looks at one field, the number
    // itself, chosen by a parameter, in documents that made a move, and answers
    // with the highest one of each company. Its caller gives the next one.
    const series = source('module-runtime-interpreter');
    strict_1.default.equal(series.match(/trust_business_change_documents/gu)?.length, 1);
    strict_1.default.deepEqual([
        series.match(/\bd\.changes\b[^\n]*/gu),
        series.match(/\b[cm]->>'fieldId'[^\n]*/gu),
    ], [
        ['d.changes) c', 'd.changes) m'],
        ["c->>'fieldId' = $5", "m->>'fieldId' = $6)"],
    ], 'the next number reads a change document’s values elsewhere');
    strict_1.default.match(series, /`SELECT r\.company, max\(n\.digits::numeric\)::text AS highest\n\s+FROM unnest/u, 'the next number returns something of a change document but the highest');
    // STEPS-1: a repeated request says again which step stayed undone: the one
    // member its own action stored under that step's ID, chosen by a parameter.
    const undone = source('step-notes');
    strict_1.default.deepEqual(undone.match(/\.changes\b[^\n]*/gu), ['.changes) WITH ORDINALITY c(value, at)', '.changes) c(value)'], 'the notes of a step read a change document’s values elsewhere');
    strict_1.default.match(undone, /`SELECT c\.value#>'\{newState,value,undone\}' AS undone\n\s+FROM platform\.trust_business_change_documents d,\n/u, 'the notes of a step return more than what stayed undone');
    strict_1.default.match(undone, / AND c\.value->>'fieldId'=ANY\(\$4::text\[\]\)\n/u);
    // LOST-SAYS-1: an undo asks how the steps of a press ended and on which
    // record: those two members under the steps' own IDs, and no value beside.
    strict_1.default.match(undone, /`SELECT c\.value->>'fieldId' AS field,c\.value#>>'\{newState,value,outcome\}' AS outcome,\n\s+c\.value#>>'\{newState,value,targetRecordId\}' AS record\n\s+FROM/u, 'an undo reads more than how a step ended and on which record');
    strict_1.default.match(undone, / AND c\.value->>'fieldId'=ANY\(\$4::text\[\]\) AND c/u);
    const keys = new Set([
        'tenant_id',
        'environment_id',
        'change_document_id',
        'invocation_id',
        'release_id',
        'release_content_hash',
        'domain_event_id',
        'outbox_id',
        'action_id',
        'record_type',
        'record_id',
        'execution_principal_id',
    ]);
    // OWNER-COUNT-1 (COUNT-BOOKS-1): a count's Review asks only which transaction last changed
    // one declared field of a line. It returns the record and that transaction,
    // and tests `changes` for the field's ID alone: no recorded value.
    const counting = source('stock-count-route');
    strict_1.default.deepEqual(counting.match(/\bd\.changes\b[^\n]*/gu), ['d.changes) c'], 'a stock count reads a change document’s values elsewhere');
    strict_1.default.match(counting, /SELECT DISTINCT ON \(d\.record_id\) d\.record_id AS line, d\.writer_xid::text AS xid\n\s+FROM platform\.trust_business_change_documents d\n[^`]*AND EXISTS \(SELECT FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c->>'fieldId' = \$5\)\n\s+ORDER BY d\.record_id, d\.revision DESC`/u, 'a stock count returns more than who changed a field when');
    strict_1.default.deepEqual(counting.match(/\bc->[^\n]*/gu), ["c->>'fieldId' = $5)"], 'a stock count reads more than a changed field’s ID');
    for (const file of files.slice(files.indexOf('packages/postgres-provider/src/verification-leftovers.ts'))) {
        const read = [
            ...(0, node_fs_1.readFileSync)(file, 'utf8').matchAll(/\bchange\.([a-z_]+)\b(?!\s*\()/gu),
        ]
            .map((match) => match[1])
            .filter((column) => !['old', 'new'].includes(column));
        strict_1.default.deepEqual(read.filter((column) => !keys.has(column)), [], `a change document's values reach a reader in ${file}`);
    }
    const condition = (0, node_fs_1.readFileSync)('db/migrations/0098_condition_trigger_states.sql', 'utf8');
    strict_1.default.match(condition, /WHERE audit \? \(change->>'fieldId'\)\)/u);
    strict_1.default.match(condition, /GRANT EXECUTE ON FUNCTION platform\.workflow_condition_documents\(text, uuid, uuid, bigint, uuid, bigint\)\n {2}TO north_star_workflow_worker;/u);
});
(0, node_test_1.default)('G16-S2 fix round 3: no approved change writes a header with lines (its edit holds only in the first state, where no change approval applies)', () => {
    const { authored } = (0, linked_reads_s2_fixture_js_1.linkedReadsWithWriters)();
    const update = authored.operations.find((operation) => operation.operationId === (0, line_totals_fixture_js_1.op)('update'));
    strict_1.default.deepEqual(update.precondition.value.value, `${line_totals_fixture_js_1.NS}:state.custom_rental_contract_draft`);
    const gate = (whileIn) => (0, linked_reads_s2_fixture_js_1.applyMembers)([
        {
            kind: 'requireApproval',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            changes: true,
            whileIn: [whileIn],
        },
    ], authored);
    const first = gate('Draft');
    strict_1.default.equal(first.status === 'refused' && first.message, 'Name the lifecycle states, other than the first, in which edits need an approval.');
    // A later state may be named, but no edit of the header holds there.
    strict_1.default.equal(gate('Released').status, 'applied');
});
(0, node_test_1.default)('BATCH-262: a header with lines whose edits are approved in a later stage does not compile, and no owner gets there another way', () => {
    const sentence = 'What was approved, posted, signed or decided is never edited afterwards, so Rental contract cannot have both editing while it is “Released” and the approval of “Release”: take one of the two away.';
    // The shape Customize cannot make: the edit held open in every stage.
    const forced = (0, linked_reads_s2_fixture_js_1.linkedReadsWithApprovedChanges)();
    const compiled = (0, line_totals_fixture_js_1.compileRental)(forced.authored, forced.permissionBindings);
    strict_1.default.deepEqual(compiled.status === 'compiled'
        ? 'compiled'
        : compiled.diagnostics.map((entry) => [entry.path, entry.rule]), [['$.operations.precondition', sentence]], 'an approved change may write a header with lines');
    // Without the approval of the move, the approval of the edits is named.
    const alone = structuredClone(forced.authored);
    for (const machine of alone.stateMachines)
        for (const move of machine.transitions)
            if (machine.entity.targetId === linked_reads_s2_fixture_js_1.CONTRACT)
                delete move.approval;
    const edits = (0, line_totals_fixture_js_1.compileRental)(alone, forced.permissionBindings);
    strict_1.default.deepEqual(edits.status === 'compiled'
        ? 'compiled'
        : edits.diagnostics.map((entry) => entry.rule), [
        sentence.replace('the approval of “Release”', 'the approval of its edits'),
    ], 'an approved change may write a header with lines');
    // The approval first and the lines after it: the lines close the stage.
    const [type, lines] = [`${line_totals_fixture_js_1.NS}:entity.custom_jobs`, 'Parts'];
    const parse = (patches) => patches.map((patch) => customization.CustomizationPatchSchema.parse(patch));
    const job = customization.applyCustomizationPatches((0, linked_reads_s2_fixture_js_1.linkedReadsPatched)(), parse([
        {
            kind: 'addRecordType',
            label: 'Jobs',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'declareLifecycle',
            entity: type,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Released' }],
            transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
        },
        {
            kind: 'requireApproval',
            entity: type,
            changes: true,
            whileIn: ['Released'],
        },
    ]));
    strict_1.default.ok(job.status === 'applied', JSON.stringify(job));
    const withLines = customization.applyCustomizationPatches(job.authored, parse([
        {
            kind: 'addLineTable',
            entity: type,
            label: lines,
            fields: [{ label: 'Part', type: 'text' }],
        },
    ]));
    strict_1.default.ok(withLines.status === 'applied', JSON.stringify(withLines));
    /** The stages, past the first, in which a header with lines is edited. */
    const open = (authored) => {
        const headers = new Set(authored.relations
            .filter((link) => link.ownership === 'parentScopedChild')
            .map((link) => link.targetEntity.targetId));
        return authored.stateMachines
            .filter((machine) => headers.has(machine.entity.targetId))
            .map((machine) => {
            const entity = machine.entity.targetId;
            const edit = authored.operations.find(({ effect }) => effect.kind === 'updateRecordEffect' &&
                effect.entity.targetId === entity);
            const [app, local] = String(machine.machineId).split(':');
            return [
                entity.split(':entity.')[1],
                machine.states
                    .filter(({ stateId }) => stateId !== machine.initialState.targetId &&
                    !(0, document_posting_js_1.guardRefusesState)(edit.precondition, `${app}:derived_state_field.${local}`, String(stateId)))
                    .map(({ label }) => label),
            ];
        })
            .sort();
    };
    // Nor a shipped one: each is edited in its first stage alone, and Customize
    // neither adds a stage to it nor opens one.
    strict_1.default.deepEqual(open(withLines.authored), [
        ['bookkeeping_draft', []],
        ['custom_jobs', []],
        ['purchase_order', []],
        ['sales_order', []],
    ]);
});
