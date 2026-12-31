// postgres-suite: postgres-990 (estimate 120 s)
/**
 * PARTS-2, TRIAL, NOT TO SHIP: a part that one own company has and another has
 * not, on a record type that no code names, and its ending with one thing open.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { readParts } from '../../packages/postgres-provider/src/part-rows-trial.js';
import {
  trialParts,
  trialReads,
} from '../../packages/runtime/src/parts-trial.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY as A, NS, worldOver } from '../agent/agent-world.js';
import { partOwner } from '../helpers/part-rows-trial-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { act, entity, id, life } from '../helpers/record-follows-fixture.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

const B = 'd0000000-0000-4000-8000-00000000000b';
const PART = 'made.up:part.lending';
const LENT = `${NS}:query.custom_kite_loan_list`;

test(
  'one company lends, the other never hears of it',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'part-rows-trial',
      async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const options = { databaseUrl, tenantSlug: 'part-rows' };
        const runtime = await openComposedApplicationRuntime(options);
        const world = worldOver(runtime, database, databaseUrl, 'part-rows');
        const { service, close } = await openCustomizeService(options);
        const invoke = (operation: string, input: unknown) =>
          world.invoke(operation, input as never).then(
            (done) =>
              done.outcome === 'succeeded' ? 'saved' : JSON.stringify(done),
            (error: Error) => error.message,
          );
        try {
          const drafted = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Kite loan',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Pledge', type: 'text' },
                  ],
                },
                life(
                  'kite_loan',
                  [{ label: 'Out' }, { label: 'Back' }],
                  [{ label: 'Take back', from: 'Out', to: 'Back' }],
                ),
                {
                  kind: 'addRecordType',
                  label: 'Kite note',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Loan word', type: 'text' },
                  ],
                },
              ],
            } as never,
            'visualBuilder',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const { patchId } = drafted as { patchId: string };
          await service.approve(patchId);
          assert.equal((await service.activate(patchId)).status, 'activated');
          assert.equal(
            await invoke('legal_entity_create', {
              recordId: B,
              relations: {},
              values: {
                [`${NS}:field.legal_entity_name`]: 'Harbour Kites',
                [`${NS}:field.legal_entity_code`]: 'HARBOUR',
                [`${NS}:field.legal_entity_is_default`]: false,
                [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              },
            }),
            'saved',
          );
          const back = act('kite_loan', 'take_back');
          trialParts.push({
            partId: PART,
            label: 'Lending',
            acts: [`${NS}:operation.custom_kite_loan_create`, back],
            finishes: [back],
            reads: [LENT],
            boxes: [
              {
                fieldId: id('field', 'kite_note_loan_word'),
                label: 'Loan word',
              },
            ],
          });
          const scope = {
            tenantId: runtime.identity.tenantId,
            environmentId: runtime.identity.environmentId,
          };
          const seat = await seatStaffAccount(pool, scope, 'staff-owner');
          const colleague = await seatStaffAccount(
            pool,
            scope,
            'staff-colleague',
          );
          const owner = partOwner(pool, scope, seat);
          let statements = 0;
          trialReads.states = async (_view, companies, parts) =>
            owner_read(companies, parts);
          const owner_read = async (
            companies: readonly string[],
            parts: readonly string[],
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query('SET LOCAL ROLE north_star_runtime');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [scope.tenantId, scope.environmentId],
              );
              statements += 1;
              const { rows } = await client.query(
                'SELECT company::text,part,state FROM platform.part_state($1,$2,NULL)',
                [companies, parts],
              );
              return rows as never;
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const lend = async (company: string, name: string) => {
            const recordId = randomUUID();
            const said = await invoke('custom_kite_loan_create', {
              recordId,
              legalEntityId: company,
              relations: {},
              values: { [id('field', 'kite_loan_name')]: name },
            });
            return { recordId, said };
          };
          const takeBack = async (recordId: string) =>
            invoke(back.split('operation.')[1]!, {
              recordId,
              expectedRevision: 1,
            });
          /** An ordinary list is of one company: the page asks once for each. */
          const listed = async (companies: readonly string[]) => {
            const found = [];
            for (const one of companies) found.push(await listOf(one));
            const rows = found.flatMap((one) =>
              one === 'not there' ? [] : one,
            );
            return found.every((one) => one === 'not there')
              ? 'not there'
              : (rows as string[]).toSorted();
          };
          const listOf = (company: string) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const got = await runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: LENT,
                  arguments: {
                    includeArchived: false,
                    [`${NS}:parameter.custom_kite_loan_list_legal_entity_scope`]:
                      company,
                  },
                } as never);
                return got.outcome === 'unsupported'
                  ? 'not there'
                  : got.records
                      .map((r) =>
                        String(r.values[id('field', 'kite_loan_name')]),
                      )
                      .toSorted();
              },
            );

          // No row is not there, for either.
          assert.match((await lend(A, 'x')).said, /belongs to “Lending”/u);
          assert.equal(await listed([A, B]), 'not there');
          await assert.rejects(
            partOwner(pool, scope, colleague).row({
              company: A,
              part: PART,
              becomes: 'begun',
            }),
            /part\.denied/u,
          );
          await owner.row({ company: A, part: PART, becomes: 'begun' });

          // A has it, B has not.
          const red = await lend(A, 'Red kite');
          assert.equal(red.said, 'saved');
          assert.match(
            (await lend(B, 'Blue kite')).said,
            /belongs to “Lending”/u,
          );
          // A box of the part on a type both have.
          const note = (company: string, more: object) =>
            invoke('custom_kite_note_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              relations: {},
              values: { [id('field', 'kite_note_name')]: 'n', ...more },
            });
          const word = { [id('field', 'kite_note_loan_word')]: 'w' };
          assert.equal(await note(A, word), 'saved');
          assert.equal(await note(B, {}), 'saved');
          assert.match(
            await note(B, word),
            /“Loan word” belongs to “Lending”/u,
          );

          // Loans of B from before, as after a part that was ended there.
          for (let n = 0; n < 40; n += 1)
            assert.equal((await lend(A, `Kite ${String(n)}`)).said, 'saved');
          statements = 0;
          const both = await listed([A, B]);
          assert.equal(both.length, 41);

          assert.equal(await listed([B]), 'not there');
          // A read that fails refuses.
          const reads = trialReads.states;
          trialReads.states = () => Promise.reject(new Error('gone'));
          await assert.rejects(listed([A, B]), /gone/u);
          trialReads.states = reads;

          // The ending. A press that is under way is waited for, then counted.
          const press = await pool.connect();
          await press.query('BEGIN');
          await press.query(
            'SELECT FROM platform.active_release_pointers FOR SHARE',
          );
          await assert.rejects(
            owner.row({ company: A, part: PART, becomes: 'ending' }),
            /part\.busy/u,
          );
          await press.query('ROLLBACK');
          press.release();
          // And a press that comes while the yes is being written waits, and reads it.
          let late: Promise<{ recordId: string; said: string }> | undefined;
          const waited: string[] = [];
          await owner.alone(async (client) => {
            await owner.add(client, {
              company: A,
              part: PART,
              becomes: 'ending',
            });
            late = lend(A, 'Late kite');
            void late.then(() => waited.push('press'));
            await new Promise((resolve) => setTimeout(resolve, 700));
            assert.deepEqual(waited, [], 'it did not wait');
          });
          assert.match((await late!).said, /“Lending” is ending/u);
          // What is open is seen, and ends by its own button.
          assert.equal((await listed([A, B])).length, 41);
          assert.equal(await takeBack(red.recordId), 'saved');
          assert.match((await lend(A, 'More')).said, /“Lending” is ending/u);
          // The other company meanwhile begins it, and is not stopped by A's ending.
          await owner.row({ company: B, part: PART, becomes: 'begun' });
          assert.equal((await lend(B, 'Blue kite')).said, 'saved');
          // Another change goes live, and one step back: the rows stay.
          const other = await service.draft(
            {
              kind: 'addField',
              entity: entity('kite_note'),
              field: { label: 'Later', type: 'text' },
            } as never,
            'visualBuilder',
          );
          await service.approve((other as { patchId: string }).patchId);
          await service.activate((other as { patchId: string }).patchId);
          assert.match((await lend(A, 'More')).said, /“Lending” is ending/u);
          assert.equal((await service.rollback()).status, 'rolledBack');
          assert.match((await lend(A, 'More')).said, /“Lending” is ending/u);
          // Added again: everything stands there again.
          await owner.row({ company: A, part: PART, becomes: 'begun' });
          assert.equal((await lend(A, 'Again')).said, 'saved');
          assert.equal((await listed([A, B])).length, 43);
          // What one press costs more: the question alone, a thousand times.
          const client = await pool.connect();
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
            [scope.tenantId, scope.environmentId],
          );
          const from = process.hrtime.bigint();
          for (let n = 0; n < 1000; n += 1) await readParts(client, A, [PART]);
          console.log(
            `# the question: ${(Number(process.hrtime.bigint() - from) / 1e9).toFixed(3)} ms each`,
          );
          client.release(true);
        } finally {
          trialParts.length = 0;
          delete trialReads.states;
          await close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
