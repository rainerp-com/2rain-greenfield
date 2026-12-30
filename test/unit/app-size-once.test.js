"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APP-SIZE-1, cure 1: work on the whole design is done once per release, and
 * nobody sees another release, another person or a gap because of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const item_costs_js_1 = require("../../packages/runtime/src/item-costs.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const PERSON = (n) => `c3000000-0000-4000-8000-00000000000${String(n)}`;
const frozen = (value) => {
    if (typeof value === 'object' && value !== null) {
        Object.values(value).forEach(frozen);
        Object.freeze(value);
    }
    return value;
};
const projection = (family, payload) => ({
    artifactRoot: 'c'.repeat(64),
    familyId: family,
    instanceId: `northstar.test:projection.${family.split('.').at(-1)}`,
    payload,
    payloadSchemaVersion: 'v',
    semanticDigest: 'd'.repeat(64),
});
const families = request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES;
const ITEM_QUERY = {
    queries: [{ sourceEntityId: (0, three_in_one_setup_js_1.entity)('item') }],
};
/** One load of a release; every load is a set of its own, as a fill makes it. */
const loaded = (formulaRule, { admit = true } = {}) => {
    const projections = frozen({
        agent: projection(families.agent, {}),
        catalog: projection(families.catalog, {}),
        ...(formulaRule
            ? {
                formulaRule: projection('northstar.compiler:projection-family.formula-rule', structuredClone(formulaRule)),
            }
            : {}),
        operation: projection(families.operation, { operations: [] }),
        query: projection(families.query, structuredClone(ITEM_QUERY)),
        surface: projection(families.surface, { surfaces: [] }),
    });
    if (admit)
        (0, request_runtime_view_js_1.admitImmutableProjections)(projections);
    return {
        environmentId: 'c2000000-0000-4000-8000-000000000002',
        pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
        projections,
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'c8000000-0000-4000-8000-000000000008',
        },
        tenantId: 'c1000000-0000-4000-8000-000000000001',
    };
};
async function opened(definition, person = 1) {
    const { tenantId, environmentId } = definition;
    let issued;
    await new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => Object.freeze({ environmentId, principalId: PERSON(person), tenantId })), { load: async () => definition }, {
        authorize: async () => ({
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'v',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'v' }),
    }).run({}, (view) => {
        issued = view;
    });
    return issued;
}
(0, node_test_1.default)('the requests of one loaded release share its text, each with a person and a request of its own', async () => {
    const release = loaded();
    const [one, two] = [await opened(release, 1), await opened(release, 2)];
    for (const family of [
        'agent',
        'catalog',
        'operation',
        'query',
        'surface',
    ])
        strict_1.default.equal(one.projections[family].payload, release.projections[family].payload, 'a request copied the release');
    strict_1.default.notEqual(one, two);
    strict_1.default.deepEqual([one.principalId, two.principalId], [PERSON(1), PERSON(2)]);
    strict_1.default.notEqual(one.requestId, two.requestId);
    strict_1.default.throws(() => {
        one.projections.surface.payload.surfaces.push({});
    }, TypeError);
});
(0, node_test_1.default)('a set that can still change is not shared: it is refused, or each request has its own copy', async () => {
    const open = loaded(undefined, { admit: false }).projections;
    const query = { ...open.query, payload: { queries: [{}] } };
    Object.freeze(query.payload);
    strict_1.default.throws(() => (0, request_runtime_view_js_1.admitImmutableProjections)(Object.freeze({ ...open, query: Object.freeze(query) })), /must contain only immutable JSON values/u);
    const release = loaded(undefined, { admit: false });
    const [one, two] = [await opened(release), await opened(release)];
    strict_1.default.notEqual(one.projections.query.payload, two.projections.query.payload);
    strict_1.default.notEqual(one.projections.query.payload, release.projections.query.payload);
});
(0, node_test_1.default)('a go-live that only adds “price minus cost” withholds it at once', async () => {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, item_cost_people_js_1.applicationShowingCosts)());
    const formulas = (0, serving_gateways_js_1.projectionBinding)(application.compiled, index_js_3.PROJECTION_FAMILY_IDS.formulaRule).payload;
    const before = (0, item_costs_js_1.itemCostFieldIds)(await opened(loaded()));
    strict_1.default.ok(before.has(item_cost_people_js_1.costField));
    strict_1.default.ok(!before.has(item_cost_people_js_1.marginField));
    strict_1.default.ok((0, item_costs_js_1.itemCostFieldIds)(await opened(loaded(formulas))).has(item_cost_people_js_1.marginField), 'a figure worked out from the cost is shown after the go-live');
    // And rolled back, the old release says what it said.
    strict_1.default.ok(!(0, item_costs_js_1.itemCostFieldIds)(await opened(loaded())).has(item_cost_people_js_1.marginField));
});
/** A company with stages, lines, links and buttons between its types, so the
 * offers try many pairs. */
const company = () => {
    const [visits, jobs] = [(0, three_in_one_setup_js_1.entity)('custom_visits'), (0, three_in_one_setup_js_1.entity)('custom_jobs')];
    const named = { label: 'Name', type: 'text', required: true };
    const type = (label, own) => [
        (0, three_in_one_setup_js_1.recordType)(label, [
            named,
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Due on', type: 'date' },
        ]),
        (0, three_in_one_setup_js_1.link)(own, 'Customer', (0, three_in_one_setup_js_1.entity)('party')),
        {
            kind: 'declareLifecycle',
            entity: own,
            initial: 'New',
            states: [{ label: 'New' }, { label: 'Done', role: 'success' }],
            transitions: [{ label: 'Finish', from: 'New', to: 'Done' }],
        },
        {
            kind: 'addLineTable',
            entity: own,
            label: 'Lines',
            fields: [named, { label: 'Quantity', type: 'decimal', scale: 2 }],
        },
    ];
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        {
            name: 'Two record types',
            draft: () => (0, three_in_one_setup_js_1.set)([
                ...type('Visits', visits),
                ...type('Jobs', jobs),
                (0, three_in_one_setup_js_1.link)(jobs, 'Visit', visits, false),
            ]),
        },
    ]);
    return (0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(authored));
};
const plain = (value) => JSON.parse(JSON.stringify(value));
(0, node_test_1.default)('what Customize offers is whole on a frozen release, and trying the pairs changes nothing of it', () => {
    const text = company();
    const said = [];
    const error = console.error;
    console.error = (...words) => void said.push(words[0]);
    try {
        // A write that is forgotten throws here, and hides its form.
        const { targets, whole } = (0, index_js_2.readOffers)((0, index_js_1.parseNormalizedApplicationPackageJson)(new TextEncoder().encode(text)));
        strict_1.default.deepEqual(said, []);
        strict_1.default.ok(whole);
        strict_1.default.ok(targets.documentGenerations?.length, 'no button is offered');
        strict_1.default.ok(targets.boards?.length, 'no board is offered');
        // And here it would show: this design can be written.
        const open = JSON.parse(text);
        strict_1.default.deepEqual(plain((0, index_js_2.customizationTargets)(open)), plain(targets));
        strict_1.default.equal((0, index_js_1.canonicalize)(open), text, 'an offer wrote into the design');
        // Shared by everybody who opens the page, so nobody can change it.
        strict_1.default.throws(() => {
            targets.lists.push({});
        }, TypeError);
    }
    finally {
        console.error = error;
    }
});
(0, node_test_1.default)('offers with a form that could not be read are said to be so, and are not kept', () => {
    // A design that does not bind: its lists of what can be billed are left out.
    const definition = JSON.parse(company());
    delete definition.modules;
    const error = console.error;
    console.error = () => undefined;
    try {
        strict_1.default.equal((0, index_js_2.readOffers)(definition).whole, false);
    }
    finally {
        console.error = error;
    }
});
