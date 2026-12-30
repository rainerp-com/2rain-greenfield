"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-845 (estimate 560 s)
/**
 * CODE-FLOW-1 in Chromium: the part "Waits for you", its buttons and "What our
 * workflows did" are put on the pages of two made-up types in Customize alone,
 * and the shop answers there: the move is done once, the levy is declined, and
 * the run is told in words.
 */
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_flow_clicks_js_1 = require("../helpers/workflow-flow-clicks.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_levy_js_1 = require("../helpers/workflow-flow-levy.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
(0, node_test_1.default)('an owner shows what a workflow asks by clicking, and the shop answers it on the page', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-proposals-clicks', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'flows', [
            'outing',
            'zibbet',
            'levy',
        ]);
        try {
            const made = (0, workflow_flow_levy_js_1.levyOver250)();
            await desk.automate(made);
            const app = await (0, composition_root_js_1.startComposedApplication)({
                databaseUrl: `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'flows',
                port: 0,
                compiledApplication: (0, workflow_flow_world_js_1.flowRelease)().compiled,
            });
            try {
                const { workflowId, trigger, grants } = made;
                await (0, workflow_flow_clicks_js_1.flowClicks)(t, desk, app.baseUrl, {
                    kind: 'saveWorkflow',
                    workflow: {
                        schemaVersion: 'v6',
                        workflowId,
                        trigger,
                        // Only the pages of this design are used, never its body.
                        bodyDigest: 'a'.repeat(64),
                        grants,
                    },
                });
            }
            finally {
                await app.close();
            }
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
