"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_net_1 = require("node:net");
const staff_services_js_1 = require("../../apps/api/src/staff-services.js");
// OWNER-ACTIVATION-2: each process `staff services` starts receives only its
// own database credentials; the signed-in hosts never see the worker's.
(0, node_test_1.default)('each staff service process receives only its own database credentials', () => {
    const all = {
        STAFF_TENANT_ID: 'tenant',
        STAFF_INSTALLER_DATABASE_URL: 'postgresql://installer@db/postgres',
        PGPASSWORD: 'secret',
        OTHER_DATABASE_URL: 'postgresql://other@db/postgres',
    };
    for (const keys of Object.values(staff_services_js_1.SERVICE_DATABASE_SETTINGS))
        for (const key of keys)
            all[key] = 'postgresql://' + key + '@db/postgres';
    for (const [service, own] of Object.entries(staff_services_js_1.SERVICE_DATABASE_SETTINGS)) {
        const child = (0, staff_services_js_1.serviceEnvironment)(service, all);
        strict_1.default.deepEqual(Object.keys(child)
            .filter((key) => /DATABASE_URL$|^PG/u.test(key))
            .sort(), [...own].sort(), service + ' received another service database credential');
        strict_1.default.equal(child.STAFF_TENANT_ID, 'tenant');
    }
    const erp = (0, staff_services_js_1.serviceEnvironment)('erp', all);
    strict_1.default.equal(erp.STAFF_PUBLISHING_DATABASE_URL, undefined);
    strict_1.default.equal(erp.STAFF_ACTIVATION_DATABASE_URL, undefined);
});
(0, node_test_1.default)('the deployed composition starts identity and ERP by default, never the worker', () => {
    strict_1.default.deepEqual((0, staff_services_js_1.staffServices)(undefined), ['identity', 'erp']);
    strict_1.default.deepEqual((0, staff_services_js_1.staffServices)(' worker '), ['worker']);
    strict_1.default.throws(() => (0, staff_services_js_1.staffServices)('worker,worker'));
    strict_1.default.throws(() => (0, staff_services_js_1.staffServices)('installer'));
});
// HARDEN-1 (M1): the environment filter is not isolation, so the supervisor
// refuses to put the worker's schema-owner login within reach of an
// internet-facing process on one account, unless the one named setting says so.
(0, node_test_1.default)('staff services refuses the worker beside an internet-facing service unless explicitly accepted', () => {
    const refused = /will not start .* under one operating-system account|while its environment holds STAFF_/u;
    for (const listed of [
        'identity,erp,worker',
        'worker,erp',
        'identity,worker',
        'contact,worker',
        // HARDEN-1 review (owner ruling 5): the scanner parses uploaded
        // documents and may not share an account with the worker.
        'scanner,worker',
    ])
        strict_1.default.throws(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)(listed), {}), refused, listed + ' started the worker beside an internet-facing service');
    // The worker's logins in the supervisor's own environment are just as
    // readable by its children as the worker's.
    strict_1.default.throws(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)(undefined), {
        STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
    }), /holds STAFF_PUBLISHING_DATABASE_URL: a privileged database login/u);
    // Any other value accepts nothing, and says so.
    strict_1.default.throws(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('identity,erp,worker'), {
        STAFF_SERVICES_SHARED_ACCOUNT: 'yes',
    }), /set to another value and accepts nothing/u);
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('identity,erp,worker'), {
        STAFF_SERVICES_SHARED_ACCOUNT: staff_services_js_1.SHARED_ACCOUNT_ACCEPTANCE,
    }));
    // The recommended shape: the worker alone on its account, and the
    // internet-facing services without the worker's logins on theirs.
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('worker'), {
        STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
        STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
    }));
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)(undefined), {
        STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
        STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime@db/postgres',
    }));
});
// HARDEN-1 review M1 (owner ruling 3): every privileged database setting,
// not only the worker's five, from one list that fails closed for a new name.
(0, node_test_1.default)('staff services refuses any privileged database setting beside an internet-facing service', () => {
    for (const [key, value] of [
        ['STAFF_INSTALLER_DATABASE_URL', 'postgresql://installer@db/postgres'],
        ['STAFF_MATERIALIZER_DATABASE_URL', 'postgresql://materializer@db/x'],
        ['STAFF_ACTIVATION_DATABASE_URL', 'postgresql://verifier@db/x'],
        ['STAFF_WORKER_RUNTIME_DATABASE_URL', 'postgresql://worker@db/x'],
        ['PGPASSWORD', 'secret-value'],
        ['PGUSER', 'pg_installer_login'],
        ['PGPASSFILE', '/home/installer/.pgpass'],
        ['PGSERVICEFILE', '/home/installer/.pg_service.conf'],
        // A name no service owns yet is refused until a service names it.
        ['STAFF_SOMETHING_NEW_DATABASE_URL', 'postgresql://someone@db/x'],
        // Another service's login beside a service that does not own it.
        ['CONTACT_READER_DATABASE_URL', 'postgresql://contact@db/x'],
    ])
        strict_1.default.throws(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('identity,erp'), {
            STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
            [key]: value,
        }), (error) => error instanceof staff_services_js_1.StaffServicesRefusal &&
            error.message.includes(`while its environment holds ${key}:`) &&
            !error.message.includes(value), key + ' accepted beside an internet-facing service');
    // Each listed service's own settings are accepted, explicitly named.
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('identity,erp,contact,scanner'), {
        STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/x',
        STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime@db/x',
        STAFF_APPROVAL_DATABASE_URL: 'postgresql://approval@db/x',
        CONTACT_READER_DATABASE_URL: 'postgresql://contact@db/x',
        DOCUMENT_SCANNER_DATABASE_URL: 'postgresql://scanner@db/x',
    }));
    // The worker on its own account may hold every privileged login.
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)((0, staff_services_js_1.staffServices)('worker'), {
        STAFF_INSTALLER_DATABASE_URL: 'postgresql://installer@db/postgres',
        PGPASSWORD: 'secret-value',
    }));
    // The child filter uses the same list: a new name is withheld too.
    strict_1.default.equal((0, staff_services_js_1.serviceEnvironment)('erp', {
        STAFF_SOMETHING_NEW_DATABASE_URL: 'x',
        PGPASSWORD: 'y',
        STAFF_RUNTIME_DATABASE_URL: 'z',
    }).STAFF_SOMETHING_NEW_DATABASE_URL, undefined);
});
// HARDEN-1 review B2: the operator who runs the documented command reads the
// refusal's own sentence, not the generic setup line.
(0, node_test_1.default)('the staff services command prints the refusal sentence the operator can act on', () => {
    const run = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'], {
        env: {
            PATH: process.env.PATH,
            // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
            ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
            STAFF_SERVICES: 'identity,erp,worker',
            STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer:hunter2@db/x',
        },
        encoding: 'utf8',
        timeout: 60_000,
    });
    strict_1.default.equal(run.status, 1);
    strict_1.default.equal(run.stdout, '');
    strict_1.default.match(run.stderr, /^staff services will not start the worker beside identity, erp under one operating-system account: .*Run the worker as its own service under its own account .*STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing to accept the risk\.\n$/u, 'the operator was not told why staff services refused');
    strict_1.default.doesNotMatch(run.stderr, /hunter2|Check the configured realm/u);
});
(0, node_test_1.default)('the supervisor refuses the unsafe combination before it starts any process', async () => {
    const { superviseStaffServices } = await import('../../apps/api/src/staff-services.js');
    await strict_1.default.rejects(superviseStaffServices({ STAFF_SERVICES: 'identity,erp,worker' }), /will not start the worker beside identity, erp/u);
});
// OWNER-ACTIVATION-3 (review D1): the supervisor stays alive while a restart
// is pending, so the only service it runs is restarted when it exits, whether
// it cannot start at all or is killed while running; SIGTERM still stops it.
const realm = {
    STAFF_TENANT_ID: '00000000-0000-4000-8000-000000000001',
    STAFF_ENVIRONMENT_ID: '00000000-0000-4000-8000-000000000002',
    STAFF_ERP_ORIGIN: 'https://erp.localhost',
    STAFF_IDENTITY_ORIGIN: 'https://id.localhost',
    STAFF_RP_ID: 'localhost',
};
function supervise(environment) {
    const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'], {
        env: {
            PATH: process.env.PATH,
            // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
            ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
            STAFF_SERVICES: 'worker',
            ...environment,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += String(chunk)));
    child.stderr.on('data', (chunk) => (output += String(chunk)));
    const exit = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
    let ended = false;
    void exit.then(() => (ended = true));
    const until = async (seen, what) => {
        const deadline = Date.now() + 30_000;
        while (!(await seen())) {
            strict_1.default.ok(!ended, 'the supervisor ended: ' + output);
            strict_1.default.ok(Date.now() < deadline, what + ': ' + output);
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    };
    return { child, exit, output: () => output, until };
}
const exits = (output) => output.match(/STAFF_SERVICE_EXITED \{"service":"worker"[^\n]*/gu) ?? [];
const workers = (supervisor) => {
    try {
        return (0, node_child_process_1.execFileSync)('ps', ['-o', 'pid=', '--ppid', String(supervisor)])
            .toString()
            .split('\n')
            .map((pid) => Number(pid.trim()))
            .filter(Boolean);
    }
    catch {
        return [];
    }
};
(0, node_test_1.default)('the supervisor restarts its only service when that service cannot start', async () => {
    // No realm: `staff worker` refuses at start and exits 1, every time.
    const supervisor = supervise({});
    try {
        await supervisor.until(() => exits(supervisor.output()).length >= 2, 'the only service was not restarted');
    }
    finally {
        supervisor.child.kill('SIGTERM');
    }
    strict_1.default.equal(await supervisor.exit, 0, supervisor.output());
    const [first, second] = exits(supervisor.output());
    strict_1.default.match(first, /"code":1,"signal":null,"restartInMilliseconds":1000/u);
    strict_1.default.match(second, /"code":1,"signal":null,"restartInMilliseconds":2000/u);
});
(0, node_test_1.default)('the supervisor restarts its only service when that service is killed', async () => {
    // A database that accepts and never answers: the worker stays up, waiting.
    const sockets = [];
    const silent = (0, node_net_1.createServer)((socket) => void sockets.push(socket));
    await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address();
    const supervisor = supervise({
        ...realm,
        STAFF_ACTIVATION_DATABASE_URL: `postgresql://north_star_activation_verifier@127.0.0.1:${String(port)}/postgres`,
    });
    try {
        let only = 0;
        await supervisor.until(() => {
            const running = workers(supervisor.child.pid);
            only = running.length === 1 ? running[0] : 0;
            return only > 0 && sockets.length > 0;
        }, 'the worker did not start');
        process.kill(only, 'SIGKILL');
        await supervisor.until(() => exits(supervisor.output()).length === 1, 'the kill was not reported');
        strict_1.default.match(exits(supervisor.output())[0], /"signal":"SIGKILL"/u);
        await supervisor.until(() => {
            const running = workers(supervisor.child.pid);
            return running.length === 1 && running[0] !== only;
        }, 'the killed worker was not restarted');
    }
    finally {
        supervisor.child.kill('SIGTERM');
        for (const socket of sockets)
            socket.destroy();
        silent.close();
    }
    strict_1.default.equal(await supervisor.exit, 0, supervisor.output());
});
(0, node_test_1.default)('RELEASE-SIZE-1: the old single-file release setting stops the staff services at start, by name', () => {
    for (const mode of ['services', 'worker', 'activations']) {
        const run = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode], {
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
                ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
                ...realm,
                STAFF_SERVICES: 'worker',
                STAFF_COMPILED_APPLICATION_FILE: '/srv/erp/app.compiled.json',
            },
            timeout: 60_000,
        });
        strict_1.default.equal(run.status, 1, mode);
        strict_1.default.equal(run.stdout, '', mode);
        strict_1.default.equal(run.stderr, 'STAFF_COMPILED_APPLICATION_FILE is /srv/erp/app.compiled.json, the old single release file. Set it to the release directory instead: /srv/erp/app.compiled\n', mode);
    }
});
// HARDEN-1 r2 M2 (BATCH-248A): libpq's password and service files in the
// account's home are refused beside an internet-facing service, by name.
(0, node_test_1.default)('a libpq password or service file in the home refuses an internet-facing service, naming the file', () => {
    const seen = new Set(['/home/erp/.pgpass']);
    const refusal = () => (0, staff_services_js_1.assertSeparateWorkerAccount)(['identity', 'erp'], {}, '/home/erp', (path) => seen.has(path));
    strict_1.default.throws(refusal, (error) => error instanceof staff_services_js_1.StaffServicesRefusal &&
        error.message.includes('/home/erp/.pgpass') &&
        !error.message.includes('.pg_service.conf'), 'a libpq password file beside an internet-facing service was accepted');
    seen.add('/home/erp/.pg_service.conf');
    strict_1.default.throws(refusal, /\/home\/erp\/\.pg_service\.conf/u);
    // The worker's own account may keep them; so may an accepted shared one.
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)(['worker'], {}, '/home/erp', () => true));
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)(['erp'], { STAFF_SERVICES_SHARED_ACCOUNT: staff_services_js_1.SHARED_ACCOUNT_ACCEPTANCE }, '/home/erp', () => true));
    strict_1.default.doesNotThrow(() => (0, staff_services_js_1.assertSeparateWorkerAccount)(['erp'], {}, '/home/erp', () => false));
});
// HARDEN-1 r2 M1 (BATCH-248A): with no worker listed the supervisor says at
// start that nothing approved goes live until a worker runs.
(0, node_test_1.default)('a composition without the worker says that nothing goes live until one runs', () => {
    strict_1.default.match((0, staff_services_js_1.noWorkerNotice)(['identity', 'erp']) ?? '', /^STAFF_SERVICES_NO_WORKER .*nothing goes live, until STAFF_SERVICES=worker runs/u);
    strict_1.default.equal((0, staff_services_js_1.noWorkerNotice)(['worker']), undefined);
    strict_1.default.equal((0, staff_services_js_1.noWorkerNotice)(['identity', 'erp', 'worker']), undefined);
    // BATCH-249B: the retention sweeps run in the worker, so they stop too.
    strict_1.default.match((0, staff_services_js_1.noWorkerNotice)(['identity', 'erp']) ?? '', /retention sweeps of confirmation grants and Task journals do not run/u);
});
// BATCH-249B: a workflow worker login that cannot connect stops the sweeps
// with one plain line; the activation worker is not stopped.
(0, node_test_1.default)('a sweep login that cannot connect is reported once and the worker runs on without the sweeps', async () => {
    const { openStaffSweepsOrNone } = await import('../../apps/api/src/staff-sweeps.js');
    const lines = [];
    const sweeps = await openStaffSweepsOrNone('postgres://publisher@db/erp', undefined, (line) => lines.push(line), () => Promise.reject(new Error('password authentication failed')));
    strict_1.default.equal(lines.length, 1);
    strict_1.default.match(lines[0], /^STAFF_SWEEPS_UNAVAILABLE .*retention sweeps .* do not run.*password authentication failed.*activation worker runs on/u);
    await sweeps.poll(() => strict_1.default.fail('a sweep ran without its login'));
    await sweeps.close();
    strict_1.default.equal(lines.length, 1);
});
