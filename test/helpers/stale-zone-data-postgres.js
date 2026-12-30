"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STALE_ZONE_DATA_ROWS = void 0;
exports.staleZoneDataPostgres = staleZoneDataPostgres;
/**
 * TIME-ZONE-DATA-1 (R1/R2). `staleZoneDataPostgres()` makes every pg client
 * answer the zone-data probe as a database still on the 2026b Edmonton rule
 * (UTC-7 in December 2026 and January 2027) and refuse every other
 * statement; no database is opened. A process that skips its start check
 * reaches another statement and fails with another message. Run as a
 * preload (`--import` this file, `STALE_ZONE_DATA_POSTGRES=1`), it patches a
 * child process.
 */
const node_module_1 = require("node:module");
const node_path_1 = require("node:path");
const zone_data_guard_js_1 = require("../../packages/postgres-provider/src/zone-data-guard.js");
// The pg instance the guard and the product load (one pnpm store entry).
const pg = (0, node_module_1.createRequire)((0, node_path_1.join)(__dirname, '../../packages/postgres-provider/package.json'))('pg');
exports.STALE_ZONE_DATA_ROWS = zone_data_guard_js_1.ZONE_DATA_PROBES.map((probe) => ({
    offset_minutes: probe.zone === 'America/Edmonton' && probe.olderOffsetMinutes !== undefined
        ? probe.olderOffsetMinutes
        : probe.offsetMinutes,
}));
function staleQuery(text) {
    const sql = typeof text === 'string' ? text : String(text.text);
    if (sql.includes('AT TIME ZONE p.zone'))
        return Promise.resolve({ rows: exports.STALE_ZONE_DATA_ROWS });
    return Promise.reject(new Error('no database in this test'));
}
/** Patches pg.Client; the answer puts the original methods back. */
function staleZoneDataPostgres() {
    const prototype = pg.Client.prototype;
    const saved = {
        connect: prototype.connect,
        end: prototype.end,
        query: prototype.query,
    };
    // The guard awaits `connect()`; a pool passes a callback, and gets the
    // refusal at once (a skipped check fails fast with another message).
    prototype.connect = (callback) => {
        if (!callback)
            return Promise.resolve();
        callback(new Error('no database in this test'));
        return undefined;
    };
    prototype.end = () => Promise.resolve();
    prototype.query = staleQuery;
    return () => Object.assign(prototype, saved);
}
if (process.env.STALE_ZONE_DATA_POSTGRES === '1')
    staleZoneDataPostgres();
