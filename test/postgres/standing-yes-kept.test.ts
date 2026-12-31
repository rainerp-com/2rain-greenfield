// postgres-suite: postgres-961 (estimate 215 s)
/**
 * STANDING-YES-1, slice 2, on PostgreSQL: what the words of a program are worth, what
 * the list tells somebody from whom the company keeps the amount, what is written
 * after the count, a type that goes, and a store with a real sign-in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { changedLately } from '../../packages/postgres-provider/src/field-changed.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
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
import { CLOSES, type Row } from '../helpers/standing-design.js';
import { entity, field } from '../helpers/workflow-flow-world.js';

/** Only what the first of `CLOSES` adds to a design is taken from this one. */
const HOLDS: Row = { operations: [] };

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
            'history tells the amount, the limits and the sum of the day only to who reads the field',
            async () => {
              const recordId = await w.zarf('85');
              const at = await w.nudge('agree', recordId);
              await w.pass();
              assert.equal(await w.status(at), 'done', J(await w.ask(at)));
              const told = (_: unknown, view: never) =>
                w.runtime
                  .recordChanges(view, COMPANY, {
                    entityId: entity('zarf'),
                    recordId,
                  })
                  .then(J);
              const whole = await w.as('manager', told as never);
              assert.match(
                String(whole),
                /by itself, under the standing yes .+ CAD 200\.00 each, and CAD 1,500\.00 and 20 a day\. This one: CAD 85\.00/u,
              );
              const bench = await w.person('bench2', BENCH, 'bench');
              const less = String(await bench(told as never));
              assert.match(less, /by itself, under the standing yes/u);
              assert.match(less, /an amount that you may not read/u);
              assert.doesNotMatch(less, /85\.00|200\.00|1,500/u);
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
                      FROM platform.semantic_operation_receipts r WHERE r.idempotency_key::text=NEW.proposal_id::text;
                  RETURN NULL; END $$;
                CREATE TRIGGER one_more AFTER UPDATE ON platform.standing_yes_asks FOR EACH ROW
                  WHEN (OLD.state='leased' AND NEW.state='done') EXECUTE FUNCTION public.one_more();`);
              const end = await w.answer(lease);
              await pool.query(
                'DROP TRIGGER one_more ON platform.standing_yes_asks; DROP FUNCTION public.one_more();',
              );
              assert.ok(end.kind === 'waits', J(end));
              assert.match(end.why, /after it was counted/u);
              assert.equal(await w.done(at), 0);
              assert.equal((await w.answer(lease)).kind, 'done');
            },
          );
          await t.test(
            'whoever meets its act is told of the program, never that the owner did it',
            async () => {
              const NOTE = field('zarf_note');
              await w.signed(CHANGE, {
                most_count: 5,
                measure: 'none',
                fields: [NOTE],
              });
              const recordId = await w.zarf('4');
              const note = await w.nudge('note', recordId, 'late');
              await w.pass();
              assert.equal(await w.status(note), 'done', J(await w.ask(note)));
              const lately = await withTrustedRequestTransaction(
                w.runtimePool,
                w.owner.context,
                (client) =>
                  changedLately(client, {
                    entityId: entity('zarf'),
                    recordId,
                    fieldId: NOTE,
                    days: 5,
                    permissionId: 'northstar.app:permission.custom_zarf_read',
                    company: COMPANY,
                  }),
                'read committed',
              );
              const BY = 'the program “nudges”, by itself';
              assert.deepEqual(
                lately?.changes.map(({ by }) => by),
                [BY],
              );
              const since = await w.as('manager', (_, view) =>
                w.runtime.pressTold.changedSince(
                  view,
                  COMPANY,
                  { entityId: entity('zarf'), recordId },
                  CHANGE,
                  1,
                ),
              );
              assert.deepEqual([since?.you, since?.who], [false, BY]);
            },
          );
          await t.test(
            'a rule that books at this step: the database never lets it be signed',
            async () => {
              const { rows } = await pool.query<{
                now: string | null;
                booked: string | null;
              }>(
                `SELECT north_star_internal.standing_yes_never(d,a.act,a.record_type,y) AS now,
                        north_star_internal.standing_yes_never(d||jsonb_build_object('postingRules',jsonb_build_array(jsonb_build_object('postStepId',
                          (SELECT m.move->>'transitionId' FROM north_star_internal.standing_act_of(d,a.act) m)))),a.act,a.record_type,y) AS booked
                   FROM platform.standing_authorities a JOIN platform.standing_yes_terms y USING (tenant_id,environment_id,authority_id),
                        LATERAL (SELECT platform.document_app(a.tenant_id,a.environment_id,NULL) AS d) x
                  WHERE a.state='live' AND a.act=$1`,
                [AGREE],
              );
              assert.deepEqual(rows, [
                {
                  now: null,
                  booked:
                    'another part of the application does something at this step',
                },
              ]);
            },
          );
          await t.test(
            'the form tells of every act of a program: what can be signed for, and what stays a person’s and why',
            async () => {
              // As if the live design had a hold placed at one of them, and the program
              // proposed an act of an engine as well.
              const [, , held] = CLOSES[0]!;
              const ENGINE = 'northstar.steps:act.becomeEquipment';
              const { rows: was } = await pool.query<{ text: string }>(
                "SELECT pg_get_functiondef('north_star_internal.standing_design(uuid,uuid)'::regprocedure) AS text",
              );
              const more = (held(HOLDS) as { operations: Row[] }).operations.at(
                -1,
              );
              const grants = (change: string) =>
                pool.query(`BEGIN; SET LOCAL session_replication_role=replica;
                  UPDATE platform.workflow_definitions SET grants=${change}; COMMIT;`);
              await pool.query(
                `CREATE OR REPLACE FUNCTION north_star_internal.standing_design(t uuid, e uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
                   SELECT jsonb_set(d,'{operations}',(d->'operations')||'${J(more)}'::jsonb) FROM (SELECT platform.document_app(t,e,NULL) AS d) x $$`,
              );
              await grants(
                `jsonb_set(grants,'{proposes}',(grants->'proposes')||'["${ENGINE}"]')`,
              );
              try {
                const form = await w.form();
                assert.equal(form.kind, 'ask', J(form));
                const offered = J(
                  (form as { choices?: { what?: unknown } }).choices?.what,
                );
                assert.match(offered, /nudges: Change a Zarf, on Zarf/u);
                assert.doesNotMatch(offered, /Agree/u);
                const stays = (
                  form as unknown as {
                    parts: { title?: string; rows?: string[][] }[];
                  }
                ).parts.find(({ title }) =>
                  /stay a person’s/u.test(title ?? ''),
                );
                const told = (stays?.rows ?? []).map(([one]) => one!);
                assert.ok(
                  told.some((one) =>
                    /^nudges: Agree, on Zarf: it places or frees stock that is held\.$/u.test(
                      one,
                    ),
                  ),
                  J(told),
                );
                assert.ok(
                  told.some((one) =>
                    /^nudges: .+: an act of the books, of stock or of sending is a person’s\.$/u.test(
                      one,
                    ),
                  ),
                  J(told),
                );
                assert.ok(!told.some((one) => /not there any more/u.test(one)));
              } finally {
                await pool.query(was[0]!.text);
                await grants(
                  `jsonb_set(grants,'{proposes}',(grants->'proposes')-'${ENGINE}')`,
                );
              }
            },
          );
          await t.test(
            'the type goes in an upgrade: its act is not the signed one any more, and the owner is told',
            async () => {
              await agreed('8');
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                await client.query('DELETE FROM platform.standing_yes_checked');
                // The live design, as it is without this type and its acts.
                await client.query(
                  `CREATE OR REPLACE FUNCTION north_star_internal.standing_design(t uuid, e uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
                     SELECT d || jsonb_build_object('operations',(SELECT jsonb_agg(o) FROM jsonb_array_elements(d->'operations') o WHERE o::text NOT LIKE '%custom\\_zarf%'))
                       FROM (SELECT platform.document_app(t,e,NULL) AS d) x $$`,
                );
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)",
                  [w.tenantId, w.environmentId, w.owner.principalId],
                );
                const { rows: listed } = await client.query<{
                  stands: string;
                  needs: boolean;
                }>(
                  "SELECT stands, needs FROM north_star_internal.standing_yes_list($1) WHERE stands<>'ended' ORDER BY act",
                  [COMPANY],
                );
                // Both yeses of this type, each about an act that went.
                assert.deepEqual(listed, [
                  { stands: 'act', needs: true },
                  { stands: 'act', needs: true },
                ]);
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
