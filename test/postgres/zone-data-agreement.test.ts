// postgres-suite: postgres-65 (estimate 20 s)
/**
 * BILLING-BINDINGS-1B2 fix round 2 (time zones). A record's wall times
 * become instants in Node (date-time-field.ts) and a Hold's "When" in
 * PostgreSQL; billing compares the two exactly and never with a tolerance.
 * So Node's zone data and the pinned PostgreSQL image's must give the test
 * zone the same offset. Node 2026e put America/Edmonton at UTC-6 in December
 * 2026 while the image (and Node 22.22.2, zone data 2025c) say UTC-7: this
 * check fails on that skew instead of letting money comparisons drift.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withEphemeralPostgres } from '../helpers/postgres.js';
import { ZONE } from '../helpers/role-binding-fixture.js';

/** The wall time Node gives an instant in `zone`, as YYYY-MM-DDTHH:MI. */
function nodeWall(at: string, zone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(at))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

test(
  'Node and PostgreSQL give the test zone the same offset on fixed dates',
  { timeout: 300_000 },
  async () => {
    await withEphemeralPostgres('zone-data-agreement', async ({ pool }) => {
      // Winter and summer of the years the billing tests run in, and the
      // December 2026 date on which Node 2026e and the image disagreed.
      for (const at of [
        '2025-01-15T12:00:00.000Z',
        '2025-07-15T12:00:00.000Z',
        '2026-07-15T12:00:00.000Z',
        '2026-12-15T12:00:00.000Z',
        '2027-01-15T12:00:00.000Z',
      ]) {
        const { rows } = await pool.query<{ wall: string }>(
          `SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS wall`,
          [at, ZONE],
        );
        assert.equal(
          nodeWall(at, ZONE),
          rows[0]!.wall,
          `Node ${process.version} (zone data ${String(process.versions.tz)}) and PostgreSQL disagree on ${ZONE} at ${at}; run the pinned Node (package.json engines)`,
        );
      }
    });
  },
);
