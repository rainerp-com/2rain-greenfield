// postgres-suite: postgres-201 (estimate 363 s)
/**
 * WRITE-FENCE-1 on PostgreSQL (docs/design-notes/WRITE-FENCE-1.md). Every
 * business write holds the pointer generation that admitted it FOR SHARE to
 * commit, so a release swap either waits for it or the write refuses by name
 * and stores nothing. Each interleaving is forced by a blocker session that
 * holds the lock the next step needs, never by timing.
 *
 * Rental runtime (a stored computation whose swap the X12 live-row check
 * refuses over records):
 *  (B)  generic writer admitted under the old release, paused before its
 *       fence; the swap commits; the write refuses and stores nothing.
 *  (A)  generic writer holds its fence, paused before commit; the swap waits,
 *       then sees the committed row and refuses.
 *  (C)  ruling A3: an update blocked at its owner-row lock already holds the
 *       fence, so the swap waits for it (pointer before owner row).
 *  (D)  ruling A7: an ordinary replay across a swap returns its receipt and
 *       writes nothing.
 *  (E)  ruling A4: the swap's pool defaults to REPEATABLE READ; the swap still
 *       sees a row committed while it waited for the pointer.
 *  (F)  ruling A8: a swap starved by an in-flight write ends as a retryable
 *       result (Customize: "Waiting for in-flight changes"), not a hang.
 *  (G)  X30 merge ruling 1.6: an approval request holds its fence before its
 *       record lock, so a swap waits for an open request instead of committing past it.
 * The executor, posting and pilot-login families: write-fence-world.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  chainPatchedAuthored,
  DRAFTED_CHAIN,
} from '../helpers/derived-chains-fixture.js';
import {
  h,
  l,
  NS as RENTAL_NS,
  PARENT,
  rentalApplication,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  codeOf,
  holding,
  settle,
  trustKeyLock,
  waiters,
  within,
} from '../helpers/write-fence-race.js';

test(
  'WRITE-FENCE-1: a generic write racing a swap either commits before the swap sees it or refuses after; the swap waits at READ COMMITTED, bounded',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'write-fence',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = rentalApplication(chainPatchedAuthored());
        const runtime = await startRuntime(databaseUrl, 'write-fence', {
          compiledApplication,
        });
        // Ruling A4: a swap pool whose default isolation is REPEATABLE READ.
        const runtimeUrl = new URL(databaseUrl);
        runtimeUrl.username = 'north_star_runtime';
        const repeatableRead = new pg.Pool({
          connectionString: runtimeUrl.href,
          max: 2,
          options: '-c default_transaction_isolation=repeatable\\ read',
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'write-fence',
            compiledApplication: compiledApplication as never,
          });
          const openedRepeatable = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'write-fence',
            compiledApplication: compiledApplication as never,
            activationKernel: () =>
              new PostgresReleaseActivationService(repeatableRead),
          });
          try {
            const service = opened.service;
            const drafted = await service.draft(DRAFTED_CHAIN, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
            const createOnly = async (field: string) => {
              const change = await service.draft(
                {
                  kind: 'addDerivedValue',
                  schemaVersion: 'v6',
                  entity: `${RENTAL_NS}:entity.custom_rental_contract_lines`,
                  value: { kind: 'createOnly', fieldId: l(field) },
                },
                'visualBuilder',
              );
              assert.ok(change.status === 'drafted', JSON.stringify(change));
              // Approved while the lines table is empty.
              await service.approve(change.patchId);
              return change.patchId;
            };
            const headerInput = (name: string) => ({
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [h('name')]: name, [h('currency')]: 'USD' },
            });
            const header = await world.invoke(
              'custom_rental_contract_create',
              headerInput('Spring hire'),
            );
            assert.equal(header.outcome, 'succeeded', JSON.stringify(header));
            const lineInput = (n: string) => ({
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [l('line_number')]: n,
                [l('item')]: 'Excavator',
                [l('days')]: '2',
                [l('daily_rate')]: '10',
              },
              relations: { [PARENT]: header.readBack!.recordId },
            });
            const headers = physicalNameFor(
              'table',
              `${RENTAL_NS}:entity.custom_rental_contract`,
            );
            const lines = physicalNameFor(
              'table',
              `${RENTAL_NS}:entity.custom_rental_contract_lines`,
            );
            const { tenantId, environmentId } = world.runtime.identity;
            const scope = { tenantId, environmentId };
            // Live rows of the tenant's environment, the kernel probe's own
            // rule: release verification archives the records it arranges.
            const count = async (table: string, recordId?: string) =>
              Number(
                (
                  await pool.query<{ n: string }>(
                    `SELECT count(*) AS n FROM north_star_module.${table}
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND ${recordId ? 'record_id = $3' : 'archived_at IS NULL'}`,
                    recordId
                      ? [tenantId, environmentId, recordId]
                      : [tenantId, environmentId],
                  )
                ).rows[0]?.n,
              );
            const lineCount = (recordId?: string) => count(lines, recordId);

            // (D) part 1: an ordinary header create under the release (B)
            // swaps away from; replayed after that swap below.
            const replayKey = randomUUID();
            const replayInput = headerInput('Replayed hire');
            const original = await world.invoke(
              'custom_rental_contract_create',
              replayInput,
              { idempotencyKey: replayKey },
            );
            assert.equal(original.outcome, 'succeeded');

            // (B) swap first. The blocker holds the write's idempotency
            // serializer, which the trust service takes before the fence.
            const first = await createOnly('item');
            let racedId = '';
            const key = randomUUID();
            await holding(
              pool,
              (blocker) =>
                blocker.query(
                  'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
                  trustKeyLock(
                    scope,
                    `${RENTAL_NS}:operation.custom_rental_contract_lines_create`,
                    key,
                  ),
                ),
              async (release) => {
                const raced = lineInput('1');
                racedId = raced.recordId;
                const write = settle(
                  world.invoke('custom_rental_contract_lines_create', raced, {
                    idempotencyKey: key,
                  }),
                );
                assert.ok(
                  await waiters(pool, 1, write),
                  'the write did not pause at its idempotency serializer',
                );
                const swapped = await settle(service.activate(first));
                assert.ok(
                  swapped.ok,
                  `the swap over an empty table was refused: ${String(codeOf(swapped))}`,
                );
                await release();
                const late = await write;
                assert.equal(
                  codeOf(late),
                  'MODULE_WRITE_RELEASE_MOVED',
                  `a write admitted under the old release was not refused after the swap: ${JSON.stringify(late)}`,
                );
              },
            );
            assert.equal(
              await lineCount(racedId),
              0,
              'a row committed under a release that is no longer live',
            );
            assert.equal(await lineCount(), 0);

            // (D) part 2: the same request after the swap returns its stored
            // receipt; nothing is written twice and nothing refuses.
            const headersBefore = await count(headers);
            const replayed = await world.invoke(
              'custom_rental_contract_create',
              replayInput,
              { idempotencyKey: replayKey },
            );
            assert.equal(
              replayed.outcome,
              'succeeded',
              `an ordinary replay across a swap did not return its receipt: ${JSON.stringify(replayed)}`,
            );
            assert.equal(
              replayed.trust?.invocationId,
              original.trust?.invocationId,
              'the replay wrote fresh evidence',
            );
            assert.equal(await count(headers), headersBefore);

            // Every later change is approved now, while the table is empty.
            const second = await createOnly('days');
            const third = await createOnly('daily_rate');
            const fourth = await createOnly('discount');
            const fifth = await createOnly('line_number');

            // (A) write first. The blocker holds the header table, whose row
            // a line write locks after its fence (ADR-0094 obligation 9).
            const holdHeaders = (blocker: pg.PoolClient) =>
              blocker.query(
                `LOCK TABLE north_star_module.${headers} IN EXCLUSIVE MODE`,
              );
            await holding(pool, holdHeaders, async (release) => {
              const write = settle(
                world.invoke(
                  'custom_rental_contract_lines_create',
                  lineInput('2'),
                ),
              );
              assert.ok(
                await waiters(pool, 1, write),
                'the write did not pause at the header lock',
              );
              const swap = settle(service.activate(second));
              const waited = await waiters(pool, 2, swap);
              await release();
              const saved = await write;
              assert.ok(
                saved.ok && saved.value.outcome === 'succeeded',
                `the fenced write did not commit: ${JSON.stringify(saved)}`,
              );
              const swapResult = await swap;
              assert.ok(
                waited,
                'the swap did not wait for an in-flight write holding its fence',
              );
              assert.equal(
                codeOf(swapResult),
                'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
                'the swap went live over a row its check could not see',
              );
            });
            assert.equal(await lineCount(), 1);

            // (C) ruling A3: an update of the header blocked at its owner
            // row already holds its fence, so a swap waits for it.
            const headerId = header.readBack!.recordId;
            await holding(
              pool,
              (blocker) =>
                blocker.query(
                  `SELECT 1 FROM north_star_module.${headers}
                    WHERE tenant_id = $1 AND environment_id = $2
                      AND record_id = $3 FOR UPDATE`,
                  [tenantId, environmentId, headerId],
                ),
              async (release) => {
                const current = await world.read(
                  'custom_rental_contract',
                  headerId,
                );
                const write = settle(
                  world.invoke('custom_rental_contract_update', {
                    recordId: headerId,
                    expectedRevision: current.revision,
                    patch: { [h('name')]: 'Spring hire, revised' },
                  }),
                );
                assert.ok(
                  await waiters(pool, 1, write),
                  'the update did not pause at its owner row',
                );
                const swap = settle(service.activate(third));
                const waited = await waiters(pool, 2, swap);
                await release();
                const saved = await write;
                assert.ok(
                  saved.ok && saved.value.outcome === 'succeeded',
                  `the update did not commit: ${JSON.stringify(saved)}`,
                );
                await swap;
                assert.ok(
                  waited,
                  'a write blocked at its owner row did not hold its fence: the fence comes after the owner lock',
                );
              },
            );

            // (E) ruling A4: the same interleaving as (A), the swap on a
            // pool that defaults to REPEATABLE READ.
            await holding(pool, holdHeaders, async (release) => {
              const write = settle(
                world.invoke(
                  'custom_rental_contract_lines_create',
                  lineInput('3'),
                ),
              );
              assert.ok(await waiters(pool, 1, write));
              const swap = settle(openedRepeatable.service.activate(fourth));
              const waited = await waiters(pool, 2, swap);
              await release();
              const saved = await write;
              assert.ok(saved.ok && saved.value.outcome === 'succeeded');
              const swapResult = await swap;
              assert.ok(waited, 'the REPEATABLE READ swap did not wait');
              assert.equal(
                codeOf(swapResult),
                'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
                `the swap's snapshot predates its pointer wait and missed a committed row: ${JSON.stringify(swapResult)}`,
              );
            });

            // (F) ruling A8: a write that holds its fence past the swap's
            // lock timeout. The swap ends retryable, nothing swapped.
            const pointerBefore = await world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => Promise.resolve(view.pointer.fence),
            );
            await holding(pool, holdHeaders, async (release) => {
              const write = settle(
                world.invoke(
                  'custom_rental_contract_lines_create',
                  lineInput('4'),
                ),
              );
              assert.ok(await waiters(pool, 1, write));
              const swap = settle(service.activate(fifth));
              const starved = await within(swap, 120_000);
              await release();
              assert.ok(
                starved !== 'pending',
                'the swap waited on an in-flight write without a bound',
              );
              assert.equal(
                codeOf(starved),
                'CUSTOMIZE_ACTIVATION_WAITING',
                `a starved swap did not end as a retryable wait: ${JSON.stringify(starved)}`,
              );
              assert.match(
                (starved as { error: Error }).error.message,
                /^Waiting for in-flight changes/u,
              );
              assert.ok((await write).ok);
            });
            const pointerAfter = await world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => Promise.resolve(view.pointer.fence),
            );
            assert.equal(pointerAfter, pointerBefore, 'a starved swap moved');
            // Retried once the write is done, the same change settles.
            const retried = await settle(service.activate(fifth));
            assert.notEqual(codeOf(retried), 'CUSTOMIZE_ACTIVATION_WAITING');

            // (G) X30 merge ruling 1.6: the approval service is a transaction
            // owner. A request paused at its record lock already holds its
            // fence, so the swap waits for it.
            const fenced = `${RENTAL_NS}:entity.custom_fence_approval`;
            const finish = `${RENTAL_NS}:operation.custom_fence_approval_action_finish`;
            const declared = await service.draft(
              {
                kind: 'changeSet',
                patches: [
                  {
                    kind: 'addRecordType',
                    label: 'Fence approval',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text' }],
                  },
                  {
                    kind: 'declareLifecycle',
                    entity: fenced,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Done' }],
                    transitions: [
                      { label: 'Finish', from: 'Draft', to: 'Done' },
                    ],
                  },
                  { kind: 'requireApproval', entity: fenced, action: 'Finish' },
                ],
              } as Parameters<typeof service.draft>[0],
              'declarativeEditor',
            );
            assert.ok(declared.status === 'drafted', JSON.stringify(declared));
            await service.approve(declared.patchId);
            await service.activate(declared.patchId);
            // An unrelated new record type: its swap touches no table the
            // paused request holds, so only the request's fence can hold it.
            const spare = await service.draft(
              {
                kind: 'addRecordType',
                label: 'Fence spare',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
              } as Parameters<typeof service.draft>[0],
              'declarativeEditor',
            );
            assert.ok(spare.status === 'drafted', JSON.stringify(spare));
            await service.approve(spare.patchId);
            const record = await world.invoke('custom_fence_approval_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [`${RENTAL_NS}:field.custom_fence_approval_name`]: 'Fenced',
              },
            });
            assert.equal(record.outcome, 'succeeded', JSON.stringify(record));
            const approvalPool = new pg.Pool({
              connectionString: runtimeUrl.href,
              max: 2,
            });
            try {
              const approvals = new PostgresMoveApprovalService(approvalPool);
              const request = () =>
                world.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  async (view) =>
                    approvals.request(
                      view,
                      await new AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId,
                        environmentId,
                        principalId: view.principalId,
                      })).enter({}),
                      {
                        operationId: finish,
                        recordId: record.readBack!.recordId,
                        expectedRevision: record.readBack!.revision,
                      },
                    ),
                );
              // The blocker holds the record's row, which the request locks
              // after its fence and before its policy hold and insert.
              const fencedTable = physicalNameFor('table', fenced);
              await holding(
                pool,
                (blocker) =>
                  blocker.query(
                    `SELECT 1 FROM north_star_module.${fencedTable}
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND record_id = $3 FOR UPDATE`,
                    [tenantId, environmentId, record.readBack!.recordId],
                  ),
                async (release) => {
                  const requested = settle(request());
                  assert.ok(
                    await waiters(pool, 1, requested),
                    'the approval request did not pause at its record lock',
                  );
                  const swap = settle(service.activate(spare.patchId));
                  const waited = await waiters(pool, 2, swap);
                  await release();
                  const stored = await requested;
                  const swapped = await swap;
                  assert.ok(
                    waited,
                    'X30 merge approval fence: the swap committed past an open approval request',
                  );
                  assert.ok(
                    stored.ok && typeof stored.value === 'string',
                    `the fenced approval request did not commit: ${JSON.stringify(stored)}`,
                  );
                  assert.ok(
                    swapped.ok,
                    `the swap did not proceed after the request: ${String(codeOf(swapped))}`,
                  );
                },
              );
            } finally {
              await approvalPool.end();
            }
          } finally {
            await openedRepeatable.close();
            await opened.close();
          }
        } finally {
          await repeatableRead.end();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
