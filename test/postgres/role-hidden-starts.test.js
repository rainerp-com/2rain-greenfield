"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-267 (estimate 386 s)
/**
 * READ-SCOPE-1 on PostgreSQL, beside LOOKUP-KEEP-1: a price that starts from
 * a cost the company hides from a role is hidden with it, and so is the note
 * of where it came from, also after the rule is taken off.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_fixture_js_1 = require("../helpers/shown-prices-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
(0, node_test_1.default)('what starts from a hidden cost never tells it', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('role-hidden-starts', starting_values_fixture_js_1.STARTING_SETUP, async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    await w.ship([{ name: 'Technicians', draft: shown_prices_fixture_js_1.readsJobs }]);
    await s.band('60');
    const { read, ship } = await (0, shown_prices_world_js_1.technicianOf)(w);
    // A cost that the company hides itself, on a type of its own.
    const material = await s.material('20');
    await ship('A part sells at its cost, which technicians do not see', {
        kind: 'changeSet',
        patches: [starting_values_fixture_js_1.sellingRule, (0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.MATERIALS, (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.MATERIALS}_cost`))],
    });
    const second = await s.part(await s.job(), material);
    const untold = async () => {
        const { values, withheldFieldIds = [] } = await read(starting_values_fixture_js_1.PARTS, second);
        for (const id of [
            starting_values_fixture_js_1.SELLING,
            `${starting_values_fixture_js_1.SELLING}_comes_from`,
            `${starting_values_fixture_js_1.SELLING}_looked_up`,
        ])
            strict_1.default.ok(withheldFieldIds.includes(id), id);
        strict_1.default.doesNotMatch(JSON.stringify(values), /"(?:32|20)(?:\.0+)?"|plus 60/u);
    };
    await t.test('a price that starts from it is hidden with it', untold);
    await ship('No rule for materials', {
        kind: 'declareStartingValue',
        entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        fieldId: starting_values_fixture_js_1.SELLING,
        remove: 'yes',
    });
    await t.test('and stays so when the rule is taken off', async () => {
        await untold();
        const { values } = await w.world.read(starting_values_fixture_js_1.PARTS, second);
        strict_1.default.match(String(values[`${starting_values_fixture_js_1.SELLING}_comes_from`]), /plus 60 %$/u);
    });
}));
