"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fixture_process_js_1 = require("../../apps/web/test/browser/fixture-process.js");
/**
 * CI-7 item 3. The fixture child of `meta-sales.spec.ts` is started and
 * stopped through `startFixtureProcess`, whose waits are bounded and whose
 * failures carry the child's output. These cases run real child processes.
 *
 * WHAT THIS CANNOT PROVE. That the CI flake had one of these two stalls: the
 * flake was seen three times and not reproduced. It proves the next occurrence
 * fails in about two minutes, names its stage and prints the child's output,
 * instead of reading "Test timeout of 480000ms exceeded" alone.
 */
const options = (script, overrides = {}) => ({
    command: process.execPath,
    args: ['-e', script],
    cwd: process.cwd(),
    readyPattern: /READY=(.*)/u,
    startupMilliseconds: 5_000,
    stopMilliseconds: 5_000,
    ...overrides,
});
(0, node_test_1.default)('a fixture that prints its URL and exits on SIGTERM starts and stops cleanly', async () => {
    const fixture = await (0, fixture_process_js_1.startFixtureProcess)(options(`process.on('SIGTERM', () => { console.log('DONE'); process.exit(0); }); console.log('READY=http://127.0.0.1:1/'); setInterval(() => {}, 1000);`));
    strict_1.default.equal(fixture.url, 'http://127.0.0.1:1/');
    const stopped = await fixture.stop();
    strict_1.default.equal(stopped.exited, true);
    // The spec asserts a clean exit from these two fields (CI-8).
    strict_1.default.equal(stopped.code, 0);
    strict_1.default.equal(stopped.signal, null);
    strict_1.default.match(stopped.output, /DONE/u);
});
// The handler is installed before the URL is printed: the parent kills the
// child the moment it reads the URL, on another core.
(0, node_test_1.default)('a fixture that never prints its URL fails at the deadline with its output', async () => {
    const started = Date.now();
    await strict_1.default.rejects((0, fixture_process_js_1.startFixtureProcess)(options(`console.log('booting'); setInterval(() => {}, 1000);`, {
        startupMilliseconds: 3_000,
    })), /printed no URL within 3000 ms; output so far:/u);
    strict_1.default.ok(Date.now() - started < 12_000, 'the failure was not immediate');
});
(0, node_test_1.default)('a fixture that exits before it is ready fails with its output', async () => {
    await strict_1.default.rejects((0, fixture_process_js_1.startFixtureProcess)(options(`console.error('boom'); process.exit(3);`)), /exited before it was ready:\nboom/u);
});
(0, node_test_1.default)('a fixture that ignores SIGTERM is reported as not exited and is killed', async () => {
    const fixture = await (0, fixture_process_js_1.startFixtureProcess)(options(`process.on('SIGTERM', () => {}); console.log('READY=u'); setInterval(() => {}, 1000);`, { stopMilliseconds: 300 }));
    const started = Date.now();
    const stopped = await fixture.stop();
    strict_1.default.equal(stopped.exited, false);
    strict_1.default.equal(stopped.code, null);
    strict_1.default.ok(Date.now() - started < 4_000, 'stop waited far past its deadline');
    // A second stop finds nothing left to wait for.
    const again = await fixture.stop();
    strict_1.default.equal(again.exited, true);
    // It died of the kill, so it is not a clean exit.
    strict_1.default.equal(again.signal, 'SIGKILL');
});
(0, node_test_1.default)('a fixture that exits non-zero on SIGTERM reports that code', async () => {
    const fixture = await (0, fixture_process_js_1.startFixtureProcess)(options(`process.on('SIGTERM', () => process.exit(7)); console.log('READY=u'); setInterval(() => {}, 1000);`));
    const stopped = await fixture.stop();
    strict_1.default.equal(stopped.exited, true);
    strict_1.default.equal(stopped.code, 7);
});
