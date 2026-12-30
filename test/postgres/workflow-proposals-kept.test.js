"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-706 (estimate 150 s)
/**
 * CODE-FLOW-1: somebody from whom the company keeps a value never says yes to a
 * workflow that writes it.
 */
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_kept_js_1 = require("../helpers/workflow-flow-kept.js");
const workflow_flow_levy_js_1 = require("../helpers/workflow-flow-levy.js");
(0, node_test_1.default)('nobody agrees to what the company keeps from them', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-proposals-kept', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'flows', ['outing', 'zibbet', 'levy', 'quillon'], workflow_flow_kept_js_1.KEPT_ROLES);
        try {
            await desk.automate((0, workflow_flow_levy_js_1.levyOver250)());
            await desk.automate((0, workflow_flow_kept_js_1.nameAndWeigh)());
            await (0, workflow_flow_kept_js_1.keptScenarios)(t, desk);
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
