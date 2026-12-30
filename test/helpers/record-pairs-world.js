"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.told = void 0;
exports.jobsOf = jobsOf;
/** RECORD-FOLLOWS-2: the jobs that stand in one list, as they are stored. */
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
/** Every job (or trip) that names this record, by day. */
async function jobsOf(w, recordId, type = 'job') {
    const { rows } = await w.admin.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
      WHERE f.archived_at IS NULL AND EXISTS
        (SELECT FROM jsonb_each_text(to_jsonb(f)) c WHERE c.value = $1 AND c.key <> 'record_id')`, [recordId]);
    return rows
        .map(({ row }) => {
        const cells = Object.values(row).map(String);
        const after = (part) => cells
            .find((v) => v.startsWith((0, record_follows_fixture_js_1.id)(part, `${type}_`)))
            ?.split('_')
            .slice(2)
            .join('_');
        return {
            recordId: String(row.record_id),
            direction: after('option')?.replace('direction_', ''),
            stage: after('state'),
            // The wall time has no zone behind it; an instant does.
            day: cells
                .find((v) => /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d)?$/u.test(v))
                ?.slice(0, 16) ?? null,
        };
    })
        .sort((a, b) => ((a.day ?? '') < (b.day ?? '') ? -1 : 1));
}
const told = (jobs) => jobs.map(({ direction, stage, day }) => `${String(direction)} ${String(stage)} ${String(day)}`);
exports.told = told;
