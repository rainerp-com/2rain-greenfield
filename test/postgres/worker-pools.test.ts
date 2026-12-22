// postgres-suite: postgres-189 (estimate 90 s)
// WORKER-POOLS-1: the document scanner, run as the deployed process, survives a
// database connection that ends and never answers "clean" for a scan it did not
// finish. The receipt sealer's half is in contract-signatures.test.ts, which has
// signed outcomes to seal.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { stagedScannerClient } from '../../apps/api/src/staged-scanner-client.js';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  backends,
  endBackends,
  startService,
  until,
} from '../helpers/service-process.js';

const LOGIN = 'north_star_document_scanner';
const ENTITY = 'northstar.app:entity.custom_equipment';
const FIELD = 'northstar.app:field.custom_equipment_photos';
const CATEGORY = 'northstar.app:category.custom_equipment_photo';
const change = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Equipment',
      companyOwnership: 'entityOwned',
      fields: [{ type: 'text', label: 'Name', required: true }],
    },
    {
      kind: 'addDocumentField',
      schemaVersion: 'northstar.document-field/v1',
      entityId: ENTITY,
      fieldId: FIELD,
      label: 'Photos',
      type: 'files',
      maxCount: 4,
      required: false,
      allowedCategoryIds: [CATEGORY],
    },
    {
      kind: 'addUploadCategory',
      schemaVersion: 'northstar.document-category/v1',
      entityId: ENTITY,
      fieldId: FIELD,
      categoryId: CATEGORY,
      label: 'Photo',
      contentTypes: ['image/png'],
      maxBytes: 1024 * 1024,
      maxCount: 4,
      required: false,
      retentionClass: 'northstar.documents:retention.manual',
      visibility: 'internal',
      documentExpiryDate: null,
    },
  ],
};

test(
  'the document scanner outlives an ended database connection and never calls an unfinished scan clean',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'worker-pools',
      async ({ connection, pool }) => {
        const url = (role: string) =>
          `postgresql://${role}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
          databaseUrl: url(String(connection.user)),
          tenantSlug: 'worker-pools',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const temp = await mkdtemp(join(tmpdir(), 'worker-pools-'));
        const clam = join(temp, 'clam');
        const socket = join(temp, 'worker');
        // The stand-in ClamAV: every verdict is OK, and a test may hold one.
        const scan: { inspected: number; hold?: Promise<void> | undefined } = {
          inspected: 0,
        };
        const daemon = createServer((peer) => {
          let frame = Buffer.alloc(0);
          peer.on('error', () => peer.destroy());
          peer.on('data', (data: Buffer) => {
            frame = Buffer.concat([frame, data]);
            if (frame.length < 14) return;
            if (frame.length < 18 + frame.readUInt32BE(10)) return;
            scan.inspected++;
            void Promise.resolve(scan.hold).then(() =>
              peer.end('stream: OK\0'),
            );
          });
        });
        await new Promise<void>((resolve, reject) =>
          daemon.once('error', reject).listen(clam, resolve),
        );
        let service: ReturnType<typeof startService> | undefined;
        try {
          const customize = await openCustomizeService(options);
          const draft = await customize.service.draft(change, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await customize.service.approve(draft.patchId);
          await customize.service.activate(draft.patchId);
          await customize.close();
          const { tenantId, environmentId, principalId } = app.runtime.identity;

          const stage = async () => {
            const uploadId = randomUUID();
            const bytes = randomBytes(64);
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                   set_config('north_star.principal_id',$3,true)`,
                [tenantId, environmentId, principalId],
              );
              await client.query('SET LOCAL ROLE north_star_runtime');
              await client.query(
                'SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,$10)',
                [
                  COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
                  ENTITY,
                  randomUUID(),
                  uploadId,
                  FIELD,
                  CATEGORY,
                  'photo.png',
                  'image/png',
                  bytes,
                  'formCreate',
                ],
              );
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
            return {
              tenantId,
              environmentId,
              principalId,
              uploadId,
              digest: createHash('sha256').update(bytes).digest('hex'),
            };
          };
          type Staged = Awaited<ReturnType<typeof stage>>;
          const stored = async (staged: Staged) =>
            (
              await pool.query<{ clean: boolean | null }>(
                'SELECT scan_clean AS clean FROM platform.document_upload_staging WHERE upload_id=$1',
                [staged.uploadId],
              )
            ).rows[0]!.clean;

          service = startService(['apps/api/src/staff-main.ts', 'scanner'], {
            DOCUMENT_SCANNER_DATABASE_URL: url(LOGIN),
            DOCUMENT_SCANNER_SOCKET: socket,
            DOCUMENT_CLAMD_SOCKET: clam,
            DOCUMENT_SCANNER_POLICY_REVISION: 'pool-test',
          });
          const client = stagedScannerClient(socket, 'pool-test');
          const ask = (staged: Staged) =>
            client
              .scanStaged(staged, AbortSignal.timeout(30_000))
              .then(String, (error: unknown) =>
                String((error as { status?: number }).status),
              );
          await until(service, 'the scanner socket', () =>
            stat(socket).then(
              (entry) => (entry.mode & 0o777) === 0o660,
              () => false,
            ),
          );

          const first = await stage();
          assert.equal(await ask(first), 'true');

          // Idle: the pooled connection ends between two scans.
          await endBackends(pool, service, LOGIN);
          service.assertAlive('with its idle connection');
          assert.equal(await ask(await stage()), 'true', 'no next scan');

          // Busy, checked out between two queries: the verdict is still out.
          let answer!: () => void;
          scan.hold = new Promise<void>((resolve) => (answer = resolve));
          const interrupted = await stage();
          const before = scan.inspected;
          const pending = ask(interrupted);
          await until(service, 'the held scan', async () => {
            return scan.inspected > before;
          });
          await endBackends(pool, service, LOGIN);
          service.assertAlive('with its scanning connection');
          answer();
          scan.hold = undefined;
          assert.equal(await pending, '503', 'an unfinished scan was answered');
          assert.equal(await stored(interrupted), null);
          assert.equal(await ask(interrupted), 'true');
          assert.equal(scan.inspected, before + 2, 'it was not scanned again');

          // Busy, a query in flight.
          const blocked = await stage();
          const lock = await pool.connect();
          let waiting: Promise<string>;
          try {
            await lock.query('BEGIN');
            await lock.query(
              'LOCK TABLE platform.document_upload_staging IN ACCESS EXCLUSIVE MODE',
            );
            waiting = ask(blocked);
            await until(service, 'the blocked query', async () => {
              return (await backends(pool, LOGIN, true)).length > 0;
            });
            await endBackends(pool, service, LOGIN);
            service.assertAlive('with its querying connection');
          } finally {
            await lock.query('ROLLBACK');
            lock.release();
          }
          assert.equal(await waiting, '503', 'a failed query was answered');
          assert.equal(await stored(blocked), null);
          assert.equal(await ask(blocked), 'true', 'no scan after a busy end');
        } finally {
          await service?.stop();
          await new Promise<void>((resolve) => daemon.close(() => resolve()));
          await app.close();
          await rm(temp, { recursive: true, force: true });
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
