// postgres-suite: postgres-86 (estimate 200 s)
/**
 * G16-LINKED-READS-S2 on PostgreSQL: a line's stored value reads a number of
 * its own header (quantity required = quantity per x header quantity), and a
 * header write re-derives every live line in the same transaction. Each
 * assertion names the check whose removal reds it
 * (test/evidence/G16-LINKED-READS-S2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { h, l, NS, rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  CONTRACT,
  LINES,
  linkedReadsWithApprovedChanges,
  PARENT,
  PLANNED_REQUIRED,
  QUANTITY,
  QUANTITY_PER,
  REQUIRED,
} from '../helpers/linked-reads-s2-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId: string) =>
  `north_star_module.${physicalNameFor('table', entityId)}`;
const column = (fieldId: string) => physicalNameFor('column', fieldId);
const parentColumn = physicalNameFor('column', `${PARENT}/target-record-id`);

test(
  'G16-S2: a line value reads its header under the header lock, in its company, and every live line is re-derived whole when the header changes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'g16-linked-reads-s2',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const { authored, permissionBindings } =
          linkedReadsWithApprovedChanges();
        const runtime = await startRuntime(databaseUrl, 'g16-linked-reads-s2', {
          compiledApplication: rentalApplication(authored, permissionBindings),
        });
        const runtimePool = new pg.Pool({
          ...connection,
          max: 4,
          user: 'north_star_runtime',
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const outcomeOf = async (run: () => Promise<unknown>) => {
            try {
              return await run();
            } catch (error) {
              return { code: (error as { code?: string }).code };
            }
          };
          const header = async (
            quantity: string | null,
            legalEntityId: string = COMPANY,
          ) => {
            const result = await world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [h('name')]: 'Work order',
                [h('currency')]: 'USD',
                ...(quantity === null ? {} : { [QUANTITY]: quantity }),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          let number = 0;
          const line = (
            headerId: string,
            per: string,
            legalEntityId: string = COMPANY,
          ) =>
            world.invoke('custom_rental_contract_lines_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [l('line_number')]: String(++number),
                [l('item')]: 'Steel',
                [QUANTITY_PER]: per,
              },
              relations: { [PARENT]: headerId },
            });
          const addLine = async (headerId: string, per: string) => {
            const result = await line(headerId, per);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const lineRow = async (recordId: string) => {
            const row = await pool.query<Record<string, unknown>>(
              `SELECT ${column(REQUIRED)}::text AS required,
                      ${column(PLANNED_REQUIRED)}::text AS planned,
                      revision
                 FROM ${table(LINES)} WHERE record_id = $1`,
              [recordId],
            );
            return {
              required: canonical(row.rows[0]?.required ?? null),
              planned: canonical(row.rows[0]?.planned ?? null),
              revision: Number(row.rows[0]?.revision),
            };
          };
          const editHeader = async (
            recordId: string,
            patch: Record<string, string | null>,
          ) => {
            const current = await world.read(
              'custom_rental_contract',
              recordId,
            );
            return world.invoke('custom_rental_contract_update', {
              recordId,
              expectedRevision: current.revision,
              patch,
            });
          };

          // C1 / amendment 5: three lines read the header quantity and its
          // derived planned value; one header edit moves all of them.
          const order = await header('10');
          const lines = [
            await addLine(order.recordId, '1'),
            await addLine(order.recordId, '2'),
            await addLine(order.recordId, '0.5'),
          ];
          assert.deepEqual(
            await Promise.all(lines.map((entry) => lineRow(entry.recordId))),
            [
              { required: '10', planned: '20', revision: 1 },
              { required: '20', planned: '40', revision: 1 },
              { required: '5', planned: '10', revision: 1 },
            ],
          );
          await t.test(
            'C1: a header edit re-derives every live line in the same commit',
            async () => {
              const edited = await editHeader(order.recordId, {
                [QUANTITY]: '4',
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              assert.deepEqual(
                (
                  await Promise.all(
                    lines.map((entry) => lineRow(entry.recordId)),
                  )
                ).map(({ required, revision }) => [required, revision]),
                [
                  ['4', 2],
                  ['8', 2],
                  ['2', 2],
                ],
                'a header edit left its lines stale',
              );
            },
          );
          await t.test(
            'amendment 5: a line reading a header derived value gets the new one',
            async () => {
              assert.deepEqual(
                (
                  await Promise.all(
                    lines.map((entry) => lineRow(entry.recordId)),
                  )
                ).map(({ planned }) => planned),
                ['8', '16', '4'],
                'a line read the header derived value before the header re-derived it',
              );
            },
          );
          await t.test(
            'amendment 10: each re-derived line rides on the header change document',
            async () => {
              const documents = await pool.query<{ changes: string }>(
                `SELECT changes::text AS changes
                 FROM platform.trust_business_change_documents
                WHERE changes::text LIKE $1`,
                [`%line.${lines[0]!.recordId}%`],
              );
              assert.equal(
                documents.rowCount,
                1,
                'no audit row for a re-derived line',
              );
            },
          );

          await t.test(
            'amendment 9: an empty header value leaves the value absent; the line write is accepted',
            async () => {
              const empty = await header(null);
              const written = await addLine(empty.recordId, '3');
              assert.deepEqual(await lineRow(written.recordId), {
                required: null,
                planned: null,
                revision: 1,
              });
            },
          );

          await t.test(
            'C2: one line refusing refuses the header edit whole; nothing changes',
            async () => {
              const target = await header('1');
              const small = await addLine(target.recordId, '1');
              const large = await addLine(target.recordId, '99999999');
              const refused = await outcomeOf(() =>
                editHeader(target.recordId, { [QUANTITY]: '1000000000' }),
              );
              assert.deepEqual(
                refused,
                { code: 'MODULE_DERIVED_VALUE_OVERFLOW' },
                'a header edit committed past a line that refused',
              );
              assert.deepEqual(await lineRow(small.recordId), {
                required: '1',
                planned: '2',
                revision: 1,
              });
              assert.deepEqual(
                (await lineRow(large.recordId)).required,
                '99999999',
              );
              const stored = await world.read(
                'custom_rental_contract',
                target.recordId,
              );
              assert.equal(canonical(stored.values[QUANTITY]), '1');
            },
          );

          await t.test(
            'I3 and restore: an archived line keeps its value; restored, it re-reads its header',
            async () => {
              const target = await header('2');
              const kept = await addLine(target.recordId, '3');
              const archived = await world.invoke(
                'custom_rental_contract_lines_archive',
                { recordId: kept.recordId, expectedRevision: kept.revision },
              );
              assert.equal(
                archived.outcome,
                'succeeded',
                JSON.stringify(archived),
              );
              const edited = await editHeader(target.recordId, {
                [QUANTITY]: '5',
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              assert.equal((await lineRow(kept.recordId)).required, '6');
              const restored = await world.invoke(
                'custom_rental_contract_lines_restore',
                {
                  recordId: kept.recordId,
                  expectedRevision: (await lineRow(kept.recordId)).revision,
                },
              );
              assert.equal(
                restored.outcome,
                'succeeded',
                JSON.stringify(restored),
              );
              assert.equal(
                (await lineRow(kept.recordId)).required,
                '15',
                'a restored line kept the value its header no longer gives',
              );
            },
          );

          await t.test(
            'amendment 2: a line held by another writer refuses the header edit by name, never a wait',
            async () => {
              const target = await header('3');
              const held = await addLine(target.recordId, '1');
              const other = await pool.connect();
              try {
                await other.query('BEGIN');
                await other.query(
                  `SELECT 1 FROM ${table(LINES)} WHERE record_id = $1 FOR NO KEY UPDATE`,
                  [held.recordId],
                );
                const started = Date.now();
                const attempt = outcomeOf(() =>
                  editHeader(target.recordId, { [QUANTITY]: '9' }),
                );
                const settled = await Promise.race([
                  attempt.then(() => true),
                  new Promise<boolean>((done) =>
                    setTimeout(() => done(false), 5_000),
                  ),
                ]);
                await other.query('ROLLBACK');
                assert.deepEqual(
                  await attempt,
                  { code: 'MODULE_HEADER_LINES_BUSY' },
                  'a header edit waited on a held line instead of refusing',
                );
                assert.ok(settled && Date.now() - started < 5_000);
              } finally {
                other.release();
              }
              assert.equal((await lineRow(held.recordId)).required, '3');
            },
          );

          await t.test(
            'amendment 1: a line created while the header changes reads the committed new value',
            async () => {
              const target = await header('2');
              const other = await pool.connect();
              let created: Awaited<ReturnType<typeof line>> | undefined;
              try {
                await other.query('BEGIN');
                await other.query(
                  `UPDATE ${table(CONTRACT)} SET ${column(QUANTITY)} = 7 WHERE record_id = $1`,
                  [target.recordId],
                );
                const pending = line(target.recordId, '1');
                // Wait until the line write blocks on the header row, or ends.
                let waited = false;
                let ended = false;
                void pending.then(
                  () => (ended = true),
                  () => (ended = true),
                );
                for (let tries = 0; tries < 100 && !waited && !ended; tries++) {
                  const blocked = await pool.query(
                    `SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND datname = current_database()`,
                  );
                  waited = Number(blocked.rows[0]?.n) > 0;
                  if (!waited)
                    await new Promise((done) => setTimeout(done, 50));
                }
                await other.query('COMMIT');
                created = await pending;
              } finally {
                other.release();
              }
              assert.equal(
                created?.outcome,
                'succeeded',
                JSON.stringify(created),
              );
              assert.equal(
                (await lineRow(created!.readBack!.recordId)).required,
                '7',
                'a line created during a header write stored the old header value',
              );
            },
          );

          await t.test(
            "amendment 7: a line never reads another company's header; it refuses by name",
            async () => {
              const second = randomUUID();
              const company = await world.invoke('legal_entity_create', {
                recordId: second,
                values: {
                  [`${NS}:field.legal_entity_code`]: 'G16S2-B',
                  [`${NS}:field.legal_entity_name`]: 'Second company',
                  [`${NS}:field.legal_entity_is_default`]: false,
                  [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
              });
              assert.equal(
                company.outcome,
                'succeeded',
                JSON.stringify(company),
              );
              const foreign = await header('50', second);
              const crossed = await outcomeOf(() =>
                line(foreign.recordId, '1'),
              );
              assert.deepEqual(
                crossed,
                { code: 'MODULE_DERIVED_HEADER_NOT_FOUND' },
                "a line create read another company's header",
              );
              const rows = await pool.query(
                `SELECT count(*)::int AS n FROM ${table(LINES)}
                WHERE ${parentColumn} = $1`,
                [foreign.recordId],
              );
              assert.equal(rows.rows[0]?.n, 0);
            },
          );

          // Fix round (finding 3): the header's other two writers. The
          // manager requests and decides (requesterMayDecide).
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const asManager = <T>(
            run: (
              view: Parameters<Parameters<typeof runtime.entry.run>[1]>[0],
            ) => Promise<T>,
          ) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run,
            );
          const contextOf = (view: {
            tenantId: string;
            environmentId: string;
            principalId: string;
          }) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId: view.tenantId,
              environmentId: view.environmentId,
              principalId: view.principalId,
            })).enter({});
          const release = `${NS}:operation.custom_rental_contract_action_release`;
          const releaseWith = async (recordId: string, quantity: string) => {
            const current = await world.read(
              'custom_rental_contract',
              recordId,
            );
            const args = { [QUANTITY]: quantity };
            const approvalId = await asManager(async (view) =>
              approvals.request(view, await contextOf(view), {
                operationId: release,
                recordId,
                expectedRevision: current.revision,
                arguments: args,
              }),
            );
            assert.equal(
              await asManager(async (view) =>
                approvals.decide(view, await contextOf(view), {
                  operationId: release,
                  recordId,
                  approvalId,
                  decision: 'APPROVED',
                  arguments: args,
                }),
              ),
              'decided',
            );
            const moved = await world.invoke(
              'custom_rental_contract_action_release',
              {
                recordId,
                expectedRevision: current.revision,
                arguments: args,
              },
            );
            assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
          };

          await t.test(
            'fix round 3: a move with a patch re-derives every live line in the same commit',
            async () => {
              const target = await header('2');
              const moved = [
                await addLine(target.recordId, '1'),
                await addLine(target.recordId, '3'),
              ];
              await releaseWith(target.recordId, '6');
              assert.deepEqual(
                (
                  await Promise.all(
                    moved.map((entry) => lineRow(entry.recordId)),
                  )
                ).map(({ required, revision }) => [required, revision]),
                [
                  ['6', 2],
                  ['18', 2],
                ],
                'a move with a patch left its lines stale',
              );
            },
          );

          await t.test(
            'fix round 2, item 4: an approved change of the header, applied, re-derives every live line in the same commit',
            async () => {
              const target = await header('2');
              const changed = [
                await addLine(target.recordId, '1'),
                await addLine(target.recordId, '3'),
              ];
              await releaseWith(target.recordId, '2');
              const operationId = `${NS}:operation.custom_rental_contract_update`;
              const current = await world.read(
                'custom_rental_contract',
                target.recordId,
              );
              // In Released, a direct edit is refused: only the approved
              // change writes the header.
              const direct = await outcomeOf(() =>
                editHeader(target.recordId, { [QUANTITY]: '9' }),
              );
              assert.notEqual(
                (direct as { outcome?: string }).outcome,
                'succeeded',
                JSON.stringify(direct),
              );
              const approvalId = await asManager(async (view) =>
                approvals.proposeChange(view, await contextOf(view), {
                  operationId,
                  input: {
                    recordId: target.recordId,
                    expectedRevision: current.revision,
                    patch: { [QUANTITY]: '5' },
                  },
                }),
              );
              const applied = await asManager(async (view) =>
                approvals.applyChange(
                  view,
                  await contextOf(view),
                  { operationId, recordId: target.recordId, approvalId },
                  (id, input, key) =>
                    world.invoke(id.split(':operation.')[1]!, input, {
                      idempotencyKey: key,
                    }),
                ),
              );
              assert.equal(applied.outcome, 'decided', JSON.stringify(applied));
              const stored = await world.read(
                'custom_rental_contract',
                target.recordId,
              );
              assert.equal(canonical(stored.values[QUANTITY]), '5');
              assert.deepEqual(
                (
                  await Promise.all(
                    changed.map((entry) => lineRow(entry.recordId)),
                  )
                ).map(({ required, planned }) => [required, planned]),
                [
                  ['5', '10'],
                  ['15', '30'],
                ],
                'an approved change of the header left its lines stale',
              );
            },
          );

          await t.test(
            'amendment 8: at the line maximum, one header edit re-derives every line inside its lock',
            async () => {
              const target = await header('1');
              const first = await addLine(target.recordId, '1');
              // 999 more live lines, copied from the first one under SQL.
              const columns = (
                await pool.query<{ column_name: string }>(
                  `SELECT column_name FROM information_schema.columns
                  WHERE table_schema = 'north_star_module' AND table_name = $1
                    AND is_generated = 'NEVER'`,
                  [physicalNameFor('table', LINES)],
                )
              ).rows.map((row) => row.column_name);
              const lineNumber = column(l('line_number'));
              const copied = columns
                .map((name) =>
                  name === 'record_id'
                    ? 'gen_random_uuid()'
                    : name === lineNumber
                      ? `(1000 + g)`
                      : `"${name}"`,
                )
                .join(', ');
              await pool.query(
                `INSERT INTO ${table(LINES)} (${columns.map((name) => `"${name}"`).join(', ')})
               SELECT ${copied} FROM ${table(LINES)}, generate_series(1, 999) AS g
                WHERE record_id = $1`,
                [first.recordId],
              );
              const over = await outcomeOf(() => line(target.recordId, '1'));
              assert.deepEqual(over, { code: 'MODULE_LINE_MAXIMUM_EXCEEDED' });
              const started = Date.now();
              const edited = await editHeader(target.recordId, {
                [QUANTITY]: '3',
              });
              const elapsed = Date.now() - started;
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              const moved = await pool.query(
                `SELECT count(*)::int AS n FROM ${table(LINES)}
                WHERE ${parentColumn} = $1 AND ${column(REQUIRED)} = 3`,
                [target.recordId],
              );
              assert.equal(moved.rows[0]?.n, 1_000);
              t.diagnostic(`re-derived 1000 lines in ${String(elapsed)} ms`);
            },
          );
        } finally {
          await runtimePool.end();
          await runtime.close();
        }
      },
    );
  },
);
