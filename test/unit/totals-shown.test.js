"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TOTALS-SHOWN-1: a total an owner adds is seen: on a record page that has an
 * arrangement of its own, under the lines it adds up, and in the list. One
 * function places every added value; a design from before keeps its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const layout_js_1 = require("../../packages/canonical-model/src/layout.js");
const constants_js_1 = require("../../packages/canonical-model/src/constants.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const layout_revision_js_1 = require("../../packages/customization/src/layout-revision.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const field_value_format_js_1 = require("../../apps/web/src/field-value-format.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const ratio_draft_js_1 = require("../../packages/customization/src/ratio-draft.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const helpers_js_1 = require("../compiler/helpers.js");
const rollups_nested_fixture_js_1 = require("../helpers/rollups-nested-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const member = (value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: line_totals_fixture_js_1.CONTRACT,
    value,
});
const total = (extra = {}) => member({
    kind: 'total',
    label: 'Order total',
    relationId: line_totals_fixture_js_1.PARENT,
    operator: 'sum',
    aggregandFieldId: derived_chains_fixture_js_1.LINE_AMOUNT,
    ...extra,
});
const CURRENCY_FIXED = member({ kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.h)('currency') });
const BOTH = { showOn: ['page', 'list'] };
/** The fixture's design with its currency fixed and its line amount worked
 * out, which a total of it needs. */
const base = applied((0, derived_chains_fixture_js_1.chainPatchedAuthored)(), CURRENCY_FIXED, derived_chains_fixture_js_1.DRAFTED_CHAIN.patches[1]);
function applied(authored, ...patches) {
    const outcome = (0, index_js_3.applyCustomizationPatches)(authored, patches.map((patch) => index_js_3.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
}
const surface = (authored, role) => authored.surfaces.find((s) => String(s.surfaceId).endsWith(`custom_rental_contract_${role}`));
const pageOf = (authored) => surface(authored, 'detail').composition;
const listOf = (authored) => surface(authored, 'list').list;
const words = (from, to) => (0, index_js_3.renderReleaseDiff)({
    diff: { changes: [] },
    from: from,
    storage: [],
    to: to,
}).text;
(0, node_test_1.default)('a change drafted before the choice existed shows the total nowhere, keeps every surface byte, and the approver now reads so', () => {
    const old = applied(base, total());
    strict_1.default.equal((0, index_js_1.canonicalize)(old.surfaces), (0, index_js_1.canonicalize)(base.surfaces), 'an old change replays to other bytes');
    strict_1.default.match(words(base, old), /“Order total” is shown on no page and in no list yet/u);
});
(0, node_test_1.default)('a total stands under its lines on an arranged page and in the list; the reader floor and the approver’s text say so', () => {
    const to = applied(base, total(BOTH));
    const page = pageOf(to);
    const column = page.fields.at(-1);
    strict_1.default.equal(column.field, (0, line_totals_fixture_js_1.h)('order_total'));
    strict_1.default.deepEqual(page.children[0].totals, [column.columnId]);
    const listed = listOf(to);
    strict_1.default.deepEqual(listed.columns.at(-1), {
        columnId: 'northstar.app:list_column.custom_rental_contract_order_total',
        field: (0, line_totals_fixture_js_1.h)('order_total'),
        label: 'Order total',
        orderKey: listed.columns.at(-2).orderKey + 10,
        priority: listed.columns.length - 1,
        role: 'value',
        sortable: false,
        total: {
            query: {
                kind: 'queryReference',
                schemaVersion: 'v6',
                targetId: (0, line_totals_fixture_js_1.query)('get'),
            },
        },
    });
    strict_1.default.equal(listed.pageSize, 25);
    const compiled = (0, line_totals_fixture_js_1.compileRental)(to);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    strict_1.default.ok(floorOf(compiled) >= constants_js_1.SHOWN_TOTAL_SURFACE_READER);
    const without = (0, line_totals_fixture_js_1.compileRental)(applied(base, total()));
    strict_1.default.ok(without.status === 'compiled');
    strict_1.default.ok(floorOf(without) < constants_js_1.SHOWN_TOTAL_SURFACE_READER);
    const text = words(base, to);
    strict_1.default.match(text, /“Order total” stands on the “[^”]+” page, under “Lines”/u);
    strict_1.default.match(text, /in the “[^”]+” list, which then shows at most 25 rows/u);
});
const floorOf = (compiled) => {
    strict_1.default.ok(compiled.status === 'compiled');
    return compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
};
(0, node_test_1.default)('a formula over totals stands under the same lines; one place alone, or none, is kept', () => {
    const chain = applied(base, total({ showOn: [] }), member({
        kind: 'derivedTotal',
        label: 'With freight',
        scale: 2,
        expression: {
            kind: 'arithmetic',
            operator: 'add',
            left: { kind: 'value', label: 'Order total' },
            right: { kind: 'field', fieldId: derived_chains_fixture_js_1.FREIGHT },
        },
        showOn: ['page'],
    }));
    strict_1.default.deepEqual(pageOf(chain).children[0].totals, [
        'northstar.app:column.custom_rental_contract_with_freight',
    ]);
    strict_1.default.equal((0, index_js_1.canonicalize)(listOf(chain)), (0, index_js_1.canonicalize)(listOf(base)), 'a list nobody ticked changed');
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(chain).status, 'compiled');
});
(0, node_test_1.default)('a live total shown nowhere is placed without being made again, to the same bytes as one placed at first', () => {
    const live = applied(base, total());
    const targets = (0, index_js_3.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(live));
    strict_1.default.deepEqual(targets.unshownTotals?.map(({ label, missing }) => ({ label, missing })), [{ label: 'Order total', missing: ['page', 'list'] }]);
    const placed = applied(live, member({ kind: 'show', label: 'Order total', ...BOTH }));
    strict_1.default.equal((0, index_js_1.canonicalize)(placed), (0, index_js_1.canonicalize)(applied(base, total(BOTH))), 'placing it later is another design');
    const again = (0, index_js_3.applyCustomizationPatches)(placed, [
        index_js_3.CustomizationPatchSchema.parse(member({ kind: 'show', label: 'Order total', showOn: ['page'] })),
    ]);
    strict_1.default.ok(again.status === 'refused' &&
        again.message === '“Order total” is already shown there.', JSON.stringify(again));
    strict_1.default.equal((0, index_js_3.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(placed)).unshownTotals, undefined);
});
(0, node_test_1.default)('the approver reads which place a total loses, on the page or in the list', () => {
    const shown = applied(base, total(BOTH));
    const without = (change) => {
        const copy = structuredClone(shown);
        change(copy);
        (0, index_js_1.normalizeApplicationPackage)(copy);
        return words(shown, copy);
    };
    const offPage = (authored) => {
        pageOf(authored).fields.pop();
        delete pageOf(authored).children[0].totals;
    };
    const offList = (authored) => void listOf(authored).columns.pop();
    strict_1.default.match(without(offList), /“Order total” stands on the “[^”]+” page, under “Lines”\. It is no longer in the list\./u);
    strict_1.default.match(without(offPage), /“Order total” stands in the “[^”]+” list[^.]+\. It is no longer on the page\./u);
    strict_1.default.match(without((authored) => {
        offPage(authored);
        offList(authored);
    }), /“Order total” is shown on no page and in no list any more/u);
    strict_1.default.doesNotMatch(words(base, shown), /no longer/u);
});
(0, node_test_1.default)('the form and the assistant’s tool input make the same change', async () => {
    const targets = (0, index_js_3.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(base));
    let drafted;
    const service = {
        draft: (patch) => {
            drafted = patch;
            return Promise.resolve({ status: 'refused', code: 'STOP', message: '' });
        },
        status: () => Promise.resolve({ activeChain: [], patches: [], upgrades: [] }),
        targets: () => Promise.resolve(targets),
    };
    const screen = async (submission = null) => (await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', submission)).html;
    const html = await screen();
    strict_1.default.match(html, /Total of its lines/u);
    strict_1.default.match(html, /show:page" checked/u);
    strict_1.default.match(html, /show:list" checked/u);
    await screen({
        action: 'draft',
        kind: 'addLineTotal',
        offer: `${line_totals_fixture_js_1.PARENT} ${derived_chains_fixture_js_1.LINE_AMOUNT}`,
        label: 'Order total',
        showAsked: '1',
        'show:page': 'on',
        'show:list': 'on',
    });
    const form = index_js_3.CustomizationPatchSchema.parse(drafted);
    let calls = 0;
    const model = {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([total()]));
            calls += 1;
            return Promise.resolve({
                text: '',
                toolCalls: calls === 1
                    ? [{ id: 'c', input: total(), name: index_js_3.DRAFT_CUSTOMIZATION_TOOL }]
                    : [],
            });
        },
    };
    const asked = await (0, index_js_3.draftPatchFromRequest)(model, 'On rental contracts, the total of the amount of its lines, as Order total.', targets);
    strict_1.default.ok(asked.status === 'parsed', JSON.stringify(asked));
    strict_1.default.equal((0, index_js_1.canonicalize)(asked.patch), (0, index_js_1.canonicalize)(form));
    strict_1.default.equal((0, index_js_1.canonicalize)(applied(base, asked.patch)), (0, index_js_1.canonicalize)(applied(base, total(BOTH))));
});
const COLUMN = { field: (0, line_totals_fixture_js_1.h)('order_total'), columnId: 'c', label: 'Order total' };
const row = (recordId) => ({
    recordId,
    archived: false,
    entityId: line_totals_fixture_js_1.CONTRACT,
    revision: 1,
    values: {},
});
(0, node_test_1.default)('a person without the right sees no column and no zero, and is asked about once', async () => {
    let asked = 0;
    const read = (answer) => (0, surface_runtime_js_1.readListTotals)({
        fields: [COLUMN.field],
        records: [row('a'), row('b'), row('c')],
        byRecord: false,
        read: () => {
            asked += 1;
            return Promise.resolve().then(answer);
        },
        text: () => '0.00',
    });
    const refused = await read(() => {
        throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError((0, line_totals_fixture_js_1.query)('get'), {
            release: {},
        });
    });
    strict_1.default.equal(asked, 1, 'a missing right is asked about for every row');
    const list = {
        columns: [{ ...COLUMN, total: {} }],
        views: [],
    };
    const shown = (0, component_registry_js_1.withListTotals)(list, [row('a')], refused);
    strict_1.default.equal(shown.list.columns.length, 0);
    strict_1.default.match(shown.note, /Order total: not shown to you\./u);
    asked = 0;
    const withheld = await read(() => ({
        values: {},
        withheldFieldIds: [COLUMN.field],
    }));
    strict_1.default.equal(asked, 1);
    strict_1.default.deepEqual([...withheld.hidden], [COLUMN.field]);
});
(0, node_test_1.default)('one withheld total among others is named, never shown as a figure', async () => {
    const cells = await (0, surface_runtime_js_1.readListTotals)({
        fields: ['open', 'closed'],
        records: [row('a'), row('b')],
        byRecord: true,
        read: (record) => Promise.resolve({
            ...record,
            values: { open: '0', ...(record.recordId === 'b' && { closed: '7' }) },
            ...(record.recordId === 'a' && { withheldFieldIds: ['closed'] }),
        }),
        text: (record, field) => String(record.values[field]),
    });
    strict_1.default.deepEqual(cells.rows.get('a'), {
        open: '0',
        closed: { missing: 'not shown to you' },
    });
    strict_1.default.deepEqual(cells.rows.get('b'), { open: '0', closed: '7' });
    strict_1.default.equal(cells.hidden.size, 0);
});
(0, node_test_1.default)('money reads in the record’s own currency, a formula in the currency of its totals, a count and a ratio in none', () => {
    const money = {
        logicalType: 'money',
        currency: {
            kind: 'stored',
            fieldId: 'currency',
            via: 'parent',
            codes: ['CAD', 'USD'],
        },
    };
    const field = (fieldId) => ({ kind: 'field', fieldId });
    const divide = (left, right) => ({
        kind: 'arithmetic',
        operator: 'divide',
        left: field(left),
        right: field(right),
        scale: 2,
        rounding: 'halfAwayFromZero',
    });
    const measures = (0, field_value_format_js_1.measuresOfTotals)([
        {
            rollups: [
                { fieldId: 'total', aggregandFieldId: 'amount' },
                { fieldId: 'lines', operator: 'count' },
            ],
            derivedTotals: [
                { fieldId: 'each', expression: divide('total', 'lines') },
                { fieldId: 'share', expression: divide('each', 'total') },
            ],
        },
    ], (id) => (id === 'amount' ? money : undefined));
    const shown = (id, value, currency) => (0, field_value_format_js_1.totalText)(measures.get(id), value, { values: { currency } });
    strict_1.default.equal(shown('total', '1850.00', 'USD'), '1,850.00 USD');
    strict_1.default.equal(shown('total', '1850.00', 'CAD'), '1,850.00 CAD');
    strict_1.default.equal(shown('each', '925.00', 'CAD'), '925.00 CAD');
    strict_1.default.equal(shown('lines', '2', 'CAD'), '2');
    strict_1.default.equal(shown('share', '0.50', 'CAD'), '0.50');
});
/** Runs over an issued view of a compiled design, as a page or a list does. */
async function overCompiled(compiled, body) {
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const identity = {
        tenantId: 'c1000000-0000-4000-8000-000000000001',
        environmentId: 'c2000000-0000-4000-8000-000000000002',
        principalId: 'c3000000-0000-4000-8000-000000000003',
    };
    const of = (familyId) => ({
        ...compiled.bundle.releaseManifest.projections.find((reference) => reference.familyId === familyId),
        payload: (0, helpers_js_1.projectionPayload)(compiled, familyId),
    });
    await new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(() => Promise.resolve(identity)), {
        load: () => Promise.resolve({
            ...identity,
            pointer: { fence: 1, pointerId: 'test-pointer' },
            projections: {
                agent: of(index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery),
                catalog: of(index_js_2.PROJECTION_FAMILY_IDS.semanticModel),
                operation: of(index_js_2.PROJECTION_FAMILY_IDS.operationCatalog),
                query: of(index_js_2.PROJECTION_FAMILY_IDS.queryCatalog),
                surface: of(index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest),
            },
            release: {
                contentHash: compiled.releaseRoot,
                releaseId: 'test-release',
            },
        }),
    }, {
        authorize: () => Promise.reject(new Error('no right is asked for here')),
        readCurrentVersion: () => Promise.resolve({ policyVersion: 'test-policy' }),
    }).run({ headers: {} }, (view) => Promise.resolve(body(view)));
}
(0, node_test_1.default)('compiled: a total of totals keeps its currency, and a share, a percent and a count have none', async () => {
    // Work orders, the visits and expenses that link to them, and each visit's
    // materials.
    const money = (label, code) => ({
        label,
        type: 'money',
        currency: { kind: 'fixed', code },
        required: true,
    });
    const add = (entity, value) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: { showOn: ['page', 'list'], ...value },
    });
    const sum = (entity, label, relationId, id) => add(entity, { kind: 'total', label, relationId, aggregandFieldId: id });
    const EXPENSE = 'northstar.app:entity.custom_expense';
    const patches = [
        {
            kind: 'addRecordType',
            label: 'Expense',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                money('Fee', 'CAD'),
            ],
        },
        { kind: 'addLink', entity: EXPENSE, label: 'Work order', target: filtered_aggregates_fixture_js_1.ORDER },
        {
            kind: 'addLineTable',
            entity: filtered_aggregates_fixture_js_1.VISIT,
            label: 'Lines',
            fields: [
                { label: 'Item', type: 'text', required: true },
                money('Cost', 'CAD'),
                money('Duty', 'USD'),
            ],
        },
        sum(filtered_aggregates_fixture_js_1.VISIT, 'Material cost', rollups_nested_fixture_js_1.MATERIALS_PARENT, (0, rollups_nested_fixture_js_1.m)('cost')),
        sum(filtered_aggregates_fixture_js_1.VISIT, 'Duties', rollups_nested_fixture_js_1.MATERIALS_PARENT, (0, rollups_nested_fixture_js_1.m)('duty')),
        add(filtered_aggregates_fixture_js_1.VISIT, {
            kind: 'total',
            label: 'Items',
            relationId: rollups_nested_fixture_js_1.MATERIALS_PARENT,
            operator: 'count',
        }),
        sum(filtered_aggregates_fixture_js_1.ORDER, 'All material', filtered_aggregates_fixture_js_1.LINK, (0, filtered_aggregates_fixture_js_1.v)('material_cost')),
        sum(filtered_aggregates_fixture_js_1.ORDER, 'All duties', filtered_aggregates_fixture_js_1.LINK, (0, filtered_aggregates_fixture_js_1.v)('duties')),
        sum(filtered_aggregates_fixture_js_1.ORDER, 'All items', filtered_aggregates_fixture_js_1.LINK, (0, filtered_aggregates_fixture_js_1.v)('items')),
        sum(filtered_aggregates_fixture_js_1.ORDER, 'Fees', 'northstar.app:relation.custom_expense_work_order', 'northstar.app:field.custom_expense_fee'),
    ];
    const built = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false, patches });
    const target = (0, index_js_3.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(built)).validationTargets.find(({ entityId }) => entityId === filtered_aggregates_fixture_js_1.ORDER);
    // As the form "Divide one value by another" drafts them.
    const ratio = (label, over, percent) => (0, ratio_draft_js_1.ratioDraft)(target, {
        label,
        numerator: (0, filtered_aggregates_fixture_js_1.o)(over[0]),
        denominator: (0, filtered_aggregates_fixture_js_1.o)(over[1]),
        places: '2',
        percent,
        showOn: ['page', 'list'],
    });
    const value = (label) => ({ kind: 'value', label });
    const plus = (label, left, right) => add(filtered_aggregates_fixture_js_1.ORDER, {
        kind: 'derivedTotal',
        label,
        scale: 2,
        expression: {
            kind: 'arithmetic',
            operator: 'add',
            left: value(left),
            right: value(right),
        },
    });
    const design = applied(built, ratio('Fee share', ['fees', 'all_material'], false), ratio('Fee percent', ['fees', 'all_material'], true), ratio('Per item', ['all_material', 'all_items'], false), plus('Fees and material', 'Fees', 'All material'));
    await overCompiled((0, filtered_aggregates_fixture_js_1.compileWorkOrders)(design), (view) => {
        const shown = (fieldId, figure) => (0, field_value_format_js_1.displayFieldValue)(view, { recordId: 'r', values: { [fieldId]: figure } }, fieldId, figure);
        for (const [fieldId, figure, text] of [
            [(0, filtered_aggregates_fixture_js_1.v)('material_cost'), '12345.00', '12,345.00 CAD'],
            [(0, filtered_aggregates_fixture_js_1.o)('all_material'), '12345.00', '12,345.00 CAD'],
            [(0, filtered_aggregates_fixture_js_1.o)('all_duties'), '12345.00', '12,345.00 USD'],
            [(0, filtered_aggregates_fixture_js_1.o)('all_items'), '7', '7'],
            [(0, filtered_aggregates_fixture_js_1.o)('fees'), '6172.50', '6,172.50 CAD'],
            [(0, filtered_aggregates_fixture_js_1.o)('fee_share'), '0.50', '0.50'],
            [(0, filtered_aggregates_fixture_js_1.o)('fee_percent'), '50.00', '50.00'],
            [(0, filtered_aggregates_fixture_js_1.o)('per_item'), '1763.57', '1,763.57 CAD'],
            [(0, filtered_aggregates_fixture_js_1.o)('fees_and_material'), '18517.50', '18,517.50 CAD'],
        ])
            strict_1.default.equal(shown(fieldId, figure), text, fieldId);
    });
    // Two currencies are never worked into one figure, by form or by change.
    strict_1.default.throws(() => ratio('Mixed', ['all_duties', 'all_material'], false), /same currency/u);
    const mixed = (0, index_js_3.applyCustomizationPatches)(design, [
        index_js_3.CustomizationPatchSchema.parse(plus('Mixed', 'All duties', 'All material')),
    ]);
    strict_1.default.notEqual(mixed.status === 'applied'
        ? (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(mixed.authored).status
        : 'refused', 'compiled');
});
(0, node_test_1.default)('where one value’s measure cannot be told, nothing worked out from it names a currency', () => {
    const cad = {
        logicalType: 'money',
        currency: { kind: 'fixed', currencyCode: 'CAD' },
    };
    const stored = {
        logicalType: 'money',
        currency: { kind: 'stored', fieldId: 'currency', codes: ['CAD', 'USD'] },
    };
    const field = (fieldId) => ({ kind: 'field', fieldId });
    const measures = (0, field_value_format_js_1.measuresOfTotals)([
        {
            rollups: [
                { fieldId: 'fees', aggregandFieldId: 'fee' },
                { fieldId: 'dark', aggregandFieldId: 'on no page' },
                {
                    fieldId: 'theirs',
                    aggregandTotal: { fieldId: 'inner', aggregandFieldId: 'amount' },
                },
            ],
            derivedTotals: [
                {
                    fieldId: 'share',
                    expression: {
                        kind: 'arithmetic',
                        operator: 'divide',
                        left: field('fees'),
                        right: field('dark'),
                        scale: 2,
                    },
                },
            ],
        },
    ], (id) => id === 'fee'
        ? cad
        : id === 'amount'
            ? stored
            : undefined);
    const shown = (id) => (0, field_value_format_js_1.totalText)(measures.get(id), '50.00', { values: { currency: 'USD' } });
    strict_1.default.equal(shown('fees'), '50.00 CAD');
    for (const id of ['dark', 'theirs', 'share'])
        strict_1.default.equal(shown(id), '50.00', id);
});
(0, node_test_1.default)('a list cannot show another type’s total, a line’s value, or more rows than it reads', () => {
    const good = applied(base, total(BOTH));
    const refused = (change) => {
        const copy = structuredClone(good);
        change(listOf(copy));
        try {
            (0, index_js_1.normalizeApplicationPackage)(copy);
            return 'admitted';
        }
        catch (error) {
            return JSON.stringify(error.diagnostics);
        }
    };
    strict_1.default.equal(refused(() => undefined), 'admitted');
    const foreign = /a total of the List's record type/u;
    strict_1.default.match(refused((list) => {
        list.columns.at(-1).field = derived_chains_fixture_js_1.LINE_AMOUNT;
    }), foreign);
    strict_1.default.match(refused((list) => {
        list.columns.at(-1).total.query.targetId = (0, line_totals_fixture_js_1.query)('lines_get');
    }), foreign);
    strict_1.default.match(refused((list) => {
        list.pageSize = 50;
    }), /at most 25 rows a page/u);
    strict_1.default.match(refused((list) => {
        list.columns.at(-1).sortable = true;
    }), /unsorted plain value/u);
});
(0, node_test_1.default)('a page the owner has rearranged keeps their arrangement and gains the total', () => {
    // Work orders and the visits that link to them: no table of visits stands
    // on the page, so the count stands among its details, in the owner's layout.
    const built = applied(base, ...filtered_aggregates_fixture_js_1.basePatches);
    const page = (authored) => authored.surfaces.find((s) => String(s.surfaceId).endsWith(':surface.custom_work_order_detail'));
    const layout = (0, layout_revision_js_1.currentLayout)(built, page(built), 'detail');
    const own = 'tenant-section/00000000-0000-4000-8000-000000000001';
    const arranged = applied(built, (0, layout_revision_js_1.draftLayoutRevision)(layout, [
        {
            kind: 'createSection',
            schemaVersion: 'v6',
            id: own,
            parent: layout.body.slotId,
            position: { edge: 'first' },
            label: { schemaVersion: 'v6', text: 'Our own part' },
        },
    ]));
    const counted = applied(arranged, {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.ORDER,
        value: {
            kind: 'total',
            label: 'Visits so far',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            operator: 'count',
            ...BOTH,
        },
    });
    const [kept] = page(counted).layouts;
    strict_1.default.equal(kept.body.sections[0].id, own);
    strict_1.default.equal(kept.body.sections
        .flatMap((section) => section.fields)
        .filter((field) => field.id === (0, filtered_aggregates_fixture_js_1.o)('visits_so_far')).length, 1);
    strict_1.default.equal((0, layout_js_1.layoutProblem)(kept, (0, layout_js_1.baseLayout)(counted, page(counted), 'detail')), null);
    strict_1.default.match(words(arranged, counted), /“Visits so far” stands on the “[^”]+” page, among its details/u);
    (0, index_js_1.normalizeApplicationPackage)(counted);
});
