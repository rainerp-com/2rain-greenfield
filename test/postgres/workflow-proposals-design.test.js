"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-746 (estimate 300 s)
/**
 * CODE-FLOW-1: a change of the design stops what waits and says so; the second
 * trade waits for a record to be saved, and proposes an edit of it.
 */
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_levy_js_1 = require("../helpers/workflow-flow-levy.js");
const workflow_flow_walls_js_1 = require("../helpers/workflow-flow-walls.js");
(0, node_test_1.default)('a changed design stops what waits, and a record is waited for', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-proposals-design', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'flows', [
            'outing',
            'zibbet',
            'levy',
            'quillon',
            'probe',
        ]);
        try {
            await desk.automate((0, workflow_flow_levy_js_1.levyOver250)());
            await (0, workflow_flow_walls_js_1.designScenarios)(t, desk);
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
