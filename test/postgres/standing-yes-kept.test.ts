// postgres-suite: postgres-942 (estimate 200 s)
/**
 * STANDING-YES-1, slice 2, on PostgreSQL: what the words of a program are worth, what
 * the list tells somebody from whom the company keeps the amount, what is written
 * after the count, a type that goes, and a store with a real sign-in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  AGREE,
  FEE,
  J,
  LATE_FEES,
  program,
  standingYesWorld,
} from '../helpers/standing-yes-world.js';
import { entity } from '../helpers/workflow-flow-world.js';

const BENCH = [
  ['nudge', 'read'],
  ['zarf', 'read'],
  ['zarf', 'action_agree'],
] as const;
const ROLES = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'bench',
      label: 'Bench',
      applicationPermissions: BENCH.map(
        ([type, act]) => `northstar.app:permission.custom_${type}_${act}`,
      ).sort(),
    },
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'bench',
    entity: entity('zarf'),
    hiddenFields: [FEE],
  },
];

test(
  'the amount is the act’s own, and told only to who may read it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes-kept',
      async ({ connection, pool }) => {
        const w = await standingYesWorld(
          connection,
          pool,
          'standing-kept',
          ROLES,
        );
        const agreed = async (fee: string) =>
          w.nudge('agree', await w.zarf(fee));
        try {
          await w.automate(program('It is only 5.00 CAD.'));
          await w.signed(AGREE, LATE_FEES);
          await t.test(
            'the program says 5.00 and the record says 340.00: a person is asked, and only who reads the amount is told it',
            async () => {
              const at = await agreed('340');
              await w.pass();
              const said = await w.ask(at);
              assert.equal(said?.state, 'waits', J(said));
              assert.match(String(said?.why), /340\.00 is above 200\.00/u);
              assert.equal(await w.done(at), 0);
              const whole = await w.as('manager', (answers, view) =>
                answers.whyAsked(view, at),
              );
              assert.match(String(whole), /340\.00/u);
              const bench = await w.person('bench', BENCH, 'bench');
              const told = await bench((answers, view) =>
                answers.whyAsked(view, at),
              );
              assert.ok(told, 'they are told that a person is asked');
              assert.doesNotMatch(told, /340/u);
            },
          );
          await t.test(
            'what is written once the act was counted undoes the act',
            async () => {
              const at = await agreed('7');
              const lease = (await w.lease())!;
              // A page server that somebody took over writes one receipt more, as soon as
              // the database has looked at the act.
              await pool.query(`
                CREATE FUNCTION public.one_more() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                  INSERT INTO platform.semantic_operation_receipts
                    SELECT (jsonb_populate_record(r, jsonb_build_object('invocation_id',gen_random_uuid(),'idempotency_key',gen_random_uuid()))).*
                      FROM platform.semantic_operation_receipts r WHERE r.idempotency_key=NEW.proposal_id::text;
                  RETURN NULL; END $$;
                CREATE TRIGGER one_more AFTER UPDATE ON platform.standing_yes_asks FOR EACH ROW
                  WHEN (OLD.state='leased' AND NEW.state='done') EXECUTE FUNCTION public.one_more();`);
              const end = await w.answer(lease);
              await pool.query(
                'DROP TRIGGER one_more ON platform.standing_yes_asks; DROP FUNCTION public.one_more();',
              );
              assert.equal(end.kind, 'waits', J(end));
              assert.match(
                String(w.faults.splice(0)),
                /standing\.afterTheCount/u,
              );
              assert.equal(await w.done(at), 0);
              assert.equal((await w.answer(lease)).kind, 'done');
            },
          );
          await t.test(
            'the type goes in an upgrade: nothing is done, and the owner reads it',
            async () => {
              await agreed('8');
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                // The live release, as it is without this type and its acts.
                await client.query(
                  `UPDATE platform.release_artifact_blobs b
                      SET canonical_bytes=x.now, byte_length=octet_length(x.now)
                     FROM (SELECT k.content_hash, convert_to((w.was || jsonb_build_object('operations',(SELECT coalesce(jsonb_agg(o),'[]') FROM jsonb_array_elements(w.was->'operations') o WHERE NOT o::text LIKE '%custom\\_zarf%')))::text,'UTF8') AS now
                             FROM platform.active_release_pointers p JOIN platform.tenant_release_projection_links l USING (tenant_id,environment_id,release_id)
                             JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
                             JOIN platform.release_artifact_blobs k ON k.content_hash=c.chunk_hash
                             CROSS JOIN LATERAL (SELECT convert_from(k.canonical_bytes,'UTF8')::jsonb AS was) w
                            WHERE l.projection_family_id='northstar.compiler:projection-family.operation-catalog') x
                    WHERE b.content_hash=x.content_hash`,
                );
                await client.query('DELETE FROM platform.standing_yes_checked');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)",
                  [w.tenantId, w.environmentId, w.owner.principalId],
                );
                const { rows: claimed } = await client.query(
                  'SELECT proposal_id FROM platform.standing_yes_claim()',
                );
                assert.deepEqual(claimed, []);
                const { rows: listed } = await client.query<{
                  stands: string;
                  needs: boolean;
                }>(
                  "SELECT stands, needs FROM north_star_internal.standing_yes_list((SELECT company_id FROM platform.standing_authorities WHERE state='live' AND asker IS NOT NULL)) WHERE stands<>'ended'",
                );
                assert.deepEqual(listed, [{ stands: 'act', needs: true }]);
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
              assert.equal(await w.pass(), 1);
              assert.deepEqual(w.faults, []);
            },
          );
          await t.test(
            'closed in a signed-in store by a word of its own',
            async () => {
              const at = await agreed('9');
              const lease = (await w.lease())!;
              const later = await w.prepare(AGREE, LATE_FEES);
              const offered = async () =>
                (await w.signing.identity.decisionKinds()).filter(({ kind }) =>
                  kind.startsWith('standingYes'),
                ).length;
              assert.equal(await offered(), 2);
              await pool.query(`DO $$ BEGIN
                SET LOCAL session_replication_role='replica';
                DELETE FROM north_star_internal.staff_store_mode;
                INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('pilot'); END $$`);
              assert.equal(await offered(), 0);
              await assert.rejects(w.sign(later));
              await assert.rejects(
                w.prepare(AGREE, LATE_FEES),
                /standingYes\.closed/u,
              );
              assert.equal((await w.answer(lease)).kind, 'waits');
              assert.equal(await w.lease(), null);
              assert.equal(await w.done(at), 0);
              assert.equal(await w.status(at), 'open');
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
