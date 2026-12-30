"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-493 (estimate 270 s)
/**
 * READ-SCOPE-1 on PostgreSQL. A field the company hides from a role is gone
 * from every answer, and nothing a person of that role asks or saves tells
 * its value. A role that sees only its own jobs gets lists, counts, sums,
 * lines and totals of these alone; a link to another job tells no name, and
 * nothing can be done with another one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const WORTH = /worth_of_jobs/u;
const FIGURES = /731\.25|168\.75|"40\.5|"59\.5/u;
let shared;
const world = () => (shared ??= shop());
async function shop() {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('role-reads', (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), role_reads_fixture_js_1.ownJobs, role_reads_fixture_js_1.clockOnJobs);
    const machineOf = (name, purchase, sell) => w.made(role_reads_fixture_js_1.MACHINE, {
        name,
        purchase_price: purchase,
        sell_price: sell,
        remark: 'In the yard',
    });
    const loader = await machineOf('Loader', '731.25', '900');
    const pump = await machineOf('Pump', '40.5', '100');
    const abroad = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Crane', purchase_price: '12', sell_price: '30' }, {}, w.ana, w.companyB);
    const job = async (name, value, worker) => {
        const id = await w.made(role_reads_fixture_js_1.JOB, { name, value }, { machine: loader, ...(worker && { technician: worker }) });
        await w.made(role_reads_fixture_js_1.TASK, { line_number: '1', what: `Task of ${name}`, hours: value }, { parent: id });
        await w.made(role_reads_fixture_js_1.VISIT, { name: `Visit to ${name}` }, { job: id });
        return id;
    };
    const mine = await job('Alpha', '10', w.ben.worker);
    const hers = await job('Bravo', '200', w.ana.worker);
    const nobodys = await job('Charlie', '3000');
    return { ...w, loader, pump, abroad, machine: loader, mine, hers, nobodys };
}
(0, node_test_1.default)('the field and what is worked out from it are absent and named, on the record and in every list', async () => {
    const w = await world();
    const seen = (await w.get(w.ana, role_reads_fixture_js_1.MACHINE, w.loader));
    strict_1.default.equal(Number(seen.values[role_reads_fixture_js_1.PRICE]), 731.25);
    strict_1.default.equal(Number(seen.values[role_reads_fixture_js_1.MARGIN]), 168.75);
    const kept = (await w.get(w.ben, role_reads_fixture_js_1.MACHINE, w.loader));
    strict_1.default.equal(kept.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)], 'In the yard');
    strict_1.default.equal(Number(kept.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_sell_price`)]), 900);
    strict_1.default.doesNotMatch(JSON.stringify(kept), FIGURES);
    strict_1.default.deepEqual(kept.withheldFieldIds.filter((id) => !WORTH.test(id)).sort(), [role_reads_fixture_js_1.MARGIN, role_reads_fixture_js_1.PRICE]);
    const all = await w.list(w.ben, role_reads_fixture_js_1.MACHINE);
    strict_1.default.deepEqual((0, role_reads_world_js_1.names)(all, role_reads_fixture_js_1.MACHINE), ['Loader', 'Pump']);
    strict_1.default.doesNotMatch(JSON.stringify(all.records), FIGURES);
});
(0, node_test_1.default)('no search, sort, filter, sum or count on it answers, whatever the value', async () => {
    const w = await world();
    // The same questions work for a person who sees the field.
    strict_1.default.equal((await w.list(w.ana, role_reads_fixture_js_1.MACHINE, { search: '731.25' })).records.length, 1);
    strict_1.default.equal((await w.list(w.ben, role_reads_fixture_js_1.MACHINE, { search: '731.25' })).records.length, 0);
    const answers = async (more) => {
        strict_1.default.equal(await w.said(w.list(w.ana, role_reads_fixture_js_1.MACHINE, more)), 'succeeded');
        return w.said(w.list(w.ben, role_reads_fixture_js_1.MACHINE, more));
    };
    for (const fieldId of [role_reads_fixture_js_1.PRICE, role_reads_fixture_js_1.MARGIN]) {
        strict_1.default.match(await answers({ sort: [{ fieldId, direction: 'descending' }] }), /selected|authorized/u);
        const [right, wrong] = [
            await answers({ fieldFilters: [{ fieldId, value: '731.250000000' }] }),
            await answers({ fieldFilters: [{ fieldId, value: '1' }] }),
        ];
        strict_1.default.notEqual(right, 'succeeded');
        strict_1.default.equal(right, wrong, 'the refusal told right from wrong');
        strict_1.default.notEqual(await answers({
            viewCounts: [
                {
                    viewId: 'northstar.app:view.dear',
                    filters: [{ fieldId, value: '731.25' }],
                },
            ],
        }), 'succeeded');
    }
});
(0, node_test_1.default)('saving tells nothing either, and never clears what the person was not shown', async () => {
    const w = await world();
    const guess = (value) => w.said(w.act(w.ben, role_reads_fixture_js_1.MACHINE, 'update', w.loader, { patch: { [role_reads_fixture_js_1.PRICE]: value } }));
    const right = await guess('731.25');
    strict_1.default.match(right, /denied/u);
    strict_1.default.equal(right, await guess('5'));
    const key = (0, node_crypto_1.randomUUID)();
    const saved = await w.act(w.ben, role_reads_fixture_js_1.MACHINE, 'update', w.loader, { patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_sell_price`)]: '901' } }, key);
    strict_1.default.equal(saved.outcome, 'succeeded');
    strict_1.default.doesNotMatch(JSON.stringify(saved), /731\.25|169\.75/u);
    const after = (await w.get(w.ana, role_reads_fixture_js_1.MACHINE, w.loader));
    strict_1.default.equal(Number(after.values[role_reads_fixture_js_1.PRICE]), 731.25);
    strict_1.default.equal(Number(after.values[role_reads_fixture_js_1.MARGIN]), 169.75);
    strict_1.default.match(await w.said(w.made(role_reads_fixture_js_1.MACHINE, { name: 'Saw', purchase_price: '3' }, {}, w.ben)), /denied/u);
    const saw = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Saw' }, {}, w.ben);
    strict_1.default.equal((await w.get(w.ana, role_reads_fixture_js_1.MACHINE, saw)).values[role_reads_fixture_js_1.PRICE], null);
});
(0, node_test_1.default)('lists, counts and searches cover the person’s own records, and lines follow', async () => {
    const w = await world();
    const all = await w.list(w.ana, role_reads_fixture_js_1.JOB);
    strict_1.default.deepEqual((0, role_reads_world_js_1.names)(all, role_reads_fixture_js_1.JOB), ['Alpha', 'Bravo', 'Charlie']);
    const mine = await w.list(w.ben, role_reads_fixture_js_1.JOB, {
        pageSize: 1,
        viewCounts: [{ viewId: 'northstar.app:view.all', filters: [] }],
    });
    const found = await w.list(w.ben, role_reads_fixture_js_1.JOB, { search: 'Bravo' });
    // One answer: a page of one can hold the own record by chance, so what a
    // wrong list shows is read from its counts and the search beside it.
    strict_1.default.deepEqual({
        counted: mine.listCoverage.totalCount,
        inTheView: mine.listCoverage.viewCounts[0].totalCount,
        more: mine.listCoverage.hasMore,
        page: (0, role_reads_world_js_1.names)(mine, role_reads_fixture_js_1.JOB),
        searched: (0, role_reads_world_js_1.names)(found, role_reads_fixture_js_1.JOB),
    }, { counted: 1, inTheView: 1, more: false, page: ['Alpha'], searched: [] });
    const tasks = await w.list(w.ben, role_reads_fixture_js_1.TASK);
    strict_1.default.deepEqual(tasks.records.map((one) => one.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.TASK}_what`)]), ['Task of Alpha']);
    const under = (recordId) => w.list(w.ben, role_reads_fixture_js_1.TASK, {
        parentScope: { recordId, relationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.TASK}_parent`) },
    });
    strict_1.default.equal((await under(w.mine)).records.length, 1);
    strict_1.default.equal((await under(w.hers)).records.length, 0);
});
(0, node_test_1.default)('another person’s record answers as one that does not exist', async () => {
    const w = await world();
    strict_1.default.ok(await w.get(w.ben, role_reads_fixture_js_1.JOB, w.mine));
    strict_1.default.ok(await w.get(w.ana, role_reads_fixture_js_1.JOB, w.hers));
    for (const id of [w.hers, w.nobodys, (0, node_crypto_1.randomUUID)()])
        strict_1.default.equal(await w.get(w.ben, role_reads_fixture_js_1.JOB, id), null);
});
(0, node_test_1.default)('a link to it says that it is not visible, and no name can be searched or sorted out', async () => {
    const w = await world();
    const labels = [
        {
            relationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`),
            queryId: `northstar.app:query.${role_reads_fixture_js_1.JOB}_list`,
            fieldId: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`),
        },
    ];
    const visits = await w.list(w.ben, role_reads_fixture_js_1.VISIT, { relationLabels: labels });
    strict_1.default.equal(visits.records.length, 3);
    const told = new Map(visits.records.map((one) => [
        one.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_name`)],
        one.relationLabels[(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`)],
    ]));
    strict_1.default.deepEqual(told.get('Visit to Alpha'), {
        label: 'Alpha',
        recordId: w.mine,
    });
    strict_1.default.deepEqual(told.get('Visit to Bravo'), {
        label: role_reads_js_1.NOT_VISIBLE_TO_YOU,
        recordId: null,
    });
    // The record itself, asked for its link, tells neither name nor ID.
    const stated = async (who, name) => (await w.ask(who, `${role_reads_fixture_js_1.VISIT}_get`, {
        recordId: visits.records.find((one) => one.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_name`)] === name).recordId,
        [(0, time_clock_world_js_1.SCOPE)(role_reads_fixture_js_1.VISIT)]: agent_world_js_1.COMPANY,
        relationTargets: [(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`)],
    })).records[0].relationLabels[(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`)];
    strict_1.default.equal((await stated(w.ana, 'Visit to Bravo')).recordId, w.hers);
    strict_1.default.equal((await stated(w.ben, 'Visit to Alpha')).recordId, w.mine);
    strict_1.default.deepEqual(await stated(w.ben, 'Visit to Bravo'), {
        label: role_reads_js_1.NOT_VISIBLE_TO_YOU,
        recordId: null,
    });
    const found = await w.list(w.ben, role_reads_fixture_js_1.VISIT, {
        relationLabels: labels,
        search: 'Bravo',
    });
    // Its own name says Bravo; the job's name is not searched.
    strict_1.default.deepEqual((0, role_reads_world_js_1.names)(found, role_reads_fixture_js_1.VISIT), ['Visit to Bravo']);
    const bare = await w.made(role_reads_fixture_js_1.VISIT, { name: 'Unnamed' }, { job: w.hers });
    strict_1.default.ok(bare);
    strict_1.default.deepEqual((0, role_reads_world_js_1.names)(await w.list(w.ben, role_reads_fixture_js_1.VISIT, { relationLabels: labels, search: 'Bravo' }), role_reads_fixture_js_1.VISIT), ['Visit to Bravo']);
    strict_1.default.deepEqual((0, role_reads_world_js_1.names)(await w.list(w.ana, role_reads_fixture_js_1.VISIT, { relationLabels: labels, search: 'Bravo' }), role_reads_fixture_js_1.VISIT), ['Unnamed', 'Visit to Bravo']);
});
(0, node_test_1.default)('a total of the own lines is shown; one over everybody’s records is withheld whole', async () => {
    const w = await world();
    const total = (record, name) => Object.entries(record.values).find(([id]) => name.test(id))?.[1];
    strict_1.default.equal(Number(total(await w.get(w.ben, role_reads_fixture_js_1.JOB, w.mine), /hours_done/u)), 10);
    strict_1.default.equal(Number(total(await w.get(w.ana, role_reads_fixture_js_1.MACHINE, w.machine), WORTH)), 3210);
    const machine = await w.get(w.ben, role_reads_fixture_js_1.MACHINE, w.machine);
    strict_1.default.equal(total(machine, WORTH), undefined);
    strict_1.default.ok(machine.withheldFieldIds.some((id) => WORTH.test(id)));
    strict_1.default.doesNotMatch(JSON.stringify(machine), /"3210|\b10(?:\.0+)?"/u);
});
(0, node_test_1.default)('nothing can be done with another person’s record, by a direct call either', async () => {
    const w = await world();
    const patch = { patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Taken' } };
    const refused = await w.said(w.act(w.ben, role_reads_fixture_js_1.JOB, 'update', w.hers, patch));
    strict_1.default.match(refused, /denied/u);
    strict_1.default.match(await w.said(w.act(w.ben, role_reads_fixture_js_1.JOB, 'action_finish', w.hers)), /denied/u);
    strict_1.default.match(await w.said(w.made(role_reads_fixture_js_1.TASK, { line_number: '2', what: 'Added', hours: '1' }, { parent: w.hers }, w.ben)), /denied/u);
    // One that does not exist is refused with the same words.
    strict_1.default.equal(await w.said(w.invokeAs(w.ben, `${role_reads_fixture_js_1.JOB}_update`, {
        recordId: (0, node_crypto_1.randomUUID)(),
        expectedRevision: 1,
        ...patch,
    })), refused);
    strict_1.default.equal((await w.act(w.ben, role_reads_fixture_js_1.JOB, 'update', w.mine, {
        patch: {
            [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha',
            [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_estimate`)]: '4',
        },
    })).outcome, 'succeeded');
    await w.made(role_reads_fixture_js_1.TASK, { line_number: '2', what: 'More', hours: '1' }, { parent: w.mine }, w.ben);
    strict_1.default.equal((await w.act(w.ben, role_reads_fixture_js_1.JOB, 'action_finish', w.mine)).outcome, 'succeeded');
});
(0, node_test_1.default)('the time clock works on the own jobs, and on no other', async () => {
    const w = await world();
    const opened = await w.clockIn(w.ben, role_reads_fixture_js_1.JOB, w.mine);
    strict_1.default.equal(opened.state, 'open', JSON.stringify(opened));
    strict_1.default.equal((await w.entries('buyer', role_reads_fixture_js_1.JOB, w.mine)).length, 1);
    strict_1.default.match(await w.said(w.clockIn(w.ben, role_reads_fixture_js_1.JOB, w.hers)), /denied/u);
    await w.clockIn(w.ana, role_reads_fixture_js_1.JOB, w.hers);
    strict_1.default.equal((await w.entries('manager', role_reads_fixture_js_1.JOB, w.hers)).length, 1);
    strict_1.default.equal((await w.entries('buyer', role_reads_fixture_js_1.JOB, w.hers)).length, 0);
    await w.settle();
});
(0, node_test_1.default)('the assistant reads and does no more than the person it works for', async () => {
    const w = await world();
    const assistantOf = (actor) => new index_js_1.OperationsAgentSession({
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        runtime: w.world.runtime,
        personHeaders: { cookie: `northstar-demo-actor=${actor}` },
        companyId: agent_world_js_1.COMPANY,
        businessCalendar: {
            timeZone: 'America/New_York',
            businessDayBoundary: '00:00',
        },
        autoApproveReversible: true,
        approve: async () => true,
    });
    const says = async (actor) => {
        const assistant = assistantOf(actor);
        const answers = [];
        for (const asked of [
            { queryId: `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.MACHINE}_list` },
            {
                queryId: `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.MACHINE}_get`,
                arguments: { recordId: w.loader },
            },
            { queryId: `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.JOB}_list` },
            { queryId: `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.JOB}_get`, arguments: { recordId: w.hers } },
            { queryId: `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.TASK}_list` },
        ])
            answers.push(JSON.stringify(await assistant.call('erp_query', asked)));
        return answers;
    };
    const owner = await says('manager');
    strict_1.default.match(owner[0], /731\.25/u);
    strict_1.default.match(owner[1], /731\.25/u);
    for (const at of [2, 3, 4])
        strict_1.default.match(owner[at], /Bravo/u);
    const technician = await says('buyer');
    strict_1.default.match(technician[0], /Loader/u);
    strict_1.default.match(technician[2], /Alpha/u);
    strict_1.default.doesNotMatch(technician.join(), /731\.25|Bravo|Charlie/u);
    const planned = await assistantOf('buyer').call('erp_plan', {
        intents: [
            { operationId: `${agent_world_js_1.NS}:operation.${role_reads_fixture_js_1.JOB}_action_finish`, target: w.hers },
        ],
    });
    strict_1.default.match(JSON.stringify(planned.content), /refused/u);
    strict_1.default.doesNotMatch(JSON.stringify(planned.content), /Bravo/u);
});
(0, node_test_1.default)('a record made for somebody else is not read back, and a person linked to nobody sees none', async () => {
    const w = await world();
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.invokeAs(w.ben, `${role_reads_fixture_js_1.JOB}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Delta', [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_value`)]: '77' },
        relations: { [(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_technician`)]: w.ana.worker },
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    strict_1.default.deepEqual(made.readBack.values, {});
    strict_1.default.equal(await w.get(w.ben, role_reads_fixture_js_1.JOB, recordId), null);
    await w.admin.query(`UPDATE platform.staff_record_links SET unlinked_at = clock_timestamp(), unlinked_by = $4
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND unlinked_at IS NULL`, [w.tenant, w.environment, w.ben.principal, w.ana.principal]);
    strict_1.default.equal((await w.list(w.ben, role_reads_fixture_js_1.JOB)).records.length, 0);
    strict_1.default.equal(await w.get(w.ben, role_reads_fixture_js_1.JOB, w.mine), null);
});
(0, node_test_1.default)('it follows the role, live; a second role lifts it where both are held, and nowhere else', async () => {
    const w = await world();
    const price = async (company = agent_world_js_1.COMPANY) => (await w.get(w.ben, role_reads_fixture_js_1.MACHINE, company === agent_world_js_1.COMPANY ? w.pump : w.abroad, company)).values[role_reads_fixture_js_1.PRICE];
    await w.roleKey(w.ben, null);
    strict_1.default.equal(Number(await price()), 40.5);
    await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
    strict_1.default.equal(await price(), undefined);
    // A technician here, and in the other company also something else.
    await w.alsoHolds(w.ben, 'foreman', w.companyB);
    strict_1.default.equal(await price(), undefined);
    strict_1.default.equal(Number(await price(w.companyB)), 12);
    const abroad = await w.list(w.ben, role_reads_fixture_js_1.MACHINE, { search: '12' }, w.companyB);
    strict_1.default.equal(abroad.records.length, 1);
    // The same second role in this company as well: rights add up.
    await w.alsoHolds(w.ben, 'foreman', agent_world_js_1.COMPANY);
    strict_1.default.equal(Number(await price()), 40.5);
    strict_1.default.equal((await w.act(w.ben, role_reads_fixture_js_1.MACHINE, 'update', w.pump, {
        patch: { [role_reads_fixture_js_1.PRICE]: '41' },
    })).outcome, 'succeeded');
    strict_1.default.equal((await w.list(w.ben, role_reads_fixture_js_1.JOB)).records.length > 1, true);
});
