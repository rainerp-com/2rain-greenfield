// postgres-suite: postgres-487 (estimate 217 s)
/**
 * ROAD-SIGNED-2, past the pages: what the login of the pages makes up is refused,
 * also while answering is shut; the worker cannot put up other answers than were
 * sent, or say that somebody else sent them; whoever answered is a maker; and
 * answers stand only as long as the request behind them does.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import type { UpgradeAnswer } from '../../packages/customization/src/upgrade-answers.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  answeringStore,
  anAnswer,
  liveBefore,
} from '../helpers/answers-signed-world.js';
import {
  answersOf,
  bakeryVersions,
  changedToFit,
  leftOut,
  text,
} from '../helpers/bakery.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';
import {
  answersRequest,
  untilAsked,
  worker,
} from '../helpers/upgrade-answers-world.js';

const AUTHOR = [
  'northstar.runtime:permission.customize_author',
  'northstar.runtime:customization.application',
] as const;
const BAKES = 'northstar.app:entity.custom_kiln';
const kilns = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Kiln',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: BAKES,
      initial: 'Cold',
      states: [
        { label: 'Cold', role: 'inProgress' },
        { label: 'Hot', role: 'success' },
      ],
      transitions: [{ from: 'Cold', to: 'Hot', label: 'Fire' }],
    },
  ],
};

test('answers are sent, prepared and approved by nobody who may not, and never others than were sent', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const store = answeringStore(f);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      const ownerHandle = await ownerSession(f);
      const owner = await enter(ownerHandle);
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      /** Somebody who may change the application, and nothing else. */
      const author = async (name: string) => {
        const principal = randomUUID();
        await pool.query(
          "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,$5,'attended','active')",
          [tenantId, environmentId, principal, randomBytes(32), name],
        );
        const roleId = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, roleId, 'author-' + roleId],
        );
        await pool.query(
          'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
          [tenantId, environmentId, roleId, ...AUTHOR],
        );
        await pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id) VALUES($1,$2,$3,gen_random_uuid(),$4)',
          [tenantId, environmentId, roleId, principal],
        );
        return {
          principal,
          context: await enter(await sessionFor(f, principal)),
          mayChange: (may: boolean) =>
            pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${may ? 'NULL' : 'clock_timestamp()'} WHERE role_id=$1`,
              [roleId],
            ),
        };
      };
      /** As the database's owner, and nothing of it stays. */
      const tried = async <T>(work: (client: pg.PoolClient) => Promise<T>) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          return await work(client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const decidable = (preparation: string) =>
        tried(
          async (client) =>
            (
              await client.query<{ terms: unknown }>(
                "SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms",
                [tenantId, environmentId, preparation],
              )
            ).rows[0]!.terms !== null,
        );
      /** By the login of the pages, with a statement of its own. */
      const madeUp = async (values: readonly unknown[]) => {
        const client = await review.runtime.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          return await client.query(
            'SELECT platform.staff_send_upgrade_answers($1,$2,$3,$4,$5,$6,$7)',
            [...values],
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const code = (is: string) => (error: unknown) => {
        const { code: said, message } = error as Error & { code: string };
        assert.equal(said, is, message);
        return true;
      };

      await store.shut();
      await store.deploy(next);
      const pass = worker(store, next);
      await pass();
      const at = await base();
      const honest = [
        tenantId,
        environmentId,
        digest(ownerHandle),
        at.pointerId,
        at.releaseId,
        at.fence,
        JSON.stringify({ ...anAnswer(), sourceReleaseId: at.releaseId }),
      ];
      // Shut: nobody is asked, and nobody sends.
      assert.equal(
        (await review.drafting.staffUpgradeAnswers(owner))?.open,
        false,
      );
      assert.equal(await review.drafting.upgradeQuestions(owner), null);
      await assert.rejects(
        madeUp(honest),
        /STAFF_ANSWERS_SHUT/u,
        'answers were taken while answering is shut',
      );

      await store.open();
      await pass();
      await untilAsked(pool);
      const questions = await review.drafting.upgradeQuestions(owner);
      assert.equal(questions?.asks.length, 2);
      const about = (label: string) =>
        questions!.asks.find(({ title }) => title.includes(label))!;
      const renamed = (label: string) =>
        answersOf(questions!, [
          leftOut(questions!, about('Crate count')),
          changedToFit(questions!, about('Tray count'), text(label)),
        ]);
      const [mine, others] = [renamed('Trays of ours'), renamed('Trays here')];
      const withOther = (place: number, value: unknown) =>
        [...honest.slice(0, 6), JSON.stringify(mine)].map((one, index) =>
          index === place ? value : one,
        );
      for (const [what, values, said] of [
        [
          'another company',
          withOther(0, randomUUID()),
          /STAFF_REVIEW_SESSION_REQUIRED/u,
        ],
        [
          'no session',
          withOther(2, randomBytes(32)),
          /STAFF_REVIEW_SESSION_REQUIRED/u,
        ],
        ['another version', withOther(4, randomUUID()), /STAFF_ANSWERS_STALE/u],
        ['an older moment', withOther(5, at.fence - 1), /STAFF_ANSWERS_STALE/u],
        [
          'a version that asks nothing',
          withOther(
            6,
            JSON.stringify({ ...mine, baseReleaseRoot: '0'.repeat(64) }),
          ),
          /STAFF_ANSWERS_STALE/u,
        ],
        [
          'in the place of others',
          withOther(6, JSON.stringify({ ...mine, instead: randomUUID() })),
          /STAFF_ANSWERS_INVALID/u,
        ],
        [
          'no answer',
          withOther(6, JSON.stringify({ ...mine, answers: [] })),
          /STAFF_ANSWERS_INVALID/u,
        ],
      ] as const)
        await assert.rejects(madeUp(values), said, what);
      for (const sql of [
        'SELECT answers FROM platform.staff_customize_review_requests',
        "UPDATE platform.staff_customize_review_requests SET answers='{}'",
        'SELECT platform.staff_answers_given(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid())',
        "SELECT platform.staff_insert_answers_preparation(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'{}','{}')",
        "SELECT platform.staff_refuse_upgrade_answers(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'X','[]')",
      ])
        await assert.rejects(review.runtime.query(sql), /permission denied/u);
      const reader = await author('Only a reader');
      await reader.mayChange(false);
      await assert.rejects(madeUp(honest.with(2, digest('nobody'))));
      await assert.rejects(
        review.drafting.staffUpgradeAnswers(reader.context),
        code('CUSTOMIZE_CHANGE_NOT_FOUND'),
        'somebody who may not change the application reads how it stands',
      );

      // Not all is answered: said at once, and nothing is sent.
      const half = await review.drafting.sendUpgradeAnswers(
        { ...mine, answers: mine.answers.slice(0, 1) },
        owner,
        at,
      );
      assert.equal('code' in half && half.code, 'CUSTOMIZE_ANSWER_MISSING');

      // Two who answer at once: one request, and the other person reads who.
      const send = (answers: typeof mine, actor = owner) =>
        review.drafting.sendUpgradeAnswers(answers, actor, at);
      const [once, twice] = await Promise.all([send(mine), send(mine)]);
      assert.deepEqual(once, twice);
      await assert.rejects(send(others), code('CUSTOMIZE_ANSWERS_WAIT'));
      const second = await author('Second author');
      await assert.rejects(
        send(mine, second.context),
        code('CUSTOMIZE_ANSWERS_WAIT'),
      );
      const seen = await review.drafting.staffUpgradeAnswers(second.context);
      assert.deepEqual(
        [seen?.asked?.name, seen?.asked?.me, seen?.mine],
        ['Pilot owner', false, null],
      );
      const { request } = await answersRequest(pool);
      assert.equal(
        await review.drafting.withdrawStaffReview(request, second.context),
        false,
        'somebody else withdrew it',
      );

      // The worker stops in the middle: the version is made and not put up yet. The
      // next pass begins again, and nothing is there twice.
      await review.activations({
        release: {
          authored: next.authored as Record<string, unknown>,
          compiled: next.envelope as unknown,
          acknowledgement: next.acknowledgement,
        },
        staging: new Map(),
        seams: {
          afterStagedStorage: () => {
            throw new Error('the worker stopped here');
          },
        },
      });
      assert.equal((await answersRequest(pool)).status, 'REQUESTED');
      // One version carries the answers, and its maker is the person who sent them.
      const madeByThem = async () => {
        const { rows } = await pool.query<{ by: string }>(
          "SELECT authored_by::text AS by FROM platform.customization_upgrades WHERE convert_from(payload,'UTF8')::jsonb ? 'answers'",
        );
        assert.equal(
          rows.length,
          1,
          'the version with the answers is not there once',
        );
        assert.equal(
          rows[0]!.by,
          owner.principalId,
          'the worker answered as itself',
        );
      };
      await madeByThem();
      await pass();
      await madeByThem();
      const asked = await answersRequest(pool);
      assert.deepEqual(
        [asked.status, asked.refusal, asked.detail],
        ['PREPARED', null, null],
        'the answers were not put up as those of the person who sent them',
      );
      const preparation = asked.preparation!;
      assert.equal(await decidable(preparation), true);
      const { rows: stored } = await pool.query<{
        by: string;
        answers: UpgradeAnswer[];
      }>(
        "SELECT authored_by AS by, convert_from(payload,'UTF8')::jsonb->'answers' AS answers FROM platform.customization_upgrades WHERE upgrade_id=$1",
        [asked.upgrade],
      );
      assert.equal(
        stored[0]!.by,
        owner.principalId,
        'the worker answered as itself',
      );

      // The worker's rows once more, for a request that says something else.
      const inserted = (change: (client: pg.PoolClient) => Promise<unknown>) =>
        tried(async (client) => {
          const token = randomUUID();
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            "UPDATE platform.staff_customize_review_requests SET status='PREPARING', claim_token=$2, preparation_id=NULL, upgrade_id=NULL WHERE request_id=$1",
            [request, token],
          );
          await change(client);
          const [receiptId, preparationId] = [randomUUID(), randomUUID()];
          const { rows } = await client.query<{ r: object; p: object }>(
            `SELECT to_jsonb(r) AS r, to_jsonb(p) AS p FROM platform.release_activation_preparations p
               JOIN platform.transition_preparation_receipts r ON r.receipt_id=p.transition_preparation_receipt_id
              WHERE p.preparation_id=$1`,
            [preparation],
          );
          await client.query(
            'UPDATE platform.release_activation_preparations SET reviewed_diff=NULL,reviewed_counted=NULL WHERE preparation_id=$1',
            [preparation],
          );
          await client.query(
            'UPDATE north_star_internal.module_storage_generations SET preparation_id=$2 WHERE preparation_id=$1',
            [preparation, preparationId],
          );
          await client.query('SET LOCAL session_replication_role = origin');
          return (
            await client.query<{ outcome: string }>(
              'SELECT platform.staff_insert_answers_preparation($1,$2,$3,$4,$5,$6,$7) AS outcome',
              [
                tenantId,
                environmentId,
                request,
                token,
                asked.upgrade,
                { ...rows[0]!.r, receipt_id: receiptId },
                {
                  ...rows[0]!.p,
                  preparation_id: preparationId,
                  transition_preparation_receipt_id: receiptId,
                },
              ],
            )
          ).rows[0]!.outcome;
        });
      assert.equal(await inserted(async () => undefined), 'PREPARED');
      const sentInstead = (answers: unknown) => (client: pg.PoolClient) =>
        client.query(
          'UPDATE platform.staff_customize_review_requests SET answers=$2 WHERE request_id=$1',
          [request, canonicalize(answers as never)],
        );
      for (const [what, answers] of [
        ['another name was sent', others],
        [
          'one answer more was sent',
          {
            ...mine,
            answers: [
              ...mine.answers,
              { ...mine.answers[0]!, patchId: randomUUID() },
            ],
          },
        ],
        [
          'one answer less was sent',
          { ...mine, answers: mine.answers.slice(1) },
        ],
      ] as const)
        await assert.rejects(
          inserted(sentInstead(answers)),
          /STAFF_REVIEW_ROWS_MISMATCH/u,
          'the worker put up other answers than were sent: ' + what,
        );
      await assert.rejects(
        inserted((client) =>
          client.query(
            'UPDATE platform.staff_customize_review_requests SET principal_id=$2 WHERE request_id=$1',
            [request, second.principal],
          ),
        ),
        /STAFF_REVIEW_ROWS_MISMATCH/u,
        'the worker put up answers of somebody else',
      );
      assert.equal(
        await inserted((client) =>
          client.query(
            'UPDATE platform.staff_customize_review_requests SET expected_fence=expected_fence-1 WHERE request_id=$1',
            [request],
          ),
        ),
        'STALE',
      );

      // Whoever answered does not say yes while somebody else can.
      const approver = await anotherApprover(pool, realm);
      const read = (principal: string, prep = preparation) =>
        tried((client) =>
          client.query(
            "SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)",
            [tenantId, environmentId, principal, prep],
          ),
        );
      const separate = /decision requires a separate approver/u;
      await assert.rejects(
        read(owner.principalId),
        separate,
        'whoever answered could approve it',
      );
      assert.equal((await read(approver)).rowCount, 1);

      // Withdrawn: nobody decides it any more, and it is asked again. The very same
      // answers of somebody else come to the same row, and both are makers.
      assert.equal(
        await review.drafting.withdrawStaffReview(request, owner),
        true,
      );
      assert.equal(
        await decidable(preparation),
        false,
        'withdrawn, and still offered',
      );
      await pass();
      await untilAsked(pool);
      assert.equal((await send(mine, second.context)).status, 'sent');
      await pass();
      const again = await answersRequest(pool);
      assert.deepEqual(
        [again.status, again.person, again.upgrade],
        ['PREPARED', second.principal, asked.upgrade],
      );
      for (const maker of [owner.principalId, second.principal]) {
        await assert.rejects(
          read(maker, again.preparation!),
          separate,
          'somebody who sent these answers could approve them',
        );
        assert.equal(
          (
            await pool.query<{ made: boolean }>(
              'SELECT north_star_internal.staff_upgrade_made_by($1,$2,$3,$4) AS made',
              [tenantId, environmentId, again.upgrade, maker],
            )
          ).rows[0]!.made,
          true,
          'the row of the approval would not ask again',
        );
      }

      // OWNER-WHEN-STUCK-1: where nobody is left who made no part of it, the owner
      // decides. The row names the owner alone, who sent the answers first; the
      // other sender can approve new versions now, and is no one to wait for.
      const { rows: byName } = await pool.query<{ author: string }>(
        'SELECT authored_by::text AS author FROM platform.customization_upgrades WHERE upgrade_id=$1',
        [again.upgrade],
      );
      assert.deepEqual(byName, [{ author: owner.principalId }]);
      const stuck = (principal: string, others: boolean) =>
        tried(async (client) => {
          const { rows: people } = await client.query<{
            person: string;
            can: boolean;
          }>(
            `SELECT a.principal_id AS person, coalesce((SELECT v.eligible FROM platform.release_approver_eligibility_events v
                WHERE (v.tenant_id,v.principal_id)=(a.tenant_id,a.principal_id) ORDER BY v.policy_version DESC LIMIT 1),false) AS can
               FROM platform.staff_accounts a WHERE a.tenant_id=$1 AND a.principal_id<>$2::uuid`,
            [tenantId, owner.principalId],
          );
          for (const { person, can } of people) {
            const may =
              person === second.principal || (others && person === approver);
            if (may !== can)
              await client.query(
                'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
                [tenantId, person, may, owner.principalId, randomUUID()],
              );
          }
          return client
            .query<{ own: { reason: string; makers: unknown } }>(
              "SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)->'ownApproval' AS own",
              [tenantId, environmentId, principal, again.preparation],
            )
            .then(
              ({ rows: [row] }) => [row!.own.reason, row!.own.makers],
              (error: { detail?: string }) => error.detail,
            );
        });
      assert.deepEqual(
        await stuck(owner.principalId, false),
        [
          'owner-when-stuck',
          [{ person: second.principal, name: 'Second author' }],
        ],
        'the owner waits for somebody who sent the same answers',
      );
      assert.equal(
        await stuck(second.principal, false),
        'the owner can decide',
        'somebody who sent these answers is not told who can approve them',
      );
      assert.equal(
        await stuck(owner.principalId, true),
        'another approver can now decide',
        'the owner approved while somebody who made no part could',
      );

      // Whoever answered may not change the application any more.
      await second.mayChange(false);
      assert.equal(
        await decidable(again.preparation!),
        false,
        'answers of somebody who may not change the application any more',
      );
      await second.mayChange(true);
      assert.equal(await decidable(again.preparation!), true);

      // What answers ask of whoever gives them, on two designs that lost an
      // approval between them: only the owner's seat may.
      const { rows: designs } = await pool.query<{ release: string }>(
        `SELECT s.activated_release_id::text AS release FROM platform.release_activation_swap_receipts s
          WHERE tenant_id=$1 ORDER BY fence`,
        [tenantId],
      );
      const [withoutYes, withYes] = designs
        .slice(-4, -2)
        .map(({ release }) => release);
      const needs = async (principal: string, from: string, to: string) =>
        (
          await pool.query<{ needs: string | null }>(
            `SELECT north_star_internal.staff_answers_needs($1,$2,$3,jsonb_populate_record(NULL::platform.customization_upgrades,to_jsonb(u)
                || jsonb_build_object('source_release_id',$5::text,'candidate_release_id',$6::text,'base_release_id',north_star_internal.release_shipped_version($1,$2,$5::uuid)))) AS needs
               FROM platform.customization_upgrades u WHERE upgrade_id=$4`,
            [tenantId, environmentId, principal, asked.upgrade, from, to],
          )
        ).rows[0]!.needs;
      assert.deepEqual(
        [
          await needs(second.principal, withYes!, withoutYes!),
          await needs(owner.principalId, withYes!, withoutYes!),
          await needs(second.principal, withoutYes!, withYes!),
        ],
        ['OWNER_SEAT_REQUIRED', null, null],
        'somebody without the owner seat took an approval away with an answer',
      );

      // A role that an answer hands out is held in one company, or everywhere: not one
      // part of it here and the other part there.
      const handedOut = (
        companies: readonly [string, string],
        shared = false,
      ) =>
        tried(async (client) => {
          await client.query('SET LOCAL session_replication_role = replica');
          for (const [index, company] of companies.entries()) {
            const role = randomUUID();
            await client.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
              [tenantId, environmentId, role, 'part-' + role],
            );
            await client.query(
              "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,'northstar.app:resource.none')",
              [tenantId, environmentId, role, `made.up:part_${String(index)}`],
            );
            await client.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id) VALUES($1,$2,$3,gen_random_uuid(),$4,$5)',
              [tenantId, environmentId, role, second.principal, company],
            );
          }
          const role = {
            applicationPermissions: ['made.up:part_0', 'made.up:part_1'],
            ...(shared && { sharedNames: true }),
          };
          const payload = Buffer.from(
            JSON.stringify({
              answers: [
                {
                  answer: { do: 'change', to: { kind: 'saveStaffRole', role } },
                },
              ],
            }),
          );
          const { rows } = await client.query<{ needs: string | null }>(
            `SELECT north_star_internal.staff_answers_needs($1,$2,$3,jsonb_populate_record(NULL::platform.customization_upgrades,to_jsonb(u)
                || jsonb_build_object('payload',$5::text,'candidate_release_id',u.source_release_id,'base_release_id',north_star_internal.release_shipped_version($1,$2,u.source_release_id)))) AS needs
               FROM platform.customization_upgrades u WHERE upgrade_id=$4`,
            [
              tenantId,
              environmentId,
              second.principal,
              asked.upgrade,
              '\\x' + payload.toString('hex'),
            ],
          );
          return rows[0]!.needs;
        });
      const [here, there] = [randomUUID(), randomUUID()];
      assert.deepEqual(
        [
          await handedOut([here, here]),
          await handedOut([here, there]),
          await handedOut([here, here], true),
        ],
        [null, 'RIGHT_COMES_BACK', 'RIGHT_COMES_BACK'],
        'a role was put together from two companies',
      );

      // A change of the company goes live in between: the answers end, whoever sent
      // them reads why, and the new version is asked of the design that is live now.
      const change = await store.sent(text('Shelf note'), owner, next);
      await review.approve(change.preparation, owner.principalId);
      assert.deepEqual((await pass()).live, ['SWAPPED_VERIFIED']);
      assert.equal(
        await decidable(again.preparation!),
        false,
        'answers to a version before could be approved',
      );
      assert.match(
        (await review.drafting.staffUpgradeAnswers(second.context))!.mine!
          .sentence,
        /^Something else went live first/u,
      );
      await assert.rejects(
        send(mine, second.context).then((outcome) => {
          throw Object.assign(new Error(), outcome);
        }),
        code('CUSTOMIZE_DRAFT_STALE'),
      );
    },
    {
      drafts: true,
      afterInstall: ({ databaseUrl }) =>
        liveBefore(
          databaseUrl('postgres'),
          first,
          kilns,
          { kind: 'requireApproval', entity: BAKES, action: 'Fire' },
          text('Tray count'),
          text('Crate count'),
        ),
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});
