"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const reachability_producers_js_1 = require("./reachability-producers.js");
/**
 * HOT-FILES-1: runs one PostgreSQL suite producer -- exactly the files its
 * reachability producer names, which come from the `// postgres-suite:` tags
 * (test/helpers/postgres-suites.ts) -- with the evidence reporter, serially.
 * package.json invokes it as `... run-suite.sh <id> -- node --import tsx
 * test/helpers/run-postgres-suite.ts <id>`, so no package script names a file.
 */
const id = process.argv[2];
if (id === undefined || !/^postgres-[a-z0-9-]+$/u.test(id)) {
    throw new Error('usage: run-postgres-suite.ts <postgres producer id>');
}
const producer = (0, reachability_producers_js_1.getReachabilityProducer)(id);
if (producer.argv.length === 0) {
    throw new Error(`POSTGRES_SUITE_EMPTY: no test file names ${id}`);
}
const result = (0, node_child_process_1.spawnSync)(process.execPath, [
    '--import',
    'tsx',
    '--test',
    '--test-concurrency=1',
    '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
    `--test-reporter-destination=${producer.evidencePath}`,
    '--test-reporter=tap',
    '--test-reporter-destination=stdout',
    ...producer.argv,
], {
    env: { ...process.env, REACHABILITY_SUITE_ID: producer.id },
    stdio: 'inherit',
});
if (result.error)
    throw result.error;
process.exitCode = result.status ?? 1;
