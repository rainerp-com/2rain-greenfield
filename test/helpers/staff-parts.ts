/**
 * BATCH-267: a stock or money part of a ready form, opened or closed as the installer
 * does it: the command, on its own login, with a ruling by name.
 */
import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import type { StaffPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

export const setStaffPart = (
  f: BrowserStaffFixture,
  mode: 'open-kinds' | 'close-kinds',
  part: StaffPart,
) =>
  runStaffKindsCommand(
    mode,
    f.realm,
    ['--ruling', `test ruling: the owner on ${part}`, part],
    () => Promise.resolve(f.review!.databaseUrl('postgres')),
    () => undefined,
  );
