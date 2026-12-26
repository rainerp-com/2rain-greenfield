/**
 * SOLE-GIVER-1: the application of time-corrections-fixture.ts with roles that
 * name its rights to correct time: one alone, two together, one beside a read,
 * and one that names no such right. Visits and jobs are a test case only.
 */
import {
  CORRECT_PERMISSION,
  correctionSteps,
} from './time-corrections-fixture.js';
import {
  JOB,
  releaseOf,
  timeBillingAuthored,
  VISIT,
} from './time-billing-fixture.js';

const NS = 'northstar.app';
export const READ = (local: string) => `${NS}:permission.${local}_read`;
/** The published roles by label. */
export const FIXES_VISITS = 'Fixes visit time';
export const FIXES_BOTH = 'Fixes all time';
export const FIXES_AND_READS = 'Fixes and reads';
export const READS = 'Reads visits';
export const roleOf = (label: string, applicationPermissions: string[]) => ({
  kind: 'saveStaffRole' as const,
  role: {
    roleKey: label.toLowerCase().replaceAll(' ', '-'),
    label,
    applicationPermissions,
  },
});
let fixture:
  | {
      authored: Record<string, unknown>;
      compiled: ReturnType<typeof releaseOf>;
    }
  | undefined;
export function soleGiverApplication() {
  if (!fixture) {
    const { authored } = timeBillingAuthored(undefined, [
      ...correctionSteps,
      () => roleOf(FIXES_VISITS, [CORRECT_PERMISSION(VISIT)]),
      () =>
        roleOf(FIXES_BOTH, [
          CORRECT_PERMISSION(JOB),
          CORRECT_PERMISSION(VISIT),
        ]),
      () => roleOf(FIXES_AND_READS, [CORRECT_PERMISSION(VISIT), READ(VISIT)]),
      () => roleOf(READS, [READ(VISIT)]),
    ]);
    fixture = { authored, compiled: releaseOf(authored) };
  }
  return fixture;
}
