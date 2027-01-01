// postgres-suite: postgres-880 (estimate 330 s)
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
  REFUSE,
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
              const zarf = await w.zarf('6');
              const at = await w.nudge('agree', zarf);
              const lease = (await w.lease())!;

              await assert.rejects(
                asRobot(lease, async (client, digest) => {
                  const { rows } = await client.query<{ answer: string }>(
                    'SELECT answer FROM platform.standing_yes_take($1,$2,$3)',
                    [at, digest, await w.line(AGREE)],
                  );
                  assert.equal(rows[0]?.answer, 'taken', J(rows));
                  // Fixed values, so that nothing but the guard itself can refuse them.
                  const insert = (
                    table: string,
                    row: Readonly<Record<string, unknown>>,
                  ) => {
                    const all = {
                      tenant_id: w.tenantId,
                      environment_id: w.environmentId,
                      ...row,
                    };
                    return client.query(
                      `INSERT INTO platform.${table} (${Object.keys(all).join(',')}) VALUES (${Object.keys(
                        all,
                      )
                        .map((_, k) => `$${String(k + 1)}`)
                        .join(',')})`,
                      Object.values(all),
                    );
                  };
                  const STAGE = field('zarf_name');
                  const receipt = (action: string, key: string) => () =>
                    insert('semantic_operation_receipts', {
                      action_id: action,
                      idempotency_key: key,
                    });
                  const audit = (action: string) => () =>
                    insert('trust_action_invocations', {
                      action_id: action,
                      outcome: 'SUCCEEDED',
                    });
                  const change =
                    (type: string, record: string, changed: string) => () =>
                      insert('trust_business_change_documents', {
                        action_id: AGREE,
                        record_type: type,
                        record_id: record,
                        changes: J([{ fieldId: changed.replace(':', '.') }]),
                      });
                  for (const [why, write, words] of [
                    [
                      'another operation is kept',
                      receipt(CHANGE, at),
                      /standing\.otherRequest/u,
                    ],
                    [
                      'under another key',
                      receipt(AGREE, randomUUID()),
                      /standing\.otherRequest/u,
                    ],
                    [
                      'another operation is done',
                      audit(CHANGE),
                      /standing\.otherStep/u,
                    ],
                    [
                      'on another record',
                      change(entity('zarf'), randomUUID(), STAGE),
                      /standing\.otherRecord/u,
                    ],
                    [
                      'on another type',
                      change(entity('outing'), zarf, STAGE),
                      /standing\.otherRecord/u,
                    ],
                    [
                      'in another field than a move writes',
                      change(entity('zarf'), zarf, FEE),
                      /standing\.otherField/u,
                    ],
                  ] as const) {
                    await client.query('SAVEPOINT s');
                    await assert.rejects(write(), words, why);
                    await client.query('ROLLBACK TO SAVEPOINT s');
                  }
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

          await t.test(
            'an act that nobody counted, another figure and other words undo the act',
            async () => {
              const [table] = (
                await pool.query<{
                  name: string;
                  id: string;
                  fee: string;
                  reason: string;
                }>(
                  `SELECT x->>'physicalTableName' AS name, x#>>'{recordIdentity,column}' AS id,
                          (SELECT k->>'physicalName' FROM jsonb_array_elements(x->'columns') k WHERE k->>'canonicalFieldId'=$4) AS fee,
                          (SELECT k->>'physicalName' FROM jsonb_array_elements(x->'columns') k WHERE k->>'canonicalFieldId'=$5) AS reason
                     FROM platform.active_release_pointers p, LATERAL jsonb_array_elements(north_star_internal.workflow_release_projection($1,$2,p.release_id,'storage-target')->'entities') x
                    WHERE (p.tenant_id,p.environment_id)=($1,$2) AND x->>'entityId'=$3`,
                  [
                    w.tenantId,
                    w.environmentId,
                    entity('zarf'),
                    FEE,
                    field('zarf_reason'),
                  ],
                )
              ).rows;
              /** With the database changed as a page server could never change it, which is
               * what each of these stands for: what it does behind the count is seen. */
              const spoiled = async (
                at: string,
                spoil: string,
                mend: string,
                words: RegExp,
              ) => {
                const lease = (await w.lease())!;
                assert.equal(lease.proposalId, at);
                await pool.query(spoil);
                const end = await w.answer(lease);
                await pool.query(mend);
                const said = w.faults.splice(0).map(String).join(' ');
                assert.ok(end.kind === 'waits', J(end));
                assert.match(`${end.why} ${said}`, words);
                assert.equal(await w.done(at), 0);
                assert.equal(await w.status(at), 'open');
                assert.equal((await w.answer(lease)).kind, 'done');
              };
              const [count] = (
                await pool.query<{ said: string }>(
                  "SELECT pg_get_functiondef('platform.standing_yes_count(uuid)'::regprocedure) AS said",
                )
              ).rows;
              await spoiled(
                await agreed('6'),
                `CREATE OR REPLACE FUNCTION platform.standing_yes_count(proposal uuid) RETURNS TABLE (counted boolean, why text, plainly text, day_full boolean)
                   LANGUAGE sql AS $$ SELECT true,NULL::text,NULL::text,false $$`,
                count!.said,
                /was not counted/u,
              );
              const later = (when: string, set: string) =>
                [
                  `CREATE FUNCTION public.spoil() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
                     SET LOCAL session_replication_role='replica';
                     UPDATE north_star_module.${table!.name} SET ${set} WHERE ${table!.id}::text IN (SELECT p.record_id::text FROM platform.workflow_proposals p JOIN platform.standing_yes_asks q USING (proposal_id) WHERE q.state IN ('leased','done') AND p.taken_xid=pg_current_xact_id());
                     SET LOCAL session_replication_role='origin';
                     RETURN NULL; END $$;
                   CREATE TRIGGER zz_spoil AFTER ${when} EXECUTE FUNCTION public.spoil();`,
                  `DROP TRIGGER zz_spoil ON ${when.split(' ON ')[1]!.split(' ')[0]!}; DROP FUNCTION public.spoil();`,
                ] as const;
              await spoiled(
                await agreed('6'),
                ...later(
                  "UPDATE ON platform.standing_yes_asks FOR EACH ROW WHEN (NEW.state='done')",
                  `${table!.fee}='5000'`,
                ),
                /amount changed while it was done/u,
              );
              await w.signed(REFUSE, {
                most_count: 5,
                measure: 'none',
                fixed: { [field('zarf_reason')]: 'It came too late.' },
              });
              await spoiled(
                await w.nudge('refuse', await w.zarf('6')),
                ...later(
                  'INSERT ON platform.trust_business_change_documents FOR EACH ROW',
                  `${table!.reason}='We just like to.'`,
                ),
                /Other words than the signed ones/u,
              );
            },
          );

          await t.test(
            'what an owner signs is called as the design calls it, whatever the pages send',
            async () => {
              const id = await w.prepare(AGREE, LATE_FEES);
              const { terms } = await w.signing.review(w.owner, COMPANY, id);
              const said = J(terms);
              assert.match(said, /Let “nudges” do this by itself: Agree/u);
              assert.match(said, /Agree, on Zarf/u);
              assert.match(said, /By the amount “Fee”/u);
              assert.doesNotMatch(said, /Reminders|Add a note|Memo/u);
              await w.asOwner('SELECT platform.standing_authority_end($1)', [
                id,
              ]);
            },
          );

          await t.test('a robot never says no', async () => {
            const at = await agreed('6');
            const lease = (await w.lease())!;
            const [answer] = (
              (await asRobot(lease, (client, digest) =>
                client.query<{ said: string }>(
                  "SELECT platform.workflow_decline_proposal($1,$2,'No.') AS said",
                  [at, digest],
                ),
              )) as { rows: { said: string }[] }
            ).rows;
            assert.equal(answer?.said, 'refused');
            assert.equal(await w.status(at), 'open');
            assert.equal((await w.answer(lease)).kind, 'done');
          });

          await t.test(
            'two owners who signed at once cannot let one program fill in what the other yes counts by',
            async () => {
              const [counts] = await w.asOwner<{ id: string }>(
                "SELECT authority_id::text AS id FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands='on'",
                [COMPANY, AGREE],
              );
              const put = (state: string) =>
                pool.query(
                  `BEGIN; SET LOCAL session_replication_role=replica; UPDATE platform.standing_authorities SET state='${state}', stopped_at=${state === 'live' ? 'NULL' : 'now()'}, stop_reason=${state === 'live' ? 'NULL' : "'seat'"} WHERE authority_id='${counts!.id}'; COMMIT;`,
                );
              await put('suspended');
              await w.signed(CHANGE, { ...LATE_FEES, fields: [FEE] });
              await put('live');
              const zarf = await w.zarf('6');
              for (const at of [
                await w.nudge('fee', zarf, '7'),
                await agreed('6'),
              ])
                assert.match(
                  String((await done(at))?.why),
                  /Another standing yes counts by what this one fills in/u,
                );
              // Neither reads as if it did anything.
              assert.deepEqual(
                await w.asOwner(
                  "SELECT stands, needs FROM north_star_internal.standing_yes_list($1) WHERE stands NOT IN ('ended','unsigned') AND act IN ($2,$3)",
                  [COMPANY, AGREE, CHANGE],
                ),
                [
                  { stands: 'crosses', needs: true },
                  { stands: 'crosses', needs: true },
                ],
              );
              await w.end(CHANGE);
              assert.equal((await done(await agreed()))?.state, 'done');
            },
          );

          await t.test(
            'words longer than a signature holds are refused by a word of their own',
            () =>
              assert.rejects(
                w.prepare(REFUSE, {
                  most_count: 1,
                  measure: 'none',
                  fields: [],
                  fixed: { [field('zarf_reason')]: 'x'.repeat(7_950) },
                }),
                /standingYes\.tooManyWords/u,
              ),
          );

          await t.test(
            'which emails start a program is part of what was signed, and so is whatever is new',
            async () => {
              const client = await pool.connect();
              const now = async () =>
                (
                  await client.query<{ digest: string }>(
                    "SELECT north_star_internal.standing_program_digest($1,$2,$3,'workflow:nudges') AS digest",
                    [w.tenantId, w.environmentId, COMPANY],
                  )
                ).rows[0]!.digest;
              try {
                await client.query(
                  'BEGIN; SET LOCAL session_replication_role=replica',
                );
                const mail = async (from: string) => {
                  await client.query(
                    `UPDATE platform.workflow_definitions SET event_type='northstar.runtime:event.mail-received', record_type=NULL, mail=jsonb_build_object('from',$1::text) WHERE workflow_id='nudges'`,
                    [from],
                  );
                  return now();
                };
                const one = await mail('parts@supplier.test');
                assert.notEqual(await mail('anybody'), one);
                assert.equal(await mail('parts@supplier.test'), one);
                // A column of tomorrow counts as soon as it says something; an engine that
                // was built anew does not.
                await client.query(
                  'ALTER TABLE platform.workflow_definitions ADD COLUMN tomorrow text',
                );
                assert.equal(await now(), one);
                await client.query(
                  "UPDATE platform.workflow_definitions SET engine_build='another'",
                );
                assert.equal(await now(), one);
                await client.query(
                  "UPDATE platform.workflow_definitions SET tomorrow='more'",
                );
                assert.notEqual(await now(), one);
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            },
          );

          await t.test(
            'what a program would like is told to the owner, and is no change of the program',
            async () => {
              const wish = {
                act: AGREE,
                because: 'It is the same fee every time.',
                aDay: 3,
              };
              // The very same program, before and after.
              const made = program();
              await w.automate(made);
              await w.signed(AGREE, LATE_FEES);
              assert.equal((await done(await agreed()))?.state, 'done');
              await w.automate({ ...made, wishes: [wish] });
              assert.equal((await done(await agreed()))?.state, 'done');
              const askers = await w.asOwner<{
                asker: string;
                wishes: unknown;
              }>('SELECT asker, wishes FROM platform.standing_yes_askers($1)', [
                COMPANY,
              ]);
              assert.deepEqual(askers, [
                { asker: 'workflow:nudges', wishes: [wish] },
              ]);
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
              const [told] = await w.asOwner<{
                changed: string;
                stands: string;
              }>(
                "SELECT stands, changed FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands<>'ended' AND stands<>'unsigned'",
                [COMPANY, AGREE],
              );
              // And where it was, in words.
              assert.deepEqual(told, {
                stands: 'act',
                changed: 'a button copies it into what it makes',
              });
              await w.signed(AGREE, LATE_FEES);
              assert.equal((await done(await agreed()))?.state, 'done');
            },
          );

          await t.test(
            'a move with something to say waits for a person, and one that says nothing is done',
            async () => {
              await w.publish({
                kind: 'addLink',
                entity: entity('zarf'),
                label: 'Twin',
                target: entity('zarf'),
              });
              await w.signed(AGREE, LATE_FEES);
              assert.equal(
                (await done(await agreed('5')))?.state,
                'done',
                J(w.faults),
              );
              await w.publish({
                kind: 'guardMove',
                entity: entity('zarf'),
                action: 'Agree',
                requires: {
                  kind: 'linkedIn',
                  link: relation('zarf_twin'),
                  states: ['Agreed'],
                  whenEmpty: 'allow',
                },
                otherwise: 'warn',
              });
              await w.signed(AGREE, LATE_FEES);
              assert.equal(
                (await done(await agreed('5')))?.state,
                'done',
                J(w.faults),
              );
              const twin = await w.zarf('5', {}, { twin: await w.zarf('5') });
              const second = await w.nudge('agree', twin);
              const seen = await done(second);
              assert.deepEqual(
                [seen?.state, seen?.why],
                [
                  'waits',
                  'There is a warning that somebody has to read first.',
                ],
              );
              assert.equal(await w.status(second), 'open');
              // Whoever may not press it is told nothing on a page. With nobody at the
              // review that is a reason to wait, and never silence.
              const nobody = await signedIn(pool, w.scopeOf, false);
              const view = await w.viewOf(nobody);
              const warned = (nobodyReads: boolean) =>
                w.host.operationGateway.previewMoveWarnings(
                  view as never,
                  AGREE,
                  twin,
                  COMPANY,
                  [],
                  undefined,
                  nobodyReads,
                );
              assert.deepEqual(await warned(false), []);
              assert.equal((await warned(true)).length, 1);
              await w.byPerson(second);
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

          await t.test(
            'an owner takes the role of the workflow away: what it had asked for is done, and it asks for nothing more',
            async () => {
              await w.signed(AGREE, LATE_FEES);
              const asked = await agreed();
              // As `workflow_role_consume` leaves it: the last choice that was signed is none.
              const past = (statement: string) =>
                pool.query(
                  `BEGIN; SET LOCAL session_replication_role=replica; ${statement}; COMMIT;`,
                );
              await past(
                `INSERT INTO platform.workflow_roles (tenant_id,environment_id,company_id,workflow_id,chosen_by,proof_id,signed_at)
                   VALUES ('${w.tenantId}','${w.environmentId}','${COMPANY}','nudges','${w.owner.principalId}',gen_random_uuid(),clock_timestamp())`,
              );
              const ends = await done(asked);
              assert.equal(ends?.state, 'done', J(ends));
              await assert.rejects(agreed(), /nothing was prepared/u);
              const [told] = await w.asOwner<{ stands: string }>(
                "SELECT stands FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands NOT IN ('ended','unsigned')",
                [COMPANY, AGREE],
              );
              assert.equal(told?.stands, 'live');
              await past('DELETE FROM platform.workflow_roles');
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
