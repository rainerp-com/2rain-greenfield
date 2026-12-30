"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const reminder_deadline_js_1 = require("../../packages/domain/src/communication/reminder-deadline.js");
const capture = {
    zone: 'America/Edmonton',
    tzdbVersion: 'capture-test-version',
};
const timed = (instant, civil) => ({
    ...capture,
    kind: 'instant',
    instant,
    civil,
});
const lead = { amount: 1, unit: 'civilDays' };
(0, node_test_1.default)('Edmonton gap and Denver fold: civil subtraction uses the first instant after a gap and the earlier offset in a fold', () => {
    const gap = timed('2026-03-09T08:30:00.000Z', '2026-03-09T02:30:00.000');
    // The fold is in Denver: Alberta has stayed on UTC-6 since 2026 (tzdata
    // 2026c), so Edmonton no longer repeats 01:30 on 2026-11-01; Denver still
    // does (07:30Z at UTC-6, 08:30Z at UTC-7), with the same civil times.
    const fold = {
        ...timed('2026-11-02T08:30:00.000Z', '2026-11-02T01:30:00.000'),
        zone: 'America/Denver',
    };
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(gap, lead).deadline, '2026-03-08T09:00:00.000Z');
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(fold, lead).deadline, '2026-11-01T07:30:00.000Z');
});
(0, node_test_1.default)('24 elapsed hours and one civil date resolve independently from the saved anchor', () => {
    const anchor = timed('2026-03-08T15:00:00.000Z', '2026-03-08T09:00:00.000');
    strict_1.default.deepEqual((0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, lead), {
        anchorInstant: anchor.instant,
        deadline: '2026-03-07T16:00:00.000Z',
        boundaryRule: 'ADR-0083/A1',
        anchorTzdbVersion: capture.tzdbVersion,
        tzdbVersion: process.versions.tz,
        zone: capture.zone,
    });
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, { amount: 24, unit: 'hours' }).deadline, '2026-03-07T15:00:00.000Z');
});
(0, node_test_1.default)('working leads use the entire published horizon including Saturday work and a Monday holiday', () => {
    const calendar = {
        calendarId: 'dispatch',
        revisionId: 'dispatch-9',
        from: '2026-03-03',
        through: '2026-03-10',
        workingDates: new Set(['2026-03-07', '2026-03-10', '2026-03-04']),
    };
    const anchor = {
        ...capture,
        kind: 'date',
        endDate: '2026-03-10',
        zoneSource: {
            kind: 'companyBusinessCalendar',
            dayBoundary: '06:00:00.000',
        },
    };
    const working = { amount: 1, unit: 'workingDays' };
    const result = (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, working, calendar);
    strict_1.default.equal(result.deadline, '2026-03-07T13:00:00.000Z');
    strict_1.default.deepEqual(result.workingCalendar, {
        calendarId: 'dispatch',
        revisionId: 'dispatch-9',
    });
    strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, working), /calendar.*anchor/iu);
    strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, working, {
        ...calendar,
        through: '2026-03-09',
    }), /calendar.*anchor/iu);
    strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, working, {
        ...calendar,
        from: '2026-03-08',
    }), /calendar.*lead/iu);
    strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, working, {
        ...calendar,
        from: '2026-03-11',
    }), /calendar.*anchor/iu);
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, { ...working, amount: 2 }, calendar)
        .deadline, '2026-03-04T13:00:00.000Z');
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)({ ...anchor, zoneSource: { kind: 'perRecordIana' } }, lead).deadline, '2026-03-09T06:00:00.000Z');
});
(0, node_test_1.default)('refuse a missing capture and invalid leads', () => {
    const anchor = timed('2026-03-09T08:30:00.000Z', '2026-03-09T02:30:00.000');
    strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)({ ...anchor, zone: '' }, lead), /captured zone/u);
    const legacyCapture = { ...anchor };
    delete legacyCapture.tzdbVersion;
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(legacyCapture, lead).tzdbVersion, process.versions.tz);
    for (const amount of [0, -1, 1.5, 721, NaN])
        strict_1.default.throws(() => (0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, { ...lead, amount }), /between 1 and 720/u);
});
(0, node_test_1.default)('the earlier London overlap applies to a date-only boundary two civil days ahead', () => {
    const anchor = {
        kind: 'date',
        endDate: '2026-10-27',
        zone: 'Europe/London',
        zoneSource: {
            kind: 'companyBusinessCalendar',
            dayBoundary: '01:30:00.000',
        },
    };
    strict_1.default.equal((0, reminder_deadline_js_1.resolveReminderDeadline)(anchor, { amount: 2, unit: 'civilDays' }).deadline, '2026-10-25T00:30:00.000Z');
});
