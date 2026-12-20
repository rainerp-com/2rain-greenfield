import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

/**
 * OWNER-JOURNEYS-2. The deployment's staff worker, started as production
 * starts it: `staff services` (apps/api/src/staff-main.ts) with
 * STAFF_SERVICES=worker, a separate process holding only the worker's own
 * database logins (the verifier login and the installer's publishing login;
 * the supervisor withholds every other credential). Each pass applies
 * pending passkey decisions, then prepares storage and makes independently
 * approved designs live. The test sends it no attempt, patch or command; it
 * only waits for what the worker stored.
 */
export function startStaffWorkerProcess(f: BrowserStaffFixture) {
  const { review, realm } = f;
  assert.ok(review);
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'],
    {
      env: {
        ...process.env,
        STAFF_TENANT_ID: realm.tenantId,
        STAFF_ENVIRONMENT_ID: realm.environmentId,
        STAFF_ERP_ORIGIN: realm.erpOrigin,
        STAFF_IDENTITY_ORIGIN: realm.identityOrigin,
        STAFF_RP_ID: realm.rpId,
        STAFF_ACTIVATION_DATABASE_URL: review.databaseUrl(
          'north_star_activation_verifier',
        ),
        STAFF_PUBLISHING_DATABASE_URL: review.databaseUrl('postgres'),
        STAFF_SERVICES: 'worker',
        STAFF_WORKER_INTERVAL_SECONDS: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  // Keep the tail only: a long journey prints one line a second.
  const keep = (chunk: unknown) => {
    output = (output + String(chunk)).slice(-20_000);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const exit = new Promise<number | null>((resolve) =>
    child.once('exit', (code) => resolve(code)),
  );
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    return exit;
  };
  review.onClose(async () => {
    await stop();
  });
  return {
    output: () => output,
    stop,
    /** Wait for a fact the worker stores; fails with its recent output. */
    async until(fact: () => Promise<boolean>, what: string) {
      const deadline = Date.now() + 300_000;
      while (!(await fact())) {
        assert.equal(
          child.exitCode,
          null,
          'the staff worker process ended: ' + output,
        );
        assert.ok(Date.now() < deadline, what + ': ' + output);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    },
  };
}

export type StaffWorkerProcess = ReturnType<typeof startStaffWorkerProcess>;
