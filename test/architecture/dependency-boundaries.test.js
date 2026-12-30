"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_events_1 = require("node:events");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const typescript_1 = require("typescript");
const architecture_boundaries_js_1 = require("../../packages/dev-tooling/src/architecture-boundaries.js");
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const postgresLeakVictimPath = 'test/fixtures/postgres-leak-victim.ts';
const postgresContainerGuardPath = 'scripts/guard-ephemeral-postgres.mjs';
(0, node_test_1.default)('the greenfield repository satisfies executable architecture boundaries', () => {
    strict_1.default.deepEqual((0, architecture_boundaries_js_1.checkArchitecture)(process.cwd()).violations, []);
});
(0, node_test_1.default)('plain workspace edges and protected provider imports fail', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'packages/canonical-model/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/canonical-model'),
        'packages/domain-inventory/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain-inventory'),
        'packages/domain-inventory/src/index.ts': 'export const inventory = true;',
        'packages/domain-sales/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain-sales', { '@north-star/domain-inventory': 'workspace:*' }),
        'packages/domain-sales/src/index.ts': "import '@north-star/domain-inventory';\nexport const sales = true;",
        'packages/compiler/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/compiler', {
            pg: '1.0.0',
        }),
        'packages/compiler/src/provider.ts': "import { Client } from 'pg';\nexport const client = Client;",
    });
    try {
        const violations = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations;
        const ruleIds = new Set(violations.map((violation) => violation.ruleId));
        strict_1.default.ok(ruleIds.has('BND001_WORKSPACE_DIRECTION'));
        strict_1.default.ok(ruleIds.has('BND002_PROTECTED_IMPORT'));
        strict_1.default.ok(violations.some((violation) => violation.file.endsWith('packages/domain-sales/package.json')));
        strict_1.default.ok(violations.some((violation) => violation.file.endsWith('packages/compiler/src/provider.ts')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('plain framework and alternate authority declarations fail', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture', {
            '@agent-native/core': '1.0.0',
        }),
        'packages/runtime/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/runtime'),
        'packages/runtime/src/authority-a.ts': [
            "import '@agent-native/core/runtime';",
            'export class AgentNativeCoreFacade {}',
            "export const globalActiveRelease = 'release-1';",
            'export const actionRegistry = new Map();',
            'export const universalAuditJournal = [];',
            'export interface ActiveReleasePointer { releaseId: string }',
        ].join('\n'),
        'packages/runtime/src/authority-b.ts': 'export interface ActiveReleasePointer { releaseId: string }',
    });
    try {
        const violations = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations;
        const ruleIds = new Set(violations.map((violation) => violation.ruleId));
        strict_1.default.ok(ruleIds.has('AUTH001_AGENT_NATIVE_CORE'));
        strict_1.default.ok(ruleIds.has('AUTH002_RELEASE_AUTHORITY'));
        strict_1.default.ok(ruleIds.has('AUTH003_GATEWAY_BYPASS'));
        strict_1.default.ok(ruleIds.has('AUTH007_DUPLICATE_TRUST'));
        strict_1.default.ok(violations.some((violation) => violation.message.includes('duplicate canonical authority')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('named type imports do not masquerade as authority declarations', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'packages/runtime/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/runtime'),
        'packages/runtime/src/authority.ts': 'export class SemanticQueryGateway {}',
        'apps/web/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/web'),
        'apps/web/src/consumer.ts': [
            "import { type SemanticQueryGateway } from '../../../packages/runtime/src/authority.js';",
            'export function useGateway(gateway: SemanticQueryGateway): void { void gateway; }',
        ].join('\n'),
    });
    try {
        strict_1.default.equal((0, architecture_boundaries_js_1.checkArchitecture)(root).violations.some((violation) => violation.message.includes('duplicate canonical authority declaration SemanticQueryGateway')), false);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('plain gateway, inventory, and hard-delete violations fail', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'apps/api/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/api'),
        'apps/api/src/route.ts': "export const rows = db.query('select 1');",
        'packages/domain-sales/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain-sales'),
        'packages/domain-sales/src/write.ts': "export const sql = 'UPDATE inventory_balance SET quantity = 0';",
        'packages/domain-inventory/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain-inventory'),
        'packages/domain-inventory/src/delete.ts': [
            "export const sql = 'DELETE FROM inventory_movement';",
            'export function hardDeleteBusinessRecord() {}',
        ].join('\n'),
    });
    try {
        const violations = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations;
        const ruleIds = new Set(violations.map((violation) => violation.ruleId));
        strict_1.default.ok(ruleIds.has('AUTH003_GATEWAY_BYPASS'));
        strict_1.default.ok(ruleIds.has('AUTH004_INVENTORY_PEER'));
        strict_1.default.ok(ruleIds.has('AUTH006_HARD_DELETE'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('only the login retention statement and its snapshot can collect browser transactions', () => {
    const retention = 'DELETE FROM platform.staff_login_transactions WHERE binding IN (SELECT binding FROM platform.staff_login_transactions WHERE expires_at <= now());';
    const business = 'DELETE FROM platform.staff_authentication_audit;';
    const approved = [
        'db/migrations/0001_staff_login_creation.sql',
        'db/schema.snapshot.json',
    ];
    const app = 'apps/api/src/login.ts';
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        ...Object.fromEntries(approved.map((path) => [
            path,
            [
                retention,
                business,
                'DELETE FROM platform.staff_login_transactions;',
            ].join('\n'),
        ])),
        [app]: 'export const sql = ' + JSON.stringify(retention),
    });
    try {
        const deletes = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations.filter((v) => v.ruleId === 'AUTH006_HARD_DELETE');
        for (const path of approved)
            strict_1.default.deepEqual(deletes.filter((v) => v.file === path).map((v) => v.line), [2, 3]);
        strict_1.default.equal(deletes.filter((v) => v.file === app).length, 1);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('only the Task journal and confirmation grant erase statements and their snapshot may delete session rows', () => {
    const allowed = [
        'DELETE FROM platform.task_journals WHERE token_digest = d;',
        'DELETE FROM platform.task_journals WHERE token_digest = j.token_digest;',
        'DELETE FROM platform.task_journals j USING doomed WHERE j.token_digest = doomed.token_digest;',
        'DELETE FROM platform.confirmation_grants g USING doomed WHERE g.token_digest = doomed.token_digest;',
    ];
    const refused = [
        'DELETE FROM platform.task_journals;',
        'DELETE FROM platform.task_journal_steps WHERE run = 0;',
    ];
    const approved = [
        'db/migrations/0214_task_journal.sql',
        'db/migrations/0213_confirmation_grants.sql',
        'db/schema.snapshot.json',
    ];
    const elsewhere = 'db/migrations/0206_other.sql';
    const body = [...allowed, ...refused].join('\n');
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        ...Object.fromEntries(approved.map((path) => [path, body])),
        [elsewhere]: body,
    });
    try {
        const deletes = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations.filter((v) => v.ruleId === 'AUTH006_HARD_DELETE');
        const lines = (path) => deletes.filter((v) => v.file === path).map((v) => v.line);
        strict_1.default.deepEqual(lines('db/schema.snapshot.json'), [5, 6]);
        // Each migration may delete only with its own statement.
        strict_1.default.deepEqual(lines('db/migrations/0214_task_journal.sql'), [4, 5, 6]);
        strict_1.default.deepEqual(lines('db/migrations/0213_confirmation_grants.sql'), [1, 2, 3, 5, 6]);
        strict_1.default.deepEqual(lines(elsewhere), [1, 2, 3, 4, 5, 6]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('inventory append ownership follows the consolidated domain module path', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'packages/domain/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain'),
        'packages/domain/src/inventory/append.ts': [
            "export const movement = 'INSERT INTO inventory_movement VALUES (1)';",
            "export const reservation = 'INSERT INTO inventory_reservation VALUES (1)';",
        ].join('\n'),
        'packages/domain/src/inventory/balance.ts': "export const sql = 'INSERT INTO inventory_balance VALUES (1)';",
        'packages/domain/src/inventory/delete.ts': "export const sql = 'DELETE FROM inventory_movement';",
        'packages/domain/src/inventory/quantity.ts': "export const sql = 'INSERT INTO inventory_quantity VALUES (1)';",
        'packages/domain/src/inventory/rewrite.ts': "export const sql = `UPDATE inventory_movement SET memo = 'changed'`;",
        'packages/domain/src/inventory/stock.ts': "export const sql = 'INSERT INTO inventory_stock VALUES (1)';",
        'packages/domain/src/sales/post.ts': "export const sql = 'INSERT INTO inventory_movement VALUES (1)';",
        'packages/domain-inventory/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/domain-inventory'),
        'packages/domain-inventory/src/post.ts': "export const sql = 'INSERT INTO inventory_movement VALUES (1)';",
    });
    try {
        const violations = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations;
        const rulesFor = (path) => violations
            .filter((violation) => violation.file.endsWith(path))
            .map((violation) => violation.ruleId)
            .sort();
        strict_1.default.deepEqual(rulesFor('packages/domain/src/inventory/append.ts'), []);
        strict_1.default.deepEqual(rulesFor('packages/domain/src/inventory/rewrite.ts'), [
            'AUTH004_INVENTORY_PEER',
        ]);
        strict_1.default.deepEqual(rulesFor('packages/domain/src/inventory/delete.ts'), [
            'AUTH004_INVENTORY_PEER',
            'AUTH006_HARD_DELETE',
        ]);
        for (const path of ['balance.ts', 'quantity.ts', 'stock.ts']) {
            strict_1.default.deepEqual(rulesFor(`packages/domain/src/inventory/${path}`), [
                'AUTH004_INVENTORY_PEER',
            ]);
        }
        strict_1.default.deepEqual(rulesFor('packages/domain/src/sales/post.ts'), [
            'AUTH003_GATEWAY_BYPASS',
        ]);
        strict_1.default.deepEqual(rulesFor('packages/domain-inventory/src/post.ts'), [
            'AUTH003_GATEWAY_BYPASS',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('ephemeral PostgreSQL readiness observes terminal states and Docker failures exactly', async () => {
    for (const state of ['created', 'paused', 'restarting', 'running']) {
        strict_1.default.equal((0, postgres_js_1.classifyEphemeralPostgresContainerState)(state), 'waiting');
    }
    for (const state of ['dead', 'exited', 'removed', 'removing']) {
        strict_1.default.equal((0, postgres_js_1.classifyEphemeralPostgresContainerState)(state), 'terminal');
    }
    strict_1.default.throws(() => (0, postgres_js_1.classifyEphemeralPostgresContainerState)('unknown'), /unexpected container state/);
    const containerName = 'north-star-control';
    const missing = new Error('docker inspect failed', {
        cause: {
            stderr: `Error response from daemon: No such container: ${containerName}`,
        },
    });
    const daemonUnavailable = new Error('docker inspect failed', {
        cause: { stderr: 'Cannot connect to the Docker daemon' },
    });
    const missingRunner = async () => {
        throw missing;
    };
    const unavailableRunner = async () => {
        throw daemonUnavailable;
    };
    const notReady = new Error('docker exec failed', {
        cause: { code: 2, stderr: '', stdout: '127.0.0.1:5432 - no response' },
    });
    const notReadyRunner = async () => {
        throw notReady;
    };
    const readyRunner = async (arguments_) => {
        strict_1.default.deepEqual(arguments_, [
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
        return { stderr: '', stdout: '127.0.0.1:5432 - accepting connections' };
    };
    strict_1.default.equal(await (0, postgres_js_1.inspectEphemeralPostgresContainer)(containerName, missingRunner), 'removed');
    await (0, postgres_js_1.removeEphemeralPostgresContainer)(containerName, missingRunner);
    // A --rm container a test stopped is being removed by the daemon: the
    // forced remove is refused as in progress, and the helper waits for that
    // removal, within its bound, instead of failing the run.
    const inProgress = new Error('docker rm failed', {
        cause: {
            stderr: 'Error response from daemon: removal of container 3f2a9c is already in progress',
        },
    });
    const calls = [];
    await (0, postgres_js_1.removeEphemeralPostgresContainer)(containerName, async (arguments_) => {
        calls.push(arguments_[0] ?? '');
        if (arguments_[0] === 'rm')
            throw inProgress;
        if (calls.length === 2)
            return { stderr: '', stdout: 'removing\n' };
        throw missing;
    }, 0);
    strict_1.default.deepEqual(calls, ['rm', 'inspect', 'inspect']);
    await strict_1.default.rejects((0, postgres_js_1.removeEphemeralPostgresContainer)(containerName, async (arguments_) => {
        if (arguments_[0] === 'rm')
            throw inProgress;
        return { stderr: '', stdout: 'removing\n' };
    }, 0), /did not finish removing north-star-control/u);
    await strict_1.default.rejects((0, postgres_js_1.inspectEphemeralPostgresContainer)(containerName, unavailableRunner), (error) => error === daemonUnavailable);
    await strict_1.default.rejects((0, postgres_js_1.removeEphemeralPostgresContainer)(containerName, unavailableRunner), (error) => error === daemonUnavailable);
    strict_1.default.equal(await (0, postgres_js_1.isEphemeralPostgresReadyInsideContainer)(containerName, notReadyRunner), false);
    strict_1.default.equal(await (0, postgres_js_1.isEphemeralPostgresReadyInsideContainer)(containerName, readyRunner), true);
    await strict_1.default.rejects((0, postgres_js_1.isEphemeralPostgresReadyInsideContainer)(containerName, unavailableRunner), (error) => error === daemonUnavailable);
});
(0, node_test_1.default)('ephemeral PostgreSQL readiness retries a refused published endpoint after internal readiness', async () => {
    const refused = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    let now = 0;
    let pauseCount = 0;
    let probeCount = 0;
    let logReadCount = 0;
    await (0, postgres_js_1.waitUntilReady)({}, 'north-star-race-control', {
        deadlineMilliseconds: 1_000,
        inspectContainer: async () => 'running',
        isReadyInsideContainer: async () => true,
        now: () => now,
        pause: async (milliseconds) => {
            pauseCount += 1;
            now += milliseconds;
        },
        probePublished: async () => {
            probeCount += 1;
            return probeCount < 3 ? refused : undefined;
        },
        readContainerLogs: async () => {
            logReadCount += 1;
            return { stderr: 'stderr control', stdout: 'stdout control' };
        },
    });
    strict_1.default.equal(probeCount, 3);
    strict_1.default.equal(pauseCount, 1);
    strict_1.default.equal(logReadCount, 0);
});
(0, node_test_1.default)('ephemeral PostgreSQL readiness reports a persistently refused endpoint only at its deadline', async () => {
    const refused = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    let now = 0;
    let pauseCount = 0;
    let probeCount = 0;
    let logReadCount = 0;
    await strict_1.default.rejects((0, postgres_js_1.waitUntilReady)({}, 'north-star-deadline-control', {
        deadlineMilliseconds: 250,
        inspectContainer: async () => 'running',
        isReadyInsideContainer: async () => true,
        now: () => now,
        pause: async (milliseconds) => {
            pauseCount += 1;
            now += milliseconds;
        },
        probePublished: async () => {
            probeCount += 1;
            return refused;
        },
        readContainerLogs: async () => {
            logReadCount += 1;
            return { stderr: 'stderr control', stdout: 'stdout control' };
        },
    }), (error) => {
        strict_1.default.ok(error instanceof Error);
        strict_1.default.match(error.message, /ready inside its container but its published endpoint is unavailable/);
        strict_1.default.match(error.message, /ECONNREFUSED/);
        strict_1.default.match(error.message, /stdout controlstderr control/);
        return true;
    });
    strict_1.default.equal(probeCount, 6);
    strict_1.default.equal(pauseCount, 3);
    strict_1.default.equal(logReadCount, 1);
});
for (const control of [
    { expectedSignal: 'SIGKILL', label: 'kill -9', signal: 'SIGKILL' },
    { expectedSignal: 'SIGINT', label: 'SIGINT', signal: 'SIGINT' },
    { expectedSignal: 'SIGTERM', label: 'SIGTERM', signal: 'SIGTERM' },
]) {
    (0, node_test_1.default)(`ephemeral PostgreSQL is removed after harness ${control.label}`, async () => {
        const victim = spawnPostgresLeakVictim('worker');
        const marker = await waitForLeakVictimMarker(victim);
        assertContainerExists(marker.containerName);
        try {
            strict_1.default.equal(victim.kill(control.signal), true);
            const [exitCode, signal] = (await (0, node_events_1.once)(victim, 'exit'));
            strict_1.default.equal(exitCode, null);
            strict_1.default.equal(signal, control.expectedSignal);
            await assertContainerRemoved(marker.containerName);
        }
        finally {
            removeContainerIndependently(marker.containerName);
            killProcessIfAlive(marker.pid);
        }
    });
}
(0, node_test_1.default)('ephemeral PostgreSQL is removed after an uncaught harness exception', async () => {
    const victim = spawnPostgresLeakVictim('worker');
    const marker = await waitForLeakVictimMarker(victim);
    assertContainerExists(marker.containerName);
    try {
        strict_1.default.equal(victim.kill('SIGUSR2'), true);
        const [exitCode, signal] = (await (0, node_events_1.once)(victim, 'exit'));
        strict_1.default.equal(exitCode, 1);
        strict_1.default.equal(signal, null);
        await assertContainerRemoved(marker.containerName);
    }
    finally {
        removeContainerIndependently(marker.containerName);
        killProcessIfAlive(marker.pid);
    }
});
(0, node_test_1.default)('ephemeral PostgreSQL is removed when the harness parent is killed', async () => {
    const parent = spawnPostgresLeakVictim('parent');
    const marker = await waitForLeakVictimMarker(parent);
    assertContainerExists(marker.containerName);
    strict_1.default.equal(marker.parentPid, parent.pid);
    try {
        strict_1.default.equal(parent.kill('SIGKILL'), true);
        const [exitCode, signal] = (await (0, node_events_1.once)(parent, 'exit'));
        strict_1.default.equal(exitCode, null);
        strict_1.default.equal(signal, 'SIGKILL');
        await assertContainerRemoved(marker.containerName);
        assertProcessAlive(marker.pid);
    }
    finally {
        removeContainerIndependently(marker.containerName);
        killProcessIfAlive(marker.pid);
    }
});
(0, node_test_1.default)('matrix pre-lock guard sweeps a planted stale PostgreSQL container', async () => {
    const containerName = `north-star-leak-guard-stale-${process.pid}`;
    const lockPath = `/tmp/north-star-leak-guard-stale-${process.pid}.lock`;
    const fakeBin = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-leak-docker-'));
    const dockerPath = (0, node_child_process_1.execFileSync)('which', ['docker'], {
        encoding: 'utf8',
    }).trim();
    const dockerWrapper = (0, node_path_1.join)(fakeBin, 'docker');
    await startPlantedPostgresContainer(containerName);
    assertContainerExists(containerName);
    (0, node_fs_1.writeFileSync)(dockerWrapper, [
        '#!/usr/bin/env bash',
        'set -eu',
        'if [ "${1:-}" = ps ]; then',
        '  exec "$REAL_DOCKER" ps --all --filter "name=^/${TARGET_CONTAINER}$" --format "{{json .ID}}\\t{{json .Names}}"',
        'fi',
        'exec "$REAL_DOCKER" "$@"',
        '',
    ].join('\n'));
    (0, node_fs_1.chmodSync)(dockerWrapper, 0o755);
    const holder = spawnLockHolder(lockPath);
    await waitForProcessMarker(holder, 'LOCK_READY');
    try {
        const result = (0, node_child_process_1.spawnSync)('bash', ['scripts/run-matrix.sh', 'LEAK-STALE-CONTROL', process.cwd()], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_CONTAINER_STALE_SECONDS: '0',
                NORTH_STAR_TEST_LOCK_PATH: lockPath,
                NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: '0',
                PATH: `${fakeBin}:${process.env.PATH}`,
                REAL_DOCKER: dockerPath,
                TARGET_CONTAINER: containerName,
            },
        });
        strict_1.default.equal(result.status, 75, result.stderr);
        strict_1.default.match(result.stdout, new RegExp(`swept stale ${containerName}`, 'u'));
        await assertContainerRemoved(containerName);
    }
    finally {
        holder.stdin.end();
        await (0, node_events_1.once)(holder, 'exit');
        removeContainerIndependently(containerName);
        (0, node_fs_1.rmSync)(lockPath, { force: true });
        (0, node_fs_1.rmSync)(fakeBin, { force: true, recursive: true });
    }
});
(0, node_test_1.default)('matrix pre-lock guard does not touch a concurrent lane container', async () => {
    const containerName = `north-star-leak-guard-concurrent-${process.pid}`;
    const lockPath = `/tmp/north-star-leak-guard-concurrent-${process.pid}.lock`;
    await startPlantedPostgresContainer(containerName);
    assertContainerExists(containerName);
    const holder = spawnLockHolder(lockPath);
    await waitForProcessMarker(holder, 'LOCK_READY');
    try {
        const result = (0, node_child_process_1.spawnSync)('bash', ['scripts/run-matrix.sh', 'LEAK-CONCURRENT-CONTROL', process.cwd()], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_CONTAINER_POST_LOCK_GRACE_ATTEMPTS: '0',
                NORTH_STAR_CONTAINER_STALE_SECONDS: '3600',
                NORTH_STAR_TEST_LOCK_PATH: lockPath,
                NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: '0',
            },
        });
        strict_1.default.equal(result.status, 75, result.stderr);
        assertContainerExists(containerName);
    }
    finally {
        holder.stdin.end();
        await (0, node_events_1.once)(holder, 'exit');
        removeContainerIndependently(containerName);
        (0, node_fs_1.rmSync)(lockPath, { force: true });
    }
});
(0, node_test_1.default)('matrix refuses to start when a recent planted container remains after lock acquisition', async () => {
    const containerName = `north-star-leak-guard-refusal-${process.pid}`;
    const lockPath = `/tmp/north-star-leak-guard-refusal-${process.pid}.lock`;
    await startPlantedPostgresContainer(containerName);
    assertContainerExists(containerName);
    try {
        const result = (0, node_child_process_1.spawnSync)('bash', ['scripts/run-matrix.sh', 'LEAK-REFUSAL-CONTROL', process.cwd()], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_CONTAINER_POST_LOCK_GRACE_ATTEMPTS: '0',
                NORTH_STAR_CONTAINER_STALE_SECONDS: '3600',
                NORTH_STAR_TEST_LOCK_PATH: lockPath,
                NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: '0',
            },
        });
        strict_1.default.equal(result.status, 76, `${result.stdout}\n${result.stderr}`);
        strict_1.default.match(result.stderr, /POSTGRES_CONTAINER_CONTAMINATION/u);
        strict_1.default.match(result.stderr, new RegExp(containerName, 'u'));
        strict_1.default.match(result.stderr, new RegExp(`docker rm --force ${containerName}`, 'u'));
        assertContainerExists(containerName);
    }
    finally {
        removeContainerIndependently(containerName);
        (0, node_fs_1.rmSync)(lockPath, { force: true });
    }
});
(0, node_test_1.default)('matrix container guard refuses an unrecognized Docker inventory row', () => {
    const fakeBin = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-leak-parser-'));
    const dockerWrapper = (0, node_path_1.join)(fakeBin, 'docker');
    (0, node_fs_1.writeFileSync)(dockerWrapper, "#!/usr/bin/env bash\nprintf 'not-a-docker-inventory-row\\n'\n");
    (0, node_fs_1.chmodSync)(dockerWrapper, 0o755);
    try {
        const result = (0, node_child_process_1.spawnSync)(process.execPath, [postgresContainerGuardPath, 'pre-lock'], {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` },
        });
        strict_1.default.equal(result.status, 74);
        strict_1.default.match(result.stderr, /POSTGRES_CONTAINER_GUARD_FAILED: unrecognized docker ps row/u);
    }
    finally {
        (0, node_fs_1.rmSync)(fakeBin, { force: true, recursive: true });
    }
});
(0, node_test_1.default)('plain raw, sixth, and wrong-count agent tool catalogs fail', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'packages/runtime/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/runtime'),
        'packages/runtime/generated/operations-agent-tool-profile.json': JSON.stringify({
            profile: 'operations-agent',
            tools: [
                'erp_discover',
                'erp_execute',
                'erp_plan',
                'erp_query',
                'erp_verify',
                'erp_verify',
            ],
        }),
        'packages/runtime/generated/model-facing-tool-catalog.json': JSON.stringify({ tools: ['inventory_lookup'] }),
        'packages/runtime/src/agent-tools.ts': [
            "export const sixth = 'erp_delete';",
            'export const rawDatabaseTool = {};',
        ].join('\n'),
    });
    try {
        const violations = (0, architecture_boundaries_js_1.checkArchitecture)(root).violations;
        strict_1.default.ok(violations.some((violation) => violation.ruleId === 'AUTH005_AGENT_TOOL' &&
            violation.message.includes('inventory_lookup')));
        strict_1.default.ok(violations.some((violation) => violation.message.includes('exactly the five distinct')));
        strict_1.default.ok(violations.some((violation) => violation.message.includes('raw or administrative')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('the CLI exits non-zero with stable file and rule evidence', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'package.json': (0, architecture_fixture_js_1.packageManifest)('fixture'),
        'packages/compiler/package.json': (0, architecture_fixture_js_1.packageManifest)('@north-star/compiler'),
        'packages/compiler/src/provider.ts': "import { Client } from 'pg';\nexport const client = Client;",
    });
    try {
        const cli = (0, node_path_1.join)(process.cwd(), 'packages/dev-tooling/src/check-boundaries.ts');
        const result = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', cli, '--root', root], { encoding: 'utf8' });
        strict_1.default.equal(result.status, 1);
        strict_1.default.match(result.stderr, /BND002_PROTECTED_IMPORT/);
        strict_1.default.match(result.stderr, /packages\/compiler\/src\/provider\.ts:1/);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('the root test command includes the architecture gate', () => {
    const packageJson = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(process.cwd(), 'package.json'), 'utf8'));
    strict_1.default.match(packageJson.scripts.test ?? '', /test:architecture/);
});
(0, node_test_1.default)('the PostgreSQL provider has no misleading root export or bare consumers', () => {
    const manifest = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(process.cwd(), 'packages/postgres-provider/package.json'), 'utf8'));
    strict_1.default.equal(manifest.exports['.'], undefined);
    const tracked = (0, node_child_process_1.spawnSync)('git', ['ls-files', '-z'], {
        cwd: process.cwd(),
        encoding: 'utf8',
    });
    strict_1.default.equal(tracked.status, 0, tracked.stderr);
    const bareConsumers = tracked.stdout
        .split('\0')
        .filter((path) => /\.(?:[cm]?[jt]sx?)$/.test(path))
        .flatMap((path) => {
        const source = (0, node_fs_1.readFileSync)((0, node_path_1.join)(process.cwd(), path), 'utf8');
        return (0, typescript_1.preProcessFile)(source, true, true)
            .importedFiles.filter((importedFile) => importedFile.fileName === '@north-star/postgres-provider')
            .map(() => path);
    });
    strict_1.default.deepEqual(bareConsumers, []);
});
function spawnPostgresLeakVictim(mode) {
    return (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', postgresLeakVictimPath, mode], { stdio: ['pipe', 'pipe', 'pipe'] });
}
function waitForLeakVictimMarker(child) {
    return new Promise((resolve, reject) => {
        let stdout = '';
        let stderr = '';
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        const onExit = (exitCode, signal) => {
            reject(new Error(`PostgreSQL leak victim exited before its marker: code=${String(exitCode)} signal=${String(signal)} stderr=${stderr}`));
        };
        child.once('exit', onExit);
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
            const match = /POSTGRES_LEAK_VICTIM=(\{[^\n]+\})\n/u.exec(stdout);
            if (!match)
                return;
            child.off('exit', onExit);
            resolve(JSON.parse(match[1]));
        });
    });
}
function assertContainerExists(containerName) {
    const inspected = (0, node_child_process_1.spawnSync)('docker', ['inspect', '--format', '{{.State.Status}}', containerName], { encoding: 'utf8' });
    strict_1.default.equal(inspected.status, 0, inspected.stderr);
    strict_1.default.equal(inspected.stdout.trim(), 'running');
}
async function assertContainerRemoved(containerName) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const inspected = (0, node_child_process_1.spawnSync)('docker', ['inspect', containerName], {
            encoding: 'utf8',
        });
        if (inspected.status !== 0 &&
            /no such (?:container|object)/iu.test(inspected.stderr)) {
            return;
        }
        strict_1.default.equal(inspected.status, 0, `unexpected Docker inspect failure: ${inspected.stderr}`);
        await (0, promises_1.setTimeout)(50);
    }
    strict_1.default.fail(`container survived its owner: ${containerName}`);
}
function removeContainerIndependently(containerName) {
    const removed = (0, node_child_process_1.spawnSync)('docker', ['rm', '--force', containerName], {
        encoding: 'utf8',
    });
    if (removed.status !== 0 &&
        !/no such (?:container|object)/iu.test(removed.stderr)) {
        strict_1.default.fail(`independent container cleanup failed: ${removed.stderr}`);
    }
}
function killProcessIfAlive(pid) {
    try {
        process.kill(pid, 'SIGKILL');
    }
    catch (error) {
        if (!(error instanceof Error) ||
            !('code' in error) ||
            error.code !== 'ESRCH') {
            throw error;
        }
    }
}
function assertProcessAlive(pid) {
    strict_1.default.doesNotThrow(() => process.kill(pid, 0));
}
async function startPlantedPostgresContainer(containerName) {
    await (0, postgres_js_1.startTestPostgres)([
        '--detach',
        '--rm',
        '--name',
        containerName,
        '--env',
        'POSTGRES_HOST_AUTH_METHOD=trust',
    ]);
}
function spawnLockHolder(lockPath) {
    return (0, node_child_process_1.spawn)('flock', [
        '--no-fork',
        '--exclusive',
        lockPath,
        process.execPath,
        '-e',
        "process.stdout.write('LOCK_READY\\n'); process.stdin.resume()",
    ], { stdio: ['pipe', 'pipe', 'pipe'] });
}
function waitForProcessMarker(child, marker) {
    return new Promise((resolve, reject) => {
        let stdout = '';
        let stderr = '';
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        const onExit = (exitCode, signal) => {
            reject(new Error(`process exited before ${marker}: code=${String(exitCode)} signal=${String(signal)} stderr=${stderr}`));
        };
        child.once('exit', onExit);
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
            if (!stdout.includes(marker))
                return;
            child.off('exit', onExit);
            resolve();
        });
    });
}
/**
 * AI-UNDO-1: the assistant's act-or-ask policy names no record type, field,
 * namespace or state suffix. It reads the owning capability's declaration
 * (and, later, the release's reversibility declaration) instead.
 */
const RISK_NAME_PATTERNS = [
    /northstar\.[a-z]+:/u,
    /:(?:field|entity|operation|option|state)\./u,
    /_(?:state|status|draft|lifecycle)\b/u,
    /parentEditApprovals/u,
];
function riskNameFindings(source) {
    const code = source
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .replace(/(^|[^:])\/\/.*$/gmu, '$1');
    return RISK_NAME_PATTERNS.filter((pattern) => pattern.test(code)).map((pattern) => pattern.source);
}
(0, node_test_1.default)('AI-UNDO-1: the assistant risk policy and its session check name no record type, field or state', () => {
    const risk = (0, node_fs_1.readFileSync)('packages/operations-agent/src/risk.ts', 'utf8');
    const session = (0, node_fs_1.readFileSync)('packages/operations-agent/src/session.ts', 'utf8');
    const start = session.indexOf('function writeRisk(');
    strict_1.default.ok(start > 0, 'writeRisk is where the session judges a write');
    const end = session.indexOf('\n}\n', start);
    strict_1.default.deepEqual(riskNameFindings(risk), []);
    strict_1.default.deepEqual(riskNameFindings(session.slice(start, end)), []);
    strict_1.default.doesNotMatch(session, /parentEditApprovals/u);
    // The scan sees a planted first-party name.
    strict_1.default.deepEqual(riskNameFindings("const hold = 'northstar.app:field.party_credit_hold';"), [RISK_NAME_PATTERNS[0].source, RISK_NAME_PATTERNS[1].source]);
});
(0, node_test_1.default)('PostgreSQL image fallback preserves the digest and command only for a throttled missing pull', async () => {
    const missing = `Unable to find image '${postgres_js_1.postgresTestImage}' locally\n`;
    const throttled = 'docker: Error response from daemon: toomanyrequests: too many requests';
    const args = ['--rm', '--name', 'ephemeral'];
    const command = ['-c', 'shared_preload_libraries=pg_stat_statements'];
    const denied = (stderr) => new Error('docker run failed', { cause: { stderr } });
    const run = async (...errors) => {
        const attempts = [];
        const pending = (0, postgres_js_1.startTestPostgres)(args, command, async (values) => {
            attempts.push(values);
            const error = errors.shift();
            if (error)
                throw error;
            return { stdout: 'started', stderr: '' };
        });
        return { pending, attempts };
    };
    const primary = ['run', ...args, postgres_js_1.postgresTestImage, ...command];
    const fallback = [
        'run',
        ...args,
        'mirror.gcr.io/library/' + postgres_js_1.postgresTestImage,
        ...command,
    ];
    const hit = await run();
    await hit.pending;
    strict_1.default.deepEqual(hit.attempts, [primary]);
    const retry = await run(denied(missing + throttled));
    await retry.pending;
    strict_1.default.deepEqual(retry.attempts, [primary, fallback], 'mirror must preserve the image digest and database command');
    const manifest = 'docker: Error response from daemon: Get "https://registry-1.docker.io/v2/library/postgres/manifests/' +
        postgres_js_1.postgresTestImage.split('@')[1] +
        '": unauthorized: incorrect username or password';
    const publicPull = await run(denied(missing + manifest));
    await publicPull.pending;
    strict_1.default.deepEqual(publicPull.attempts, [primary, fallback]);
    for (const unreached of [
        'docker: Error response from daemon: Get "https://registry-1.docker.io/v2/": net/http: TLS handshake timeout',
        'docker: Error response from daemon: received unexpected HTTP status: 503 Service Unavailable',
        'docker: Error response from daemon: Head "https://registry-1.docker.io/v2/": read tcp: connection reset by peer',
    ]) {
        const away = await run(denied(missing + unreached));
        await away.pending;
        strict_1.default.deepEqual(away.attempts, [primary, fallback]);
    }
    for (const reason of [
        missing +
            'Status: Downloaded newer image\ndocker: Error response from daemon: dial tcp: i/o timeout',
        missing + manifest.replace('library/postgres', 'other/image'),
        missing + 'docker: Error response from daemon: manifest unknown',
        throttled,
        'database failed',
    ]) {
        const original = denied(reason);
        const failed = await run(original);
        await strict_1.default.rejects(failed.pending, (error) => error === original);
        strict_1.default.deepEqual(failed.attempts, [primary]);
    }
    const last = denied(missing + throttled);
    const failed = await run(denied(missing + throttled), last);
    await strict_1.default.rejects(failed.pending, (error) => error === last);
    strict_1.default.deepEqual(failed.attempts, [primary, fallback]);
});
