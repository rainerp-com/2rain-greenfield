"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-150 (estimate 2 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const index_js_1 = require("../../packages/observability/src/index.js");
const readiness_js_1 = require("../../packages/postgres-provider/src/readiness.js");
const zone_data_guard_js_1 = require("../../packages/postgres-provider/src/zone-data-guard.js");
const health_server_js_1 = require("../../apps/web/observability/health-server.js");
const postgres_js_1 = require("../helpers/postgres.js");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const correlationId = 'g0-p5-evidence-correlation';
const traceId = '33333333333333333333333333333333';
const traceParent = `00-${traceId}-4444444444444444-01`;
(0, node_test_1.default)('health stays live while readiness turns red when PostgreSQL stops', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('observability-readiness', async ({ connection, containerName }) => {
        const lines = [];
        const metrics = new index_js_1.ObservabilityMetrics();
        const logger = new index_js_1.StructuredLogger({
            clock: () => new Date('2026-07-21T12:00:00.000Z'),
            sink: (line) => lines.push(line),
        });
        const postgres = (0, readiness_js_1.createPostgresReadinessProbe)({
            connectionString: `postgresql://postgres@127.0.0.1:${String(connection.port)}/postgres`,
        });
        const server = (0, health_server_js_1.createHealthServer)({ logger, metrics, postgres });
        try {
            await listen(server);
            const address = server.address();
            const baseUrl = `http://127.0.0.1:${String(address.port)}`;
            const headers = {
                traceparent: traceParent,
                'x-correlation-id': correlationId,
            };
            const liveBefore = await fetch(`${baseUrl}/healthz`, { headers });
            strict_1.default.equal(liveBefore.status, 200);
            strict_1.default.deepEqual(await liveBefore.json(), { status: 'ok' });
            assertPropagation(liveBefore);
            const readyBefore = await fetch(`${baseUrl}/readyz`, { headers });
            strict_1.default.equal(readyBefore.status, 200);
            strict_1.default.deepEqual(await readyBefore.json(), {
                // TIME-ZONE-DATA-1: what readiness measured (this process's Node
                // data, and the probes both sides answered as recorded).
                checks: {
                    postgres: 'up',
                    zoneData: {
                        node: process.versions.tz,
                        probesAgreed: zone_data_guard_js_1.ZONE_DATA_PROBES.length,
                    },
                },
                status: 'ready',
            });
            assertPropagation(readyBefore);
            await execFileAsync('docker', ['stop', '--time', '1', containerName]);
            const readyAfter = await fetch(`${baseUrl}/readyz`, { headers });
            strict_1.default.equal(readyAfter.status, 503);
            strict_1.default.deepEqual(await readyAfter.json(), {
                checks: { postgres: 'down' },
                status: 'not_ready',
            });
            assertPropagation(readyAfter);
            const liveAfter = await fetch(`${baseUrl}/healthz`, { headers });
            strict_1.default.equal(liveAfter.status, 200);
            strict_1.default.deepEqual(await liveAfter.json(), { status: 'ok' });
            const metricResponse = await fetch(`${baseUrl}/metrics`, { headers });
            strict_1.default.equal(metricResponse.status, 200);
            const metricEvidence = await metricResponse.text();
            strict_1.default.match(metricEvidence, /north_star_readiness_checks_total\{dependency="postgres",result="ready"\} 1/u);
            strict_1.default.match(metricEvidence, /north_star_readiness_checks_total\{dependency="postgres",result="not_ready"\} 1/u);
            strict_1.default.match(metricEvidence, /north_star_errors_total\{code="readiness\.postgres_unavailable"\} 1/u);
            const records = lines.map((line) => JSON.parse(line));
            strict_1.default.ok(records.length >= 5);
            strict_1.default.ok(records.every((record) => record.correlationId === correlationId &&
                record.traceId === traceId));
            const errorRecord = records.find((record) => record.event === 'readiness.check.failed');
            strict_1.default.deepEqual(errorRecord?.error, {
                code: 'readiness.postgres_unavailable',
                type: 'Error',
            });
            strict_1.default.equal(JSON.stringify(errorRecord).includes('password'), false);
            await writeEvidenceIfRequested({
                health: {
                    correlationId,
                    healthAfterPostgresStop: 200,
                    healthBeforePostgresStop: 200,
                    readyAfterPostgresStop: 503,
                    readyBeforePostgresStop: 200,
                    traceId,
                },
                lines,
                metricEvidence,
            });
        }
        finally {
            await close(server);
            await postgres.close();
        }
    });
});
function assertPropagation(response) {
    strict_1.default.equal(response.headers.get('x-correlation-id'), correlationId);
    strict_1.default.equal(response.headers.get('traceparent'), traceParent);
}
async function listen(server) {
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
}
async function close(server) {
    if (!server.listening)
        return;
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
}
async function writeEvidenceIfRequested(evidence) {
    const directory = process.env.OBSERVABILITY_EVIDENCE_DIR;
    if (!directory)
        return;
    await (0, promises_1.mkdir)(directory, { recursive: true });
    await Promise.all([
        (0, promises_1.writeFile)(`${directory}/health-evidence.json`, `${JSON.stringify(evidence.health, null, 2)}\n`),
        (0, promises_1.writeFile)(`${directory}/structured-logs.ndjson`, `${evidence.lines.join('\n')}\n`),
        (0, promises_1.writeFile)(`${directory}/metrics.prom`, evidence.metricEvidence),
    ]);
}
