/**
 * TIME-ZONE-DATA-1 (R1/R2). `staleZoneDataPostgres()` makes every pg client
 * answer the zone-data probe as a database still on the 2026b Edmonton rule
 * (UTC-7 in December 2026 and January 2027) and refuse every other
 * statement; no database is opened. A process that skips its start check
 * reaches another statement and fails with another message. Run as a
 * preload (`--import` this file, `STALE_ZONE_DATA_POSTGRES=1`), it patches a
 * child process.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';

import type pgModule from 'pg';

import { ZONE_DATA_PROBES } from '../../packages/postgres-provider/src/zone-data-guard.js';

// The pg instance the guard and the product load (one pnpm store entry).
const pg = createRequire(
  join(__dirname, '../../packages/postgres-provider/package.json'),
)('pg') as typeof pgModule;

export const STALE_ZONE_DATA_ROWS = ZONE_DATA_PROBES.map((probe) => ({
  offset_minutes:
    probe.zone === 'America/Edmonton' && probe.olderOffsetMinutes !== undefined
      ? probe.olderOffsetMinutes
      : probe.offsetMinutes,
}));

function staleQuery(text: unknown) {
  const sql =
    typeof text === 'string' ? text : String((text as { text?: unknown }).text);
  if (sql.includes('AT TIME ZONE p.zone'))
    return Promise.resolve({ rows: STALE_ZONE_DATA_ROWS });
  return Promise.reject(new Error('no database in this test'));
}

/** Patches pg.Client; the answer puts the original methods back. */
export function staleZoneDataPostgres(): () => void {
  const prototype = pg.Client.prototype as unknown as Record<string, unknown>;
  const saved = {
    connect: prototype.connect,
    end: prototype.end,
    query: prototype.query,
  };
  // The guard awaits `connect()`; a pool passes a callback, and gets the
  // refusal at once (a skipped check fails fast with another message).
  prototype.connect = (callback?: (error: Error) => void) => {
    if (!callback) return Promise.resolve();
    callback(new Error('no database in this test'));
    return undefined;
  };
  prototype.end = () => Promise.resolve();
  prototype.query = staleQuery;
  return () => Object.assign(prototype, saved);
}

if (process.env.STALE_ZONE_DATA_POSTGRES === '1') staleZoneDataPostgres();
