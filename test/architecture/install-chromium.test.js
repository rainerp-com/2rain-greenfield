"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * The install step of the browser jobs (.github/actions/install-chromium): it
 * installs packages only when the cached browser lacks a library, limits each
 * try, tries twice, and says in the log which way it took. The package
 * manager, `ldd` and `sudo` are stand-ins here; nothing is installed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const ACTION = '.github/actions/install-chromium/';
const SCRIPT = (0, node_path_1.resolve)(ACTION + 'libraries.sh');
/** One run on a runner whose `ldd` says `answer`, and whose installs do `node`. */
function step(options) {
    const home = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'install-chromium-'));
    try {
        const bin = (0, node_path_1.join)(home, 'bin');
        const browsers = (0, node_path_1.join)(home, 'browsers');
        (0, node_fs_1.mkdirSync)(bin);
        (0, node_fs_1.mkdirSync)(browsers);
        const program = (path, body) => {
            (0, node_fs_1.writeFileSync)(path, `#!/bin/bash\n${body}\n`);
            (0, node_fs_1.chmodSync)(path, 0o755);
        };
        for (const name of options.programs ?? ['chrome', 'headless_shell'])
            program((0, node_path_1.join)(browsers, name), 'exit 0');
        program((0, node_path_1.join)(bin, 'ldd'), options.ldd);
        program((0, node_path_1.join)(bin, 'sudo'), 'exec "$@"');
        program((0, node_path_1.join)(bin, 'dpkg'), 'exit 0');
        const calls = (0, node_path_1.join)(home, 'calls');
        program((0, node_path_1.join)(bin, 'node'), `echo "$*" >> ${calls}; try=$(wc -l < ${calls}); ${options.node ?? 'exit 0'}`);
        const started = process.hrtime.bigint();
        const done = (0, node_child_process_1.spawnSync)('bash', [SCRIPT, browsers], {
            encoding: 'utf8',
            env: {
                ...process.env,
                PATH: `${bin}:${process.env.PATH ?? ''}`,
                CHROMIUM_LIBRARIES_SECONDS: '1',
            },
        });
        return {
            status: done.status,
            said: done.stdout,
            seconds: Number(process.hrtime.bigint() - started) / 1e9,
            calls: (0, node_fs_1.existsSync)(calls)
                ? (0, node_fs_1.readFileSync)(calls, 'utf8').trim().split('\n')
                : [],
        };
    }
    finally {
        (0, node_fs_1.rmSync)(home, { recursive: true, force: true });
    }
}
const COMPLETE = 'echo "libnss3.so => /lib/libnss3.so (0x1)"';
const LACKING = 'echo "libnss3.so => not found"';
(0, node_test_1.default)('a runner that has every library installs nothing, and says so', () => {
    const run = step({ ldd: COMPLETE });
    strict_1.default.deepEqual([run.status, run.calls], [0, []]);
    strict_1.default.match(run.said, /all present on this runner, no package installed/u);
});
(0, node_test_1.default)('a missing library, a browser that is not there or not read: the packages are installed', () => {
    for (const [ldd, programs, why] of [
        [LACKING, undefined, /libnss3\.so => not found/u],
        [COMPLETE, ['chrome'], /found 1 of the 2 cached browser programs/u],
        [COMPLETE, [], /found 0 of the 2/u],
        ['exit 1', undefined, /ldd could not read it/u],
    ]) {
        const run = step({ ldd, ...(programs && { programs }) });
        strict_1.default.equal(run.status, 0, run.said);
        strict_1.default.match(run.said, why);
        strict_1.default.deepEqual(run.calls, [
            'node_modules/@playwright/test/cli.js install-deps chromium',
        ]);
        strict_1.default.match(run.said, /installed by try 1 of 2/u);
    }
});
(0, node_test_1.default)('a try that hangs is ended and tried again, twice at most', () => {
    const second = step({
        ldd: LACKING,
        node: 'if [ "$try" = 1 ]; then sleep 60; fi',
    });
    strict_1.default.equal(second.status, 0, second.said);
    strict_1.default.match(second.said, /try 1 of 2 failed or took over 1 seconds/u);
    strict_1.default.match(second.said, /installed by try 2 of 2/u);
    strict_1.default.ok(second.seconds < 30, 'the hanging try was not ended');
    const never = step({ ldd: LACKING, node: 'exit 1' });
    strict_1.default.deepEqual([never.status, never.calls.length], [1, 2]);
    strict_1.default.match(never.said, /::error::.*not installed in 2 tries/u);
});
(0, node_test_1.default)('the action uses it for a cached and for a downloaded browser, and nothing else installs packages', () => {
    const action = (0, node_fs_1.readFileSync)(ACTION + 'action.yml', 'utf8');
    strict_1.default.equal(action.match(/libraries\.sh/gu)?.length, 1);
    strict_1.default.doesNotMatch(action, /--with-deps|install-deps/u);
    const [, last] = action.split('Install the libraries Chromium lacks');
    strict_1.default.doesNotMatch(last, /\bif:/u);
});
