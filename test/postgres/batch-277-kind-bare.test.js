"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-711 (estimate 360 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2 where nothing is stock and the
 * machine has no stage that keeps it from being booked. One of three is lost:
 * two are free, a good one can be chosen, the lost one never; taken back, all
 * three are free. Machines are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
(0, node_test_1.default)('BATCH-277: a lost one is not counted where nothing is stock', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-bare', batch_277_kind_steps_js_1.LOST_WITHOUT_STOCK, async (w) => {
    const start = (0, lost_unit_world_js_1.at)(-3);
    const later = [(0, lost_unit_world_js_1.at)(30), (0, lost_unit_world_js_1.at)(32)];
    await w.clock(start);
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const pumps = y.pumps;
    const l = await (0, lost_of_several_js_1.lostOfSeveral)(w, '-B');
    const draft = await (await y.order(await w.party('Ash'))).unit(start, (0, lost_unit_world_js_1.at)(3));
    await w.publish(several_units_steps_js_1.UNIT, draft.line, several_units_steps_js_1.RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
    });
    // The last of them by its record ID, which a count by number would keep.
    const [good, , lost] = pumps.toSorted();
    await w.edit(several_units_steps_js_1.PUMP, lost, { replacement_price: '9400' });
    await w.clock(start);
    const alder = await y.lineOf('Alder', start, (0, lost_unit_world_js_1.at)(3));
    await alder.order.move('agree');
    await alder.unit.hold(lost);
    await alder.unit.confirm();
    await w.clock(Date.now());
    await alder.unit.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
    const free = () => y.free(...later);
    /** How many of one machine, as the page that offers them reads it. */
    const offered = async (pump) => {
        const { records } = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${proof_world_js_1.N}query.${several_units_steps_js_1.PUMP}_availability`,
            arguments: {
                [`${proof_world_js_1.N}parameter.${several_units_steps_js_1.PUMP}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                recordId: pump,
                availability: {
                    from: new Date((0, proof_world_js_1.at)(later[0])).toISOString(),
                    until: new Date((0, proof_world_js_1.at)(later[1])).toISOString(),
                },
            },
        }));
        const answer = Object.values(records[0].values).find((one) => typeof one === 'object' && one !== null && 'resources' in one);
        return Number(answer.resources[0].available);
    };
    strict_1.default.equal(await offered(lost), 1);
    strict_1.default.equal(await free(), 3);
    const birk = await y.lineOf('Birk', ...later);
    await t.test('lost: two are free, a good one is given', async () => {
        await l.report(alder.unit.line, (0, lost_unit_world_js_1.at)(-1).slice(0, 10));
        strict_1.default.equal(await free(), 2);
        strict_1.default.deepEqual([await offered(good), await offered(lost)], [1, 0]);
        strict_1.default.match(await birk.asks.hold('3', ...later), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await birk.asks.hold('2', ...later), 'succeeded');
        strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.short(y.kind), null);
        strict_1.default.match(await birk.asks.choose(lost), /booking\.resourceBlocked/u, 'the lost one is never given');
        strict_1.default.equal(await birk.asks.choose(good), 'succeeded');
        strict_1.default.equal(await free(), 0);
    });
    await t.test('taken back: one more is free', async () => {
        await l.undo(alder.unit.line);
        await w.clock(Date.now());
        strict_1.default.equal(await free(), 1);
    });
}));
