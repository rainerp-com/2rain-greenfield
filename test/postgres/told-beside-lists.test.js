"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-756 (estimate 120 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: with a list over an engine made, nothing that
 * waits for a person is told nowhere. A request on a record
 * every company shares, a request in the person's other company and a plan the
 * list keeps from them are named at the address of before; the list says how
 * many there are. The record types are a workshop's own, named nowhere else.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const list_told_js_1 = require("../../apps/web/src/list-told.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const told_beside_world_js_1 = require("../helpers/told-beside-world.js");
const N = 'northstar.app:';
const KIT = 'custom_tool_kits';
const WAITS = (0, index_js_1.approvalFigureId)((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB));
const WAITING = `${N}surface.custom_approvals_list`;
/** Visits are nobody's own, and need a yes too. */
const visits = [
    {
        kind: 'declareLifecycle',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Agreed' }],
        transitions: [{ label: 'Confirm', from: 'Planned', to: 'Agreed' }],
    },
    { kind: 'requireApproval', entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT), action: 'Confirm' },
];
/** A tool kit is lent between the companies: it belongs to none of them. */
const kits = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Tool kits',
                companyOwnership: 'tenantShared',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(KIT),
                initial: 'In store',
                states: [{ label: 'In store' }, { label: 'Out' }],
                transitions: [{ label: 'Issue', from: 'In store', to: 'Out' }],
            },
        ],
    },
    { kind: 'requireApproval', entity: (0, role_reads_fixture_js_1.entity)(KIT), action: 'Issue' },
];
/** The names under what an address says beside the list. */
const named = (html) => [
    ...(/<ul data-waits>(.*?)<\/ul>/su.exec(html)?.[1] ?? '').matchAll(/<li>(?:<a [^>]*>)?([^<]+)/gu),
].map(([, label]) => label);
(0, node_test_1.default)('a request that the list does not tell is named at its address', async (t) => {
    const w = await (0, told_beside_world_js_1.openShop)('told-beside-lists', ...role_reads_fixture_js_1.jobApprovals, role_reads_fixture_js_1.ownJobs, ...kits, ...visits, role_reads_fixture_js_1.clockOnJobs, (0, source_lists_js_1.readyList)(index_js_1.APPROVAL_SOURCES.waiting), {
        kind: 'saveListView',
        surface: `${N}surface.${role_reads_fixture_js_1.JOB}_list`,
        label: 'With approvals',
        columns: [`${N}list_column.${role_reads_fixture_js_1.JOB}_list_name`, WAITS],
        sort: [],
        filters: [],
    });
    const { runtime, open, list } = w;
    const FINISH = `${N}operation.${role_reads_fixture_js_1.JOB}_action_finish`;
    const kit = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await w.invokeAs(w.ana, `${KIT}_create`, {
            recordId,
            values: { [(0, role_reads_fixture_js_1.field)(`${KIT}_name`)]: name },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return recordId;
    };
    const ask = (local, recordId, company) => w.run(w.ben.actor, (view) => runtime.recordApprovals.submit(view, `${N}operation.${local}`, { recordId, expectedRevision: 1 }, company));
    const job = (name, who, company = told_beside_world_js_1.COMPANY) => w.made(role_reads_fixture_js_1.JOB, { name, value: '10' }, { technician: who.worker }, w.ana, company);
    try {
        const alpha = await job('Alpha', w.ben);
        await ask(`${role_reads_fixture_js_1.JOB}_action_finish`, alpha, told_beside_world_js_1.COMPANY);
        await t.test('where the list tells all, the address leads to it', async () => {
            const page = await open(w.ana, '/?recordApprovals');
            strict_1.default.deepEqual([page.status, page.to.includes(WAITING)], [303, true]);
            strict_1.default.ok(page.to.includes(told_beside_world_js_1.COMPANY));
            const told = await list(w.ana, WAITING, 'Mine to decide');
            strict_1.default.deepEqual([told.total, told.untold], [1, undefined]);
        });
        await t.test('the menu leads to no list that is not there and cannot be made', async () => {
            const menu = /<a href="\/\?myTime">/u;
            const { html } = await open(w.ana, '/');
            strict_1.default.match(html, /<a href="\/\?recordApprovals">/u);
            strict_1.default.doesNotMatch(html, menu, 'My time leads where nobody can go on');
            const typed = await open(w.ana, '/?myTime');
            strict_1.default.match(typed.html, /stands on its own page/u);
            strict_1.default.doesNotMatch(typed.html, /Customize, under/u);
            // "Add it" is said only to whom Customize offers this very list.
            for (const [sources, says] of [
                [[index_js_1.TIME_SOURCES.entries], true],
                [[index_js_1.APPROVAL_SOURCES.decided], false],
                [null, false],
            ]) {
                w.makesLists(true, sources);
                strict_1.default.match((await open(w.ana, '/')).html, menu);
                strict_1.default.equal((await open(w.ana, '/?myTime')).html.includes('Lists that are ready for you'), says, JSON.stringify(sources));
            }
            w.makesLists(false);
        });
        const seven = await kit('Kit 7');
        await ask(`${KIT}_action_issue`, seven, null);
        await t.test('a request on a record every company shares is named, and counted by the list', async () => {
            const told = await list(w.ana, WAITING, 'Mine to decide');
            strict_1.default.equal(told.total, 1);
            strict_1.default.match(String(told.untold), /^1 more request waits outside/u);
            const page = await open(w.ana, '/?recordApprovals');
            strict_1.default.equal(page.status, 200, 'it leads past what the list keeps back');
            strict_1.default.equal(named(page.html).length, 1);
            strict_1.default.match(named(page.html)[0], /Issue.*asked by Ben Okafor/su);
            strict_1.default.ok(page.html.includes(seven), 'the kit cannot be opened');
            strict_1.default.ok(page.html.includes('data-beside-list'));
        });
        const there = await job('Elsewhere', w.ben, w.companyB);
        await ask(`${role_reads_fixture_js_1.JOB}_action_finish`, there, w.companyB);
        await t.test('and so is one in their other company', async () => {
            const told = await list(w.ana, WAITING, 'Mine to decide');
            strict_1.default.equal(told.total, 1);
            strict_1.default.match(String(told.untold), /^2 more requests wait outside/u);
            const other = await list(w.ana, WAITING, 'Mine to decide', w.companyB);
            strict_1.default.equal(other.total, 1);
            strict_1.default.match(String(other.untold), /^2 more requests wait outside/u);
            const page = await open(w.ana, '/?recordApprovals');
            const names = named(page.html);
            strict_1.default.equal(page.status, 200);
            // The list has one in each company and opens in one of them: the other
            // company's is named here, with the kit.
            strict_1.default.equal(names.length, 2);
            strict_1.default.ok(page.html.includes(seven));
            const inB = page.html.includes(`legal_entity_scope=${w.companyB}">Open`);
            strict_1.default.ok(page.html.includes(inB ? alpha : there));
        });
        await t.test('what was answered in a request is not told as waiting after it', () => w.run(w.ana.actor, async (view) => {
            const untold = async () => {
                let said;
                await (0, source_lists_js_1.readSourceView)({
                    invoke: async (...asked) => {
                        const answer = await runtime.queryGateway.invoke(...asked);
                        said = answer.listCoverage?.untold;
                        return answer;
                    },
                }, view, WAITING, 'Mine to decide', told_beside_world_js_1.COMPANY);
                return said;
            };
            strict_1.default.match(String(await untold()), /^2 more requests/u);
            const request = (await runtime.recordApprovals.worklist(view)).find(({ recordId }) => recordId === seven);
            strict_1.default.equal(await runtime.recordApprovals.decide(view, request.approvalId, 'DECLINED', 'It is lent out already'), 'decided');
            strict_1.default.match(String(await untold()), /^1 more request waits/u, 'the answered request still waits');
        }));
        await ask(`${KIT}_action_issue`, seven, null);
        await t.test('an answer sent from a record is said at the address, over what still waits', async () => {
            const nine = await kit('Kit 9');
            await ask(`${KIT}_action_issue`, nine, null);
            const [request] = await w.run(w.ana.actor, async (view) => (await runtime.recordApprovals.worklist(view)).filter(({ recordId }) => recordId === nine));
            const page = await open(w.ana, '/?recordApprovals', {
                approvalId: request.approvalId,
                decision: 'DECLINED',
                reason: 'It is broken',
            });
            strict_1.default.equal(page.status, 200);
            strict_1.default.match(page.html, /<p role="status" data-done>[^<]+<\/p>/u);
            const back = /<a href="([^"]+)">Back to the record<\/a>/u.exec(page.html);
            strict_1.default.ok(back?.[1].includes(nine), 'no way back to the kit');
            strict_1.default.equal(named(page.html).length, 2);
            strict_1.default.ok(!named(page.html).some((name) => name.includes('Kit 9')));
        });
        await t.test('somebody else’s record is told to nobody kept to their own, by no count either', async () => {
            const hers = await job('Hers', w.ana, w.companyB);
            await w.run(w.ana.actor, (view) => runtime.recordApprovals.submit(view, FINISH, { recordId: hers, expectedRevision: 1 }, w.companyB));
            // He asked for the others, so none of them is his to answer.
            const his = await list(w.ben, WAITING, 'All that wait');
            strict_1.default.equal(his.untold, undefined, 'a job that is not his is counted');
            const page = await open(w.ben, '/?recordApprovals');
            strict_1.default.ok(!page.html.includes(hers));
        });
        await t.test('with 500 waiting, the page, the figure and the address', async () => {
            // The table of the jobs is the one that holds this job.
            const { rows: tables } = await w.admin.query(`SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
            let jobs = '';
            for (const { name } of tables)
                if ((await w.admin.query(`SELECT FROM north_star_module."${name}" r WHERE r.record_id = $1 AND r::text LIKE '%Alpha%'`, [alpha])).rowCount)
                    jobs = name;
            strict_1.default.ok(jobs, 'the table of the jobs');
            const client = await w.admin.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role = 'replica'");
                const { rows } = await client.query(`SELECT string_agg(quote_ident(column_name), ', ') AS columns FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`, [jobs]);
                const { columns } = rows[0];
                await client.query(`CREATE TEMP TABLE more ON COMMIT DROP AS SELECT gen_random_uuid() AS id FROM generate_series(1, 500);
           INSERT INTO north_star_module."${jobs}" (${columns})
             SELECT ${columns.replace(/\brecord_id\b/u, 'more.id')} FROM north_star_module."${jobs}" r, more WHERE r.record_id = '${alpha}';
           INSERT INTO platform.record_move_approvals
             SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(), 'record_id', more.id))).*
               FROM platform.record_move_approvals a, more WHERE a.record_id = '${alpha}'`);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            const timed = async (what, most, work) => {
                let best = Infinity;
                let answer;
                for (let n = 0; n < 3; n += 1) {
                    const began = performance.now();
                    answer = await work();
                    best = Math.min(best, performance.now() - began);
                }
                t.diagnostic(`${what}, 500 waiting: ${best.toFixed(0)} ms`);
                strict_1.default.ok(best < most, `${what}: ${best.toFixed(0)} ms`);
                return answer;
            };
            const told = await timed('the first page', 1_000, () => list(w.ana, WAITING, 'Mine to decide'));
            strict_1.default.equal(told.total, 501);
            strict_1.default.match(String(told.untold), /^2 more requests wait outside/u);
            const other = await timed('the first page of the other company', 1_000, () => list(w.ana, WAITING, 'Mine to decide', w.companyB));
            strict_1.default.match(String(other.untold), /^502 more requests wait outside/u);
            const beside = await timed('the figure', 1_000, () => w.records(w.ana, role_reads_fixture_js_1.JOB, { engine: [WAITS] }));
            strict_1.default.ok(beside.records.some(({ values }) => values[WAITS]));
            const page = await timed('the address', 2_000, () => open(w.ana, '/?recordApprovals'));
            const third = await w.invokeAs(w.ana, 'legal_entity_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [(0, role_reads_fixture_js_1.field)('legal_entity_code')]: 'TC-C',
                    [(0, role_reads_fixture_js_1.field)('legal_entity_name')]: 'Company C',
                    [(0, role_reads_fixture_js_1.field)('legal_entity_is_default')]: false,
                    [(0, role_reads_fixture_js_1.field)('legal_entity_status')]: `${N}option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(third.outcome, 'succeeded');
            await timed('the address with three companies', 2_000, () => open(w.ana, '/?recordApprovals'));
            strict_1.default.ok(named(page.html).length < 10, 'it names what the list tells');
        });
        await t.test('no clock stands on a record every company shares, so no time is left out', () => {
            const { authored } = (0, role_reads_fixture_js_1.shop)(...kits);
            strict_1.default.throws(() => (0, index_js_2.draftTimeEntries)(authored, { entityId: (0, role_reads_fixture_js_1.entity)(KIT) }, []), /company-owned record type/u);
        });
        const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
        await w.clock(`${day}T14:00:00Z`);
        await w.clockIn(w.ana, role_reads_fixture_js_1.JOB, alpha);
        await w.clock(`${day}T15:00:00Z`);
        await w.settle();
        await t.test('when people were clocked in is told to nobody without the right to the time', async () => {
            const spans = (who, entityId, right) => (0, time_clock_world_js_1.outcome)(w.asRuntime(who.actor, async (client) => {
                await client.query('SET LOCAL ROLE north_star_module_runtime');
                const { rows } = await client.query(`SELECT * FROM north_star_internal.time_spans_of($1::jsonb, $2::uuid, $3::uuid[], '2020-01-01')`, [
                    JSON.stringify([{ entity: entityId, permission: right }]),
                    told_beside_world_js_1.COMPANY,
                    [w.ana.principal],
                ]);
                strict_1.default.ok(rows.length);
            }));
            const right = await w.run(w.ana.actor, (view) => Promise.resolve(view.projections.query.payload.queries.find((one) => one.sourceEntityId === (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB) &&
                one.readModel?.binding.includes('entries')).permissionId));
            strict_1.default.equal(await spans(w.ben, (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB), right), 'succeeded');
            await w.holdsOnly(w.ben, {
                key: role_reads_fixture_js_1.TECHNICIAN,
                may: (id) => id !== right,
            });
            strict_1.default.equal(await spans(w.ben, (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB), right), 'timeClock.readRefused', 'the times of another person are told without the right');
        });
        await t.test('a list that fails tells nothing, so all of it stays', () => w.run(w.ana.actor, async (view) => {
            const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find(({ surfaceId }) => surfaceId === WAITING);
            const told = async (gateway) => (await (0, list_told_js_1.rowsTold)(view, gateway, surface, [told_beside_world_js_1.COMPANY])).size;
            strict_1.default.ok((await told(runtime.queryGateway)) > 0);
            strict_1.default.equal(await told({ invoke: () => Promise.reject(new Error('gone')) }), 0);
        }));
        await t.test('a request they may not open, in their other company, keeps the address and gives no name', async () => {
            const visit = await w.made(role_reads_fixture_js_1.VISIT, { name: 'Quiet visit' }, {}, w.ana, w.companyB);
            await ask(`${role_reads_fixture_js_1.VISIT}_action_confirm`, visit, w.companyB);
            await w.holdsOnly(w.ana, {
                key: 'office',
                may: (id) => id !== (0, role_reads_fixture_js_1.permission)(`${role_reads_fixture_js_1.VISIT}_read`),
            });
            const page = await open(w.ana, '/?recordApprovals');
            strict_1.default.equal(page.status, 200);
            strict_1.default.match(page.html, /1 more request waits on a record you may not open\./u);
            for (const word of [visit, 'Quiet visit', 'Confirm'])
                strict_1.default.ok(!page.html.includes(word), `the page tells ${word}`);
            const here = await list(w.ana, WAITING, 'Mine to decide');
            strict_1.default.match(String(here.untold), /outside this list/u);
            strict_1.default.ok(!String(here.untold).includes('may not open'));
        });
    }
    finally {
        await w.close();
    }
});
