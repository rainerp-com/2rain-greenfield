"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEST_RECORD_KIND = exports.dailyAtRecurrence = void 0;
exports.installTestEffects = installTestEffects;
exports.testRecordKind = testRecordKind;
const workflow_schedule_js_1 = require("../../packages/canonical-model/src/workflow-schedule.js");
const DAY_MS = 86_400_000;
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (key) => Date.parse(key + 'T00:00:00Z');
const dailyAtRecurrence = (rule, calendar, after, through, limit) => {
    const r = rule;
    if (!r ||
        typeof r.at !== 'string' ||
        !/^\d\d:\d\d$/u.test(r.at) ||
        typeof r.start !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/u.test(r.start))
        return { refused: 'recurrence.invalid' };
    if (calendar.length === 0)
        return { refused: 'calendar.undeclared' };
    // As SCHED-1's CalendarVersion: an ISO instant or null, never a Date.
    if (calendar.some((v) => v.effectiveFrom !== null &&
        (typeof v.effectiveFrom !== 'string' ||
            !Number.isFinite(Date.parse(v.effectiveFrom)))))
        return { refused: 'calendar.undeclared' };
    const [hours, minutes] = r.at.split(':').map(Number);
    const versionAt = (localMs) => calendar
        .filter((v) => (v.effectiveFrom === null
        ? -Infinity
        : Date.parse(v.effectiveFrom)) <= localMs)
        .at(-1) ?? calendar[0];
    let day = Math.max(after === null ? dayMs(r.start) : dayMs(after) + DAY_MS, dayMs(r.start));
    const occurrences = [];
    for (;;) {
        const localMs = day + (hours * 60 + minutes) * 60_000;
        const version = versionAt(localMs);
        const dueAt = (0, workflow_schedule_js_1.localWallInstant)(localMs, version.timeZone);
        if (dueAt > through || occurrences.length === limit)
            return { occurrences, next: { key: keyOf(day), dueAt } };
        occurrences.push({
            key: keyOf(day),
            dueAt,
            calendarVersion: version.version,
        });
        day += DAY_MS;
    }
};
exports.dailyAtRecurrence = dailyAtRecurrence;
exports.TEST_RECORD_KIND = 'test.record';
/** The effect table the test kind writes; the key is its only uniqueness. */
async function installTestEffects(admin) {
    await admin.query(`CREATE TABLE IF NOT EXISTS public.schedule_test_effects (
    effect_key text PRIMARY KEY, schedule_id uuid NOT NULL, occurrence_key date NOT NULL,
    attempt integer NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
}
function testRecordKind(admin, crashAfterEffect = new Set()) {
    return {
        id: exports.TEST_RECORD_KIND,
        async run(occurrence, context) {
            const inserted = await admin.query(`INSERT INTO public.schedule_test_effects (effect_key, schedule_id, occurrence_key, attempt)
         VALUES ($1, $2, $3::date, $4) ON CONFLICT (effect_key) DO NOTHING`, [
                context.idempotencyKey('create'),
                occurrence.scheduleId,
                occurrence.occurrenceKey,
                occurrence.attempts,
            ]);
            const marker = occurrence.scheduleId + '@' + occurrence.occurrenceKey;
            if (crashAfterEffect.delete(marker))
                throw new Error('test kind crashed after its effect');
            return {
                state: 'done',
                outcome: { created: inserted.rowCount ?? 0 },
            };
        },
    };
}
