"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TIME-ZONE-DATA-1. British Columbia stays on UTC-7 (IANA 2026b) and Alberta
 * on UTC-6 (2026c) after 2026-11-01. The pinned Node 22.22.2 carries 2025c and
 * reads the vendored 2026f ICU files when ICU_TIMEZONE_FILES_DIR names
 * zone-data/icu (CI sets it). These tests fail when this process's data is
 * older than the recorded release, and pin the instants the product computes
 * for Edmonton and Vancouver in January 2027, a schedule across 2026-11-01 and
 * the time clock over midnight; America/Toronto still changes its clocks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/observability/src/index.js");
const calendar_recurrence_js_1 = require("../../packages/canonical-model/src/calendar-recurrence.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const zone_data_guard_js_1 = require("../../packages/postgres-provider/src/zone-data-guard.js");
const readiness_js_1 = require("../../packages/postgres-provider/src/readiness.js");
const date_time_field_js_2 = require("../../apps/web/src/date-time-field.js");
const time_clock_js_1 = require("../../apps/web/src/time-clock.js");
const health_server_js_1 = require("../../apps/web/observability/health-server.js");
(0, node_test_1.default)('the vendored ICU zone files are the hash-listed release', () => {
    const sums = (0, node_fs_1.readFileSync)('zone-data/icu/SHA256SUMS', 'utf8')
        .trim()
        .split('\n')
        .map((line) => line.split(/\s+/u));
    strict_1.default.deepEqual(sums.map(([, name]) => name).sort(), (0, node_fs_1.readdirSync)('zone-data/icu')
        .filter((name) => name.endsWith('.res'))
        .sort());
    for (const [sum, name] of sums)
        strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
            .update((0, node_fs_1.readFileSync)(`zone-data/icu/${name}`))
            .digest('hex'), sum, `zone-data/icu/${name} differs from SHA256SUMS`);
    strict_1.default.match((0, node_fs_1.readFileSync)('zone-data/README.md', 'utf8'), new RegExp(`\\*\\*${zone_data_guard_js_1.ZONE_DATA_RELEASE}\\*\\*`, 'u'));
});
(0, node_test_1.default)('this Node carries zone data no older than the recorded release', () => {
    const version = process.versions.tz;
    strict_1.default.ok(version !== undefined && version >= zone_data_guard_js_1.ZONE_DATA_RELEASE, `Node ${process.version} carries zone data ${String(version)}, older than the recorded ${zone_data_guard_js_1.ZONE_DATA_RELEASE}: set ICU_TIMEZONE_FILES_DIR to zone-data/icu (zone-data/README.md)`);
    strict_1.default.ok(zone_data_guard_js_1.ZONE_DATA_FLOOR <= zone_data_guard_js_1.ZONE_DATA_RELEASE);
    strict_1.default.equal((0, zone_data_guard_js_1.nodeZoneDataProblem)(), null);
});
(0, node_test_1.default)('2025c-shaped data is refused with one plain operator sentence', async () => {
    // 2025c: Edmonton falls back to UTC-7 and Vancouver to UTC-8 on 2026-11-01.
    const old = (zone, ms) => ms >= Date.parse('2026-11-01T09:00:00Z') &&
        ms < Date.parse('2027-03-14T09:00:00Z')
        ? zone === 'America/Edmonton'
            ? -25_200
            : zone === 'America/Vancouver'
                ? -28_800
                : zone_data_guard_js_1.ZONE_DATA_PROBES.find((p) => p.zone === zone && Date.parse(p.at) === ms).offsetMinutes * 60
        : zone_data_guard_js_1.ZONE_DATA_PROBES.find((p) => p.zone === zone && Date.parse(p.at) === ms).offsetMinutes * 60;
    // The sentence names the vendored directory as an absolute path.
    strict_1.default.match((0, zone_data_guard_js_1.vendoredZoneDataDirectory)(), /^\/.*\/zone-data\/icu$/u);
    strict_1.default.equal((0, zone_data_guard_js_1.nodeZoneDataProblem)('2025c', old, ''), `Time-zone data is out of date: Node ${process.version} (zone data 2025c) gives America/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off. ICU_TIMEZONE_FILES_DIR is not set: start through the package scripts (they set it) or set it to ${(0, zone_data_guard_js_1.vendoredZoneDataDirectory)()} (zone-data/README.md).`);
    // A value already set to something else is named; the check decides.
    strict_1.default.match((0, zone_data_guard_js_1.nodeZoneDataProblem)('2025c', old, 'zone-data/icu-old'), / ICU_TIMEZONE_FILES_DIR is zone-data\/icu-old: set it to \/.*\/zone-data\/icu \(zone-data\/README\.md\)\.$/u);
    // Right offsets but an older version label is still refused.
    strict_1.default.match((0, zone_data_guard_js_1.nodeZoneDataProblem)('2026a', (zone, ms) => zone_data_guard_js_1.ZONE_DATA_PROBES.find((p) => p.zone === zone && Date.parse(p.at) === ms).offsetMinutes * 60), /older than IANA 2026c/u);
    // PostgreSQL answering with the 2026b image's Edmonton rule.
    const rows = zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({
        offset_minutes: p.zone === 'America/Edmonton' && p.at.startsWith('2026-12')
            ? -420
            : p.offsetMinutes,
    }));
    const stale = { query: async () => ({ rows }) };
    const problem = await (0, zone_data_guard_js_1.postgresZoneDataProblem)(stale);
    strict_1.default.ok(problem, 'PostgreSQL data with the 2026b Edmonton rule passed');
    strict_1.default.equal(problem, 'Time-zone data is out of date: PostgreSQL gives America/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off. Back up the database, then run a new container from the pinned PostgreSQL image on the same data volume, which keeps the data (16.14 to 16.15 is a minor update in place; zone-data/README.md). A PostgreSQL installed on the host (not in a container) is fixed by updating the OS tzdata package and restarting PostgreSQL.');
    // The sentence never sends anyone to dev:reset (it throws the data away).
    strict_1.default.doesNotMatch(problem, /dev:reset/u);
    await strict_1.default.rejects((0, zone_data_guard_js_1.assertZoneDataCurrent)(stale), {
        name: 'ZoneDataOutOfDate',
    });
    const current = {
        query: async () => ({
            rows: zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({ offset_minutes: p.offsetMinutes })),
        }),
    };
    strict_1.default.equal(await (0, zone_data_guard_js_1.postgresZoneDataProblem)(current), null);
});
(0, node_test_1.default)('data newer than the recorded rules says the rules differ, never out of date, and still refuses', async () => {
    // Say Ontario stops changing its clocks (UTC-4 all year) in a release after
    // this one: a correctly updated server answers Toronto January with UTC-4.
    const newer = (zone, ms) => zone === 'America/Toronto'
        ? -14_400
        : zone_data_guard_js_1.ZONE_DATA_PROBES.find((p) => p.zone === zone && Date.parse(p.at) === ms).offsetMinutes * 60;
    const differs = `gives America/Toronto UTC-04:00 at 2027-01-15T12:00:00.000Z where the rules this version records (IANA ${zone_data_guard_js_1.ZONE_DATA_RELEASE}) give UTC-05:00, so the server and the recorded rules would store different times. Follow "When a government changes a zone" in zone-data/README.md before starting.`;
    const node = (0, zone_data_guard_js_1.nodeZoneDataProblem)('2027a', newer, '');
    strict_1.default.equal(node, `Time-zone rules differ: Node ${process.version} (zone data 2027a) ${differs}`);
    const rows = zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({
        offset_minutes: p.zone === 'America/Toronto' ? -240 : p.offsetMinutes,
    }));
    const server = { query: async () => ({ rows }) };
    const problem = await (0, zone_data_guard_js_1.postgresZoneDataProblem)(server);
    strict_1.default.equal(problem, `Time-zone rules differ: PostgreSQL ${differs}`);
    for (const sentence of [node, problem])
        strict_1.default.doesNotMatch(sentence, /out of date|dev:reset/u);
    await strict_1.default.rejects((0, zone_data_guard_js_1.assertZoneDataCurrent)(server), {
        name: 'ZoneDataOutOfDate',
        message: /^Time-zone rules differ: PostgreSQL/u,
    });
    // The README holds the steps the sentence names.
    strict_1.default.match((0, node_fs_1.readFileSync)('zone-data/README.md', 'utf8'), /^## When a government changes a zone$/mu);
});
(0, node_test_1.default)('the README data-keeping route starts the stopped container before it dumps', () => {
    // A refused `pnpm dev` stops the container on its way out (main.ts
    // shutdown), so `docker exec` alone would fail with "is not running".
    const readme = (0, node_fs_1.readFileSync)('zone-data/README.md', 'utf8');
    const route = readme.slice(readme.indexOf('## A database on an older image (keeps the data)'));
    const start = route.indexOf('1. Start the container again: `docker start <container>`');
    const dump = route.indexOf('`docker exec <container> pg_dumpall');
    strict_1.default.ok(start >= 0, 'the route does not start the container first');
    strict_1.default.ok(dump > start, 'the route dumps before it starts the container');
    strict_1.default.match(route, /A PostgreSQL installed on the host \(not in a container\) is fixed by updating\nthe OS `tzdata` package and restarting PostgreSQL\./u);
});
(0, node_test_1.default)('Edmonton no longer repeats 01:30 on 2026-11-01: the old offset is refused by name', () => {
    // record-import's repeated-hour case moved to America/Denver; this keeps
    // the Alberta side of that proof.
    strict_1.default.deepEqual((0, date_time_field_js_1.resolveTypedEntry)('2026-11-01T01:30', 'America/Edmonton', -25_200), {
        status: 'refused',
        code: 'DATE_TIME_OFFSET_INVALID',
        message: 'UTC−07:00 is not an offset of America/Edmonton at 2026-11-01T01:30.',
        civil: '2026-11-01T01:30',
        zone: 'America/Edmonton',
        offsets: [-21_600],
    });
    strict_1.default.equal((0, date_time_field_js_1.resolveTypedEntry)('2026-11-01T01:30', 'America/Denver').status, 'refused');
});
(0, node_test_1.default)('a booking typed in January 2027 resolves to the current offsets and reads back unchanged', () => {
    const cases = [
        // [zone, typed, instant, offsetSeconds, record-zone text]
        [
            'America/Edmonton',
            '2027-01-15T10:00',
            '2027-01-15T16:00:00.000Z',
            -21_600,
            'January 15, 2027, 10:00 UTC−06:00 America/Edmonton',
        ],
        [
            'America/Vancouver',
            '2027-01-15T10:00',
            '2027-01-15T17:00:00.000Z',
            -25_200,
            'January 15, 2027, 10:00 UTC−07:00 America/Vancouver',
        ],
        // Control: Toronto still falls back (EST in January, EDT in July).
        [
            'America/Toronto',
            '2027-01-15T10:00',
            '2027-01-15T15:00:00.000Z',
            -18_000,
            'January 15, 2027, 10:00 UTC−05:00 America/Toronto',
        ],
        [
            'America/Toronto',
            '2027-07-15T10:00',
            '2027-07-15T14:00:00.000Z',
            -14_400,
            'July 15, 2027, 10:00 UTC−04:00 America/Toronto',
        ],
    ];
    for (const [zone, typed, instant, offsetSeconds, text] of cases) {
        // The page posts the typed civil text; it converts nothing itself.
        const posted = (0, date_time_field_js_2.dateTimeFromForm)('when', { when: typed, 'when:zone': zone });
        if (posted.kind !== 'set')
            throw new Error('the form posted nothing');
        strict_1.default.deepEqual(posted.value, {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: typed,
            zone,
        });
        const resolved = (0, date_time_field_js_1.resolveTypedEntry)(String(posted.value.civil), zone);
        strict_1.default.deepEqual(resolved, {
            status: 'resolved',
            civil: `${typed}:00.000`,
            instant,
            offsetSeconds,
        });
        strict_1.default.equal((0, date_time_field_js_1.formatRecordZone)({
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${typed}:00.000`,
            zone,
            offsetSeconds,
            instant,
            tzdbVersion: zone_data_guard_js_1.ZONE_DATA_RELEASE,
        }), text);
        // The rendered page shows the same wall time, and names no abbreviation.
        strict_1.default.match((0, date_time_field_js_2.displayInstant)(instant, zone), / 10:00\s?AM$/u);
    }
});
(0, node_test_1.default)('a daily 09:00 schedule across 2026-11-01 runs once a day at 09:00 local', () => {
    const calendar = (timeZone) => [
        {
            calendarId: 'default',
            version: 1,
            effectiveFrom: null,
            timeZone,
            businessDayBoundary: '00:00:00',
            weekStart: 1,
        },
    ];
    const rule = {
        pattern: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1 },
        at: '09:00',
        start: '2026-10-30',
    };
    const due = (zone) => {
        const result = (0, calendar_recurrence_js_1.calendarRecurrence)(rule, calendar(zone), null, '2026-11-03T23:59:59Z', 400);
        strict_1.default.ok(!('refused' in result));
        return result.occurrences.map((o) => [o.key, o.dueAt]);
    };
    // Edmonton stays on UTC-6: every 09:00 is 15:00Z (2025c gave 16:00Z from
    // November 2), one occurrence per civil day, none repeated or skipped.
    strict_1.default.deepEqual(due('America/Edmonton'), [
        ['2026-10-30', '2026-10-30T15:00:00.000Z'],
        ['2026-10-31', '2026-10-31T15:00:00.000Z'],
        ['2026-11-01', '2026-11-01T15:00:00.000Z'],
        ['2026-11-02', '2026-11-02T15:00:00.000Z'],
        ['2026-11-03', '2026-11-03T15:00:00.000Z'],
    ]);
    strict_1.default.deepEqual(due('America/Vancouver').map(([, at]) => at.slice(11, 16)), ['16:00', '16:00', '16:00', '16:00', '16:00']);
    // Control: Toronto falls back on 2026-11-01.
    strict_1.default.deepEqual(due('America/Toronto').map(([, at]) => at.slice(11, 16)), ['13:00', '13:00', '14:00', '14:00', '14:00']);
});
(0, node_test_1.default)('the time clock dates a shift over midnight by the current offset', () => {
    // 23:30 to 01:15 in Edmonton (2025c would show 22:30 to 00:15, both on Jan 14).
    const started = '2027-01-15T05:30:00.000Z';
    const ended = '2027-01-15T07:15:00.000Z';
    strict_1.default.deepEqual([
        (0, time_clock_js_1.wallTime)(started, 'America/Edmonton'),
        (0, time_clock_js_1.wallDay)(started, 'America/Edmonton'),
    ], ['23:30', '2027-01-14']);
    strict_1.default.deepEqual([(0, time_clock_js_1.wallTime)(ended, 'America/Edmonton'), (0, time_clock_js_1.wallDay)(ended, 'America/Edmonton')], ['01:15', '2027-01-15']);
    strict_1.default.deepEqual([
        (0, time_clock_js_1.wallTime)(started, 'America/Vancouver'),
        (0, time_clock_js_1.wallDay)(started, 'America/Vancouver'),
    ], ['22:30', '2027-01-14']);
});
(0, node_test_1.default)('readiness reports out-of-date zone data by name, with the operator sentence', async () => {
    const rows = zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({
        offset_minutes: p.zone === 'America/Edmonton' ? -420 : p.offsetMinutes,
    }));
    const metrics = new index_js_1.ObservabilityMetrics();
    const server = (0, health_server_js_1.createHealthServer)({
        logger: new index_js_1.StructuredLogger({ sink: () => undefined }),
        metrics,
        postgres: {
            check: async () => ({
                zoneData: await (0, zone_data_guard_js_1.assertZoneDataCurrent)({
                    query: async () => ({ rows }),
                }),
            }),
        },
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
        const { port } = server.address();
        const response = await fetch(`http://127.0.0.1:${String(port)}/readyz`);
        strict_1.default.equal(response.status, 503);
        const body = (await response.json());
        strict_1.default.deepEqual(body.checks, { postgres: 'up', zoneData: 'out_of_date' });
        strict_1.default.match(String(body.reason), /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00/u);
        strict_1.default.match(metrics.renderPrometheus(), /north_star_errors_total\{code="readiness\.zone_data_out_of_date"\} 1/u);
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
(0, node_test_1.default)('the readiness probe runs the guard and reports what it measured', async () => {
    // readiness.ts on a stubbed pool: a database on the 2026b Edmonton rule is
    // refused by name; a current one is reported as measured, not as a constant.
    const pg = (await import('pg')).default;
    const prototype = pg.Pool.prototype;
    const saved = prototype.connect;
    let rows = zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({
        offset_minutes: p.zone === 'America/Edmonton' && p.olderOffsetMinutes !== undefined
            ? p.olderOffsetMinutes
            : p.offsetMinutes,
    }));
    prototype.connect = () => Promise.resolve({
        query: (text) => Promise.resolve(text === 'SELECT 1' ? { rows: [{}] } : { rows }),
        release: () => undefined,
    });
    const probe = (0, readiness_js_1.createPostgresReadinessProbe)({
        connectionString: 'postgresql://nobody@127.0.0.1:1/nowhere',
    });
    const metrics = new index_js_1.ObservabilityMetrics();
    const server = (0, health_server_js_1.createHealthServer)({
        logger: new index_js_1.StructuredLogger({ sink: () => undefined }),
        metrics,
        postgres: probe,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
        await strict_1.default.rejects(probe.check(), {
            name: 'ZoneDataOutOfDate',
            message: /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00/u,
        });
        const { port } = server.address();
        const stale = await fetch(`http://127.0.0.1:${String(port)}/readyz`);
        strict_1.default.equal(stale.status, 503);
        rows = zone_data_guard_js_1.ZONE_DATA_PROBES.map((p) => ({ offset_minutes: p.offsetMinutes }));
        strict_1.default.deepEqual(await probe.check(), {
            zoneData: {
                node: process.versions.tz,
                probesAgreed: zone_data_guard_js_1.ZONE_DATA_PROBES.length,
            },
        });
        const ready = await fetch(`http://127.0.0.1:${String(port)}/readyz`);
        strict_1.default.equal(ready.status, 200);
        strict_1.default.deepEqual(await ready.json(), {
            checks: {
                postgres: 'up',
                zoneData: {
                    node: process.versions.tz,
                    probesAgreed: zone_data_guard_js_1.ZONE_DATA_PROBES.length,
                },
            },
            status: 'ready',
        });
    }
    finally {
        prototype.connect = saved;
        await new Promise((resolve) => server.close(resolve));
        await probe.close();
    }
});
(0, node_test_1.default)('every Node that CI or the product starts reads the vendored zone data', () => {
    for (const workflow of [
        '.github/workflows/ci.yml',
        '.github/workflows/evidence.yml',
        '.github/workflows/main-evidence.yml',
    ])
        strict_1.default.match((0, node_fs_1.readFileSync)(workflow, 'utf8'), /^env:\n(?: {2}.*\n)*? {2}ICU_TIMEZONE_FILES_DIR: \$\{\{ github\.workspace \}\}\/zone-data\/icu\n/mu, `${workflow} does not point the pinned Node at zone-data/icu`);
    const scripts = (path) => JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8')).scripts;
    // Every product script, worker and CLI: test/unit/zone-data-entries.test.ts.
    strict_1.default.match(scripts('package.json').start, /^ICU_TIMEZONE_FILES_DIR=\$\{ICU_TIMEZONE_FILES_DIR:-zone-data\/icu\} /u);
    strict_1.default.match(scripts('apps/api/package.json').dev, /^ICU_TIMEZONE_FILES_DIR=\$\{ICU_TIMEZONE_FILES_DIR:-\.\.\/\.\.\/zone-data\/icu\} /u);
});
