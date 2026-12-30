"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_events_1 = require("node:events");
const node_test_1 = __importDefault(require("node:test"));
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const roleCheck = `SELECT current_user AS role FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`;
const identity = `SELECT set_config('north_star.tenant_id', $1, true)`;
const epoch = `SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id = $1`;
const read = `SELECT record_id FROM north_star_module.t WHERE record_id = $1`;
/** One trusted request transaction, as request-context.ts sends it. */
function envelope(meter, client, body) {
    meter.observe(client, 'BEGIN', undefined);
    meter.observe(client, roleCheck, undefined);
    meter.observe(client, identity, ['tenant']);
    body();
    meter.observe(client, 'COMMIT', undefined);
    // PUBLISH-SPEED-1: the release cleanup is one simple query, two statements.
    meter.observe(client, 'RESET ROLE; RESET ALL', undefined);
}
const roleFacts = `SELECT current_user AS current_role,
            session_user AS session_role,
            role.rolsuper AS superuser,
            role.rolbypassrls AS bypass_rls
       FROM pg_catalog.pg_roles AS role
      WHERE role.rolname = current_user`;
(0, node_test_1.default)('SPEED-1 meter: a transaction is a BEGIN, never the cleanup after its COMMIT', () => {
    const meter = new request_work_meter_js_1.RequestWorkMeter();
    const client = {};
    envelope(meter, client, () => {
        meter.observe(client, epoch, ['tenant']);
        meter.observe(client, 'SET LOCAL ROLE north_star_module_runtime', undefined);
        meter.observe(client, read, ['a']);
    });
    strict_1.default.deepEqual(meter.counts(), {
        authorization: 1,
        repeats: 0,
        statements: 9,
        transactions: 1,
    });
    // A statement outside BEGIN is its own (implicit) transaction.
    meter.observe(client, read, ['b']);
    strict_1.default.equal(meter.counts().transactions, 2);
});
(0, node_test_1.default)('PUBLISH-SPEED-1 meter: a merged envelope query counts as the statements the server runs, exactly as when they were sent apart', () => {
    const apart = new request_work_meter_js_1.RequestWorkMeter();
    const merged = new request_work_meter_js_1.RequestWorkMeter();
    const one = {};
    const two = {};
    const body = (meter, client, send) => {
        meter.observe(client, 'BEGIN', undefined);
        meter.observe(client, roleCheck, undefined);
        meter.observe(client, identity, ['tenant']);
        send(meter, client, 'SET LOCAL ROLE north_star_module_runtime');
        meter.observe(client, read, ['a']);
        send(meter, client, 'RESET ROLE');
        meter.observe(client, 'COMMIT', undefined);
    };
    body(apart, one, (meter, client, role) => {
        meter.observe(client, role, undefined);
        meter.observe(client, roleFacts, undefined);
    });
    apart.observe(one, 'RESET ROLE', undefined);
    apart.observe(one, 'RESET ALL', undefined);
    body(merged, two, (meter, client, role) => meter.observe(client, `${role}; ${roleFacts}`, undefined));
    merged.observe(two, 'RESET ROLE; RESET ALL', undefined);
    strict_1.default.deepEqual(merged.counts(), apart.counts(), 'a merged envelope query was not counted as the statements the server runs');
    strict_1.default.deepEqual(merged.counts(), {
        authorization: 0,
        repeats: 0,
        statements: 11,
        transactions: 1,
    });
    // Only a leading role statement is split: other text stays one statement.
    const other = new request_work_meter_js_1.RequestWorkMeter();
    other.observe({}, `SELECT 1; SELECT 2`, undefined);
    other.observe({}, `RESET ALL; RESET ROLE`, undefined);
    strict_1.default.equal(other.counts().statements, 2);
});
(0, node_test_1.default)('SPEED-1 meter: an identical statement repeats only with identical parameters, and the envelope never counts', () => {
    const meter = new request_work_meter_js_1.RequestWorkMeter();
    const first = {};
    const second = {};
    envelope(meter, first, () => {
        meter.observe(first, read, ['a']);
        meter.observe(first, read, ['b']);
    });
    envelope(meter, second, () => {
        meter.observe(second, read, ['a']);
        meter.observe(second, epoch, ['tenant']);
        meter.observe(second, epoch, ['tenant']);
    });
    const counts = meter.counts();
    strict_1.default.equal(counts.transactions, 2);
    strict_1.default.equal(counts.repeats, 2, 'read(a) again and the epoch again');
    strict_1.default.equal(counts.authorization, 2);
});
(0, node_test_1.default)('SPEED-1 meter: a metered pool counts only inside a probe, and Server-Timing round-trips', async () => {
    const sent = [];
    const pool = new node_events_1.EventEmitter();
    (0, request_work_meter_js_1.meterPoolStatements)(pool);
    const client = {
        query(text) {
            sent.push(text);
            return Promise.resolve({ rows: [] });
        },
    };
    pool.emit('connect', client);
    await client.query('BEGIN');
    const probe = (0, request_work_meter_js_1.createRequestWorkProbe)();
    const header = await probe.measure(async (serverTiming) => {
        await client.query('BEGIN');
        await client.query(read);
        await client.query('COMMIT');
        return serverTiming();
    });
    await client.query('COMMIT');
    strict_1.default.equal(sent.length, 5, 'every call still reaches the client');
    const parsed = (0, request_work_meter_js_1.parseServerTiming)(header);
    strict_1.default.ok(parsed, header);
    strict_1.default.deepEqual({ ...parsed, milliseconds: 0 }, {
        authorization: 0,
        milliseconds: 0,
        repeats: 0,
        statements: 3,
        transactions: 1,
    });
    strict_1.default.equal((0, request_work_meter_js_1.parseServerTiming)((0, request_work_meter_js_1.serverTimingValue)({ authorization: 4, repeats: 3, statements: 2, transactions: 1 }, 12.5))?.repeats, 3);
    strict_1.default.equal((0, request_work_meter_js_1.parseServerTiming)(null), null);
});
