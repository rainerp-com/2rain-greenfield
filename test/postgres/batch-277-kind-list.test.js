"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-713 (estimate 150 s)
/**
 * BATCH-277: PICK-LIST-1 and KIND-COUNT-1. What is asked for by kind and has
 * not been picked stands on the list of the day with the kind and the number,
 * and says that nobody chose yet. Once picked, each stands there by its name
 * and at its place, and nothing twice. Machines are a test case only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const to_take_source_js_1 = require("../../packages/postgres-provider/src/to-take-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = kind_count_world_js_1.FROM.slice(0, 10);
(0, node_test_1.default)('BATCH-277: asked for by kind, on the list of the day', {
    timeout: 900_000,
}, async (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-list', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-10T07:00');
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const [p1, p2] = y.pumps;
    const { runtime } = w.app;
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['pickList']);
    await (0, daily_stock_world_js_1.managerIsOwner)({ app: w.app }, w.pool, scope);
    const { dailyStock } = runtime;
    const as = (work) => runtime.entry.run(manager, (view) => work(view));
    strict_1.default.equal(await as((view) => dailyStock.setPart(view, {
        company: agent_world_js_1.COMPANY,
        part: 'pickList',
        itemId: null,
        on: true,
    })), null);
    strict_1.default.equal(await as((view) => dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
        entityId: (0, proof_world_js_1.entity)(several_units_js_1.UNIT),
        stages: [`${proof_world_js_1.N}state.${several_units_js_1.UNIT}_agreed`],
        dayField: (0, proof_world_js_1.field)(`${several_units_js_1.UNIT}_starts_at`),
        unitPlaces: {},
    }, true)), null);
    const sheet = async (place = null) => {
        const read = await as((view) => dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, {
            from: DAY,
            to: DAY,
            undated: false,
        }));
        strict_1.default.ok(!('withheld' in read), JSON.stringify(read));
        return (0, daily_stock_world_js_1.ofPlace)(read, place);
    };
    /** [place, what, whose line, why its place is not known] */
    const units = (of) => of.groups
        .flatMap((group) => group.units.map((unit) => [
        group.place,
        unit.what,
        unit.record.recordId,
        unit.noPlace ?? null,
    ]))
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    const page = async () => (0, daily_stock_world_js_1.toldOf)(await sheet());
    const { order, unit, asks } = await y.lineOf('Alder');
    const other = await order.unit(kind_count_world_js_1.FROM, kind_count_world_js_1.TO);
    await other.move('agree');
    strict_1.default.equal(await asks.hold('2'), 'succeeded');
    strict_1.default.equal(await asks.confirm(), 'succeeded');
    await t.test('two asked for, nobody has picked', async () => {
        const waits = [
            null,
            '2 of Small, not chosen yet',
            unit.line,
            'notChosen',
        ];
        // Every shop reads it: whose machine it will be is not known.
        for (const place of [null, y.depot, y.out])
            strict_1.default.deepEqual(units(await sheet(place)), [waits]);
        strict_1.default.doesNotMatch((0, to_take_source_js_1.toTakeSaid)(await sheet()).join(' '), /Nothing is to be taken/u);
        // A line has no name of its own: it is called by its first words.
        strict_1.default.match(await page(), /2 of Small, not chosen yet Unit 1/u);
    });
    await t.test('one picked: it by name, and one still waits', async () => {
        strict_1.default.equal(await asks.choose(p1), 'succeeded');
        strict_1.default.deepEqual(units(await sheet()), [
            [null, '1 of Small, not chosen yet', unit.line, 'notChosen'],
            ['Depot (DEPOT)', 'P-1', unit.line, null],
        ]);
    });
    await t.test('both picked: two by name, nothing twice', async () => {
        strict_1.default.equal(await asks.choose(p2, other.line), 'succeeded');
        const both = [
            ['Depot (DEPOT)', 'P-1', unit.line, null],
            ['Depot (DEPOT)', 'P-2', other.line, null],
        ];
        strict_1.default.deepEqual(units(await sheet()), both);
        strict_1.default.deepEqual(units(await sheet(y.depot)), both);
        strict_1.default.deepEqual(units(await sheet(y.out)), []);
        strict_1.default.doesNotMatch(await page(), /not chosen yet/u);
    });
    await t.test('no place is asked for of the kinds', async () => {
        const [offer] = (await as((view) => dailyStock.sheet.offers(view, agent_world_js_1.COMPANY))).filter(({ entityId }) => entityId === (0, proof_world_js_1.entity)(several_units_js_1.UNIT));
        strict_1.default.deepEqual(offer.units.map(({ label }) => label), ['Pumps']);
    });
}));
