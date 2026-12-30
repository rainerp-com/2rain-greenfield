"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.roleOf = exports.READS = exports.FIXES_AND_READS = exports.FIXES_BOTH = exports.FIXES_VISITS = exports.READ = void 0;
exports.soleGiverApplication = soleGiverApplication;
/**
 * SOLE-GIVER-1: the application of time-corrections-fixture.ts with roles that
 * name its rights to correct time: one alone, two together, one beside a read,
 * and one that names no such right. Visits and jobs are a test case only.
 */
const time_corrections_fixture_js_1 = require("./time-corrections-fixture.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const NS = 'northstar.app';
const READ = (local) => `${NS}:permission.${local}_read`;
exports.READ = READ;
/** The published roles by label. */
exports.FIXES_VISITS = 'Fixes visit time';
exports.FIXES_BOTH = 'Fixes all time';
exports.FIXES_AND_READS = 'Fixes and reads';
exports.READS = 'Reads visits';
const roleOf = (label, applicationPermissions) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: label.toLowerCase().replaceAll(' ', '-'),
        label,
        applicationPermissions,
    },
});
exports.roleOf = roleOf;
let fixture;
function soleGiverApplication() {
    if (!fixture) {
        const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, [
            ...time_corrections_fixture_js_1.correctionSteps,
            () => (0, exports.roleOf)(exports.FIXES_VISITS, [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT)]),
            () => (0, exports.roleOf)(exports.FIXES_BOTH, [
                (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.JOB),
                (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT),
            ]),
            () => (0, exports.roleOf)(exports.FIXES_AND_READS, [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT), (0, exports.READ)(time_billing_fixture_js_1.VISIT)]),
            () => (0, exports.roleOf)(exports.READS, [(0, exports.READ)(time_billing_fixture_js_1.VISIT)]),
        ]);
        fixture = { authored, compiled: (0, time_billing_fixture_js_1.releaseOf)(authored) };
    }
    return fixture;
}
