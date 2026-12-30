"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REWORDED = exports.olderWords = void 0;
const node_child_process_1 = require("node:child_process");
const node_path_1 = require("node:path");
const node_url_1 = require("node:url");
const loader = (0, node_path_1.resolve)('test/helpers/older-words-loader.mjs');
/**
 * WRITTEN-AT-APPLY-1: launches the isolated worker as an older version of the
 * platform had it (`older-words-loader.mjs`). What it makes is what a company
 * has live when we reword something a change writes.
 */
const olderWords = (path, execArgv, environment) => (0, node_child_process_1.fork)(path, [], {
    env: environment,
    execArgv: [
        ...execArgv,
        `--allow-fs-read=${loader}`,
        '--import',
        (0, node_url_1.pathToFileURL)(loader).href,
    ],
    serialization: 'advanced',
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
});
exports.olderWords = olderWords;
/** The words of today, and the ones that version wrote instead. */
exports.REWORDED = {
    group: { now: '"label":"Custom"', before: '"label":"Own records"' },
    page: { now: ' detail"', before: ' detail page"' },
};
