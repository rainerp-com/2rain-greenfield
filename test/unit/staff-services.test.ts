import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVICE_DATABASE_SETTINGS,
  SHARED_ACCOUNT_ACCEPTANCE,
  assertSeparateWorkerAccount,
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

test('the deployed composition starts identity and ERP by default, never the worker', () => {
  assert.deepEqual(staffServices(undefined), ['identity', 'erp']);
  assert.deepEqual(staffServices(' worker '), ['worker']);
  assert.throws(() => staffServices('worker,worker'));
  assert.throws(() => staffServices('installer'));
});

// HARDEN-1 (M1): the environment filter is not isolation, so the supervisor
// refuses to put the worker's schema-owner login within reach of an
// internet-facing process on one account, unless the one named setting says so.
test('staff services refuses the worker beside an internet-facing service unless explicitly accepted', () => {
  const refused =
    /will not start .* under one operating-system account|while its environment holds the worker's/u;
  for (const listed of [
    'identity,erp,worker',
    'worker,erp',
    'identity,worker',
    'contact,worker',
  ])
    assert.throws(
      () => assertSeparateWorkerAccount(staffServices(listed), {}),
      refused,
      listed + ' started the worker beside an internet-facing service',
    );
  // The worker's logins in the supervisor's own environment are just as
  // readable by its children as the worker's.
  assert.throws(
    () =>
      assertSeparateWorkerAccount(staffServices(undefined), {
        STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
      }),
    /holds the worker's STAFF_PUBLISHING_DATABASE_URL/u,
  );
  // Any other value accepts nothing, and says so.
  assert.throws(
    () =>
      assertSeparateWorkerAccount(staffServices('identity,erp,worker'), {
        STAFF_SERVICES_SHARED_ACCOUNT: 'yes',
      }),
    /set to another value and accepts nothing/u,
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('identity,erp,worker'), {
      STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE,
    }),
  );
  // The recommended shape: the worker alone on its account, and the
  // internet-facing services without the worker's logins on theirs.
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('worker'), {
      STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
      STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
    }),
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices(undefined), {
      STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
      STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime@db/postgres',
    }),
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('scanner,worker'), {}),
  );
});

test('the supervisor refuses the unsafe combination before it starts any process', async () => {
  const { superviseStaffServices } =
    await import('../../apps/api/src/staff-services.js');
  await assert.rejects(
    superviseStaffServices({ STAFF_SERVICES: 'identity,erp,worker' }),
    /will not start the worker beside identity, erp/u,
  );
});
