"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-869 (estimate 575 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: what waits for a yes and what was decided, as
 * rows of a list that Customize makes over record types a company invented. For
 * every person the rows that are theirs to decide are those the approval engine
 * lets them decide, and nobody is told of a request it keeps from them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approve_by_amount_world_js_1 = require("../helpers/approve-by-amount-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const LIST = `${agent_world_js_1.NS}:surface.custom_approvals_list`;
const CLAIMS = `${agent_world_js_1.NS}:surface.custom_claim_list`;
const WAITS = (0, index_js_1.approvalFigureId)(`${agent_world_js_1.NS}:entity.custom_claim`);
const DECIDED = `${agent_world_js_1.NS}:surface.custom_decided_approvals_list`;
const listOf = ({ app }, who, label, list = LIST) => who((view) => (0, source_lists_js_1.readSourceView)(app.runtime.queryGateway, view, list, label, agent_world_js_1.COMPANY));
const records = ({ rows }) => rows.map(({ recordId }) => recordId).sort();
/** What stands beside each claim for this person. */
const beside = ({ app }, who) => who(async (view) => {
    const { records: rows } = await app.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${agent_world_js_1.NS}:query.custom_claim_list`,
        arguments: {
            [`${agent_world_js_1.NS}:parameter.custom_claim_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 25,
                relationLabels: [],
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                engine: [WAITS],
            },
        },
    });
    return new Map(rows.map(({ recordId, values }) => [recordId, values[WAITS] ?? null]));
});
(0, node_test_1.default)('what waits for a yes is a list a company makes itself', { timeout: 1_800_000 }, async (t) => {
    await (0, approve_by_amount_world_js_1.withAmounts)('approval-source', false, async (c) => {
        const { lists } = await c.service.targets();
        const ready = Object.values(index_js_1.APPROVAL_SOURCES).flatMap((source) => lists.find(({ surfaceId }) => surfaceId === source)?.ofSource
            ?.ready?.[0]?.patches ?? []);
        strict_1.default.equal(ready.filter((patch) => patch.kind === 'saveListView').length, 6, 'Customize offers no lists of approvals');
        await c.publish([
            ...ready,
            {
                kind: 'saveListView',
                surface: CLAIMS,
                label: 'With approvals',
                columns: [`${agent_world_js_1.NS}:list_column.custom_claim_list_name`, WAITS],
                sort: [],
                filters: [],
            },
        ]);
        const buyer = (work) => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, work);
        const small = await c.claim('1200');
        const large = await c.claim('12000');
        const note = await c.note('1500');
        const order = await c.order('2', '900');
        for (const asked of [small, large, note, order])
            await c.ask(asked);
        const ids = (...asked) => asked.map((one) => one.recordId).sort();
        const { lea, ada } = c.people;
        await t.test('each person has theirs, as the engine lets them decide', async () => {
            for (const [name, who] of Object.entries({
                lea,
                ada,
                owner: c.owner,
                buyer,
            })) {
                const decidable = (await c.list(who))
                    .filter(({ viewerMayDecide }) => viewerMayDecide)
                    .map(({ recordId }) => recordId)
                    .sort();
                strict_1.default.deepEqual(records(await listOf(c, who, 'Mine to decide')), decidable, name);
            }
            strict_1.default.deepEqual(records(await listOf(c, lea, 'Mine to decide')), ids(small, large, note));
        });
        await t.test('who asked reads their own, and decides none', async () => {
            const mine = await listOf(c, buyer, 'Asked by me');
            strict_1.default.deepEqual(records(mine), ids(small, large, note, order));
            strict_1.default.ok(mine.rows.every(({ values }) => values[index_js_1.APPROVALS.mine] === 'false'));
            strict_1.default.equal((await listOf(c, buyer, 'Mine to decide')).total, 0);
        });
        await t.test('a yes moves it on, a no ends it, and both are told', async () => {
            const [waits] = await c.waiting(large);
            strict_1.default.equal(await c.decide(lea, waits.id), 'nextStep');
            const second = (await listOf(c, c.owner, 'Mine to decide')).rows.find(({ recordId }) => recordId === large.recordId);
            strict_1.default.deepEqual([second?.values[index_js_1.APPROVALS.step], second?.values[index_js_1.APPROVALS.steps]], ['2', '2']);
            // She gave the first step: the second is not hers.
            strict_1.default.ok(!records(await listOf(c, lea, 'Mine to decide')).includes(large.recordId));
            const [no] = await c.waiting(note);
            strict_1.default.equal(await c.decide(lea, no.id, 'DECLINED'), 'decided');
            const told = (await listOf(c, lea, 'All', DECIDED)).rows.find(({ recordId }) => recordId === note.recordId);
            strict_1.default.equal(told?.text[index_js_1.APPROVALS.state], 'Sent back');
            strict_1.default.ok(told?.text[index_js_1.APPROVALS.reason]);
        });
        await t.test('on a record’s own page: what was decided of it, and how far back', async () => {
            const part = (recordId) => lea((view) => c.app.runtime.rowsOfRecord(view, {
                sourceId: index_js_1.APPROVAL_SOURCES.decided,
                company: agent_world_js_1.COMPANY,
                entityId: `${agent_world_js_1.NS}:entity.custom_note`,
                recordId,
                most: 10,
            }));
            const told = await part(note.recordId);
            strict_1.default.equal(told?.rows.length, 1);
            strict_1.default.equal(told.reaches?.days, 1_100);
            strict_1.default.equal((await part(small.recordId))?.rows.length, 0);
        });
        await t.test('beside a claim: whose yes it waits for, or nothing', async () => {
            const hers = await beside(c, lea);
            strict_1.default.equal(hers.get(small.recordId), index_js_1.WAITS_FOR.me);
            const asker = await beside(c, buyer);
            strict_1.default.equal(asker.get(small.recordId), index_js_1.WAITS_FOR.others);
            // An Admin may ask for a claim but not decide one, and asked for none:
            // nothing is said, not that nothing waits.
            for (const waits of (await beside(c, ada)).values())
                strict_1.default.equal(waits, null);
        });
        await t.test('a company’s rows are those of its records, person by person', async () => {
            for (const [name, who] of Object.entries({
                lea,
                ada,
                owner: c.owner,
                buyer,
            })) {
                const one = (id, waits) => `${id} ${waits ? 'waits' : 'decided'}`;
                const byRecord = new Set();
                for (const asked of [small, large, note, order])
                    for (const { approvalId, status, lapsed } of await c.history(asked, who)) {
                        byRecord.add(one(approvalId, status === 'PENDING'));
                        if (lapsed)
                            byRecord.add(one(approvalId, true));
                    }
                const told = [
                    ...(await listOf(c, who, 'All that wait')).rows.map(({ rowId }) => one(rowId, true)),
                    ...(await listOf(c, who, 'All', DECIDED)).rows.map(({ rowId }) => one(rowId, false)),
                ];
                strict_1.default.deepEqual(told.sort(), [...byRecord].sort(), name);
            }
        });
        await t.test('what was decided long ago hides nothing that waits', async () => {
            const old = performance.now();
            await c.list(lea);
            t.diagnostic(`the worklist alone: ${String(Math.round(performance.now() - old))} ms`);
            // Older than the list goes back: the engine still walks past them.
            await c.pool.query(`INSERT INTO platform.record_move_approvals
             SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(),
                      'requested_at', a.requested_at - interval '2 years', 'decided_at', a.decided_at - interval '2 years'))).*
               FROM platform.record_move_approvals a, generate_series(1, 10000)
              WHERE a.approval_id = (SELECT approval_id FROM platform.record_move_approvals WHERE status = 'DECLINED' LIMIT 1)`);
            await c.pool.query('ANALYZE platform.record_move_approvals');
            const timed = async (what, work) => {
                const began = performance.now();
                const answer = await work();
                t.diagnostic(`${what}, beside 10,000 old ones: ${String(Math.round(performance.now() - began))} ms`);
                strict_1.default.ok(performance.now() - began < 1_000, what);
                return answer;
            };
            strict_1.default.ok(records(await timed('waiting', () => listOf(c, lea, 'Mine to decide'))).includes(small.recordId));
            const decided = await timed('decided', () => listOf(c, lea, 'All', DECIDED));
            await timed('the worklist alone', () => c.list(lea));
            strict_1.default.ok(decided.total < 10);
            strict_1.default.equal(decided.reaches?.days, 92);
        });
        await t.test('without one list, each in turn', async () => {
            // The manager decides none, so asks for one: it waits, and is theirs.
            const own = await c.claim('1300');
            await c.ask(own, (work) => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, work));
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: c.pool,
                gateway: c.app.runtime.queryGateway,
                run: (work) => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, [
                'northstar.approvals:source.decided',
                'northstar.approvals:source.waiting',
                WAITS,
            ]);
        });
        await t.test('a right that is taken away counts at once', async () => {
            strict_1.default.ok(records(await listOf(c, lea, 'Mine to decide')).includes(small.recordId));
            await c.nowIs('lea', 'Admin');
            strict_1.default.ok(!records(await listOf(c, lea, 'Mine to decide')).includes(small.recordId));
        });
        await t.test('who may neither ask nor decide is told that it is kept', async () => {
            const kept = () => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => [
                ...(await c.app.runtime.queryGateway.previewFigures(view, [WAITS], agent_world_js_1.COMPANY)),
            ]);
            strict_1.default.deepEqual(await kept(), []);
            await c.pool.query(`DELETE FROM platform.current_policy_permission_grants g WHERE permission_id = ANY($1)
             AND NOT EXISTS (SELECT FROM platform.current_policy_roles r WHERE r.role_id = g.role_id AND r.role_key LIKE 'staff-business:%')`, [
                [
                    `${agent_world_js_1.NS}:permission.custom_claim_approve_agree`,
                    `${agent_world_js_1.NS}:permission.custom_claim_action_agree`,
                ],
            ]);
            strict_1.default.deepEqual(await kept(), [WAITS]);
        });
    });
});
