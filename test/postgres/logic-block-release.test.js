"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-183 (estimate 17 s)
/**
 * SANDBOXED-LOGIC-2, owner ruling 3, on PostgreSQL: release verification
 * runs every logic block of a release against its own examples through the
 * stored program the serving process would run. A release carrying a block
 * whose stored program fails one of its examples is never admitted, so it
 * cannot go live by any route (here: a compiled install, which no Customize
 * approval re-checks). The assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const BLOCK = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'doubled',
    label: 'Doubled',
    description: 'Twice the number it is given.',
    inputs: [{ key: 'n', label: 'Number', type: 'integer' }],
    outputs: [{ key: 'twice', label: 'Twice', type: 'integer' }],
    body: 'return { twice: input.n * 2 };',
    examples: [{ label: 'Two', input: { n: 2 }, output: { twice: 4 } }],
});
const good = { ...BLOCK, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(BLOCK) };
/** Its stored program disagrees with its own example (gives 6 for 2). */
const forged = {
    ...good,
    compiled: {
        executable: good.compiled.executable.replace('input.n * 2', 'input.n * 3'),
    },
};
(0, node_test_1.default)('a release whose calculation fails its own examples is not admitted', { timeout: 900_000 }, async () => {
    strict_1.default.notEqual(forged.compiled.executable, good.compiled.executable);
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-release', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = (0, line_totals_fixture_js_1.rentalContractAuthored)();
        await strict_1.default.rejects(async () => {
            const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'logic-block-release', {
                compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)({
                    ...authored,
                    logicBlocks: [forged],
                }),
            });
            await runtime.close();
        }, (error) => {
            strict_1.default.equal(error.code, 'RELEASE_LOGIC_BLOCK_EXAMPLE_FAILED', String(error.message));
            strict_1.default.match(String(error.message), /“Doubled”, example “Two”: gave \{"twice":6\}, expected \{"twice":4\}/u);
            return true;
        }, 'a release whose calculation fails its own example was admitted');
    });
});
