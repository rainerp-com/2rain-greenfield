import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
/**
 * The untrusted-definition release gate's runner. Every tenant-authored
 * compile happens in a separate Node process started with a bounded heap and
 * killed at a wall-clock limit; the serving process -- the dev server, the
 * command line -- never compiles a tenant definition itself.
 */
export const SANDBOX_PROTOCOL_VERSION = 'northstar.customization-sandbox/v2';
export const SANDBOX_DEFAULT_LIMITS = Object.freeze({
    heapLimitMegabytes: 1024,
    wallClockLimitMilliseconds: 90_000,
});
export class SandboxFailure extends Error {
    code;
    name = 'SandboxFailure';
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
// The production entry lives under dist/. Its workspace dependencies and the
// fork's native TypeScript loader are installed alongside the source packages.
const root = new URL(import.meta.url.endsWith('.ts') ? '../../../' : '../../../../', import.meta.url);
const workers = {
    compile: 'packages/customization/src/sandbox-worker.ts',
    verifyWorkflowDraft: 'packages/postgres-provider/src/workflow-draft-worker.ts',
    // SANDBOXED-LOGIC-1: compile a logic block and run its examples.
    verifyLogicBlock: 'packages/postgres-provider/src/logic-block-draft-worker.ts',
};
export async function compileInSandbox(request, options = {}) {
    return runSandboxRequest('compile', request, options, SANDBOX_DEFAULT_LIMITS, (value) => value);
}
/** A fresh fork and the same closed environment for every protocol request. */
export function runSandboxRequest(kind, request, options, limits, parse) {
    const heap = Math.min(options.heapLimitMegabytes ?? Infinity, limits.heapLimitMegabytes);
    const wallClock = Math.min(options.wallClockLimitMilliseconds ?? Infinity, limits.wallClockLimitMilliseconds);
    const path = fileURLToPath(new URL(workers[kind], root));
    const execArgv = [
        `--max-old-space-size=${heap}`,
        '--permission',
        ...(kind === 'compile' ? [] : ['--allow-worker']),
        ...['packages', 'node_modules', 'package.json'].map((name) => `--allow-fs-read=${fileURLToPath(new URL(name, root))}`),
        '--experimental-transform-types',
        '--import',
        new URL('packages/customization/src/sandbox-loader.mjs', root).href,
    ];
    const environment = { NORTH_STAR_SANDBOX_WALL_CLOCK_MS: String(wallClock) };
    const attempt = (first) => new Promise((resolve, reject) => {
        const child = (options.launch ?? defaultLaunch)(path, execArgv, environment);
        let settled = false;
        let cancelStart = () => { };
        const settle = (action) => {
            if (settled)
                return;
            settled = true;
            cancel();
            cancelStart();
            action();
        };
        const cancel = (options.startTimer ?? defaultTimer)(wallClock, () => {
            child.kill('SIGKILL');
            settle(() => {
                reject(new SandboxFailure('SANDBOX_TIMED_OUT', kind === 'verifyWorkflowDraft'
                    ? 'The workflow draft took too long to verify.'
                    : kind === 'verifyLogicBlock'
                        ? 'The calculation took too long to check.'
                        : `the isolated compile did not finish within ${String(wallClock)} ms`));
            });
        });
        // Rarely a process never comes up. It has done nothing then: it is stopped
        // and started once more after a third of its limit; the second has all of it.
        if (first)
            cancelStart = (options.startTimer ?? defaultTimer)(Math.floor(wallClock / 3), () => {
                settle(() => {
                    child.kill('SIGKILL');
                    resolve(NOT_STARTED);
                });
            });
        child.on('message', (message) => {
            if (isStarted(message)) {
                cancelStart();
                return;
            }
            settle(() => {
                child.kill('SIGKILL');
                if (typeof message !== 'object' ||
                    message === null ||
                    message.protocol !==
                        SANDBOX_PROTOCOL_VERSION) {
                    reject(new SandboxFailure('SANDBOX_PROTOCOL_INVALID', 'the sandbox answered outside its protocol'));
                    return;
                }
                const answer = message;
                if (answer.environmentRefusal) {
                    reject(new SandboxFailure('SANDBOX_REFUSED_ENVIRONMENT', answer.environmentRefusal));
                    return;
                }
                if (!answer.response) {
                    reject(new SandboxFailure('SANDBOX_PROTOCOL_INVALID', 'the sandbox sent no response'));
                    return;
                }
                try {
                    resolve(parse(answer.response));
                }
                catch (error) {
                    reject(error);
                }
            });
        });
        child.once('exit', (code, signal) => {
            settle(() => {
                reject(new SandboxFailure('SANDBOX_CRASHED', `the isolated ${kind} exited before answering (${String(code ?? signal)})`));
            });
        });
        child.once('error', (error) => {
            settle(() => {
                reject(new SandboxFailure('SANDBOX_CRASHED', error.message));
            });
        });
        child.send({ protocol: SANDBOX_PROTOCOL_VERSION, kind, request });
    });
    return attempt(true).then((answer) => answer === NOT_STARTED ? attempt(false) : answer);
}
const NOT_STARTED = Symbol('the process never came up');
const isStarted = (message) => typeof message === 'object' &&
    message !== null &&
    message.protocol === SANDBOX_PROTOCOL_VERSION &&
    message.started === true;
/** What each worker says once it listens. */
export function sayStarted() {
    process.send?.({ protocol: SANDBOX_PROTOCOL_VERSION, started: true });
}
function defaultLaunch(path, execArgv, environment) {
    return fork(path, [], {
        env: environment,
        execArgv: [...execArgv],
        serialization: 'advanced',
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
}
function defaultTimer(milliseconds, onExpiry) {
    const handle = setTimeout(onExpiry, milliseconds);
    return () => {
        clearTimeout(handle);
    };
}
