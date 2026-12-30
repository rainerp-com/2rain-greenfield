"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ordersDesign = void 0;
/**
 * BUILT-IN-OUT-1: a test whose FIRST import is this one runs on the design of
 * before the built-in orders, slips, invoices and bills went. That design is
 * frozen in `test/fixtures/orders-design`: it never ships and is never edited.
 * It is kept because the posting code still recognises those records, and goes
 * with the last of that code. The list of tests that use it MAY ONLY LOSE LINES:
 * `test/architecture/frozen-design-users.json`, which
 * `test/architecture/built-in-orders-exit.test.ts` holds.
 *
 * Reads of the release folder answer from the frozen one, in this process and
 * in the processes a test starts. Nothing in the application knows of this.
 */
const node_fs_1 = __importDefault(require("node:fs"));
const node_module_1 = require("node:module");
const node_path_1 = require("node:path");
const node_url_1 = require("node:url");
// A process a test starts may stand in another folder; it is told the root.
const root = process.env.NORTH_STAR_TEST_ROOT ?? process.cwd();
process.env.NORTH_STAR_TEST_ROOT = root;
const self = (0, node_path_1.resolve)(root, 'test/helpers/use-orders-design.ts');
const release = (0, node_path_1.resolve)(root, 'apps/web/release');
const frozen = (0, node_path_1.resolve)(root, 'test/fixtures/orders-design');
const REDIRECTED = /^(?:app\.authored\.json|app\.compiled(?:\/.*)?|current-policy-bindings\.json|unbound-permission-acknowledgement\.json)$/u;
/** The stored database layout of a new tenant follows the design. */
const SCHEMA = 'fresh-tenant-full-replay-schema.snapshot.json';
function redirected(path) {
    if (typeof path !== 'string' && !(path instanceof URL))
        return path;
    const full = (0, node_path_1.resolve)(path instanceof URL ? (0, node_url_1.fileURLToPath)(path) : path);
    if (full === (0, node_path_1.resolve)(root, 'test/postgres', SCHEMA))
        return (0, node_path_1.resolve)(frozen, SCHEMA);
    if (!full.startsWith(`${release}/`))
        return path;
    const local = full.slice(release.length + 1);
    return REDIRECTED.test(local) ? (0, node_path_1.resolve)(frozen, local) : path;
}
if (!node_fs_1.default.existsSync((0, node_path_1.resolve)(frozen, 'app.authored.json')) ||
    !node_fs_1.default.existsSync(self))
    throw new Error(`Run this test from the repository root, not ${root}`);
const MARK = Symbol.for('north-star.test.orders-design');
const marked = globalThis;
if (!marked[MARK]) {
    marked[MARK] = true;
    const wrap = (owner, names) => {
        const readers = owner;
        for (const name of names) {
            const read = readers[name];
            readers[name] = function (path, ...rest) {
                return read.call(this, redirected(path), ...rest);
            };
        }
    };
    wrap(node_fs_1.default, ['existsSync', 'readFileSync', 'readdirSync', 'statSync']);
    wrap(node_fs_1.default.promises, ['readFile', 'readdir', 'stat']);
    (0, node_module_1.syncBuiltinESMExports)();
    const again = `--import=${(0, node_url_1.pathToFileURL)(self).href}`;
    // By its full path: a test may start an older copy in another folder.
    const loader = (0, node_url_1.pathToFileURL)((0, node_module_1.createRequire)((0, node_path_1.resolve)(root, 'package.json')).resolve('tsx')).href;
    // Playwright reads a spec first in its runner, whose child is its own worker
    // with its own loader; only the worker starts processes for the test.
    const playwrightRunner = /[\\/]@?playwright[\\/]/u.test(process.argv[1] ?? '') &&
        process.env.TEST_WORKER_INDEX === undefined;
    if (!playwrightRunner && !process.env.NODE_OPTIONS?.includes(again))
        process.env.NODE_OPTIONS =
            `${process.env.NODE_OPTIONS ?? ''} --import=${loader} ${again}`.trim();
}
/** The frozen design itself, a fresh copy each time. */
const ordersDesign = () => JSON.parse(node_fs_1.default.readFileSync((0, node_path_1.resolve)(frozen, 'app.authored.json'), 'utf8'));
exports.ordersDesign = ordersDesign;
