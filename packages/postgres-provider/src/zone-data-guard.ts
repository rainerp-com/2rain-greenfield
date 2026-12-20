import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

import { zoneOffsetSeconds } from '@north-star/canonical-model';

/**
 * TIME-ZONE-DATA-1. Node (ICU) turns typed wall times into instants and back;
 * PostgreSQL does the same in `AT TIME ZONE` (reports, business days). Both
 * must carry current IANA data, or a booking typed as 10:00 in a zone whose
 * rule changed is stored an hour off, and Node and PostgreSQL then disagree
 * about it. This guard runs at server start and in readiness: it asks both for
 * the offset of zones that changed recently at fixed instants and compares
 * each answer with what current IANA data gives.
 *
 * Updating it when a government changes a zone: zone-data/README.md.
 */

/** The IANA release vendored in zone-data/icu and carried by the image. */
export const ZONE_DATA_RELEASE = '2026f';
/** The oldest IANA release that gives every probe below its offset. */
export const ZONE_DATA_FLOOR = '2026c';

/**
 * Zones whose rules changed in 2025-2027, at instants where older data gives
 * another offset, plus one zone that still changes its clocks (a control: a
 * fix must not freeze every zone). Offsets in minutes east of UTC.
 */
export const ZONE_DATA_PROBES: readonly {
  readonly zone: string;
  readonly at: string;
  readonly offsetMinutes: number;
  /** What the data before the change gives, when it gives something else. */
  readonly olderOffsetMinutes?: number;
}[] = Object.freeze([
  // 2026c: Alberta stays on UTC-6 from 2026-11-01 (2025c says UTC-7).
  {
    zone: 'America/Edmonton',
    at: '2026-12-15T12:00:00.000Z',
    offsetMinutes: -360,
    olderOffsetMinutes: -420,
  },
  {
    zone: 'America/Edmonton',
    at: '2027-01-15T12:00:00.000Z',
    offsetMinutes: -360,
    olderOffsetMinutes: -420,
  },
  {
    zone: 'America/Edmonton',
    at: '2027-07-15T12:00:00.000Z',
    offsetMinutes: -360,
  },
  // 2026b: British Columbia stays on UTC-7 from 2026-11-01 (2025c says UTC-8).
  {
    zone: 'America/Vancouver',
    at: '2026-12-15T12:00:00.000Z',
    offsetMinutes: -420,
    olderOffsetMinutes: -480,
  },
  {
    zone: 'America/Vancouver',
    at: '2027-01-15T12:00:00.000Z',
    offsetMinutes: -420,
    olderOffsetMinutes: -480,
  },
  // 2025a: Paraguay on UTC-3 all year.
  {
    zone: 'America/Asuncion',
    at: '2025-07-15T12:00:00.000Z',
    offsetMinutes: -180,
    olderOffsetMinutes: -240,
  },
  // Control: Ontario still changes its clocks.
  {
    zone: 'America/Toronto',
    at: '2027-01-15T12:00:00.000Z',
    offsetMinutes: -300,
  },
  {
    zone: 'America/Toronto',
    at: '2027-07-15T12:00:00.000Z',
    offsetMinutes: -240,
  },
]);

export class ZoneDataOutOfDate extends Error {
  override readonly name = 'ZoneDataOutOfDate';
}

export interface ZoneDataQueryable {
  query<Row extends object>(
    text: string,
    values: readonly unknown[],
  ): Promise<{ rows: Row[] }>;
}

/**
 * The vendored ICU directory, found from this file (sources and the `dist/`
 * build both sit below the repository root), so the sentence can name it.
 */
export function vendoredZoneDataDirectory(
  from: string = dirname(fileURLToPath(import.meta.url)),
): string {
  for (let at = from; ; at = dirname(at)) {
    const candidate = join(at, 'zone-data', 'icu');
    if (existsSync(join(candidate, 'SHA256SUMS'))) return candidate;
    if (dirname(at) === at) return 'zone-data/icu';
  }
}

function nodeFix(variable: string | undefined) {
  const directory = vendoredZoneDataDirectory();
  return variable === undefined || variable === ''
    ? `ICU_TIMEZONE_FILES_DIR is not set: start through the package scripts (they set it) or set it to ${directory} (zone-data/README.md).`
    : `ICU_TIMEZONE_FILES_DIR is ${variable}: set it to ${directory} (zone-data/README.md).`;
}

const POSTGRES_FIX =
  'Back up the database, then run a new container from the pinned PostgreSQL image on the same data volume, which keeps the data (16.14 to 16.15 is a minor update in place; zone-data/README.md).';

const DIFFER_FIX =
  'Follow "When a government changes a zone" in zone-data/README.md before starting.';

function utcOffset(minutes: number) {
  const sign = minutes < 0 ? '-' : '+';
  const m = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * One plain sentence. An answer that matches what the data before the change
 * gives is out of date; any other answer (a newer rule, or a broken install)
 * is reported as a difference from the recorded rules, never as out of date.
 */
function wrong(
  source: string,
  probe: (typeof ZONE_DATA_PROBES)[number],
  minutes: number | null,
  fix: string,
) {
  const gives = minutes === null ? 'no offset' : utcOffset(minutes);
  if (minutes !== null && minutes === probe.olderOffsetMinutes)
    return `Time-zone data is out of date: ${source} gives ${probe.zone} ${gives} at ${probe.at} where IANA ${ZONE_DATA_FLOOR} and later give ${utcOffset(probe.offsetMinutes)}, so times typed there would be stored an hour off. ${fix}`;
  return `Time-zone rules differ: ${source} gives ${probe.zone} ${gives} at ${probe.at} where the rules this version records (IANA ${ZONE_DATA_RELEASE}) give ${utcOffset(probe.offsetMinutes)}, so the server and the recorded rules would store different times. ${DIFFER_FIX}`;
}

/** The plain operator sentence when this Node's zone data is too old, else null. */
export function nodeZoneDataProblem(
  version: string | undefined = process.versions.tz,
  offsetSecondsAt: (
    zone: string,
    instantMs: number,
  ) => number = zoneOffsetSeconds,
  variable: string | undefined = process.env.ICU_TIMEZONE_FILES_DIR,
): string | null {
  const source = `Node ${process.version} (zone data ${version ?? 'unknown'})`;
  const fix = nodeFix(variable);
  for (const probe of ZONE_DATA_PROBES) {
    let minutes: number | null;
    try {
      const seconds = offsetSecondsAt(probe.zone, Date.parse(probe.at));
      if (seconds === probe.offsetMinutes * 60) continue;
      minutes = seconds / 60;
    } catch {
      minutes = null;
    }
    return wrong(source, probe, minutes, fix);
  }
  if (!version || version < ZONE_DATA_FLOOR)
    return `Time-zone data is out of date: ${source} is older than IANA ${ZONE_DATA_FLOOR}. ${fix}`;
  return null;
}

/** The plain operator sentence when PostgreSQL's zone data is too old, else null. */
export async function postgresZoneDataProblem(
  db: ZoneDataQueryable,
): Promise<string | null> {
  let rows: { offset_minutes: number | null }[];
  try {
    ({ rows } = await db.query<{ offset_minutes: number | null }>(
      `SELECT (extract(epoch FROM (p.at AT TIME ZONE p.zone) - (p.at AT TIME ZONE 'UTC')) / 60)::int AS offset_minutes
         FROM unnest($1::text[], $2::timestamptz[]) WITH ORDINALITY AS p(zone, at, n)
        ORDER BY p.n`,
      [ZONE_DATA_PROBES.map((p) => p.zone), ZONE_DATA_PROBES.map((p) => p.at)],
    ));
  } catch (error) {
    if (error instanceof Error && /time zone/iu.test(error.message))
      return `Time-zone data is out of date: PostgreSQL does not know a zone the probes name (${error.message}). ${POSTGRES_FIX}`;
    throw error;
  }
  for (const [index, probe] of ZONE_DATA_PROBES.entries()) {
    const minutes = rows[index]?.offset_minutes;
    if (minutes === probe.offsetMinutes) continue;
    return wrong('PostgreSQL', probe, minutes ?? null, POSTGRES_FIX);
  }
  return null;
}

/** What a passing check measured; readiness reports it as it is. */
export interface ZoneDataMeasurement {
  /** `process.versions.tz` of the process that ran the check. */
  readonly node: string;
  /** Probes on which Node and PostgreSQL each gave the recorded offset. */
  readonly probesAgreed: number;
}

/**
 * Refuses, with one plain sentence, when Node's or PostgreSQL's zone data
 * differs from the recorded rules. When both pass they agree on every probe,
 * and the answer says what was measured.
 */
export async function assertZoneDataCurrent(
  db: ZoneDataQueryable,
): Promise<ZoneDataMeasurement> {
  const problem = nodeZoneDataProblem() ?? (await postgresZoneDataProblem(db));
  if (problem) throw new ZoneDataOutOfDate(problem);
  return Object.freeze({
    node: process.versions.tz ?? 'unknown',
    probesAgreed: ZONE_DATA_PROBES.length,
  });
}

/** Server start: the same check over one short-lived connection. */
export async function assertZoneDataCurrentAt(
  connectionString: string,
): Promise<ZoneDataMeasurement> {
  const problem = nodeZoneDataProblem();
  if (problem) throw new ZoneDataOutOfDate(problem);
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await assertZoneDataCurrent(client);
  } finally {
    await client.end();
  }
}

/**
 * R1: the first statement of every product entry file (the list is pinned by
 * test/unit/zone-data-guard.test.ts). The pinned Node reads ICU_TIMEZONE_FILES_DIR
 * only when it starts (setting it later is ignored), so a process on older
 * data writes the one plain sentence and exits 1 before it serves or writes
 * anything.
 */
export function refuseStaleNodeZoneData(): void {
  const problem = nodeZoneDataProblem();
  if (problem === null) return;
  process.stderr.write(`${problem}\n`);
  process.exit(1);
}

/**
 * R1, for a command-line entry that opens the product database: the Node
 * check, then the database's, once; a refusal is the one plain sentence and
 * exit 1. Other failures (no database) keep their own path.
 */
export async function refuseStaleZoneDataAt(
  connectionString: string,
): Promise<void> {
  refuseStaleNodeZoneData();
  try {
    await assertZoneDataCurrentAt(connectionString);
  } catch (error) {
    if (!(error instanceof ZoneDataOutOfDate)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
