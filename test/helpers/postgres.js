"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINEAGE_INSTALL_VOLUME = exports.postgresTestImage = void 0;
exports.startTestPostgres = startTestPostgres;
exports.withEphemeralPostgres = withEphemeralPostgres;
exports.waitUntilReady = waitUntilReady;
exports.classifyEphemeralPostgresContainerState = classifyEphemeralPostgresContainerState;
exports.inspectEphemeralPostgresContainer = inspectEphemeralPostgresContainer;
exports.isEphemeralPostgresReadyInsideContainer = isEphemeralPostgresReadyInsideContainer;
exports.removeEphemeralPostgresContainer = removeEphemeralPostgresContainer;
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = require("node:test");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
// No extension: Playwright loads this file as CommonJS and does not map .js to .ts.
const postgres_failure_log_1 = require("./postgres-failure-log");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const postgresGuardianPath = (0, node_path_1.join)(__dirname, 'postgres-container-guardian.mjs');
exports.postgresTestImage = 'postgres@sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139';
const terminalContainerStates = new Set([
    'dead',
    'exited',
    'removed',
    'removing',
]);
const waitingContainerStates = new Set([
    'created',
    'paused',
    'restarting',
    'running',
]);
/**
 * The one data volume for a database that installs a whole release lineage and
 * then its successors, reverse edges or a full replay. Every such install keeps
 * each release's artifacts and their write-ahead log: the full-replay generator
 * filled the default of 256 MB then at nineteen entries (SALES-PARITY 28461658), and the
 * lineage-advancing composed tests did the same at entries 6-8 (sqlstate 53100).
 * Room, not a bound: no assertion, timeout or readiness wait changes, and every
 * other test database keeps the default, 512 MB since batch 287: the shipped
 * design had grown until one install filled 256 MB (53100). One preset instead of a literal
 * per test, so the size is stated once (INTEGRATION).
 */
exports.LINEAGE_INSTALL_VOLUME = Object.freeze({ dataSizeMegabytes: 1024 });
/** The registry could not be reached or broke off: nothing was started yet. */
const REGISTRY_UNREACHED = /docker: (?:Error response from daemon: )?[^\n]*(?:received unexpected HTTP status: 5\d\d|TLS handshake timeout|i\/o timeout|Client\.Timeout exceeded|context deadline exceeded|connection reset by peer|connection refused|unexpected EOF|: EOF|no such host|503 Service Unavailable|502 Bad Gateway|504 Gateway)/iu;
/**
 * If Docker Hub throttles, refuses a public manifest or cannot be reached before
 * startup, the public mirror can supply the exact same digest. Keep the container
 * arguments, guardian and all readiness checks. Never retry a database or runtime
 * error.
 */
async function startTestPostgres(options, command = [], runDocker = docker) {
    const start = (image) => runDocker(['run', ...options, image, ...command]);
    try {
        await start(exports.postgresTestImage);
    }
    catch (error) {
        const cause = error instanceof Error ? error.cause : undefined;
        const stderr = cause && typeof cause === 'object' && 'stderr' in cause
            ? cause.stderr
            : undefined;
        if (typeof stderr !== 'string' ||
            !stderr.includes(`Unable to find image '${exports.postgresTestImage}' locally`) ||
            // The image arrived: whatever failed then is the database's own.
            stderr.includes('Status: Downloaded newer image') ||
            (!REGISTRY_UNREACHED.test(stderr) &&
                !/docker: Error response from daemon: [^\n]*toomanyrequests:/iu.test(stderr) &&
                !stderr.includes(`"https://registry-1.docker.io/v2/library/postgres/manifests/${exports.postgresTestImage.split('@')[1]}": unauthorized:`)))
            throw error;
        await start('mirror.gcr.io/library/' + exports.postgresTestImage);
    }
}
/** The databases now running, and how much of each one's log is printed. */
const runningDatabases = new Map();
/**
 * STORAGE-DEADLOCK-1: prints what is new and safe to print in the database's
 * log (test/helpers/postgres-failure-log.ts). It never throws: the test's own
 * failure is the one to report.
 */
async function printDatabaseLog(containerName) {
    try {
        const { stderr, stdout } = await containerLogs(containerName);
        const log = `${stdout}\n${stderr}`;
        const lines = (0, postgres_failure_log_1.printablePostgresLog)(log.slice(runningDatabases.get(containerName) ?? 0));
        runningDatabases.set(containerName, log.length);
        console.error([
            `--- database log of ${containerName} (row values withheld) ---`,
            ...(lines.length > 0 ? lines : ['(no new errors)']),
            '---',
        ].join('\n'));
    }
    catch {
        console.error(`the database log of ${containerName} could not be read`);
    }
}
// A failed subtest does not reach `withEphemeralPostgres`: node:test records
// it and the outer test body goes on. Only where the process is a test file: in
// Playwright, a script or a child process of a test, a hook would start a test
// runner and change how an uncaught error ends the process.
if (/\.test\.[cm]?[jt]s$/u.test(process.argv[1] ?? '')) {
    (0, node_test_1.afterEach)(async (context) => {
        if (!('passed' in context) || context.passed)
            return;
        for (const name of [...runningDatabases.keys()])
            await printDatabaseLog(name);
    });
}
async function withEphemeralPostgres(label, run, { dataSizeMegabytes = 512, trackStatements = false, } = {}) {
    if (!Number.isSafeInteger(dataSizeMegabytes) || dataSizeMegabytes < 1)
        throw new RangeError('dataSizeMegabytes must be a positive integer');
    const safeLabel = label
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, '-')
        .slice(0, 24);
    const containerName = `north-star-${safeLabel}-${process.pid}-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
    let started = false;
    let pool;
    const guardian = await startEphemeralPostgresGuardian(containerName);
    let outcome;
    try {
        await startTestPostgres([
            '--detach',
            '--rm',
            '--name',
            containerName,
            '--label',
            'north-star.ephemeral-postgres=true',
            '--label',
            `north-star.owner-pid=${process.pid}`,
            '--publish',
            '127.0.0.1::5432',
            '--tmpfs',
            `/var/lib/postgresql/data:rw,noexec,nosuid,size=${String(dataSizeMegabytes)}m`,
            '--env',
            'POSTGRES_HOST_AUTH_METHOD=trust',
            '--env',
            'POSTGRES_INITDB_ARGS=--no-sync',
        ], trackStatements
            ? ['-c', 'shared_preload_libraries=pg_stat_statements']
            : []);
        started = true;
        runningDatabases.set(containerName, 0);
        const { stdout } = await docker(['port', containerName, '5432/tcp']);
        const port = Number.parseInt(stdout.trim().split(':').at(-1) ?? '', 10);
        if (!Number.isInteger(port)) {
            throw new Error(`docker returned an invalid PostgreSQL port: ${stdout.trim()}`);
        }
        const connection = {
            database: 'postgres',
            host: '127.0.0.1',
            max: 4,
            port,
            user: 'postgres',
        };
        await waitUntilReady(connection, containerName);
        pool = new pg_1.default.Pool(connection);
        outcome = {
            ok: true,
            value: await run({ containerName, connection, pool }),
        };
    }
    catch (error) {
        outcome = { error, ok: false };
        if (started)
            await printDatabaseLog(containerName);
    }
    runningDatabases.delete(containerName);
    const cleanupErrors = [];
    if (pool) {
        try {
            await pool.end();
        }
        catch (error) {
            cleanupErrors.push(error);
        }
    }
    let containerRemoved = !started;
    if (started) {
        try {
            await removeEphemeralPostgresContainer(containerName);
            containerRemoved = true;
        }
        catch (error) {
            cleanupErrors.push(error);
        }
    }
    try {
        if (containerRemoved) {
            guardian.kill('SIGTERM');
        }
        else {
            guardian.kill('SIGUSR1');
        }
    }
    catch (error) {
        cleanupErrors.push(error);
    }
    if (!outcome.ok) {
        if (cleanupErrors.length === 0)
            throw outcome.error;
        throw new AggregateError([outcome.error, ...cleanupErrors], `ephemeral PostgreSQL operation and cleanup failed: ${containerName}`);
    }
    if (cleanupErrors.length === 1)
        throw cleanupErrors[0];
    if (cleanupErrors.length > 1) {
        throw new AggregateError(cleanupErrors, `ephemeral PostgreSQL cleanup failed: ${containerName}`);
    }
    return outcome.value;
}
function startEphemeralPostgresGuardian(containerName) {
    return new Promise((resolve, reject) => {
        const guardian = (0, node_child_process_1.spawn)(process.execPath, [
            postgresGuardianPath,
            containerName,
            String(process.pid),
            readProcessStartTicks(process.pid),
            String(process.ppid),
            readProcessStartTicks(process.ppid),
        ], {
            detached: true,
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        const onError = (error) => {
            reject(new Error(`ephemeral PostgreSQL guardian failed to start`, {
                cause: error,
            }));
        };
        const onExit = (code, signal) => {
            reject(new Error(`ephemeral PostgreSQL guardian exited before ready: code=${String(code)} signal=${String(signal)}`));
        };
        guardian.once('error', onError);
        guardian.once('exit', onExit);
        guardian.once('message', (message) => {
            if (typeof message !== 'object' ||
                message === null ||
                !('status' in message) ||
                message.status !== 'ready') {
                return;
            }
            guardian.off('error', onError);
            guardian.off('exit', onExit);
            guardian.unref();
            resolve(guardian);
        });
    });
}
function readProcessStartTicks(pid) {
    const stat = (0, node_fs_1.readFileSync)(`/proc/${pid}/stat`, 'utf8');
    const closingParenthesis = stat.lastIndexOf(')');
    if (closingParenthesis < 0) {
        throw new Error(`cannot read process identity for PID ${pid}`);
    }
    const startTicks = stat.slice(closingParenthesis + 2).split(' ')[19];
    if (startTicks === undefined || !/^\d+$/u.test(startTicks)) {
        throw new Error(`cannot read process identity for PID ${pid}`);
    }
    return startTicks;
}
async function waitUntilReady(connection, containerName, options = {}) {
    const deadlineMilliseconds = options.deadlineMilliseconds ?? 30_000;
    const inspectContainer = options.inspectContainer ?? inspectEphemeralPostgresContainer;
    const isReadyInsideContainer = options.isReadyInsideContainer ?? isEphemeralPostgresReadyInsideContainer;
    const now = options.now ?? (() => node_perf_hooks_1.performance.now());
    const pause = options.pause ??
        ((milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds)));
    const probePublished = options.probePublished ?? probePublishedPostgres;
    const readContainerLogs = options.readContainerLogs ?? containerLogs;
    const startedAt = now();
    let lastError;
    let readyInsideContainer = false;
    while (now() - startedAt < deadlineMilliseconds) {
        lastError = await probePublished(connection);
        if (lastError === undefined)
            return;
        const state = await inspectContainer(containerName);
        if (classifyEphemeralPostgresContainerState(state) === 'terminal') {
            await throwStoppedBeforeReady(containerName, state, lastError);
        }
        if (state === 'running' && (await isReadyInsideContainer(containerName))) {
            readyInsideContainer = true;
            const finalError = await probePublished(connection);
            if (finalError === undefined)
                return;
            lastError = finalError;
        }
        await pause(100);
    }
    const { stdout, stderr } = await readContainerLogs(containerName);
    if (readyInsideContainer) {
        throw new Error(`ephemeral PostgreSQL is ready inside its container but its published endpoint is unavailable: ${String(lastError)}\n${stdout}${stderr}`);
    }
    throw new Error(`ephemeral PostgreSQL was not ready within ${deadlineMilliseconds}ms: ${String(lastError)}\n${stdout}${stderr}`);
}
async function probePublishedPostgres(connection) {
    const client = new pg_1.default.Client({
        ...connection,
        connectionTimeoutMillis: 500,
    });
    try {
        await client.connect();
        await client.query('SELECT 1');
        await client.end();
        return undefined;
    }
    catch (error) {
        await client.end().catch(() => undefined);
        return error;
    }
}
async function throwStoppedBeforeReady(containerName, state, lastError) {
    const { stdout, stderr } = await containerLogs(containerName);
    throw new Error(`ephemeral PostgreSQL stopped before it was ready (${state}): ${String(lastError)}\n${stdout}${stderr}`);
}
function classifyEphemeralPostgresContainerState(state) {
    if (terminalContainerStates.has(state))
        return 'terminal';
    if (waitingContainerStates.has(state))
        return 'waiting';
    throw new Error(`docker returned an unexpected container state: ${state}`);
}
async function inspectEphemeralPostgresContainer(containerName, runDocker = docker) {
    try {
        const { stdout } = await runDocker([
            'inspect',
            '--format',
            '{{.State.Status}}',
            containerName,
        ]);
        return stdout.trim();
    }
    catch (error) {
        if (isMissingDockerContainerError(error, containerName))
            return 'removed';
        throw error;
    }
}
async function isEphemeralPostgresReadyInsideContainer(containerName, runDocker = docker) {
    try {
        await runDocker([
            'exec',
            containerName,
            'pg_isready',
            '--host',
            '127.0.0.1',
            '--port',
            '5432',
            '--username',
            'postgres',
            '--dbname',
            'postgres',
        ]);
        return true;
    }
    catch (error) {
        if (isPgIsReadyWaitingResult(error))
            return false;
        throw error;
    }
}
async function removeEphemeralPostgresContainer(containerName, runDocker = docker, pauseMilliseconds = 250) {
    try {
        await runDocker(['rm', '--force', containerName]);
        return;
    }
    catch (error) {
        if (isMissingDockerContainerError(error, containerName))
            return;
        // The container runs with --rm: once a test stops it, the daemon removes
        // it itself and refuses a forced remove that races that removal. Wait for
        // the daemon's removal, within a bound, rather than calling it a failure.
        if (!isRemovalInProgressError(error))
            throw error;
    }
    for (let attempt = 0; attempt < REMOVAL_WAIT_ATTEMPTS; attempt += 1) {
        const state = await inspectEphemeralPostgresContainer(containerName, runDocker);
        if (state === 'removed')
            return;
        await new Promise((resolveDelay) => setTimeout(resolveDelay, pauseMilliseconds));
    }
    throw new Error(`docker did not finish removing ${containerName} after ${String(REMOVAL_WAIT_ATTEMPTS)} checks`);
}
const REMOVAL_WAIT_ATTEMPTS = 60;
function isRemovalInProgressError(error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (typeof cause !== 'object' || cause === null || !('stderr' in cause)) {
        return false;
    }
    const stderr = cause.stderr;
    return (typeof stderr === 'string' &&
        /removal of container \S+ is already in progress/iu.test(stderr));
}
async function containerLogs(containerName) {
    try {
        return await docker(['logs', containerName], 64 * 1024 * 1024);
    }
    catch (error) {
        if (isMissingDockerContainerError(error, containerName)) {
            return { stderr: '', stdout: '' };
        }
        throw error;
    }
}
function isMissingDockerContainerError(error, containerName) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (typeof cause !== 'object' || cause === null || !('stderr' in cause)) {
        return false;
    }
    const stderr = cause.stderr;
    return (typeof stderr === 'string' &&
        (stderr.toLowerCase().includes(`no such container: ${containerName}`) ||
            stderr.toLowerCase().includes(`no such object: ${containerName}`)));
}
function isPgIsReadyWaitingResult(error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (typeof cause !== 'object' || cause === null)
        return false;
    const code = 'code' in cause ? cause.code : undefined;
    const stderr = 'stderr' in cause ? cause.stderr : undefined;
    return ((code === 1 || code === 2) &&
        (stderr === '' || (Buffer.isBuffer(stderr) && stderr.length === 0)));
}
async function docker(arguments_, maxBuffer = 2 * 1024 * 1024) {
    try {
        return await execFileAsync('docker', [...arguments_], {
            encoding: 'utf8',
            maxBuffer,
        });
    }
    catch (error) {
        // The reporter prints no cause: docker's own reason stands in the message,
        // never its closing hint ("Run 'docker run --help' for more information").
        const said = arguments_[0] === 'run' && error instanceof Error && 'stderr' in error
            ? String(error.stderr)
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line && !line.startsWith("Run 'docker"))
                .at(-1)
            : '';
        throw new Error(`docker ${arguments_[0] ?? ''} failed${said ? `: ${said.slice(0, 300)}` : ''}`, { cause: error });
    }
}
