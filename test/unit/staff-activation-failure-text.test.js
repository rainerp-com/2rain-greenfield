"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
// HARDEN-1 (L1, L3): an unexpected failure is stored and shown as one fixed
// sentence; the raw error goes to the worker's log only, without connection
// strings, passwords or the values the error echoes. An empty message still
// gives a non-empty reason, so the give-up row's CHECK can never refuse it.
(0, node_test_1.default)('an unexpected activation failure stores a fixed sentence and logs a redacted detail', () => {
    const raw = Object.assign(new Error('duplicate key value violates unique constraint "release_x" for "Acme Ltd" ' +
        "at postgresql://installer:hunter2@db.internal:5432/erp, open '/srv/release/app.json' password=hunter2"), { code: '23505', table: 'release_x', constraint: 'release_x_key' });
    const failed = (0, staff_decisions_js_1.describeRefusal)(raw);
    strict_1.default.equal(failed.status, 'FAILED');
    strict_1.default.equal(failed.reason, staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE);
    strict_1.default.ok(failed.detail);
    for (const leaked of ['hunter2', 'Acme', 'installer', 'db.internal'])
        strict_1.default.ok(!failed.detail.includes(leaked), leaked + ' reached the log');
    // Owner ruling 5 (review L2): the operator's own log keeps file paths and
    // identifier names; they are not secrets and say where to look.
    strict_1.default.match(failed.detail, /open '\/srv\/release\/app\.json'/u);
    strict_1.default.match(failed.detail, /unique constraint "release_x"/u);
    strict_1.default.match(failed.detail, /duplicate key value violates unique constraint/u);
    strict_1.default.match(failed.detail, / code=23505 table=release_x constraint=release_x_key name=Error at=\S+staff-activation-failure-text\.test\.ts:\d+:\d+(?:,[^\s,]+:\d+:\d+)?$/u);
    for (const empty of [new Error(''), new Error('   '), '', undefined]) {
        const outcome = (0, staff_decisions_js_1.describeRefusal)(empty);
        strict_1.default.equal(outcome.status, 'FAILED');
        strict_1.default.equal(outcome.reason, staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE);
        strict_1.default.ok(outcome.reason.trim());
        strict_1.default.ok((0, staff_decisions_js_1.workerLogDetail)(empty).trim());
    }
    // Refusals keep their coded text: the owner needs the reason to fix it.
    const refused = (0, staff_decisions_js_1.describeRefusal)(new customization_service_js_1.CustomizationServiceRefusal('CUSTOMIZE_NOT_APPROVED', 'not approved'));
    strict_1.default.deepEqual(refused, {
        status: 'REFUSED',
        reason: 'CUSTOMIZE_NOT_APPROVED: not approved',
        owner: 'CUSTOMIZE_NOT_APPROVED: not approved',
    });
    // Retryable conditions keep theirs too; they are never stored.
    strict_1.default.equal((0, staff_decisions_js_1.describeRefusal)(Object.assign(new Error('gone'), { code: '08006' })).status, 'WAITING');
});
// ROLLBACK-DRIFT-2 slice 5: a table held for minutes (a backup, a stuck
// session) never ends an approved go-live. Waiting is not counted, whatever
// the number of passes, and the owner reads why.
(0, node_test_1.default)('a busy table is waiting, never a failure of the go-live', () => {
    const busy = (0, staff_decisions_js_1.describeRefusal)(new customization_service_js_1.CustomizationServiceRefusal('CUSTOMIZE_ACTIVATION_DATABASE_BUSY', 'Waiting for the database.'));
    strict_1.default.equal(busy.status, 'WAITING');
    strict_1.default.match(busy.owner, /^Waiting for the database, tried again by itself\./u);
});
(0, node_test_1.default)('the worker log detail is bounded and linear on long input', () => {
    const long = "'".repeat(1) + 'a'.repeat(200_000) + ' password=' + 'x'.repeat(50_000);
    const started = performance.now();
    const detail = (0, staff_decisions_js_1.workerLogDetail)(new Error(long));
    strict_1.default.ok(performance.now() - started < 1000);
    strict_1.default.ok(detail.length <= 500);
});
// HARDEN-1 review L2, L3 (owner ruling 5): a password-like setting is
// redacted whatever its prefix, an address without a scheme is dropped, and
// the log keeps the error's name and a file:line stack for the operator.
(0, node_test_1.default)('the worker log redacts prefixed password settings and bare addresses and keeps a redacted stack', () => {
    const secret = 'Zq9-secret-value';
    for (const [text, kept] of [
        [`connect failed PGPASSWORD=${secret} PGUSER=ops`, 'PGPASSWORD=<redacted>'],
        [`bad setting db_password=${secret}`, 'db_password=<redacted>'],
        [
            `bad setting STAFF_DB_PASSWORD: ${secret}`,
            'STAFF_DB_PASSWORD=<redacted>',
        ],
        [`bad header api_key: ${secret}`, 'api_key=<redacted>'],
        [`cannot reach ops:${secret}@db.internal:5432/erp`, '<address>'],
        [`value "${secret} x" rejected`, '<value>'],
    ]) {
        const detail = (0, staff_decisions_js_1.workerLogDetail)(new Error(text));
        strict_1.default.ok(!detail.includes(secret), text + ' leaked into the log');
        strict_1.default.ok(detail.includes(kept), kept + ' missing from ' + detail);
    }
    const bug = (() => {
        try {
            return String(undefined.release.id);
        }
        catch (error) {
            return error;
        }
    })();
    const detail = (0, staff_decisions_js_1.workerLogDetail)(bug);
    strict_1.default.match(detail, / name=TypeError at=\S+\.ts:\d+:\d+/u);
    strict_1.default.match(detail, /reading 'release'/u);
    const missing = Object.assign(new Error("ENOENT: no such file or directory, open '/srv/erp/app.compiled/x.json'"), { code: 'ENOENT' });
    strict_1.default.match((0, staff_decisions_js_1.workerLogDetail)(missing), /^ENOENT: no such file or directory, open '\/srv\/erp\/app\.compiled\/x\.json' code=ENOENT name=Error at=/u);
});
