"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-529 (estimate 212 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const report_company_reader_suite_js_1 = require("../helpers/report-company-reader-suite.js");
(0, node_test_1.default)('the preceding reader serves its archived release and refuses the fresh re-baselined approval release', { timeout: 900_000 }, async () => {
    const compiledApplication = (0, reports_preceding_release_js_1.readReportsPredecessor)('apps/web/release/app.compiled.json');
    const tip = (0, index_js_1.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application);
    const databaseUrl = ({ user, host, port, database }) => `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(reports_preceding_release_js_1.reportsPredecessor, async (run) => {
        await (0, postgres_js_1.withEphemeralPostgres)('archived-report-reader', async ({ pool, connection }) => {
            const identity = (await run(`
        import {readFile} from 'node:fs/promises';
        import {startComposedApplication} from './apps/api/src/composition-root.ts';
        const settings=JSON.parse(await readFile(process.argv[2],'utf8'));
        const app=await startComposedApplication({...settings,port:0});
        try { console.log(JSON.stringify({identity:app.runtime.identity,releaseId:app.runtime.activeReleaseId})); }
        finally { await app.close(); }
      `, {
                databaseUrl: databaseUrl(connection),
                tenantSlug: 'archived-report-reader',
                compiledApplication,
            }));
            const read = (await run(report_company_reader_suite_js_1.archivedQuery, {
                databaseUrl: databaseUrl(connection),
                identity: identity.identity,
            }));
            strict_1.default.equal(read.outcome, 'answered');
            strict_1.default.ok(read.ids.length > 0);
            await (0, report_company_reader_suite_js_1.assertStoredBytes)(pool, identity.releaseId, tip);
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
        await (0, postgres_js_1.withEphemeralPostgres)('fresh-report-reader', async ({ connection }) => {
            const options = {
                databaseUrl: databaseUrl(connection),
                tenantSlug: 'fresh-report-reader',
            };
            const app = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
            try {
                strict_1.default.deepEqual(await run(report_company_reader_suite_js_1.archivedQuery, { ...options, identity: app.identity }), {
                    outcome: 'refused',
                    phase: 'load',
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER} and this runtime supports 6`,
                });
            }
            finally {
                await app.close();
            }
        });
    });
});
