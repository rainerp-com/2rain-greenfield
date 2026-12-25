import pg from 'pg';

import {
  ZoneDataOutOfDate,
  ZONE_DATA_PROBES,
  nodeZoneDataProblem,
  refuseStaleNodeZoneData,
  zoneDataSentence,
} from '../../runtime/src/zone-data-node.js';

export {
  ZONE_DATA_FLOOR,
  ZONE_DATA_PROBES,
  ZONE_DATA_RELEASE,
  ZoneDataOutOfDate,
  nodeZoneDataProblem,
  refuseStaleNodeZoneData,
  vendoredZoneDataDirectory,
} from '../../runtime/src/zone-data-node.js';

/**
 * TIME-ZONE-DATA-1, the PostgreSQL half of the zone-data guard (the Node half
 * and the probes: packages/runtime/src/zone-data-node.ts). Updating it when a
 * government changes a zone: zone-data/README.md.
 */

export interface ZoneDataQueryable {
  query<Row extends object>(
    text: string,
    values: readonly unknown[],
  ): Promise<{ rows: Row[] }>;
}

const POSTGRES_FIX =
  'Back up the database, then run a new container from the pinned PostgreSQL image on the same data volume, which keeps the data (16.14 to 16.15 is a minor update in place; zone-data/README.md). A PostgreSQL installed on the host (not in a container) is fixed by updating the OS tzdata package and restarting PostgreSQL.';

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
    return zoneDataSentence('PostgreSQL', probe, minutes ?? null, POSTGRES_FIX);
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
