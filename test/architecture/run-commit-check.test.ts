/**
 * DAILY-STEP: work with nobody present commits no write without the audit row of an
 * accepted write. That is asked at the COMMIT, so it holds only where a COMMIT asks it.
 * This census fails closed: every source file that ends a transaction, or sends one
 * statement to a pool on its own, is listed with its count and with either the check or
 * the reason a run's request never gets there. A new one reds here until it is classified.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const PROVIDER = 'packages/postgres-provider/src';
/** Source without comments. */
const code = (file: string) =>
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '');
const SOURCES = globSync([
  'apps/*/src/**/*.{ts,tsx,mts,mjs}',
  'packages/*/src/**/*.{ts,tsx,mts,mjs}',
]).sort();
const census = (pattern: RegExp) =>
  Object.fromEntries(
    SOURCES.map(
      (file) => [file, [...code(file).matchAll(pattern)].length] as const,
    ).filter(([, count]) => count > 0),
  );
type Listed = Readonly<Record<string, readonly [count: number, why: string]>>;
const counts = (listed: Listed) =>
  Object.fromEntries(
    Object.entries(listed).map(([file, [count]]) => [file, count]),
  );

const COMMITS: Listed = {
  [`${PROVIDER}/request-context.ts`]: [
    4,
    'One asks the check (below). Three end a read snapshot, which is READ ONLY for work with nobody present.',
  ],
  [`${PROVIDER}/inventory-posting-service.ts`]: [
    2,
    'One asks the check (below). The other ends the exchange of a booked unit: both halves asked it at their end, and nothing is written after them.',
  ],
  [`${PROVIDER}/workflow-consumer.ts`]: [
    1,
    'The worker login’s own transactions. They set no person, robot or authority; its functions decide.',
  ],
  [`${PROVIDER}/mail-outbox-work.ts`]: [
    1,
    'The mail worker’s own login. It sets no person, robot or authority; its functions decide.',
  ],
  [`${PROVIDER}/outside-rows-work.ts`]: [
    1,
    'The rows worker’s own login. It sets no person, robot or authority; its functions decide.',
  ],
  [`${PROVIDER}/workflow-admission.ts`]: [
    1,
    'The verifier login, when a release is published.',
  ],
  [`${PROVIDER}/erasing-copy.ts`]: [
    1,
    'The clean-up login, which carries the lines of holds and rules to the copy outside. No request, no person.',
  ],
  [`${PROVIDER}/payment-worker.ts`]: [
    1,
    'The connection worker’s login: it asks a payment service and writes what it said, no request.',
  ],
  [`${PROVIDER}/document-scan-stage.ts`]: [
    1,
    'The scanner login, for a file a person uploads over HTTP.',
  ],
  [`${PROVIDER}/release-verification-service.ts`]: [
    1,
    'The administrative login, when a release is verified.',
  ],
  [`${PROVIDER}/module-storage-materializer.ts`]: [
    14,
    'The materializer’s logins, when a release is prepared or goes live.',
  ],
  [`${PROVIDER}/composed-application-runtime.ts`]: [
    1,
    'The administrative login, when an application is installed.',
  ],
  [`${PROVIDER}/customization-service.ts`]: [
    1,
    'The administrative login of the worker, when a prepared upgrade steps aside for a company’s own change.',
  ],
  [`${PROVIDER}/migrations.ts`]: [1, 'Migrations.'],
  'apps/api/src/staff-identity.ts': [
    1,
    'The identity login: a person signs in or decides.',
  ],
  'apps/api/src/staff-open-kinds.ts': [
    1,
    'The installer’s own login: it opens or closes a kind of change.',
  ],
  'apps/api/src/staff-file-room.ts': [
    1,
    'The installer’s own login: how much a company, or the server, may keep in files.',
  ],
  'apps/api/src/staged-scanner-worker.ts': [2, 'The scanner login.'],
};

const NEEDS_A_PERSON =
  'The approval login, after the code has refused a request without a confirmation and a person. A run has neither.';
/** One statement sent to a pool is a transaction of its own. */
const ALONE: Listed = {
  [`${PROVIDER}/request-context.ts`]: [
    1,
    '`callTrustedDefiner` refuses a run by name.',
  ],
  [`${PROVIDER}/booking-capability-executor.ts`]: [
    3,
    `${NEEDS_A_PERSON} The second is the sweeper’s own; the third, a loss (LOST-UNIT-1B), is a step of a list that a person confirmed.`,
  ],
  // DELIVER-UNIT-1: the stock approval of a booked unit, of its own button and
  // of a linked step.
  [`${PROVIDER}/unit-stock-transfer.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/linked-step-runner.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/record-merge.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/open-item-capability-executor.ts`]: [2, NEEDS_A_PERSON],
  [`${PROVIDER}/custody-capability-executor.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/document-stock-executor.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/ledger-capability-executor.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/document-send.ts`]: [1, NEEDS_A_PERSON],
  [`${PROVIDER}/file-text-work.ts`]: [
    3,
    'The file reader’s own login. It sets no person, robot or authority; its functions decide.',
  ],
  [`${PROVIDER}/file-picture-work.ts`]: [
    5,
    'The same login of the file reader, for the pages that gave no words.',
  ],
  [`${PROVIDER}/payment-listener.ts`]: [
    3,
    'The listener’s own login: a message from outside, no request and no person.',
  ],
  [`${PROVIDER}/record-import-jobs.ts`]: [
    1,
    'The scanner login, for a file a person uploads.',
  ],
  [`${PROVIDER}/confirmation-grant-store.ts`]: [1, 'The sweeper’s own.'],
  [`${PROVIDER}/task-journal.ts`]: [1, 'The sweeper’s own.'],
  [`${PROVIDER}/daily-items.ts`]: [1, 'A question when the host starts.'],
  [`${PROVIDER}/customization-service.ts`]: [
    4,
    'The materializer’s login, when a change is withdrawn; and three reads for Customize: what is under way, whether the company has staff accounts, and which answers to a new version somebody stands to.',
  ],
  [`${PROVIDER}/label-key-choice.ts`]: [1, 'A read of the catalogue.'],
  [`${PROVIDER}/active-release-root.ts`]: [2, 'Reads, when a host starts.'],
  [`${PROVIDER}/composed-application-runtime.ts`]: [
    10,
    'The administrative login, when an application is installed.',
  ],
  // DOOR-1: neither carries the identity of a request; a program's own
  // transactions ask the check above.
  'apps/api/src/program-door.ts': [
    2,
    'The front’s login: a pass or a count, no run.',
  ],
  'apps/api/src/program-answer.ts': [
    2,
    'Takes and closes the call of a program. The database asks whose it is; no run gets here.',
  ],
  'apps/api/src/program-process.ts': [
    2,
    'Before a process for apps listens: who its login is, and whether programs are open.',
  ],
  'apps/api/src/staff-main.ts': [3, 'When the host starts.'],
  'apps/api/src/site-host.ts': [2, 'The installer’s command.'],
  'apps/api/src/site-main.ts': [
    2,
    'The visitor’s login when the site starts. It reads by its own functions and writes nothing; so do its questions for an answer, which stand on a connection after the time that they have.',
  ],
  'apps/api/src/staff-publisher.ts': [3, 'The publisher’s own login.'],
  'apps/api/src/staged-scanner-worker.ts': [1, 'The scanner login.'],
  'apps/api/src/receipt-sealer.ts': [6, 'The sealer’s own login.'],
  'apps/api/src/staff-erasing.ts': [4, 'The installer’s own login.'],
  'apps/api/src/staff-protocol.ts': [2, 'A person signs in.'],
  'apps/api/src/staff-erp-transport.ts': [1, 'A person signs in.'],
  'apps/api/src/staff-identity.ts': [2, 'A person signs in.'],
};

test('every transaction that ends itself is listed, with the check or the reason no run gets there', () => {
  assert.deepEqual(census(/['"`]COMMIT(?: PREPARED)?['"`]/gu), counts(COMMITS));
  assert.deepEqual(census(/\b\w*[pP]ool\)?\s*\.query\b/gu), counts(ALONE));
});

test('whoever sets the trusted identity of a request asks the check before COMMIT', () => {
  assert.deepEqual(census(/\bsetTrustedIdentity\(/gu), {
    // Its declaration, the request transaction, two in the read snapshot, one that
    // only verifies a held session.
    [`${PROVIDER}/request-context.ts`]: 5,
    [`${PROVIDER}/inventory-posting-service.ts`]: 1,
    // On the parent's own transaction, whose COMMIT asks.
    [`${PROVIDER}/record-writer-transaction.ts`]: 1,
  });
  const request = code(`${PROVIDER}/request-context.ts`);
  const posting = code(`${PROVIDER}/inventory-posting-service.ts`);
  for (const [name, source] of [
    ['the request transaction', request],
    ['the stock posting', posting],
  ] as const) {
    assert.match(
      source,
      /await setTrustedIdentity\(client, context(?:, mode)?\);\s+(?:const )?settleRun = await runWriteCheck\(client, context\);/u,
      `${name} asks as soon as the identity is set`,
    );
    assert.match(
      source,
      /if \(settleRun\) await settleRun\(\);(?:(?!await)[\s\S])*committing = true;\s+await client\.query\([^;]*'COMMIT'\);/u,
      `${name} asks right before COMMIT`,
    );
  }
  assert.match(
    request,
    /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/u,
    'the snapshot of anybody without a staff session writes nothing',
  );
});
