"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-484 (estimate 206 s)
/**
 * SMALL-GAPS-271, REPAIR S20 on PostgreSQL: a list, the count on its tab, the
 * card on Today and the CSV leave out the open tasks of draft jobs, and a hire
 * firm sees the deliveries of its monthly hires. A row changes sides with the
 * record it links to; who may not see that record is told nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const linked_view_fixture_js_1 = require("../helpers/linked-view-fixture.js");
const without_permission_js_1 = require("../helpers/without-permission.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const TODO = `${agent_world_js_1.NS}:option.custom_task_progress_to_do`;
const DONE = `${agent_world_js_1.NS}:option.custom_task_progress_finished`;
(0, node_test_1.default)('lists cut by the record their rows link to', async (t) => {
    const compiledApplication = (0, linked_view_fixture_js_1.linkedRelease)();
    const w = await (0, time_clock_world_js_1.timeWorld)('linked-views', compiledApplication);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication,
    });
    try {
        const add = async (type, name, values = {}, links = {}, company = agent_world_js_1.COMPANY) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke(`${type}_create`, {
                recordId,
                legalEntityId: company,
                values: { [`${agent_world_js_1.NS}:field.${type}_name`]: name, ...values },
                relations: links,
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
        };
        const revisionOf = (type, recordId) => w.world.read(type, recordId).then(({ revision }) => revision);
        const move = async (type, recordId, action) => {
            const done = await w.world.invoke(`${type}_action_${action}`, {
                recordId,
                expectedRevision: await revisionOf(type, recordId),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const get = async (parameters, actor = 'manager') => {
            const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`, { headers: { cookie: `northstar-demo-actor=${actor}` } });
            return { status: response.status, body: await response.text() };
        };
        const page = (type, view, actor, more = {}) => get({
            surface: (0, linked_view_fixture_js_1.listOf)(type),
            [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            ...(view && { view: (0, linked_view_fixture_js_1.viewId)(type, view) }),
            ...more,
        }, actor);
        const names = (html, all) => all.filter((name) => html.includes(`>${name}<`));
        const tab = (html, type, view) => new RegExp(`data-view-id="${(0, linked_view_fixture_js_1.viewId)(type, view)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`, 'u').exec(html)?.[1];
        await t.test('open tasks, without those of draft jobs', async () => {
            const draft = await add(linked_view_fixture_js_1.JOB, 'Job in draft');
            const open = await add(linked_view_fixture_js_1.JOB, 'Job open');
            await move(linked_view_fixture_js_1.JOB, open, 'open');
            const todo = { [linked_view_fixture_js_1.PROGRESS]: TODO };
            await add(linked_view_fixture_js_1.TASK, 'Weld', todo, { [linked_view_fixture_js_1.TASK_JOB]: draft });
            // Empty by its condition alone: that is not "no records yet".
            const cut = await page(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS);
            strict_1.default.match(cut.body, /No records match this view\./u);
            strict_1.default.doesNotMatch(cut.body, /No records yet/u);
            await add(linked_view_fixture_js_1.TASK, 'Drain', todo, { [linked_view_fixture_js_1.TASK_JOB]: open });
            await add(linked_view_fixture_js_1.TASK, 'Sweep the floor', todo);
            await add(linked_view_fixture_js_1.TASK, 'Measure', { [linked_view_fixture_js_1.PROGRESS]: DONE }, { [linked_view_fixture_js_1.TASK_JOB]: open });
            const all = ['Drain', 'Weld', 'Sweep the floor', 'Measure'];
            const shown = async (expected) => {
                const count = String(expected.length);
                const { status, body } = await page(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS);
                strict_1.default.equal(status, 200);
                strict_1.default.deepEqual(names(body, all), expected);
                strict_1.default.equal(tab(body, linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS), count, 'the tab');
                strict_1.default.match(body, /This view leaves out records whose Job has Status Draft\./u);
                // Counted from another view of the list, and on Today.
                const plain = await page(linked_view_fixture_js_1.TASK);
                strict_1.default.deepEqual(names(plain.body, all), all);
                strict_1.default.equal(tab(plain.body, linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS), count, 'other tab');
                const today = await get({
                    surface: `${agent_world_js_1.NS}:surface.inventory_today`,
                });
                strict_1.default.match(today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '), new RegExp(`Open tasks ${count}\\b|${count} Open tasks\\b`, 'u'));
            };
            await shown(['Drain', 'Sweep the floor']);
            await move(linked_view_fixture_js_1.JOB, draft, 'open');
            await shown(['Drain', 'Weld', 'Sweep the floor']);
            await move(linked_view_fixture_js_1.JOB, draft, 'back_to_draft');
            await shown(['Drain', 'Sweep the floor']);
            // Searching and sorting stay inside the view.
            const found = await page(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS, 'manager', { q: 'Weld' });
            strict_1.default.deepEqual(names(found.body, all), []);
            strict_1.default.equal(tab(found.body, linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS), '0');
        });
        await t.test('deliveries of monthly hires only', async () => {
            const terms = (one) => ({
                [linked_view_fixture_js_1.TERMS]: `${agent_world_js_1.NS}:option.custom_hire_terms_${one}`,
            });
            const monthly = await add(linked_view_fixture_js_1.HIRE, 'Hire M', terms('monthly'));
            const weekly = await add(linked_view_fixture_js_1.HIRE, 'Hire W', terms('weekly'));
            const unsaid = await add(linked_view_fixture_js_1.HIRE, 'Hire without terms');
            for (const [name, hire] of [
                ['Pump out', monthly],
                ['Saw out', weekly],
                ['Lamp out', unsaid],
                ['Loose trip', undefined],
            ])
                await add(linked_view_fixture_js_1.DELIVERY, name, {}, hire ? { [linked_view_fixture_js_1.DELIVERY_HIRE]: hire } : {});
            const all = ['Pump out', 'Saw out', 'Lamp out', 'Loose trip'];
            const { body } = await page(linked_view_fixture_js_1.DELIVERY, linked_view_fixture_js_1.MONTHLY);
            strict_1.default.deepEqual(names(body, all), ['Pump out']);
            strict_1.default.equal(tab(body, linked_view_fixture_js_1.DELIVERY, linked_view_fixture_js_1.MONTHLY), '1');
            strict_1.default.match(body, /This view keeps only records whose Hire has Terms Monthly\./u);
        });
        await t.test('who may not see the jobs is refused the view, and told no count', async () => {
            const restore = await (0, without_permission_js_1.withoutPermission)(w, w.ben, `${agent_world_js_1.NS}:permission.${linked_view_fixture_js_1.JOB}_read`);
            try {
                const view = await page(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS, 'buyer');
                strict_1.default.deepEqual(names(view.body, ['Drain', 'Weld', 'Sweep the floor']), [], 'a view told which jobs are drafts to somebody who may not see them');
                strict_1.default.match(view.body, /This view chooses its rows by Job, which you may not see, so it cannot be shown to you\./u);
                const plain = await page(linked_view_fixture_js_1.TASK, undefined, 'buyer');
                strict_1.default.deepEqual(names(plain.body, ['Drain', 'Weld', 'Sweep the floor']), ['Drain', 'Weld', 'Sweep the floor']);
                strict_1.default.equal(tab(plain.body, linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS), undefined, 'the count of a view told of jobs somebody may not see');
                const today = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` }, 'buyer');
                strict_1.default.doesNotMatch(today.body, /Open tasks/u);
                // Asked directly, the gateway itself refuses.
                await strict_1.default.rejects(w.run('buyer', (view) => w.world.runtime.queryGateway.invoke(view, {
                    schemaVersion: 'northstar.semantic-query-request/v1',
                    queryId: `${agent_world_js_1.NS}:query.${linked_view_fixture_js_1.TASK}_list`,
                    arguments: {
                        includeArchived: false,
                        [`${agent_world_js_1.NS}:parameter.${linked_view_fixture_js_1.TASK}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        list: {
                            schemaVersion: 'northstar.shared-list-query/v1',
                            cursor: null,
                            matchMode: 'substring',
                            pageSize: 10,
                            relationLabels: [],
                            search: '',
                            sort: [],
                            linkedFilters: [
                                {
                                    relationId: linked_view_fixture_js_1.TASK_JOB,
                                    queryId: `${agent_world_js_1.NS}:query.${linked_view_fixture_js_1.JOB}_list`,
                                    fieldId: `${agent_world_js_1.NS}:derived_state_field.machine.${linked_view_fixture_js_1.JOB}`,
                                    values: [`${agent_world_js_1.NS}:state.${linked_view_fixture_js_1.JOB}_draft`],
                                },
                            ],
                        },
                    },
                })), { name: 'SemanticQueryPolicyDeniedError' });
            }
            finally {
                await restore();
            }
            const again = await page(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS, 'buyer');
            strict_1.default.deepEqual(names(again.body, ['Drain', 'Weld']), ['Drain']);
        });
    }
    finally {
        await app.close();
    }
});
