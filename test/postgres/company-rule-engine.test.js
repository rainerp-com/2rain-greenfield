"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-578 (estimate 78 s)
/**
 * COMPANY-RULES-1 slice 1 on PostgreSQL: a release whose company rule answers
 * otherwise than its own examples is refused by the rule's name, whoever
 * installs or updates it. An update of the platform goes through the same
 * admission, so a changed engine stops it before it goes live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('a release whose rule answers otherwise than its examples is refused by the rule’s name', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('company-rule-engine', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const block = (0, company_rule_fixture_js_1.cleaningRuleBlock)();
        const { executable } = (0, logic_block_compile_js_1.compileLogicBlock)(block);
        const changed = executable.replace('2500', '2400');
        strict_1.default.notEqual(changed, executable);
        await strict_1.default.rejects(async () => {
            const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'rule-c', {
                compiledApplication: (0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([
                    {
                        kind: 'saveLogicBlock',
                        block: { ...block, compiled: { executable: changed } },
                    },
                ])),
            });
            await runtime.close();
        }, (error) => {
            strict_1.default.equal(error.code, 'RELEASE_LOGIC_BLOCK_EXAMPLE_FAILED', String(error.message));
            strict_1.default.match(String(error.message), /“Cleaning rule”, example “249 hours”/u);
            return true;
        }, 'a release whose rule fails its own example was admitted');
    });
});
