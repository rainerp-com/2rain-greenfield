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
}[] = Object.freeze([
  // 2026c: Alberta stays on UTC-6 from 2026-11-01 (2025c says UTC-7).
  {
    zone: 'America/Edmonton',
    at: '2026-12-15T12:00:00.000Z',
    offsetMinutes: -360,
  },
  {
    zone: 'America/Edmonton',
    at: '2027-01-15T12:00:00.000Z',
    offsetMinutes: -360,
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
  },
  {
    zone: 'America/Vancouver',
    at: '2027-01-15T12:00:00.000Z',
    offsetMinutes: -420,
  },
  // 2025a: Paraguay on UTC-3 all year.
  {
    zone: 'America/Asuncion',
    at: '2025-07-15T12:00:00.000Z',
    offsetMinutes: -180,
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

const FIX =
  'Start Node with ICU_TIMEZONE_FILES_DIR set to the repository directory zone-data/icu and run the pinned PostgreSQL image (zone-data/README.md).';

function utcOffset(minutes: number) {
  const sign = minutes < 0 ? '-' : '+';
  const m = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function wrong(
  source: string,
  probe: (typeof ZONE_DATA_PROBES)[number],
  gives: string,
) {
  return `Time-zone data is out of date: ${source} gives ${probe.zone} ${gives} at ${probe.at} where IANA ${ZONE_DATA_FLOOR} and later give ${utcOffset(probe.offsetMinutes)}, so times typed there would be stored an hour off. ${FIX}`;
}

/** The plain operator sentence when this Node's zone data is too old, else null. */
export function nodeZoneDataProblem(
  version: string | undefined = process.versions.tz,
  offsetSecondsAt: (
    zone: string,
    instantMs: number,
  ) => number = zoneOffsetSeconds,
): string | null {
  const source = `Node ${process.version} (zone data ${version ?? 'unknown'})`;
  for (const probe of ZONE_DATA_PROBES) {
    let gives: string;
    try {
      const seconds = offsetSecondsAt(probe.zone, Date.parse(probe.at));
      if (seconds === probe.offsetMinutes * 60) continue;
      gives = utcOffset(seconds / 60);
    } catch {
      gives = 'no offset';
    }
    return wrong(source, probe, gives);
  }
  if (!version || version < ZONE_DATA_FLOOR)
    return `Time-zone data is out of date: ${source} is older than IANA ${ZONE_DATA_FLOOR}. ${FIX}`;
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
      return `Time-zone data is out of date: PostgreSQL does not know a zone the probes name (${error.message}). ${FIX}`;
    throw error;
  }
  for (const [index, probe] of ZONE_DATA_PROBES.entries()) {
    const minutes = rows[index]?.offset_minutes;
    if (minutes === probe.offsetMinutes) continue;
    return wrong(
      'PostgreSQL',
      probe,
      minutes === null || minutes === undefined
        ? 'no offset'
        : utcOffset(minutes),
    );
  }
  return null;
}

/**
 * Refuses, with one plain sentence, when Node's or PostgreSQL's zone data is
 * older than current IANA data. When both pass they agree on every probe.
 */
export async function assertZoneDataCurrent(db: ZoneDataQueryable) {
  const problem = nodeZoneDataProblem() ?? (await postgresZoneDataProblem(db));
  if (problem) throw new ZoneDataOutOfDate(problem);
}

/** Server start: the same check over one short-lived connection. */
export async function assertZoneDataCurrentAt(connectionString: string) {
  const problem = nodeZoneDataProblem();
  if (problem) throw new ZoneDataOutOfDate(problem);
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await assertZoneDataCurrent(client);
  } finally {
    await client.end();
  }
}
