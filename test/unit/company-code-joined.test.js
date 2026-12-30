"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-284: what the join of a company's own queries with parts of a page,
 * reports and the engines' newer sources adds. The rows of a program keep their
 * mark wherever they stand, and a query reads only what stands in one snapshot.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const drawings_js_1 = require("../../apps/web/src/drawings.js");
const page_part_answers_js_1 = require("../../apps/web/src/page-part-answers.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const workflow_sources_js_1 = require("../../packages/canonical-model/src/workflow-sources.js");
const workflow_rests_js_1 = require("../../packages/canonical-model/src/workflow-rests.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
require("../../packages/postgres-provider/src/serving-gateways.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const source_report_js_1 = require("../../packages/runtime/src/source-report.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const who_owes_fixture_js_1 = require("../helpers/who-owes-fixture.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
const OWN = {
    by: 'Cold kilns',
    asAt: '2026-06-30T10:42:00.000Z',
    onlyOwn: true,
};
const SOURCE = 'company.query:source.cold-kilns';
(0, node_test_1.default)('a part of a record page says whose program gave its rows, also when the reader has none of their own', async () => {
    const part = async (workedOut, names) => (0, page_part_answers_js_1.pagePartAnswers)({
        view: { engines: { sources: [{ sourceId: SOURCE }] } },
        company: 'a',
        record: { entityId: 'kiln', recordId: 'one' },
        children: [],
    }, {
        rowsOfRecord: () => Promise.resolve({
            columns: [
                { columnId: 'name', label: 'Name', value: { kind: 'text' } },
            ],
            withheld: [],
            rows: names.map((name) => ({ rowId: name, values: { name } })),
            more: false,
            leftOut: false,
            ...(workedOut && { workedOut }),
        }),
    }, [
        {
            entries: [{ source: SOURCE, columns: [{ columnId: 'name' }] }],
        },
    ]);
    strict_1.default.deepEqual((await part(OWN, ['Tall']))[0]?.say, [(0, index_js_1.workedOutWords)(OWN)]);
    strict_1.default.deepEqual((await part(OWN, []))[0]?.say, [(0, index_js_1.workedOutWords)(OWN)]);
    // An engine's own rows say nothing of a program, and none is no part.
    strict_1.default.deepEqual((await part(undefined, ['Tall']))[0]?.say, []);
    strict_1.default.deepEqual(await part(undefined, []), []);
});
(0, node_test_1.default)('a report says whose program gave its rows, before what else it says', () => {
    const page = { said: ['Two have no day.'], chosen: false, workedOut: OWN };
    strict_1.default.deepEqual((0, source_report_js_1.saidWith)(page), [
        (0, index_js_1.workedOutWords)(OWN),
        'Two have no day.',
    ]);
});
(0, node_test_1.default)('a query is offered no source whose engine works its rows out in a step of its own', () => {
    const { sources } = (0, index_js_1.engineCatalogue)((0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)()).authored);
    const offered = new Set((0, index_js_1.companyQuerySourceOffers)({ sources, figures: new Map() }).map(({ source }) => source));
    strict_1.default.ok([...sources.values()].some(({ ownStep }) => ownStep));
    for (const source of sources.values()) {
        if (source.ofOneRecord)
            continue;
        const { prepare, source: read } = (0, engine_source_reads_js_1.engineSourceReader)(source.provider);
        // Whoever reads nothing on the snapshot of others has to say so.
        if (prepare && !read)
            strict_1.default.equal(source.ownStep, true, source.sourceId);
        if (source.ownStep)
            strict_1.default.ok(prepare, source.sourceId);
        if (source.ownStep || source.judged || source.reaches)
            strict_1.default.ok(!offered.has(source.sourceId), source.sourceId);
    }
});
(0, node_test_1.default)('rows that go back only so far are no whole answer for a company’s program', () => {
    const whole = {
        sourceId: 'a:source.hours',
        speaksOf: 'now',
        companies: 'one',
        parts: [],
        columns: [],
    };
    strict_1.default.equal((0, engine_sources_js_1.readsWhole)(whole), true);
    strict_1.default.equal((0, engine_sources_js_1.readsWhole)({
        ...whole,
        reaches: { column: { columnId: 'a:column.day' }, days: 60, most: 400 },
    }), false);
});
(0, node_test_1.default)('a hidden currency or unit hides its amount for a query, a drawing, a list and a report alike', () => {
    const kept = { queryIds: ['q'], fieldIds: ['f:kept'] };
    const columns = [
        {
            columnId: 'amount',
            label: 'Amount',
            value: { kind: 'money', currency: { columnId: 'currency' } },
        },
        {
            columnId: 'currency',
            label: 'Currency',
            value: { kind: 'text' },
            rests: kept,
        },
        {
            columnId: 'much',
            label: 'How much',
            value: { kind: 'quantity', unit: { columnId: 'unit' } },
        },
        { columnId: 'unit', label: 'Unit', value: { kind: 'text' }, rests: kept },
        { columnId: 'name', label: 'Name', value: { kind: 'text' } },
    ];
    // A list, a drawing over that list and a report ask this one function.
    const hidden = (0, index_js_1.keptWithTheirUnits)(columns, new Set(['currency', 'unit']));
    strict_1.default.deepEqual([...hidden].sort(), ['amount', 'currency', 'much', 'unit']);
    // A query rests on the currency of an amount it reads, and is not run.
    const restsOf = (valueId) => (0, index_js_1.engineRestsOf)({
        source: { parts: [], columns },
        figures: [],
        columns: [{ said: 'value', of: { kind: 'engine', valueId } }],
    });
    strict_1.default.deepEqual(restsOf('amount'), [kept]);
    strict_1.default.deepEqual(restsOf('much'), [kept]);
    strict_1.default.deepEqual(restsOf('name'), []);
    // A drawing over the company's own records, whose list names the currency
    // field apart from the amount.
    const list = {
        columns: ['name', 'amount'].map((field) => ({
            columnId: field,
            field,
            label: field,
            role: field === 'name' ? 'title' : 'value',
        })),
    };
    const drawn = (currencyKept) => (0, drawings_js_1.drawnRows)({
        drawing: {
            columns: [{ columnId: 'amount', label: 'Amount', canBeHidden: true }],
        },
        whole: list,
        shown: list,
        records: [
            { recordId: 'a', values: { name: 'Tern', amount: '120.00' } },
        ],
        withoutLabels: new Set(),
        present: (_record, _field, value) => String(value),
        currencyKept: (_record, field) => currencyKept && field === 'amount',
    });
    strict_1.default.deepEqual(drawn(true).map(({ cells }) => cells), [{ amount: { hidden: true } }]);
    strict_1.default.match(JSON.stringify(drawn(false)), /120\.00/u);
});
const step = (reads, recordTypeId = `northstar.app:entity.${company_query_fixture_js_1.REQUEST}`) => ({
    schemaVersion: 'v6',
    workflowId: 'tell-somebody',
    trigger: {
        kind: 'recordCreated',
        triggerVersion: 'v1',
        recordTypeId,
    },
    bodyDigest: 'a'.repeat(64),
    grants: { operations: [], queries: [], reads: [reads] },
});
const saved = (reads, recordTypeId) => ({
    kind: 'saveWorkflow',
    workflow: step(reads, recordTypeId),
});
const WORTH_SOURCE = (0, index_js_1.companyQuerySourceId)('my-worth');
/** The last of these is saved by a person; those before it are live. */
const saving = ({ authored }, ...chain) => (0, index_js_2.applyCustomizationPatches)(authored, chain, undefined, true);
(0, node_test_1.default)('a workflow that reads a list through a query is refused beside a role that is kept from it, where one of the two is saved', () => {
    const save = { kind: 'saveLogicBlock', block: (0, company_query_fixture_js_1.ownWorth)() };
    for (const [kept, told, words] of [
        [
            company_query_fixture_js_1.hideWorth,
            /What this workflow reads may tell “Worth” of Skiffs, which “Technician” does not see/u,
            /“Worth” cannot be hidden from “Technician”: an automatic step/u,
        ],
        [
            company_query_fixture_js_1.ownSkiffs,
            /What this workflow reads may tell the records of others of Skiffs, and “Technician” is kept to its own/u,
            /“Technician” cannot be kept to its own records of Skiffs/u,
        ],
    ]) {
        const beside = (0, company_query_fixture_js_1.trades)(company_query_fixture_js_1.seesKeepers, save, kept);
        strict_1.default.match(String(saving(beside, saved(WORTH_SOURCE)).message), told, 'the workflow is saved last');
        strict_1.default.match(String(saving((0, company_query_fixture_js_1.trades)(company_query_fixture_js_1.seesKeepers, save), saved(WORTH_SOURCE), kept).message), words, 'the entry of the role is saved last');
        // One that reads something else stands beside it.
        const other = saving(beside, saved('northstar.stock:source.free_now'));
        strict_1.default.equal(other.status, 'applied', other.message);
        // Another change is never refused for it: the workflow rests, and says so.
        const live = {
            ...beside.authored,
            workflows: [step(WORTH_SOURCE)],
        };
        strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(live, 'recorded'), null);
        strict_1.default.match(String((0, workflow_rests_js_1.workflowRestsBecause)(live, step(WORTH_SOURCE))), /^What it reads may tell .*Skiff.*It goes on by itself/u);
        const later = saving({ authored: live }, {
            kind: 'addField',
            entity: `northstar.app:entity.${company_query_fixture_js_1.SKIFF}`,
            field: { label: 'Colour', type: 'text' },
        });
        strict_1.default.equal(later.status, 'applied', later.message);
        // Given back, it goes on by itself.
        const back = saving({ authored: live }, {
            ...kept,
            hiddenFields: [],
            ownBy: undefined,
        });
        strict_1.default.equal(back.status, 'applied', back.message);
        strict_1.default.equal((0, workflow_rests_js_1.workflowRestsBecause)(back.authored, step(WORTH_SOURCE)), null);
    }
});
const DUE = 'northstar.steps:source.due';
const hideHours = {
    kind: 'declareRoleReads',
    roleKey: 'desk',
    entity: (0, workflow_flow_world_js_1.entity)('outing'),
    hiddenFields: [(0, workflow_flow_world_js_1.field)('outing_hours_used')],
};
const deskRole = {
    kind: 'saveStaffRole',
    role: {
        roleKey: 'desk',
        label: 'Desk',
        applicationPermissions: [
            'northstar.app:permission.custom_outing_read',
            'northstar.app:permission.custom_quillon_read',
        ],
    },
};
/** Another type gets a day to be done by, and stands in the same source. */
const outingsDue = {
    kind: 'declareStepDeadline',
    entity: (0, workflow_flow_world_js_1.entity)('outing'),
    state: (0, workflow_flow_world_js_1.state)('outing_out'),
    dayField: (0, workflow_flow_world_js_1.field)('outing_back_on'),
};
(0, node_test_1.default)('a source that grows by itself refuses no other change: what reads it rests, in the release too', () => {
    const live = (0, workflow_flow_world_js_1.flowRelease)([deskRole, hideHours, saved(DUE, (0, workflow_flow_world_js_1.entity)('zibbet'))]);
    strict_1.default.equal((0, workflow_rests_js_1.workflowRestsBecause)(live.authored, step(DUE)), null);
    strict_1.default.deepEqual(restingIn(live.compiled), [[], ['tell-somebody']]);
    const grown = saving(live, outingsDue);
    strict_1.default.equal(grown.status, 'applied', grown.message);
    strict_1.default.match(String((0, workflow_rests_js_1.workflowRestsBecause)(grown.authored, step(DUE))), /may tell “Hours used” of Outings?, which “Desk” does not see/u);
    // It compiles, names the one that rests, and has nothing of it to run.
    strict_1.default.deepEqual(restingIn((0, company_rule_fixture_js_1.hireRelease)(grown.authored)), [['tell-somebody'], []]);
    // The role's own entry is not refused again for what rests already.
    const more = saving(grown, {
        kind: 'addField',
        entity: (0, workflow_flow_world_js_1.entity)('outing'),
        field: { label: 'Note', type: 'text' },
    }, {
        ...hideHours,
        hiddenFields: [...hideHours.hiddenFields, (0, workflow_flow_world_js_1.field)('outing_note')],
    });
    strict_1.default.equal(more.status, 'applied', more.message);
});
(0, node_test_1.default)('an upgrade whose source rests on one list more goes on, and what reads it rests', () => {
    const ours = (0, workflow_flow_world_js_1.flowRelease)().authored;
    const next = (0, workflow_flow_world_js_1.flowRelease)([outingsDue]).authored;
    const chain = [
        deskRole,
        hideHours,
        saved(DUE, (0, workflow_flow_world_js_1.entity)('zibbet')),
    ];
    const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(next, chain, chain.map((_, at) => ({
        parent: (0, line_host_fixture_js_1.applied)(ours, chain.slice(0, at)),
        differentBase: true,
        patchId: `change-${String(at)}`,
    })));
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    strict_1.default.deepEqual(restingIn((0, company_rule_fixture_js_1.hireRelease)(result.authored)), [
        ['tell-somebody'],
        [],
    ]);
});
/** The workflows a release names as resting, and those it can run. */
function restingIn(release) {
    const { bundle } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application.compiled;
    const payload = bundle.artifacts
        .map(({ canonicalBytes }) => JSON.parse(new TextDecoder().decode(canonicalBytes)))
        .find(({ kind }) => kind === 'workflowPayload');
    return [
        payload.resting ?? [],
        payload.workflows.map(({ workflowId }) => workflowId),
    ];
}
(0, node_test_1.default)('a query hands on every member of what stands under it', () => {
    const every = {
        queryIds: ['q:list'],
        wholeQueryIds: ['q:list'],
        readQueryIds: ['q:read'],
        fieldIds: ['f:one'],
        links: [{ queryId: 'q:link', relationId: 'r:one' }],
        nameFieldIds: ['f:name'],
        names: [{ queryId: 'q:name', fieldIds: ['f:called'] }],
        operationIds: ['o:do'],
        permissionIds: ['p:send'],
    };
    const other = { queryIds: ['q:other', 'q:list'], fieldIds: [] };
    strict_1.default.deepEqual((0, index_js_1.restsTogether)([every, other, every]), {
        ...every,
        queryIds: ['q:list', 'q:other'],
    });
    strict_1.default.deepEqual((0, index_js_1.listsTold)(every), ['q:list', 'q:read', 'q:name', 'q:link']);
    // Customers that every company shares are read through, not listed.
    const { authored } = (0, workflow_flow_world_js_1.flowRelease)([
        (0, monthly_books_designs_js_1.supplierTypes)(),
        { kind: 'saveLogicBlock', block: (0, who_owes_fixture_js_1.whoOwes)() },
    ]);
    const source = (0, index_js_1.engineCatalogue)(authored).sources.get(who_owes_fixture_js_1.WHO_OWES_SOURCE);
    strict_1.default.deepEqual(source.parts[0].rests.readQueryIds, [
        'northstar.app:query.party_list',
    ]);
    strict_1.default.match((0, index_js_1.readName)(authored, who_owes_fixture_js_1.WHO_OWES_SOURCE, 'Who owes us'), /through it “Open documents”.*“Customers and suppliers”|“Part/u);
});
(0, node_test_1.default)('a field, a total, a link or a stage that is gone counts as not there, so what rested on it is told to nobody', () => {
    const { authored } = (0, workflow_flow_world_js_1.flowRelease)();
    const outing = (0, workflow_flow_world_js_1.entity)('outing');
    const [hours, link, stage] = [
        (0, workflow_flow_world_js_1.field)('outing_hours_used'),
        'northstar.app:relation.custom_outing_zibbet',
        'northstar.app:derived_state_field.machine.custom_outing',
    ];
    const there = (0, role_reads_js_1.fieldsThere)(authored, outing);
    for (const id of [hours, link, stage])
        strict_1.default.ok(there.has(id), id);
    strict_1.default.ok(!there.has((0, workflow_flow_world_js_1.field)('quillon_weight')));
    strict_1.default.ok((0, role_reads_js_1.fieldsThere)(authored).has((0, workflow_flow_world_js_1.field)('quillon_weight')));
    const retired = (section, key, id) => ({
        ...authored,
        [section]: authored[section].map((row) => row[key] === id ? { ...row, lifecycle: 'retired' } : row),
    });
    strict_1.default.ok(!(0, role_reads_js_1.fieldsThere)(retired('fields', 'fieldId', hours)).has(hours));
    strict_1.default.ok(!(0, role_reads_js_1.fieldsThere)(retired('relations', 'relationId', link)).has(link));
});
(0, node_test_1.default)('a workflow that starts by the one bare word of old still stands on the page of its own type', () => {
    const design = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const receipt = ['northstar.app:entity.goods_receipt'];
    strict_1.default.deepEqual((0, workflow_sources_js_1.flowTypes)({
        ...design,
        workflows: [
            {
                trigger: 'goodsReceiptPosted',
                grants: { operations: ['northstar.app:operation.any'] },
            },
        ],
    }), { acted: receipt, started: receipt });
});
