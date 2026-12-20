import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVICE_DATABASE_SETTINGS,
  serviceEnvironment,
  staffServices,
} from '../../apps/api/src/staff-services.js';

// OWNER-ACTIVATION-2: each process `staff services` starts receives only its
// own database credentials; the signed-in hosts never see the worker's.
test('each staff service process receives only its own database credentials', () => {
  const all: NodeJS.ProcessEnv = {
    STAFF_TENANT_ID: 'tenant',
    STAFF_INSTALLER_DATABASE_URL: 'postgresql://installer@db/postgres',
    PGPASSWORD: 'secret',
    OTHER_DATABASE_URL: 'postgresql://other@db/postgres',
  };
  for (const keys of Object.values(SERVICE_DATABASE_SETTINGS))
    for (const key of keys) all[key] = 'postgresql://' + key + '@db/postgres';
  for (const [service, own] of Object.entries(SERVICE_DATABASE_SETTINGS)) {
    const child = serviceEnvironment(
      service as keyof typeof SERVICE_DATABASE_SETTINGS,
      all,
    );
    assert.deepEqual(
      Object.keys(child)
        .filter((key) => /DATABASE_URL$|^PG/u.test(key))
        .sort(),
      [...own].sort(),
      service + ' received another service database credential',
    );
    assert.equal(child.STAFF_TENANT_ID, 'tenant');
  }
  const erp = serviceEnvironment('erp', all);
  assert.equal(erp.STAFF_PUBLISHING_DATABASE_URL, undefined);
  assert.equal(erp.STAFF_ACTIVATION_DATABASE_URL, undefined);
});

test('the deployed composition starts identity, ERP and the worker by default', () => {
  assert.deepEqual(staffServices(undefined), ['identity', 'erp', 'worker']);
  assert.deepEqual(staffServices(' worker '), ['worker']);
  assert.throws(() => staffServices('worker,worker'));
  assert.throws(() => staffServices('installer'));
});
