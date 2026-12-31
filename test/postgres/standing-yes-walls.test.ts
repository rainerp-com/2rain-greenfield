// postgres-suite: postgres-940 (estimate 240 s)
/**
 * STANDING-YES-1, slice 2, on PostgreSQL: whoever signed goes, the program changes,
 * the act changes; and the database is asked past the application, as a page server
 * or a worker that somebody took over could ask it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  AGREE,
  CHANGE,
  FEE,
  J,
  LATE_FEES,
  program,
  standingYesWorld,
} from '../helpers/standing-yes-world.js';
import { signedIn } from '../helpers/standing-authority.js';
import { entity, field, relation } from '../helpers/workflow-flow-world.js';

test(
  'what was signed is what runs, for whoever signed it, and the database holds to it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes-walls',
      async ({ connection, pool }) => {
        const w = await standingYesWorld(connection, pool, 'standing-walls');
        const agreed = async (fee = '5') => w.nudge('agree', await w.zarf(fee));
        const done = async (at: string) => {
          await w.pass();
          assert.deepEqual(w.faults, []);
          return w.ask(at);
        };
        const stands = async (id: string) =>
          (
            await pool.query<{ state: string; stop_reason: string | null }>(
              'SELECT state, stop_reason FROM platform.standing_authorities WHERE authority_id=$1',
              [id],
            )
          ).rows[0]!;
        /** One transaction as the robot of a lease, on the pages' login. */
        const asRobot = async (
          lease: NonNullable<Awaited<ReturnType<typeof w.lease>>>,
          run: (
            client: Parameters<
              Parameters<typeof withTrustedRequestTransaction>[2]
            >[0],
            digest: string,
          ) => Promise<unknown>,
        ) => {
          const [one] = (
            await pool.query<{
              id: string;
              robot: string;
              holder: string;
              digest: string;
            }>(
              `SELECT q.authority_id::text AS id, a.robot_principal_id::text AS robot, a.holder_principal_id::text AS holder, p.plan_digest AS digest
                 FROM platform.standing_yes_asks q JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id)
                 JOIN platform.workflow_proposals p USING (tenant_id,environment_id,proposal_id) WHERE q.lease_token=$1`,
              [lease.leaseToken],
            )
          ).rows;
          const context = await new AuthenticatedRequestEntryAdapter(
            async () => ({
              ...w.scopeOf,
              principalId: one!.robot,
              standing: {
                authorityId: one!.id,
                holderId: one!.holder,
                companyId: COMPANY,
                work: `ask:${lease.proposalId}`,
                leaseToken: lease.leaseToken,
                executor: 'robot' as const,
              },
            }),
          ).enter({});
          return withTrustedRequestTransaction(
            w.runtimePool,
            context,
            (client) => run(client, one!.digest),
            'read committed',
          );
        };
        try {
          await t.test(
            'another company, another act, an unsigned one',
            async () => {
              const id = await w.signed(AGREE, LATE_FEES);
              const at = await agreed();
              const lease = (await w.lease())!;
              // Past the application: the yes is asked to stand for something else.
              for (const [column, other] of [
                ['company_id', randomUUID()],
                ['act', CHANGE],
                ['record_type', entity('outing')],
                ['asker', 'workflow:others'],
              ] as const) {
                const [before] = (
                  await pool.query<{ was: string }>(
                    `SELECT ${column}::text AS was FROM platform.standing_authorities WHERE authority_id=$1`,
                    [id],
                  )
                ).rows;
                const put = (value: string) =>
                  pool.query(
                    `BEGIN; SET LOCAL session_replication_role=replica; UPDATE platform.standing_authorities SET ${column}='${value}' WHERE authority_id='${id}'; COMMIT;`,
                  );
                await put(other);
                const end = await w.answer(lease);
                await put(before!.was);
                assert.equal(end.kind, 'waits', `${column}: ${J(end)}`);
                assert.equal(await w.done(at), 0, column);
              }
              // Ended while it was leased: nothing goes any more.
              await w.end(AGREE);
              assert.equal((await w.answer(lease)).kind, 'waits');
              assert.equal(await w.done(at), 0);
              await w.runOut(at);
              await w.signed(AGREE, { ...LATE_FEES, waiting: 'too' });
              assert.equal((await done(at))?.state, 'done');
            },
          );

          await t.test(
            'nobody takes, counts or signs outside of a lease',
            async () => {
              const at = await agreed();
              for (const text of [
                "SELECT answer FROM platform.standing_yes_take($1::uuid,'x','x')",
                'SELECT platform.standing_yes_count($1::uuid)',
              ])
                await assert.rejects(
                  w.asOwner(text, [at]).then((rows) => {
                    if (J(rows).includes('refused')) throw new Error('refused');
                  }),
                );
              const later = await w.prepare(AGREE, LATE_FEES);
              await assert.rejects(
                pool.query(
                  "UPDATE platform.standing_authorities SET state='live', granted_at=now(), proof_id=gen_random_uuid() WHERE authority_id=$1",
                  [later],
                ),
                /standing\.proofRequired|foreign key/u,
              );
              for (const table of [
                'standing_yes_terms',
                'standing_yes_days',
                'standing_yes_sums',
                'standing_yes_asks',
                'standing_stops',
              ])
                await assert.rejects(
                  w.asOwner(`SELECT * FROM platform.${table}`, []),
                  /permission denied/u,
                  table,
                );
              assert.equal((await done(at))?.state, 'done');
            },
          );

          await t.test(
            'the counter only grows, and its day is one row',
            async () => {
              await assert.rejects(
                pool.query('UPDATE platform.standing_yes_days SET n=0'),
                /standingYes\.onlyGrows/u,
              );
              await assert.rejects(
                pool.query('UPDATE platform.standing_yes_sums SET sum=0'),
                /standingYes\.onlyGrows/u,
              );
              await assert.rejects(
                pool.query('DELETE FROM platform.standing_yes_days'),
              );
              await assert.rejects(
                pool.query('UPDATE platform.standing_yes_terms SET most_one=1'),
              );
            },
          );

          await t.test(
            'what is taken and not counted does not commit, and after the count nothing is written',
            async () => {
              const at = await agreed('6');
              const lease = (await w.lease())!;

              await assert.rejects(
                asRobot(lease, async (client, digest) => {
                  const { rows } = await client.query<{ answer: string }>(
                    'SELECT answer FROM platform.standing_yes_take($1,$2,$3)',
                    [at, digest, await w.line(AGREE)],
                  );
                  assert.equal(rows[0]?.answer, 'taken', J(rows));
                  // Another operation, another key and another record.
                  for (const [action, key] of [
                    [CHANGE, at],
                    [AGREE, randomUUID()],
                  ])
                    await assert.rejects(
                      (async () => {
                        await client.query('SAVEPOINT s');
                        try {
                          await client.query(
                            `INSERT INTO platform.semantic_operation_receipts (tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,input_digest,mutation_result,invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id)
                             SELECT p.tenant_id,p.environment_id,p.answered_by,gen_random_uuid(),'x',$2,$3,'x','{}',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()
                               FROM platform.workflow_proposals p WHERE p.proposal_id=$1`,
                            [at, action, key],
                          );
                        } finally {
                          await client.query('ROLLBACK TO SAVEPOINT s');
                        }
                      })(),
                      /standing\.otherRequest|permission denied/u,
                    );
                  await client.query('SELECT platform.standing_yes_count($1)', [
                    at,
                  ]);
                }),
                /standingYes\.nothingDone/u,
              );
              assert.equal(await w.status(at), 'open');
              assert.equal((await w.answer(lease)).kind, 'done');
            },
          );

          await t.test('the program changes: a new yes is needed', async () => {
            await w.automate(program('It is high time.'));
            const at = await agreed();
            const seen = await done(at);
            assert.match(
              String(seen?.why),
              /program changed since the standing yes was signed/u,
              J(seen),
            );
            const [told] = await w.asOwner<{ stands: string; needs: boolean }>(
              "SELECT stands, needs FROM north_star_internal.standing_yes_list($1) WHERE stands<>'ended' AND stands<>'unsigned'",
              [COMPANY],
            );
            assert.deepEqual(told, { stands: 'program', needs: true });
            await w.signed(AGREE, LATE_FEES);
            assert.equal((await done(await agreed()))?.state, 'done');
          });

          await t.test(
            'a change of the design elsewhere ends nothing; one that gives the act another meaning does',
            async () => {
              await w.publish({
                kind: 'addField',
                entity: entity('quillon'),
                field: { label: 'Colour', type: 'text' },
              });
              assert.equal((await done(await agreed()))?.state, 'done');
              // A button begins to copy the amount that is counted into a bill of theirs.
              await w.publish({
                kind: 'changeSet',
                patches: [
                  {
                    kind: 'addRecordType',
                    label: 'Dunning',
                    companyOwnership: 'entityOwned',
                    fields: [
                      { label: 'Name', type: 'text' },
                      { label: 'Currency', type: 'currency' },
                      {
                        label: 'Sum',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                      },
                    ],
                  },
                  {
                    kind: 'addLink',
                    entity: entity('dunning'),
                    label: 'Zarf',
                    target: entity('zarf'),
                  },
                  {
                    kind: 'declareDocumentGeneration',
                    schemaVersion: 'v6',
                    label: 'Dun',
                    source: entity('zarf'),
                    target: {
                      kind: 'create',
                      entity: entity('dunning'),
                      backLink: relation('dunning_zarf'),
                      header: [
                        { from: field('zarf_name'), to: field('dunning_name') },
                        {
                          from: field('zarf_currency'),
                          to: field('dunning_currency'),
                        },
                        { from: FEE, to: field('dunning_sum') },
                      ],
                      repeat: 'once',
                    },
                  },
                ],
              });
              const at = await agreed();
              assert.match(
                String((await done(at))?.why),
                /The act changed since the standing yes was signed/u,
              );
              const [told] = await w.asOwner<{ stands: string }>(
                "SELECT stands FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands<>'ended' AND stands<>'unsigned'",
                [COMPANY, AGREE],
              );
              assert.equal(told?.stands, 'act');
              await w.signed(AGREE, LATE_FEES);
              assert.equal((await done(await agreed()))?.state, 'done');
            },
          );

          await t.test(
            'whoever signed loses the right, the seat, the account: everything waits for people',
            async () => {
              const NOTE = field('zarf_note');
              const terms = {
                most_count: 50,
                measure: 'none' as const,
                fields: [NOTE],
              };
              for (const [why, lose] of [
                [
                  'seat',
                  (id: string) =>
                    pool.query(
                      "UPDATE platform.current_policy_memberships m SET revoked_at=now() FROM platform.current_policy_roles r WHERE r.role_id=m.role_id AND m.principal_id=$1 AND r.role_key='staff-owner'",
                      [id],
                    ),
                ],
                [
                  'account',
                  (id: string) =>
                    pool.query(
                      "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
                      [id],
                    ),
                ],
                // Last: it is taken from every role that whoever signed holds.
                [
                  'right',
                  (id: string) =>
                    pool.query(
                      "UPDATE platform.current_policy_permission_grants g SET revoked_at=now() FROM platform.current_policy_memberships m WHERE m.role_id=g.role_id AND m.principal_id=$1 AND g.permission_id LIKE '%custom_zarf_update'",
                      [id],
                    ),
                ],
              ] as const) {
                const who = await signedIn(pool, w.scopeOf);
                await w.mayAll(who.principalId);
                const id = await w.prepare(CHANGE, terms, { who });
                await w.sign(id, who);
                const zarf = await w.zarf('1');
                assert.equal(
                  (await done(await w.nudge('note', zarf, why)))?.state,
                  'done',
                  why,
                );
                const lost = await w.nudge('note', zarf, 'after');
                await lose(who.principalId);
                assert.deepEqual(await stands(id), {
                  state: 'suspended',
                  stop_reason: why,
                });
                assert.equal(await done(lost), undefined);
                assert.equal(await w.status(lost), 'open');
                await w.byPerson(lost);
                assert.equal((await w.read(zarf))[NOTE], 'after');
              }
            },
          );

          await t.test('a yes ends with its last day', async () => {
            await w.signed(CHANGE, {
              most_count: 5,
              measure: 'none',
              fields: [field('zarf_note')],
              last_day: '2020-01-31',
            });
            const at = await w.nudge('note', await w.zarf('1'), 'late');
            assert.match(String((await done(at))?.why), /ended on 2020-01-31/u);
          });

          await t.test(
            'its day is the company’s, whatever the clock of the server says',
            async () => {
              const { rows } = await pool.query<{ same: boolean }>(
                `SELECT north_star_internal.standing_yes_day($1,$2,$3)=(now() AT TIME ZONE 'America/Edmonton')::date AS same`,
                [w.tenantId, w.environmentId, COMPANY],
              );
              assert.equal(rows[0]?.same, true);
            },
          );
          await t.test(
            'an act that begins to need an approval is never done by itself',
            async () => {
              await w.publish({
                kind: 'requireApproval',
                entity: entity('zarf'),
                action: 'Agree',
              });
              const [told] = await w.asOwner<{ stands: string }>(
                "SELECT stands FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands<>'ended' AND stands<>'unsigned'",
                [COMPANY, AGREE],
              );
              assert.equal(told?.stands, 'act');
              assert.equal(await w.pass(), 0);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
