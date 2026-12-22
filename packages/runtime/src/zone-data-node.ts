import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { zoneOffsetSeconds } from '@north-star/canonical-model';

/**
 * TIME-ZONE-DATA-1. Node (ICU) turns typed wall times into instants and back;
 * PostgreSQL does the same in `AT TIME ZONE` (reports, business days). Both
 * must carry current IANA data, or a booking typed as 10:00 in a zone whose
 * rule changed is stored an hour off, and Node and PostgreSQL then disagree
 * about it. The guard asks both for the offset of zones that changed recently
 * at fixed instants and compares each answer with what current IANA data
 * gives, at every product process's start and in readiness.
 *
 * This file is the Node half (no database), so any entry, the web package's
 * included, checks its own data first. The PostgreSQL half (and re-exports of
 * this file) is packages/postgres-provider/src/zone-data-guard.ts. Updating
 * both when a government changes a zone: zone-data/README.md.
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
export function zoneDataSentence(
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
    return zoneDataSentence(source, probe, minutes, fix);
  }
  if (!version || version < ZONE_DATA_FLOOR)
    return `Time-zone data is out of date: ${source} is older than IANA ${ZONE_DATA_FLOOR}. ${fix}`;
  return null;
}

/**
 * R1: the first statement of every product entry file (the list is pinned by
 * test/unit/zone-data-entries.test.ts). The pinned Node reads ICU_TIMEZONE_FILES_DIR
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
