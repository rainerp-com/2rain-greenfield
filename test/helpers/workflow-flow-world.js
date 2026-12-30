"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.companyOf = exports.state = exports.relation = exports.field = exports.query = exports.operation = exports.entity = void 0;
exports.flowDesign = flowDesign;
exports.flowRelease = flowRelease;
exports.flowView = flowView;
/**
 * CODE-FLOW-1: two trades of made-up record types that no code names. Zibbets
 * go on outings (a rental); quillons are cut, welded and probed (a workshop).
 * Everything goes through the Customize kinds an owner uses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const engines_in_use_js_1 = require("../../packages/canonical-model/src/engines-in-use.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const company_rule_fixture_js_1 = require("./company-rule-fixture.js");
const id = (local) => `northstar.app:${local}`;
const entity = (type) => id(`entity.custom_${type}`);
exports.entity = entity;
const operation = (local) => id(`operation.custom_${local}`);
exports.operation = operation;
const query = (local) => id(`query.custom_${local}`);
exports.query = query;
const field = (local) => id(`field.custom_${local}`);
exports.field = field;
const relation = (local) => id(`relation.custom_${local}`);
exports.relation = relation;
const state = (local) => id(`state.custom_${local}`);
exports.state = state;
/** The parameter that holds the company of a read. */
const companyOf = (local) => id(`parameter.custom_${local}_legal_entity_scope`);
exports.companyOf = companyOf;
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (owner, label, target) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(owner),
    label,
    target: (0, exports.entity)(target),
});
const stages = (owner, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, exports.entity)(owner),
    initial: moves[0][0],
    states: [...new Set(moves.flatMap(([from, to]) => [from, to]))].map((label) => ({ label })),
    transitions: moves.map(([from, to, label, cancels]) => ({
        from,
        to,
        label,
        ...(cancels && { cancels: true }),
    })),
});
const number = (label) => ({ label, type: 'decimal', scale: 2 });
/** The types and buttons of both trades, as their owners draw them. */
function flowDesign() {
    return [
        type('Zibbet', []),
        stages('zibbet', [
            ['Ready', 'In service', 'Needs service'],
            ['In service', 'Ready', 'Service done'],
        ]),
        type('Outing', [
            number('Hours used'),
            number('Levy quantity'),
            number('Levy price'),
            { label: 'Back on', type: 'date' },
        ]),
        link('outing', 'Zibbet', 'zibbet'),
        stages('outing', [
            ['Out', 'Back', 'Came back'],
            ['Back', 'Out', 'Reopen'],
            ['Back', 'Called off', 'Call off', 'cancels'],
        ]),
        type('Levy', [
            number('Quantity'),
            number('Price'),
            { label: 'Charged on', type: 'date' },
        ]),
        link('levy', 'Outing', 'outing'),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Raise levy',
            source: (0, exports.entity)('outing'),
            target: {
                kind: 'create',
                entity: (0, exports.entity)('levy'),
                backLink: (0, exports.relation)('levy_outing'),
                header: [
                    ['outing_name', 'levy_name'],
                    ['outing_levy_quantity', 'levy_quantity'],
                    ['outing_levy_price', 'levy_price'],
                    ['outing_back_on', 'levy_charged_on'],
                ].map(([from, to]) => ({ from: (0, exports.field)(from), to: (0, exports.field)(to) })),
                repeat: 'once',
            },
        },
        type('Quillon', [number('Weight'), { label: 'Promised', type: 'date' }]),
        stages('quillon', [
            ['Cut', 'Welded', 'Weld'],
            ['Welded', 'Probed', 'Pass'],
            ['Welded', 'Cut', 'Send back'],
        ]),
        // A quillon is promised for a day; until it is welded it can be late.
        {
            kind: 'declareStepDeadline',
            entity: (0, exports.entity)('quillon'),
            state: (0, exports.state)('quillon_cut'),
            dayField: (0, exports.field)('quillon_promised'),
        },
        type('Probe', [number('Reading')]),
        link('probe', 'Quillon', 'quillon'),
    ];
}
function flowRelease(more = []) {
    const applied = (0, index_js_1.applyCustomizationPatches)((0, company_rule_fixture_js_1.hireBase)(), [
        ...flowDesign(),
        ...more,
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 900));
    const { authored } = applied;
    return { authored, compiled: (0, company_rule_fixture_js_1.hireRelease)(authored) };
}
const uuid = (last) => `00000000-0000-4000-8000-0000000000${String(last)}`;
/** A view of the release without a database; the policy is not asked here. */
function flowView(release) {
    const { compiled, normalizedDefinitionBytes } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
    // As the service works it out whenever it loads a release.
    const engines = (0, engines_in_use_js_1.enginesInUse)(JSON.parse(new TextDecoder().decode(normalizedDefinitionBytes)));
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: uuid(10),
        principalId: uuid(11),
        tenantId: uuid(12),
    })), {
        load: async ({ environmentId, tenantId }) => ({
            environmentId,
            tenantId,
            pointer: { fence: 1, pointerId: uuid(13) },
            projections: (0, compiler_js_1.partyRuntimeProjections)(compiled),
            ...(engines && { engines }),
            release: { contentHash: compiled.releaseRoot, releaseId: uuid(14) },
        }),
    }, {
        authorize: async () => ({
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'fixture',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'fixture' }),
    }).run({}, async (view) => view);
}
