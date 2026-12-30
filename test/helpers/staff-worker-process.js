"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startStaffWorkerProcess = startStaffWorkerProcess;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
/**
 * OWNER-JOURNEYS-2. The deployment's staff worker, started as production
 * starts it: `staff services` (apps/api/src/staff-main.ts) with
 * STAFF_SERVICES=worker, a separate process holding only the worker's own
 * database logins (the verifier login and the installer's publishing login;
 * the supervisor withholds every other credential). Each pass applies
 * pending passkey decisions, then prepares storage and makes independently
 * approved designs live. The test sends it no attempt, patch or command; it
 * only waits for what the worker stored.
 */
function startStaffWorkerProcess(f, 
/** GO-LIVE-WAIT-1: seconds between regular looks (a deployment has 30). */
intervalSeconds = 1, 
/** SIGNIN-CARE-1: settings the deployment gives beside the usual ones. */
settings = {}) {
    // A setting of the machine that runs the test is never the deployment's.
    const inherited = { ...process.env };
    delete inherited.STAFF_WORKER_HOUSEKEEPING;
    const { review, realm } = f;
    strict_1.default.ok(review);
    const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'], {
        env: {
            ...inherited,
            STAFF_TENANT_ID: realm.tenantId,
            STAFF_ENVIRONMENT_ID: realm.environmentId,
            STAFF_ERP_ORIGIN: realm.erpOrigin,
            STAFF_IDENTITY_ORIGIN: realm.identityOrigin,
            STAFF_RP_ID: realm.rpId,
            STAFF_ACTIVATION_DATABASE_URL: review.databaseUrl('north_star_activation_verifier'),
            STAFF_PUBLISHING_DATABASE_URL: review.databaseUrl('postgres'),
            STAFF_SERVICES: 'worker',
            STAFF_WORKER_INTERVAL_SECONDS: String(intervalSeconds),
            ...settings,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    // Keep the tail only: a long journey prints one line a second.
    const keep = (chunk) => {
        output = (output + String(chunk)).slice(-20_000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const exit = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
    // OWNER-JOURNEYS-4 (OWNER-JOURNEYS-2 review M3): a stop never waits
    // without a limit; a supervisor that does not end in 10 s is killed.
    const stop = async () => {
        if (child.exitCode === null && child.signalCode === null)
            child.kill('SIGTERM');
        let timer;
        const killed = new Promise((resolve) => {
            timer = setTimeout(() => {
                child.kill('SIGKILL');
                resolve(null);
            }, 10_000);
        });
        try {
            return await Promise.race([exit, killed.then(() => exit)]);
        }
        finally {
            clearTimeout(timer);
        }
    };
    review.onClose(async () => {
        await stop();
    }, 'the staff worker process');
    return {
        output: () => output,
        stop,
        /**
         * Wait for a fact the worker stores; fails with its recent output.
         * OWNER-JOURNEYS-4 (review M3): the wait ends at 90 s, well inside the
         * test's limit, so the worker's output is printed; a design goes live in
         * a few seconds at a 1 s interval. A worker child that exited (the
         * supervisor restarts it forever) fails at once.
         */
        async until(fact, what) {
            const deadline = Date.now() + 90_000;
            while (!(await fact())) {
                strict_1.default.equal(child.exitCode, null, 'the staff worker process ended: ' + output);
                strict_1.default.ok(!output.includes('STAFF_SERVICE_EXITED'), 'the staff worker child exited: ' + output);
                strict_1.default.ok(Date.now() < deadline, what + ': ' + output);
                await new Promise((resolve) => setTimeout(resolve, 500));
            }
        },
    };
}
