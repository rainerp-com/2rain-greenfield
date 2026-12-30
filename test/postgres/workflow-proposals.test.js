"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-626 (estimate 200 s)
/**
 * CODE-FLOW-1 on PostgreSQL. A zibbet comes back with 260 hours: the company's
 * own workflow proposes its move to In service and a levy of 150.00, and waits
 * three days. A person reads what each does and answers each by itself. Done is
 * exactly what they said yes to, once, whoever presses and whatever stops.
 */
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_levy_js_1 = require("../helpers/workflow-flow-levy.js");
const workflow_flow_scenarios_js_1 = require("../helpers/workflow-flow-scenarios.js");
(0, node_test_1.default)('a workflow proposes, a person reads and answers each act, and exactly that is done, once', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-proposals', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'flows', [
            'outing',
            'zibbet',
            'levy',
        ]);
        try {
            await desk.automate((0, workflow_flow_levy_js_1.levyOver250)());
            await (0, workflow_flow_scenarios_js_1.proposalScenarios)(t, desk);
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
