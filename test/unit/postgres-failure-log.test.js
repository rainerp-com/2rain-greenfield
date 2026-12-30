"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const closing_on_failure_js_1 = require("../helpers/closing-on-failure.js");
const postgres_failure_log_js_1 = require("../helpers/postgres-failure-log.js");
const at = '2026-12-22 08:01:02.345 UTC';
// The shape PostgreSQL 16 writes: continuation lines start with a tab.
const deadlock = [
    `${at} [71] ERROR:  deadlock detected`,
    `${at} [71] DETAIL:  Process 71 waits for ShareRowExclusiveLock on relation 16999 of database 5; blocked by process 88.`,
    '\tProcess 88 waits for ShareLock on transaction 1201; blocked by process 71.',
    '\tProcess 71: INSERT INTO "nsm_party" (name)',
    "\t\tVALUES ('Ada",
    "\tProcess 5: Lovelace', 4417.25)",
    '\tProcess 88: autovacuum: ANALYZE north_star_module.nsm_company',
    `${at} [71] HINT:  See server log for query details.`,
    `${at} [71] STATEMENT:  INSERT INTO "nsm_party" (name) VALUES ('Ada Lovelace')`,
].join('\n');
(0, node_test_1.default)('the printed database log names both parties of a deadlock', () => {
    strict_1.default.deepEqual((0, postgres_failure_log_js_1.printablePostgresLog)(deadlock), [
        'ERROR [71]: deadlock detected',
        '  Process 71 waits for ShareRowExclusiveLock on relation 16999 of database 5; blocked by process 88.',
        '  Process 88 waits for ShareLock on transaction 1201; blocked by process 71.',
        '  Process 71: INSERT INTO "nsm_party" (name) VALUES ( ...',
        '  Process 88: autovacuum: ANALYZE north_star_module.nsm_company',
    ]);
});
(0, node_test_1.default)('the printed database log holds no row value and no secret', () => {
    const log = [
        deadlock,
        `${at} [72] ERROR:  invalid input syntax for type uuid: "SECRET-1"`,
        `${at} [72] CONTEXT:  unnamed portal parameter $1 = 'SECRET-2'`,
        `${at} [72] STATEMENT:  SELECT 'SECRET-3'`,
        `${at} [73] ERROR:  duplicate key value violates unique constraint "party_name"`,
        `${at} [73] DETAIL:  Key (name)=(SECRET-4) already exists.`,
        `${at} [74] ERROR:  new row for relation "nsm_party" violates check constraint "limit"`,
        `${at} [74] DETAIL:  Failing row contains (SECRET-5, 12).`,
        `${at} [75] LOG:  execute <unnamed>: SELECT $1`,
        `${at} [75] DETAIL:  parameters: $1 = 'SECRET-6'`,
        `${at} [76] WARNING:  the note said SECRET-7`,
        `${at} [77] ERROR:  deadlock detected`,
        `${at} [77] DETAIL:  Process 77 waits for ShareLock on transaction 9; blocked by process 78.`,
        '\tProcess 78 waits for ShareLock on transaction 8; blocked by process 77.',
        '\tProcess 77: UPDATE t SET a = $$SECRET-8$$',
        '\tProcess 78: UPDATE t SET amount = 987654.32 -- SECRET-9',
        `${at} [79] ERROR:  relation "SECRET-10 x" does not exist`,
        '\tSECRET-11',
        'SECRET-12 on a line of no known shape',
    ].join('\n');
    const printed = (0, postgres_failure_log_js_1.printablePostgresLog)(log).join('\n');
    strict_1.default.doesNotMatch(printed, /SECRET|Ada|Lovelace|4417|987654/u, 'the printed database log holds a row value');
    strict_1.default.match(printed, /violates unique constraint "party_name"/u);
    strict_1.default.match(printed, /ERROR \[72\]: \(text withheld/u);
    strict_1.default.match(printed, /Process 78: UPDATE t SET amount = \? \.\.\./u);
});
(0, node_test_1.default)('a long database log prints its newest entries only', () => {
    const printed = (0, postgres_failure_log_js_1.printablePostgresLog)(Array.from({ length: 45 }, (_, index) => `${at} [${String(index)}] ERROR:  deadlock detected`).join('\n'));
    strict_1.default.equal(printed[0], '(5 earlier entries)');
    strict_1.default.equal(printed.length, 41);
    strict_1.default.equal(printed.at(-1), 'ERROR [44]: deadlock detected');
});
(0, node_test_1.default)('a set-up that fails closes the server it started and keeps its own error', async () => {
    const server = (0, node_http_1.createServer)();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
        resolve();
    }));
    const close = () => new Promise((resolve) => server.close(() => {
        resolve();
    }));
    await strict_1.default.rejects((0, closing_on_failure_js_1.closingOnFailure)(close, () => Promise.reject(new Error('publish failed'))), /^Error: publish failed$/u);
    strict_1.default.equal(server.listening, false);
    strict_1.default.equal(await (0, closing_on_failure_js_1.closingOnFailure)(() => Promise.reject(new Error('never called')), () => Promise.resolve('world')), 'world');
});
