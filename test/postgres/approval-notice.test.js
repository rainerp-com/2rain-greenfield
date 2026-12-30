"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-751 (estimate 550 s)
/**
 * Batch 286, where SOURCES-MORE-1 meets FIND-AND-NOTICE-1, on PostgreSQL: a view
 * that asks for what waits for the person looking tells that person, with no
 * link that names them. Only who may decide a request is told of it, on record
 * types a company invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const notice_source_js_1 = require("../../packages/canonical-model/src/notice-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approve_by_amount_world_js_1 = require("../helpers/approve-by-amount-world.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const NOTICES = `${agent_world_js_1.NS}:surface.custom_notices_list`;
const WORDS = 'A claim waits for your yes.';
const asks = (answer) => ({
    kind: 'saveListView',
    surface: `${agent_world_js_1.NS}:surface.custom_claim_list`,
    label: 'Waits for you',
    columns: [`${agent_world_js_1.NS}:list_column.custom_claim_list_name`],
    sort: [],
    filters: [],
    conditions: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'equal',
        left: {
            kind: 'engine',
            schemaVersion: 'v6',
            valueId: (0, index_js_1.approvalFigureId)(`${agent_world_js_1.NS}:entity.custom_claim`),
        },
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: answer },
        },
    },
    tells: WORDS,
});
(0, node_test_1.default)('what waits for a person’s yes tells that person', { timeout: 900_000 }, async (t) => {
    await (0, approve_by_amount_world_js_1.withAmounts)('approval-notice', false, async (c) => {
        await strict_1.default.rejects(c.publish([asks(index_js_1.WAITS_FOR.others)]), /Say whom it tells/u, 'what waits for somebody else names nobody');
        await c.publish([asks(index_js_1.WAITS_FOR.me)]);
        const ready = (await c.service.targets()).lists.find(({ surfaceId }) => surfaceId === notice_source_js_1.NOTICE_SOURCE)?.ofSource?.ready?.[0]?.patches;
        strict_1.default.ok(ready, 'Customize offers no list of what a person is told');
        await c.publish([...ready]);
        const buyer = (work) => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, work);
        const small = await c.claim('1200');
        const large = await c.claim('12000');
        await c.claim('1400');
        for (const asked of [small, large])
            await c.ask(asked);
        const { lea, ada } = c.people;
        const toldTo = async (who) => {
            const { rows } = await who((view) => (0, source_lists_js_1.readSourceView)(c.app.runtime.queryGateway, view, NOTICES, 'For you', agent_world_js_1.COMPANY));
            for (const { values } of rows)
                strict_1.default.equal(values[notice_source_js_1.NOTICE.words], WORDS);
            return rows.map(({ recordId }) => recordId).sort();
        };
        await t.test('who may decide it, and nobody else', async () => {
            strict_1.default.deepEqual(await toldTo(lea), [small.recordId, large.recordId].sort());
            // Who asked, and who neither asks nor decides, is told nothing.
            strict_1.default.deepEqual(await toldTo(buyer), []);
            strict_1.default.deepEqual(await toldTo(ada), []);
        });
        await t.test('it ends with the yes, and goes to the next', async () => {
            const [waits] = await c.waiting(large);
            strict_1.default.equal(await c.decide(lea, waits.id), 'nextStep');
            strict_1.default.deepEqual(await toldTo(lea), [small.recordId]);
            strict_1.default.deepEqual(await toldTo(c.owner), [large.recordId]);
        });
        await t.test('a right that is taken away counts at once', async () => {
            await c.nowIs('lea', 'Admin');
            strict_1.default.deepEqual(await toldTo(lea), []);
        });
    });
});
