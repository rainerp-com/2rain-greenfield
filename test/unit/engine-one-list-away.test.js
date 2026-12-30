"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-283 point 54: what holds for every engine source is asked of every one.
 * `one-list-away.ts` reads each source and figure a design uses without one
 * list, each in turn, on PostgreSQL; a new engine has to be in one of those
 * designs, or this fails. Two kinds of engine are in no list, and are asked in
 * the place where they stand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const texts = (0, node_fs_1.globSync)('test/postgres/*.test.ts').map((path) => (0, node_fs_1.readFileSync)(path, 'utf8'));
const named = (holds) => texts
    .filter((text) => text.includes(holds))
    .flatMap((text) => [
    ...[...text.matchAll(/'(northstar\.\w+):(?:source|figure)\./gu)].map(([, provider]) => provider),
    // A company's own queries are named by the company.
    ...(text.includes('COMPANY_QUERY_SOURCE')
        ? [index_js_1.COMPANY_QUERY_PROVIDER]
        : []),
]);
/** A day or a period, or the company's own lists: only a report asks for them.
 * `everyColumnToldTruly` takes each right away from a report on every source. */
const REPORTS = ['northstar.ledger', 'northstar.records'];
(0, node_test_1.test)('every engine that lets others list something is read without one list, each in turn', () => {
    const ofOneRecord = (0, node_fs_1.globSync)('packages/canonical-model/src/*-source.ts')
        .map((path) => (0, node_fs_1.readFileSync)(path, 'utf8'))
        .flatMap((text) => text
        .split('registerEngineSourceProvider({')
        .slice(1)
        // It answers for the record of its page and is offered for no list:
        // `record-parts-rights` takes the rights of those away.
        .filter((block) => block.includes('sourceOfOneRecord(revision'))
        .flatMap((block) => {
        const [, id, constant] = /^\s*provider: (?:'([^']+)'|(\w+))/u.exec(block) ?? [];
        return (id ??
            new RegExp(`const ${String(constant)} = '([^']+)'`, 'u').exec(text)[1]);
    }));
    strict_1.default.ok(ofOneRecord.length > 5, 'no engine of one record was found');
    const asked = named('oneListAway({');
    strict_1.default.deepEqual((0, index_js_1.engineProviderKeys)().filter((key) => !asked.includes(key) &&
        !REPORTS.includes(key) &&
        !ofOneRecord.includes(key)), [], 'an engine whose sources or figures no test reads without one list: make a list of it in a PostgreSQL test and call oneListAway');
    strict_1.default.ok(texts.some((text) => text.includes('everyColumnToldTruly({')));
});
