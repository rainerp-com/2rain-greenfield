"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TIME-ZONE-DATA-1, review R1/R2. Every process the product starts checks its
 * own Node zone data before it serves or writes anything, and one that opens
 * the product database checks the database's once at start. The entry files
 * are found from the code (package scripts, `dist/` entries named by scripts
 * and operations documents, files that install process signal handlers), so a
 * new entry without the check reds here. Each checked entry is then started
 * without ICU_TIMEZONE_FILES_DIR (the pinned Node falls back to its own 2025c
 * data) and must stop with the one plain sentence.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const zone_data_guard_js_1 = require("../../packages/postgres-provider/src/zone-data-guard.js");
const stale_zone_data_postgres_js_1 = require("../helpers/stale-zone-data-postgres.js");
const staff_erp_process_js_1 = require("../helpers/staff-erp-process.js");
const run = (0, node_util_1.promisify)(node_child_process_1.execFile);
/** Product entries: started without the variable, each must refuse. */
const CHECKED = {
    'apps/api/src/main.ts': {
        args: [],
        database: ['apps/api/src/composition-root.ts', 'assertZoneDataCurrentAt('],
    },
    'apps/api/src/measure-page.ts': {
        args: [],
        database: ['apps/api/src/composition-root.ts', 'assertZoneDataCurrentAt('],
    },
    'apps/api/src/staff-main.ts': {
        args: ['erp'],
        database: ['apps/api/src/staff-main.ts', 'await databaseSetting('],
    },
    'apps/api/src/agent-cli.ts': {
        args: ['list purchase orders'],
        database: ['apps/api/src/agent-cli.ts', 'refuseStaleZoneDataAt('],
    },
    'apps/api/scripts/customize-cli.ts': {
        args: ['status'],
        database: ['apps/api/scripts/customize-cli.ts', 'refuseStaleZoneDataAt('],
    },
    'apps/api/src/receipt-sealer.ts': {
        args: ['start'],
        database: ['apps/api/src/receipt-sealer.ts', 'refuseStaleZoneDataAt('],
    },
    'apps/api/scripts/fake-hosted-card.ts': {
        args: ['dispatch'],
        database: [
            'apps/api/scripts/fake-hosted-card.ts',
            'refuseStaleZoneDataAt(',
        ],
    },
    'packages/postgres-provider/src/migrate.ts': {
        args: [],
        database: [
            'packages/postgres-provider/src/migrate.ts',
            'refuseStaleZoneDataAt(',
        ],
    },
    'apps/web/src/demo-server.ts': { args: [], database: null },
    'apps/web/observability/server.ts': {
        args: [],
        // A readiness host keeps reporting: every /readyz runs the database half.
        database: [
            'packages/postgres-provider/src/readiness.ts',
            'await assertZoneDataCurrent(client)',
        ],
    },
};
/** Found by the scan but not product processes; each says why. */
const EXEMPT = {
    'apps/api/src/dev-container-cli.ts': 'stops or resets the dev database container: converts no time, writes no product row, and is the recovery route',
    'apps/web/scripts/compile-app-release.ts': 'build tooling: release bytes do not depend on zone data (test:compiler pins them)',
    'apps/web/scripts/compile-demo-release.ts': 'build tooling: release bytes do not depend on zone data (test:compiler pins them)',
    'apps/web/scripts/release-lineage-base.ts': 'repository check: compares release files, converts no time',
    'packages/dev-tooling/src/check-boundaries.ts': 'repository check: reads imports, converts no time',
    'packages/dev-tooling/src/lower-first-party-baseline.ts': 'repository tooling: rewrites a baseline file, converts no time',
    'packages/dev-tooling/src/new-document-names.ts': 'repository check: counts names in changed files, converts no time',
};
/** Found by the scan, but part of a checked entry. */
const PART_OF = {
    'scripts/start-production.mjs': 'loads a dist entry, whose source is checked (main.ts, measure-page.ts)',
    'apps/api/src/staff-services.ts': 'supervisor module of staff-main.ts; its children are staff-main modes',
};
function packageScripts() {
    const files = (0, node_child_process_1.execFileSync)('git', ['ls-files', '*package.json'], {
        encoding: 'utf8',
    })
        .trim()
        .split('\n');
    return files.flatMap((file) => Object.entries(JSON.parse((0, node_fs_1.readFileSync)(file, 'utf8')).scripts ?? {}).map(([name, command]) => ({ file, name, command, at: (0, node_path_1.dirname)(file) })));
}
const NODE_TARGET = /\bnode (?:--[a-z-]+(?:[= ](?!\S+\.(?:ts|mjs|js)\b)\S+)? )*([\w./-]+\.(?:ts|mjs|js))\b/gu;
/** script target path -> the scripts that start it */
function discoveredEntries() {
    const found = new Map();
    const add = (path, by) => found.set(path, [...(found.get(path) ?? []), by]);
    for (const { file, name, command, at } of packageScripts())
        for (const match of command.matchAll(NODE_TARGET)) {
            const path = (0, node_path_1.normalize)((0, node_path_1.join)(at, match[1]));
            if (path.startsWith('test/') || /(?:^|\/)test\//u.test(path))
                continue;
            if (path.startsWith('scripts/') &&
                path !== 'scripts/start-production.mjs')
                continue;
            add(path, `${file}:${name}`);
        }
    // Compiled entries named by scripts, the production starter and operations.
    const named = (0, node_child_process_1.execFileSync)('git', [
        'grep',
        '-ohE',
        'dist/(apps|packages)/[A-Za-z0-9_./-]+\\.js',
        '--',
        '*package.json',
        'scripts/start-production.mjs',
        'docs/operations',
    ], { encoding: 'utf8' });
    for (const path of new Set(named.trim().split('\n')))
        add(path.replace(/^dist\//u, '').replace(/\.js$/u, '.ts'), 'dist entry');
    // Long-lived processes: anything that installs a process signal handler.
    const handlers = (0, node_child_process_1.execFileSync)('git', [
        'grep',
        '-lE',
        'process\\.(once|on)\\(([\'"]SIG|signal)',
        '--',
        'apps/**/*.ts',
        'packages/**/*.ts',
        ':!**/test/**',
    ], { encoding: 'utf8' });
    for (const path of handlers.trim().split('\n'))
        add(path, 'signal handler');
    return found;
}
(0, node_test_1.default)('every entry file the product starts is on the checked list, exempt with a reason, or part of one', () => {
    const found = discoveredEntries();
    const listed = new Set([
        ...Object.keys(CHECKED),
        ...Object.keys(EXEMPT),
        ...Object.keys(PART_OF),
    ]);
    for (const [path, by] of found)
        strict_1.default.ok(listed.has(path), `${path} (started by ${by.join(', ')}) is a new entry: call refuseStaleNodeZoneData() first, or list why it converts no time`);
    for (const path of listed)
        strict_1.default.ok(found.has(path), `${path} is listed but no longer an entry`);
    for (const [path, { database }] of Object.entries(CHECKED)) {
        const source = (0, node_fs_1.readFileSync)(path, 'utf8');
        strict_1.default.match(source, /^\s*refuseStaleNodeZoneData\(\);$/mu, `${path} does not check its Node zone data first`);
        if (database)
            strict_1.default.ok((0, node_fs_1.readFileSync)(database[0], 'utf8').includes(database[1]), `${path} opens the product database without checking its zone data (${database[0]})`);
    }
    strict_1.default.ok((0, node_fs_1.readFileSync)('apps/api/src/pilot-composition-root.ts', 'utf8').includes('await assertZoneDataCurrentAt(options.runtimeDatabaseUrl);'));
});
(0, node_test_1.default)('every script that starts a product process points Node at the vendored zone data unless it is set', () => {
    const checked = new Set([...Object.keys(CHECKED), ...Object.keys(PART_OF)]);
    const harnesses = new Set(['package.json:agent:eval']);
    let seen = 0;
    for (const { file, name, command, at } of packageScripts()) {
        const starts = [...command.matchAll(NODE_TARGET)].some((match) => checked.has((0, node_path_1.normalize)((0, node_path_1.join)(at, match[1]))));
        if (!starts && !harnesses.has(`${file}:${name}`))
            continue;
        seen += 1;
        const directory = at === '.' ? 'zone-data/icu' : '../../zone-data/icu';
        strict_1.default.ok(command.startsWith(`ICU_TIMEZONE_FILES_DIR=\${ICU_TIMEZONE_FILES_DIR:-${directory}} `), `${file} script ${name} does not set ICU_TIMEZONE_FILES_DIR`);
    }
    // start, dev, agent, staff, serve:shell-fixture, customize, db:migrate,
    // agent:eval and the six sealer commands.
    strict_1.default.ok(seen >= 14, `only ${String(seen)} scripts were checked`);
    strict_1.default.match((0, node_fs_1.readFileSync)('scripts/run-suite.sh', 'utf8'), /^export ICU_TIMEZONE_FILES_DIR="\$\{ICU_TIMEZONE_FILES_DIR:-\$REPOSITORY_ROOT\/zone-data\/icu\}"$/mu, 'scripts/run-suite.sh does not give local suites the vendored zone data');
});
function withoutVariable(extra = {}) {
    const env = { ...process.env };
    delete env.ICU_TIMEZONE_FILES_DIR;
    return { ...env, ...extra };
}
const builtIn = (0, node_child_process_1.execFileSync)(process.execPath, ['-p', 'process.versions.tz'], {
    encoding: 'utf8',
    env: withoutVariable(),
}).trim();
function staleNodeSentence(variable) {
    return `Time-zone data is out of date: Node ${process.version} (zone data ${builtIn}) gives America/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off. ${variable === undefined
        ? `ICU_TIMEZONE_FILES_DIR is not set: start through the package scripts (they set it) or set it to ${(0, zone_data_guard_js_1.vendoredZoneDataDirectory)()} (zone-data/README.md).`
        : `ICU_TIMEZONE_FILES_DIR is ${variable}: set it to ${(0, zone_data_guard_js_1.vendoredZoneDataDirectory)()} (zone-data/README.md).`}`;
}
async function start(file, args, env, preload = []) {
    try {
        const { stdout, stderr } = await run(process.execPath, ['--import', 'tsx', ...preload, file, ...args], { env, timeout: 60_000 });
        return { code: 0, stdout, stderr };
    }
    catch (error) {
        const failed = error;
        return {
            code: failed.code ?? -1,
            stdout: failed.stdout,
            stderr: failed.stderr,
        };
    }
}
// Settings that would let an entry go further if it skipped the check; none
// of them reaches a real service (port 1 refuses).
const NOWHERE = 'postgresql://nobody@127.0.0.1:1/nowhere';
const FAR_SETTINGS = {
    DATABASE_URL: NOWHERE,
    PORT: '0',
    RECEIPT_SIGNER_DATABASE_URL: NOWHERE,
    RECEIPT_SEALER_DIR: '/nonexistent-sealer-dir',
};
(0, node_test_1.default)('started without ICU_TIMEZONE_FILES_DIR, every product entry stops with the one plain sentence', async () => {
    strict_1.default.ok(builtIn < zone_data_guard_js_1.ZONE_DATA_FLOOR, `this test needs the pinned Node, whose own zone data (${builtIn}) is older than ${zone_data_guard_js_1.ZONE_DATA_FLOOR}`);
    const results = await Promise.all(Object.entries(CHECKED).map(async ([file, { args }]) => ({
        file,
        ...(await start(file, args, withoutVariable(FAR_SETTINGS))),
    })));
    for (const { file, code, stdout, stderr } of results) {
        strict_1.default.equal(stderr.trim(), staleNodeSentence(), `${file} said: ${stderr}`);
        strict_1.default.equal(code, 1, file);
        strict_1.default.equal(stdout, '', `${file} wrote ${stdout}`);
    }
});
(0, node_test_1.default)('the staff worker and a mistyped directory stop the same way; the right directory gets past the check', async () => {
    const worker = await start('apps/api/src/staff-main.ts', ['worker'], withoutVariable());
    strict_1.default.equal(worker.stderr.trim(), staleNodeSentence());
    strict_1.default.equal(worker.code, 1);
    // A value already set is kept and checked, never replaced.
    const mistyped = await start('apps/api/src/staff-main.ts', ['erp'], withoutVariable({ ICU_TIMEZONE_FILES_DIR: '/srv/zone-data/icu' }));
    strict_1.default.equal(mistyped.stderr.trim(), staleNodeSentence('/srv/zone-data/icu'));
    strict_1.default.equal(mistyped.code, 1);
    const right = await start('apps/api/src/staff-main.ts', ['erp'], withoutVariable({ ICU_TIMEZONE_FILES_DIR: (0, zone_data_guard_js_1.vendoredZoneDataDirectory)() }));
    strict_1.default.equal(right.stderr.trim(), 'Staff service setup refused. Check the configured realm, database role and protected files.');
});
const REALM = {
    tenantId: '10000000-0000-4000-8000-000000000001',
    environmentId: '20000000-0000-4000-8000-000000000002',
    erpOrigin: 'https://erp.localhost',
    identityOrigin: 'https://id.localhost',
    rpId: 'localhost',
};
const STALE_POSTGRES_SENTENCE = /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00 at 2026-12-15T12:00:00\.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off\. Back up the database, then run a new container from the pinned PostgreSQL image on the same data volume, which keeps the data \(16\.14 to 16\.15 is a minor update in place; zone-data\/README\.md\)\. A PostgreSQL installed on the host \(not in a container\) is fixed by updating the OS tzdata package and restarting PostgreSQL\.$/u;
(0, node_test_1.default)('a staff mode refuses a database on the old Edmonton rule before its first statement', async () => {
    const refused = await start('apps/api/src/staff-main.ts', ['decisions'], withoutVariable({
        ICU_TIMEZONE_FILES_DIR: (0, zone_data_guard_js_1.vendoredZoneDataDirectory)(),
        STALE_ZONE_DATA_POSTGRES: '1',
        STAFF_TENANT_ID: REALM.tenantId,
        STAFF_ENVIRONMENT_ID: REALM.environmentId,
        STAFF_ERP_ORIGIN: REALM.erpOrigin,
        STAFF_IDENTITY_ORIGIN: REALM.identityOrigin,
        STAFF_RP_ID: REALM.rpId,
        STAFF_ACTIVATION_DATABASE_URL: NOWHERE,
    }), ['--import', './test/helpers/stale-zone-data-postgres.ts']);
    strict_1.default.match(refused.stderr.trim(), STALE_POSTGRES_SENTENCE, refused.stderr);
    strict_1.default.equal(refused.code, 1);
});
(0, node_test_1.default)('pnpm dev prints a database refusal as the plain sentence alone, with no stack', async () => {
    // main.ts on a database URL it does not manage (no container), whose
    // database answers with the old Edmonton rule.
    const refused = await start('apps/api/src/main.ts', [], withoutVariable({
        ICU_TIMEZONE_FILES_DIR: (0, zone_data_guard_js_1.vendoredZoneDataDirectory)(),
        STALE_ZONE_DATA_POSTGRES: '1',
        DATABASE_URL: NOWHERE,
        PORT: '0',
    }), ['--import', './test/helpers/stale-zone-data-postgres.ts']);
    strict_1.default.match(refused.stderr.trim(), STALE_POSTGRES_SENTENCE, refused.stderr);
    strict_1.default.equal(refused.code, 1);
});
(0, node_test_1.default)('the staff ERP test process does not hide a missing variable: it stops with the sentence', async () => {
    const saved = process.env.ICU_TIMEZONE_FILES_DIR;
    delete process.env.ICU_TIMEZONE_FILES_DIR;
    try {
        await strict_1.default.rejects((0, staff_erp_process_js_1.startStaffErpProcess)({
            runtimeDatabaseUrl: NOWHERE,
            realm: REALM,
            rateKey: Buffer.alloc(32, 1),
            identityCa: Buffer.from('unused'),
        }), (error) => {
            strict_1.default.ok(error.message.includes(staleNodeSentence()), error.message);
            return true;
        });
    }
    finally {
        if (saved !== undefined)
            process.env.ICU_TIMEZONE_FILES_DIR = saved;
    }
});
const STALE_DATABASE = {
    name: 'ZoneDataOutOfDate',
    message: /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00/u,
};
(0, node_test_1.default)('the composed application refuses a database on the old Edmonton rule before it opens', async () => {
    const restore = (0, stale_zone_data_postgres_js_1.staleZoneDataPostgres)();
    try {
        const { startComposedApplication } = await import('../../apps/api/src/composition-root.js');
        await strict_1.default.rejects(startComposedApplication({ databaseUrl: NOWHERE }), STALE_DATABASE);
    }
    finally {
        restore();
    }
});
(0, node_test_1.default)('the staff ERP refuses a database on the old Edmonton rule before it opens', async () => {
    const restore = (0, stale_zone_data_postgres_js_1.staleZoneDataPostgres)();
    try {
        const { createPilotApplication } = await import('../../apps/api/src/pilot-composition-root.js');
        await strict_1.default.rejects(createPilotApplication({
            realm: REALM,
            runtimeDatabaseUrl: NOWHERE,
            rateKey: Buffer.alloc(32, 1),
        }), STALE_DATABASE);
    }
    finally {
        restore();
    }
});
