"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-158 (estimate 10 s)
/**
 * BILLING-BINDINGS-1B2 fix round 2 (time zones). A record's wall times
 * become instants in Node (date-time-field.ts) and a Hold's "When" in
 * PostgreSQL; billing compares the two exactly and never with a tolerance.
 * So Node's zone data and the pinned PostgreSQL image's must give the test
 * zone the same offset. Node 2026e put America/Edmonton at UTC-6 in December
 * 2026 while the image (and Node 22.22.2, zone data 2025c) say UTC-7: this
 * check fails on that skew instead of letting money comparisons drift.
 *
 * TIME-ZONE-DATA-1: agreeing is not enough (2025c Node and the 2026b image
 * agreed only because both were old). The tests below also pin the offsets
 * current IANA data gives (2026b, 2026c: Vancouver UTC-7 and Edmonton UTC-6
 * after 2026-11-01), a booking stored and read back, and posting dates near
 * midnight, with America/Toronto still changing its clocks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const zone_data_guard_js_1 = require("../../packages/postgres-provider/src/zone-data-guard.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
/** The wall time Node gives an instant in `zone`, as YYYY-MM-DDTHH:MI. */
function nodeWall(at, zone) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(new Date(at))
        .map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
(0, node_test_1.default)('Node and PostgreSQL give the test zone the same offset on fixed dates', { timeout: 300_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('zone-data-agreement', async ({ pool }) => {
        // Winter and summer of the years the billing tests run in, and the
        // December 2026 date on which Node 2026e and the image disagreed.
        for (const at of [
            '2025-01-15T12:00:00.000Z',
            '2025-07-15T12:00:00.000Z',
            '2026-07-15T12:00:00.000Z',
            '2026-12-15T12:00:00.000Z',
            '2027-01-15T12:00:00.000Z',
        ]) {
            const { rows } = await pool.query(`SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS wall`, [at, role_binding_fixture_js_1.ZONE]);
            strict_1.default.equal(nodeWall(at, role_binding_fixture_js_1.ZONE), rows[0].wall, `Node ${process.version} (zone data ${String(process.versions.tz)}) and PostgreSQL disagree on ${role_binding_fixture_js_1.ZONE} at ${at}; run the pinned Node with ICU_TIMEZONE_FILES_DIR=zone-data/icu and the pinned PostgreSQL image (zone-data/README.md)`);
        }
    });
});
(0, node_test_1.default)('Node and PostgreSQL both give the current IANA offsets; bookings and posting dates agree', { timeout: 300_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('zone-data-current', async ({ pool }) => {
        strict_1.default.equal(await (0, zone_data_guard_js_1.postgresZoneDataProblem)(pool), null);
        for (const probe of zone_data_guard_js_1.ZONE_DATA_PROBES)
            strict_1.default.equal(nodeWall(probe.at, probe.zone), (await pool.query(`SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS wall`, [probe.at, probe.zone])).rows[0].wall, `${probe.zone} at ${probe.at}`);
        // A booking typed as 10:00 resolves in Node, is stored as ADR-0087's
        // triple and reads back as 10:00 in PostgreSQL, under the storage check
        // (civil minus offset equals the instant in UTC).
        await pool.query(`CREATE TEMP TABLE booking (zone text, at timestamptz(3), civil timestamp(3), offset_seconds int,
           CHECK ((civil - make_interval(secs => offset_seconds::double precision)) = (at AT TIME ZONE 'UTC')))`);
        for (const [zone, instant] of [
            ['America/Edmonton', '2027-01-15T16:00:00.000Z'],
            ['America/Vancouver', '2027-01-15T17:00:00.000Z'],
            ['America/Toronto', '2027-01-15T15:00:00.000Z'],
        ]) {
            const resolved = (0, date_time_field_js_1.resolveTypedEntry)('2027-01-15T10:00', zone);
            strict_1.default.equal(resolved.status, 'resolved');
            if (resolved.status !== 'resolved')
                continue;
            strict_1.default.equal(resolved.instant, instant, zone);
            await pool.query('INSERT INTO booking VALUES ($1, $2, $3::timestamp, $4)', [zone, resolved.instant, resolved.civil, resolved.offsetSeconds]);
        }
        const { rows: back } = await pool.query(`SELECT zone, to_char(at AT TIME ZONE zone, 'YYYY-MM-DD"T"HH24:MI') AS wall FROM booking ORDER BY zone`);
        strict_1.default.deepEqual(back.map((r) => [r.zone, r.wall]), [
            ['America/Edmonton', '2027-01-15T10:00'],
            ['America/Toronto', '2027-01-15T10:00'],
            ['America/Vancouver', '2027-01-15T10:00'],
        ]);
        // Posting dates and the time clock's work day near midnight come from
        // PostgreSQL's business_day_of (0073). 06:30Z is 00:30 on January 15 in
        // Edmonton (2025c and the 2026b image said 23:30 on January 14).
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const day = async (zone, at, boundary = '00:00') => (await pool.query(`SELECT north_star_internal.business_day_of($1, $2::time, $3::timestamptz)::text AS day`, [zone, boundary, at])).rows[0].day;
        strict_1.default.equal(await day('America/Edmonton', '2027-01-15T06:30:00Z'), '2027-01-15');
        strict_1.default.equal(await day('America/Edmonton', '2027-01-15T05:30:00Z'), '2027-01-14');
        strict_1.default.equal(await day('America/Vancouver', '2027-01-15T07:30:00Z'), '2027-01-15');
        strict_1.default.equal(await day('America/Vancouver', '2027-01-15T06:30:00Z'), '2027-01-14');
        // Control: Toronto, still on EST in January and EDT in July.
        strict_1.default.equal(await day('America/Toronto', '2027-01-15T05:30:00Z'), '2027-01-15');
        strict_1.default.equal(await day('America/Toronto', '2027-07-15T03:30:00Z'), '2027-07-14');
    });
});
