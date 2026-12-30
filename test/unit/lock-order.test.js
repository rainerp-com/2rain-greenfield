"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** LOST-SAYS-1: a list of steps takes the diaries of its units where the one
 * order of locks has them (ADR-0094 point 9): inside `lockStepKeys`, which
 * takes them before the company. `lost-says-locks` proves that function with
 * two sessions; this holds that every list goes through it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const read = (name) => (0, node_fs_1.readFileSync)(`packages/postgres-provider/src/${name}.ts`, 'utf8');
const times = (text, what) => text.split(what).length - 1;
(0, node_test_1.default)('a list of steps takes the diary of each unit inside the keys, before the company, and nowhere else', () => {
    const source = read('module-runtime-interpreter');
    const from = source.indexOf('  async #lockStepList(');
    const list = source.slice(from, source.indexOf('\n  }\n', from));
    const keys = list.slice(list.indexOf('await lockStepKeys('), list.indexOf('\n      );\n', list.indexOf('await lockStepKeys(')));
    strict_1.default.equal(times(list, 'platform.lock_record'), 0);
    strict_1.default.equal(times(list, 'lockDiaries('), 0);
    // The units it ends and those of the press it takes back, in one order.
    strict_1.default.match(keys, /return \[\.\.\.booked\.map\(\(\{ unit \}\) => unit\), \.\.\.undone\.units\];/u);
    const order = read('step-locks');
    const at = (what) => {
        strict_1.default.equal(times(order, what), 1, what);
        return order.indexOf(what);
    };
    strict_1.default.ok(at('await lockCharges?.();') < at('await unitsOf?.()'));
    strict_1.default.ok(at('await unitsOf?.()') < at('if (creates) await lockCompany();'));
});
(0, node_test_1.default)('BATCH-278: both kinds of list take all their diaries in one statement', () => {
    for (const name of ['step-locks', 'record-follows-host']) {
        const source = read(name);
        strict_1.default.equal(times(source, 'await lockDiaries(client, ['), 1, name);
        strict_1.default.equal(times(source, 'platform.lock_record_allocations'), 0, name);
    }
    strict_1.default.equal(times(read('step-locks'), 'platform.lock_records_allocations'), 1);
});
(0, node_test_1.default)('BATCH-278: the company and the customer’s turn come before the record a button or held money stands on', () => {
    const order = (name, first, then) => {
        const source = read(name);
        strict_1.default.equal(times(source, first), 1, first);
        strict_1.default.equal(times(source, then), 1, then);
        strict_1.default.ok(source.indexOf(first) < source.indexOf(then), name);
    };
    order('docgen-capability-executor', 'await lockCompany(company);', 'LINK-SET-LATER S3: held, as "Bill lines" holds it');
    const items = read('open-item-capability-executor');
    const from = items.indexOf('async #issueTarget(');
    const issue = items.slice(from, items.indexOf('\n  }\n', from));
    strict_1.default.ok(issue.indexOf('await this.#counterparty(') <
        issue.indexOf('await this.#holdHeldFor('));
    // And a change of the customer never waits for that turn.
    strict_1.default.ok(read('credit-limit-fact').includes('pg_try_advisory_xact_lock'));
    strict_1.default.ok(!read('credit-limit-fact').includes('SELECT pg_advisory_xact_lock'));
});
