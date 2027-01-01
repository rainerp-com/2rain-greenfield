/** PROGRAMS-SIGNED-1: the process that runs a company's workflows beside two logins
 * starts with a room to run them in, or not at all. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openStaffPrograms,
  StaffProgramsRefusal,
} from '../../apps/api/src/staff-programs.js';
import { SERVICE_DATABASE_SETTINGS } from '../../apps/api/src/staff-services.js';
import {
  companyCodeRunsHere,
  companyCodeRunsIn,
} from '../../packages/postgres-provider/src/company-code-place.js';

test('without a room it does not start, and opens no connection: not here, and not nowhere', async () => {
  const start = () =>
    openStaffPrograms({
      realm: {} as never,
      // Nothing listens there: a connection would say so in other words.
      workerDatabaseUrl:
        'postgresql://north_star_workflow_worker@127.0.0.1:1/x',
      runtimeDatabaseUrl: 'postgresql://north_star_runtime@127.0.0.1:1/x',
      report: () => undefined,
    });
  const refused = (error: unknown) =>
    error instanceof StaffProgramsRefusal &&
    /^STAFF_PROGRAMS_NO_ROOM /u.test(error.message);
  companyCodeRunsHere();
  await assert.rejects(start(), refused);
  companyCodeRunsIn('nowhere');
  await assert.rejects(start(), refused);
});

test('its two logins belong to no other service', () => {
  const { programs, ...others } = SERVICE_DATABASE_SETTINGS;
  const elsewhere = new Set<string>(Object.values(others).flat());
  assert.deepEqual(
    programs.filter((name) => elsewhere.has(name)),
    [],
  );
});
