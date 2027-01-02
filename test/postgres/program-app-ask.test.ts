// postgres-suite: postgres-859 (estimate 491 s)
/**
 * DOOR-2, slice 4: an app asks a person of the company for what it does not do
 * by itself. It stands in the one list where workflows ask; what the person
 * reads is worked out by the pages when they open it, and the yes is their own
 * press. Through the door and the pages, on types that no code names; and what the
 * answering login could do past them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { PoolClient } from 'pg';

import { KIT } from '../../packages/canonical-model/src/program-source.js';
import {
  WORKFLOW_COLUMN,
  WORKFLOW_OPEN_SOURCE,
} from '../../packages/canonical-model/src/workflow-sources.js';
import { fieldsNamingRecords } from '../../packages/canonical-model/src/named-records.js';
import { kitRelation } from '../../packages/postgres-provider/src/program-kit-read.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  OWNER,
  pressedList,
  seatTheOwner,
  takeReadyList,
} from '../helpers/app-lists.js';
import {
  CUSTOMER,
  ITEM,
  lineField,
  LOOM_ORDERS,
  ORDER,
  ORDER_LINE,
  orderField,
  PARENT,
} from '../helpers/loom-orders.js';
import { NS, sharedRead } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';

const QUILLON = `${NS}entity.custom_quillon`;
/** BATCH-303: a move that asks whoever does it for a value. */
const PUT_AWAY = {
  kind: 'extendLifecycle',
  entity: ZIBBET,
  states: [{ label: 'Away' }],
  transitions: [
    { label: 'Put away', from: 'Done', to: 'Away', asks: [field('name')] },
  ],
};
/** CHANGE-ACT: and wants another one filled in, said of an action that is there. */
const WEIGHED = {
  kind: 'extendLifecycle',
  entity: ZIBBET,
  states: [],
  transitions: [],
  asking: [
    {
      action: 'Put away',
      asks: [field('name'), field('weight')],
      mustFill: [field('weight')],
    },
  ],
};
const act = (name: string, type = 'zibbet') =>
  `${NS}operation.custom_${type}_${name}`;
const right = (name: string, type = 'zibbet') =>
  `${NS}permission.custom_${type}_${name}`;
const role = (permissions: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-app',
    label: 'Yard app',
    applicationPermissions: [...permissions].sort(),
    choices: ['app', 'appShared'],
  },
});
const STAGES = {
  kind: 'declareLifecycle',
  entity: ZIBBET,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Done' }],
  transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
};
/** Of a page only the review itself: beside it the demo shows IDs of its own. An
 * ID of which the design does not say what it names is told as one. */
const asRead = (says: string) =>
  says
    .slice(says.indexOf('Say yes What '))
    .replaceAll(/\S+ \(an ID; your design does not say of what\)/gu, '');
const AN_ID = /[0-9a-f]{8}-[0-9a-f]{4}-/u;
const LIST = `${NS}surface.custom_asked_by_a_workflow_or_an_app_list`;
const ASKED = 'Waiting for an answer';

test('an app asks, and a person says yes or no to what the platform makes of it', async (t) => {
  await withSignedApp(
    [
      role(['create', 'read', 'update'].map((one) => right(one))),
      STAGES,
      PUT_AWAY,
      WEIGHED,
      { kind: 'declareChangeHistory', entity: ZIBBET, show: true },
    ],
    async (signed) => {
      const { app, pool, tenant, environment, company, connection } = signed;
      const again = { key: signed.key };
      const send = async (
        path: 'do' | 'ask' | 'asks' | 'withdraw',
        asked: Record<string, unknown>,
      ) => {
        await signed.forgetCalls();
        const said = await signed.call(connection, again.key, asked, { path });
        return {
          status: said.status,
          body: said.body as unknown as {
            readonly ask?: string;
            readonly stands?: string;
            readonly error?: string;
            readonly field?: string;
            readonly asks?: readonly {
              readonly ask: string;
              readonly stands: string;
              readonly record?: string;
            }[];
          },
        };
      };
      const ask = async (asked: Record<string, unknown>) => {
        const said = await send('ask', { key: randomUUID(), ...asked });
        assert.equal(said.status, 200, JSON.stringify(said.body));
        return said.body.ask!;
      };
      const stands = async (id: string) =>
        (await send('asks', { ask: id })).body.asks![0]!;
      const table = await signed.tableOf('custom_zibbet');
      const zibbet = async (id: string) =>
        (
          await pool.query<{ row: Record<string, unknown> }>(
            `SELECT jsonb_object_agg(c->>'canonicalFieldId', to_jsonb(r)->(c->>'physicalName')) || jsonb_build_object('revision', max(r.revision)) AS row
               FROM ${table} r, LATERAL jsonb_array_elements(north_star_internal.connection_release_storage($2,$3)->'entities') e, LATERAL jsonb_array_elements(e->'columns') c
              WHERE r.record_id=$1 AND e->>'entityId'=$4`,
            [id, tenant, environment, ZIBBET],
          )
        ).rows[0]!.row;

      // A role that names a move and a list of all companies, and the ready list.
      const shared = [right('read', 'quillon'), right('update', 'quillon')];
      await signed.member(
        signed.owner,
        await signed.role([
          [right('action_finish'), ZIBBET],
          [right('action_put_away'), ZIBBET],
          [shared[1]!, QUILLON],
        ]),
        null,
      );
      await signed.goLive(
        role([
          ...[
            'create',
            'read',
            'update',
            'action_finish',
            'action_put_away',
          ].map((one) => right(one)),
          ...shared,
        ]),
      );
      await takeReadyList(signed, WORKFLOW_OPEN_SOURCE);
      const person = await seatTheOwner(signed);
      const list = pressedList(signed, LIST);

      let made = '';
      await t.test('nothing before the yes to its role', async () => {
        const early = await send('ask', {
          act: act('create'),
          key: 'too-early-0001',
          values: { [field('name')]: 'Early' },
        });
        assert.equal(early.status, 401);
        assert.equal(await signed.choose(), 'needsPasskey');
        await signed.sign();
      });

      await t.test('one new record: asked once, read, and made', async () => {
        const asked = {
          act: act('create'),
          key: 'new-alder-0001',
          values: { [field('name')]: 'Alder', [field('weight')]: '12.5' },
          says: 'Please make it for 1000.00.',
        };
        const first = await send('ask', asked);
        assert.equal(first.status, 200, JSON.stringify(first.body));
        assert.equal(first.body.stands, 'waits');
        assert.deepEqual(await send('ask', asked), first);
        // It does none of its acts by itself.
        const { act: does, key, values } = asked;
        assert.equal(
          (await send('do', { act: does, key, values })).status,
          409,
        );

        const [row, ...more] = await list.rows(ASKED);
        assert.equal(more.length, 0);
        assert.equal(row!.rowId, first.body.ask);
        assert.equal(row!.text[WORKFLOW_COLUMN.workflow], 'Yard Planner');
        assert.match(
          row!.text[WORKFLOW_COLUMN.says]!,
          /^Yard Planner writes: Please make it/u,
        );
        const review = await list.review('sayYes', first.body.ask!);
        for (const word of [
          /A new record: Zibbet/u,
          /Asked by the app\s+Yard Planner/u,
          /Made by\s+Tess Alder/u,
          /2rain does not look after this app/u,
          /Weight\s+12\.5/u,
        ])
          assert.match(review.says, word);
        // The app's own words stand after all that is ours.
        assert.ok(
          review.says.indexOf('Please make it for 1000.00') >
            review.says.indexOf('2rain does not look after this app'),
        );
        assert.match(await review.yes(), /Done: .*Yard Planner can read/u);
        const done = await stands(first.body.ask!);
        assert.equal(done.stands, 'done');
        made = done.record!;
        const now = await zibbet(made);
        assert.equal(now[field('name')], 'Alder');
        assert.equal(Number(now[field('weight')]), 12.5);
        assert.equal(await list.rows(ASKED).then((rows) => rows.length), 0);
        // The same key once more: it is told how it stands, and asks nothing.
        assert.equal((await send('ask', asked)).body.stands, 'done');
        assert.match(await review.yes(), /./u);
        // The person did it, and the app asked.
        const { rows: trail } = await pool.query<{ who: string; kind: string }>(
          'SELECT execution_principal_id::text AS who, execution_principal_kind AS kind FROM platform.trust_business_change_documents WHERE record_id=$1',
          [made],
        );
        assert.deepEqual(trail, [{ who: person, kind: 'HUMAN' }]);
        const history = await app.runtime.entry.run(
          { headers: OWNER },
          (view) =>
            app.runtime.recordChanges(view, company, {
              entityId: ZIBBET,
              recordId: made,
            }),
        );
        assert.match(JSON.stringify(history), /"askedBy":"Yard Planner"/u);
      });

      await t.test(
        'two asks on one record: the second page shows what the first did',
        async () => {
          const heavier = await ask({
            act: act('update'),
            record: made,
            revision: 1,
            values: { [field('weight')]: '20' },
          });
          const renamed = await ask({
            act: act('update'),
            record: made,
            revision: 1,
            values: { [field('name')]: 'Alder, tall' },
          });
          const second = await list.review('sayYes', renamed);
          const first = await list.review('sayYes', heavier);
          assert.match(first.says, /Weight\s+12\.50?\s+20/u);
          assert.match(await first.yes(), /Done: /u);
          // What was read is not so any more: nothing is done, and it is read again.
          await second.yes();
          assert.equal((await zibbet(made))[field('name')], 'Alder');
          assert.equal((await stands(renamed)).stands, 'waits');
          const anew = await list.review('sayYes', renamed);
          assert.match(anew.says, /was changed since this was asked/u);
          assert.match(await anew.yes(), /Done: /u);
          assert.equal((await zibbet(made))[field('name')], 'Alder, tall');
          // At the revision it read before, it is told that somebody was faster.
          const old = await send('ask', {
            act: act('update'),
            key: 'an-old-reading-1',
            record: made,
            revision: 1,
            values: { [field('name')]: 'Old' },
          });
          assert.equal(old.status, 409);
          assert.match(old.body.error!, /Somebody changed this record/u);
        },
      );

      await t.test('a no is told without who and why', async () => {
        const id = await ask({
          act: act('action_finish'),
          record: made,
          revision: 3,
        });
        const no = await list.review('sayNo', id, { reason: 'Not this week' });
        assert.match(no.says, /not by whom and not why/u);
        await no.yes();
        const { asks } = (await send('asks', { ask: id })).body;
        assert.equal(asks![0]!.stands, 'declined');
        assert.doesNotMatch(JSON.stringify(asks), /this week|Ona|Marsh/u);
        assert.equal((await zibbet(made)).revision, 3);
      });

      await t.test('a move, and a list that all companies share', async () => {
        const quillon = (
          await pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${await signed.tableOf('custom_quillon')} WHERE tenant_id=$1 AND archived_at IS NULL LIMIT 1`,
            [tenant],
          )
        ).rows[0]!.id;
        const change = {
          act: act('update', 'quillon'),
          record: quillon,
          revision: 1,
          values: { [`${NS}field.custom_quillon_name`]: 'Birch, old' },
        };
        assert.equal(
          (await send('do', { ...change, key: 'never-alone-01' })).status,
          409,
        );
        for (const [id, says] of [
          [await ask(change), /Birch\s+Birch, old/u],
          [
            await ask({ act: act('action_finish'), record: made, revision: 3 }),
            /Open\s+Done/u,
          ],
        ] as const) {
          const review = await list.review('sayYes', id);
          assert.match(review.says, says);
          assert.match(await review.yes(), /Done: /u);
          assert.equal((await stands(id)).stands, 'done');
        }
      });

      await t.test('what it may not name is one answer', async () => {
        const refused = async (
          status: number,
          asked: Record<string, unknown>,
        ) => {
          const said = await send('ask', { key: randomUUID(), ...asked });
          assert.equal(said.status, status, JSON.stringify(said.body));
          return said.body;
        };
        const values = { [field('name')]: 'x' };
        const nothing = [
          { act: act('archive'), record: made, revision: 4 },
          { act: act('update'), record: randomUUID(), revision: 1, values },
          { act: `${NS}operation.no_such`, values },
        ];
        for (const asked of nothing)
          assert.equal(
            (await refused(404, asked)).error,
            'Nothing here that this app may use.',
          );
        assert.equal(
          (
            await refused(422, {
              act: act('create'),
              values: { [field('name')]: 7 },
            })
          ).field,
          field('name'),
        );
        // A field that is not there names none.
        assert.equal(
          (
            await refused(422, {
              act: act('create'),
              values: { ...values, [field('no_such')]: 'x' },
            })
          ).field,
          undefined,
        );
        for (const more of [
          { person: randomUUID() },
          { company },
          { says: 'x'.repeat(301) },
          { says: ' ' },
        ])
          await refused(400, { act: act('create'), values, ...more });
      });

      await t.test(
        'BATCH-303: what the act asks is given by whoever says yes',
        async () => {
          const id = await ask({
            act: act('action_put_away'),
            record: made,
            revision: 4,
          });
          try {
            // Without it there is a form, and nothing to say yes to.
            const open = await list.review('sayYes', id);
            assert.match(
              open.says,
              /Neither a workflow nor an app fills it in/u,
              'BATCH-303 the person is not asked',
            );
            const wanting = await list.review('sayYes', id, {
              value1: 'Alder, away',
            });
            assert.match(
              wanting.says,
              /Fill in “Weight”/u,
              'CHANGE-ACT an app’s question goes without what it has to have',
            );
            const review = await list.review('sayYes', id, {
              value1: 'Alder, away',
              value2: '21.5',
            });
            assert.match(await review.yes(), /Done: /u);
            assert.equal(Number((await zibbet(made))[field('weight')]), 21.5);
            assert.equal((await zibbet(made))[field('name')], 'Alder, away');
            assert.equal((await zibbet(made)).revision, 5);
            assert.equal((await stands(id)).stands, 'done');
          } finally {
            // Later tests inspect the whole inbox. Withdraw this question
            // if it still waits, even when the form above was missing.
            if ((await stands(id)).stands === 'waits')
              await send('withdraw', { ask: id, key: randomUUID() });
          }
        },
      );

      await t.test('a key stands for one question', async () => {
        const asked = {
          act: act('create'),
          key: 'one-question-01',
          values: { [field('name')]: 'Once' },
          says: 'A word.',
        };
        const first = await send('ask', asked);
        assert.equal(first.status, 200, JSON.stringify(first.body));
        try {
          const second = await send('ask', asked);
          assert.deepEqual(second, first, JSON.stringify([first, second]));
          for (const more of [
            { says: 'Another word.' },
            { values: { [field('name')]: 'Twice' } },
          ]) {
            const other = await send('ask', { ...asked, ...more });
            assert.equal(other.status, 409, JSON.stringify(other.body));
            assert.match(other.body.error!, /used for something else/u);
          }
        } finally {
          await send('withdraw', {
            ask: first.body.ask,
            key: 'one-question-02',
          });
        }
      });

      await t.test(
        'what it is linked to stands above its words, or there is no yes',
        async () => {
          await signed.goLive({
            kind: 'changeSet',
            patches: ['Place', 'Depot'].map((label) => ({
              kind: 'addLink',
              entity: ZIBBET,
              target: QUILLON,
              label,
            })),
          });
          if ((await signed.choose()) === 'needsPasskey') await signed.sign();
          const place = `${NS}relation.custom_zibbet_place`;
          const [oak, elm, fir] = [
            await signed.quillon('Oak'),
            await signed.quillon('Elm'),
            await signed.quillon('Fir'),
          ];
          const id = await ask({
            act: act('create'),
            values: { [field('name')]: 'Linked' },
            links: {
              [place]: oak.recordId,
              [`${NS}relation.custom_zibbet_depot`]: fir.recordId,
            },
            says: 'It goes to Elm.',
          });
          try {
            const review = await list.review('sayYes', id);
            assert.match(
              review.says,
              /Value .*Place Oak .*Name Linked .*Yard Planner writes It goes to Elm/u,
            );
            assert.match(review.says, /Depot Fir .*Yard Planner writes/u);
            assert.doesNotMatch(asRead(review.says), AN_ID);
            // The name is a part of what is agreed to.
            const named = await signed.tableOf('custom_quillon');
            const name = (
              await pool.query<{ c: string }>(
                `SELECT quote_ident(c->>'physicalName') AS c FROM jsonb_array_elements(north_star_internal.connection_release_storage($1,$2)->'entities') e,
                 LATERAL jsonb_array_elements(e->'columns') c WHERE c->>'canonicalFieldId'=$3`,
                [tenant, environment, `${NS}field.custom_quillon_name`],
              )
            ).rows[0]!.c;
            const rename = (to: string) =>
              pool.query(`UPDATE ${named} SET ${name}=$2 WHERE record_id=$1`, [
                oak.recordId,
                to,
              ]);
            await rename('Ash');
            await review.yes();
            assert.equal((await stands(id)).stands, 'waits');
            await rename('Oak');
            // Whoever may not open the place is told so, and says no yes.
            const { rows: held } = await pool.query<{ role: string }>(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp() FROM platform.current_policy_memberships m
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
                AND g.permission_id=$4 AND g.revoked_at IS NULL RETURNING g.role_id::text AS role`,
              [tenant, environment, person, shared[0]],
            );
            assert.ok(held.length);
            try {
              const kept = await list.review('sayYes', id);
              assert.match(
                kept.says,
                // Both, and neither by its name.
                /names a record that you cannot open: (?:Place, Depot|Depot, Place)\. So you cannot answer it with yes/u,
              );
              assert.doesNotMatch(kept.says, /\b(?:Oak|Fir)\b/u);
              assert.match(await kept.yes(), /nothing to say yes to/u);
              await review.yes();
              assert.equal((await stands(id)).stands, 'waits');
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2 AND role_id=ANY($3::uuid[])',
                [tenant, shared[0], held.map(({ role }) => role)],
              );
            }
            const now = await list.review('sayYes', id);
            assert.match(await now.yes(), /Done: /u);
            assert.equal((await stands(id)).stands, 'done');
          } finally {
            // The steps after this one have a list without it, however it went.
            await send('withdraw', { ask: id, key: randomUUID() });
          }

          // Another company uses Elm. What ours is asked to do with it counts as
          // using it while it waits, and no longer.
          await signed.create(
            'custom_zibbet',
            { name: 'Theirs' },
            { place: elm.recordId },
            true,
            randomUUID(),
            signed.secondCompany,
          );
          const theirsAlone = async () =>
            (
              await signed.as(pool, person, (client) =>
                client.query<{ alone: boolean }>(
                  'SELECT north_star_internal.shared_of_one_company($1,$2,$3) AS alone',
                  [QUILLON, elm.recordId, signed.secondCompany],
                ),
              )
            ).rows[0]!.alone;
          assert.equal(await theirsAlone(), true);
          const about = await ask({
            act: act('update', 'quillon'),
            record: elm.recordId,
            revision: 1,
            values: { [`${NS}field.custom_quillon_name`]: 'Elm, old' },
          });
          assert.equal(await theirsAlone(), false);
          const no = await list.review('sayNo', about, { reason: 'No' });
          await no.yes();
          assert.equal((await stands(about)).stands, 'declined');
          assert.equal(await theirsAlone(), true);
        },
      );

      await t.test(
        'a move that got an approval or steps later goes through it',
        async () => {
          const open = await signed.create('custom_zibbet', {
            name: 'Guarded',
            rate: '3000',
          });
          const finish = () => ({
            act: act('action_finish'),
            record: open.recordId,
            revision: 1,
          });
          const stage = async () =>
            JSON.stringify(await zibbet(open.recordId)).includes('_done');
          const before = await ask(finish());
          const review = await list.review('sayYes', before);
          const approval = {
            kind: 'requireApproval',
            entity: ZIBBET,
            action: 'Finish',
          };
          for (const more of [
            {},
            // Who approves goes by what it adds up to, one after the other.
            {
              amount: { fieldId: field('rate') },
              steps: [
                { above: '1000.00', approver: { kind: 'owner' } },
                {
                  above: '2000.00',
                  approver: { kind: 'role', roleKey: 'admin' },
                },
              ],
            },
          ]) {
            await signed.goLive({ ...approval, ...more });
            await review.yes();
            assert.equal(await stage(), false, 'the yes to it as it was');
            const later = await send('ask', { ...finish(), key: randomUUID() });
            if (later.status === 200) {
              const anew = await list.review('sayYes', later.body.ask!);
              await anew.yes();
              assert.equal(await stage(), false, 'nor the yes to it as it is');
            }
            assert.equal((await stands(before)).stands, 'lapsed');
          }
          await signed.goLive({ ...approval, required: false });
          if ((await signed.choose()) === 'needsPasskey') await signed.sign();
          assert.equal((await zibbet(open.recordId)).revision, 1);
          // The act is what it was again, and with it the first question.
          await send('withdraw', { ask: before, key: randomUUID() });
        },
      );

      await t.test('whoever may not do it is told nothing', async () => {
        // This refusal is about permission. Give it an open record of its
        // own, independent of whether the earlier person answered an app.
        const open = await signed.create('custom_zibbet', {
          name: 'Quietly waiting',
          rate: '3000',
        });
        const id = await ask({
          act: act('create'),
          values: { [field('name')]: 'Quiet' },
        });
        const buyer = { cookie: 'northstar-demo-actor=buyer' };
        const seen = async (headers: typeof OWNER) =>
          app.runtime.entry.run({ headers }, async (view) => ({
            rows: (await app.runtime.workflowAnswers.open(view)).rows.length,
            read: (await app.runtime.workflowAnswers.read(view, id))?.status,
          }));
        assert.deepEqual(await seen(OWNER), { rows: 1, read: 'review' });
        assert.deepEqual(await seen(buyer), { rows: 1, read: 'review' });
        // Both may in the demo; from now on only the owner.
        await signed.member(
          person,
          await signed.role([
            [right('create'), ZIBBET],
            [right('read'), ZIBBET],
          ]),
          null,
        );
        const colleague = await app.runtime.entry.run(
          { headers: buyer },
          (view) => Promise.resolve(view.principalId),
        );
        await pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp() FROM platform.current_policy_memberships m
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id) AND g.permission_id=$4`,
          [tenant, environment, colleague, right('create')],
        );
        assert.deepEqual(await seen(OWNER), { rows: 1, read: 'review' });
        assert.deepEqual(await seen(buyer), { rows: 0, read: undefined });
        // Nobody of the company has the right to it: the app reads that at once.
        await pool.query(
          'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL',
          [tenant, right('action_finish')],
        );
        const nobody = await send('ask', {
          act: act('action_finish'),
          key: 'who-can-do-this',
          record: open.recordId,
          revision: 1,
        });
        assert.equal(nobody.status, 409);
        assert.match(nobody.body.error!, /Nobody in this company may do this/u);
        // Only a person presses: no assistant, and no scheduled run.
        const digest = (
          await pool.query<{ digest: string }>(
            'SELECT north_star_internal.program_ask_digest(q) AS digest FROM platform.workflow_proposals q WHERE proposal_id=$1',
            [id],
          )
        ).rows[0]!.digest;
        const take = (setting?: string) =>
          signed.as(signed.pools.runtime, person, async (client) => {
            if (setting)
              await client.query('SELECT set_config($1,$2,true)', [
                setting,
                randomUUID(),
              ]);
            const { rows } = await client.query<{ answer: string }>(
              'SELECT answer FROM platform.workflow_take_proposal($1,$2)',
              [id, digest],
            );
            // A yes that does nothing is no yes.
            await client.query('ROLLBACK');
            return rows[0]!.answer;
          });
        const assistant = await take('north_star.ai_issuance_id');
        const automatic = await take('north_star.standing_authority_id');
        const human = await take();
        const back = await send('withdraw', { ask: id, key: 'back-quiet-01' });
        assert.deepEqual(back.body, { ask: id, stands: 'withdrawn' });
        assert.equal(
          assistant,
          'refused',
          'an assistant answered for a person',
        );
        assert.equal(
          automatic,
          'refused',
          'an unsigned run answered for a person',
        );
        assert.equal(human, 'taken');
        assert.deepEqual(
          await send('withdraw', { ask: id, key: 'back-quiet-01' }),
          back,
        );
        assert.equal(
          (await send('withdraw', { ask: randomUUID(), key: 'back-other-01' }))
            .status,
          404,
        );
      });

      /** Past the front and the program that answers: the login itself. */
      const past = async <T>(
        run: (client: PoolClient) => Promise<T>,
      ): Promise<T> => {
        await signed.forgetCalls();
        const held = await signed.taken({
          connection,
          company,
          key: again.key,
          principal: signed.principal,
        });
        try {
          return await withTrustedRequestTransaction(
            signed.pools.program,
            await signed.contextOf(held),
            run,
          );
        } finally {
          await signed.close(held);
        }
      };
      /** What the page for its programmer says to send for an act. */
      const exampleOf = async (of: string) => {
        const kit = await app.runtime.entry.run({ headers: OWNER }, (view) =>
          signed.as(pool, person, (client) =>
            kitRelation({
              client,
              view,
              companies: [{ company }],
            } as unknown as Parameters<typeof kitRelation>[0]),
          ),
        );
        assert.equal(kit.kind, 'rows');
        const example = (kit.kind === 'rows' ? kit.rows : []).find(
          ({ rowId }) => rowId.endsWith(`:ask:${of}`),
        )!;
        return JSON.parse(
          String(example.values[KIT.send]).split('\n')[1]!,
        ) as Record<string, unknown>;
      };
      const open = (client: PoolClient, name: string) =>
        client.query<{ said: { how: string } }>(
          "SELECT platform.program_ask_open($1,$2,NULL,NULL,$3,'{}',NULL) AS said",
          [
            act('create'),
            randomUUID(),
            JSON.stringify({ [field('name')]: name }),
          ],
        );
      await t.test(
        'the login itself asks once for a call, and answers nothing',
        async () => {
          const refused = (
            why: RegExp,
            run: (client: PoolClient) => Promise<unknown>,
          ) =>
            assert.rejects(past(run), (error: Error) =>
              why.test(error.message),
            );
          await refused(/permission denied for table/u, (client) =>
            client.query('UPDATE platform.workflow_proposals SET act=act'),
          );
          await refused(/permission denied for function/u, (client) =>
            client.query(
              'SELECT * FROM platform.workflow_take_proposal($1,$2)',
              [randomUUID(), 'x'],
            ),
          );
          await refused(/program\.notCalling/u, async (client) => {
            await open(client, 'One');
            await open(client, 'Two');
          });
          // Were it given the table one day: its own guard still refuses it.
          await signed.asMember(async () => {
            await pool.query(
              'GRANT UPDATE ON platform.workflow_proposals TO north_star_program',
            );
            try {
              await refused(/program\.needsAPerson/u, (client) =>
                client.query(
                  "UPDATE platform.workflow_proposals SET status='withdrawn'",
                ),
              );
            } finally {
              await pool.query(
                'REVOKE UPDATE ON platform.workflow_proposals FROM north_star_program',
              );
            }
          });
        },
      );

      await t.test(
        'the page for its programmer has an example of each',
        async () => {
          const sent = await exampleOf(act('create'));
          const said = await send('ask', sent);
          assert.equal(said.status, 200, JSON.stringify(said.body));
          await send('withdraw', { ask: said.body.ask, key: 'back-example-1' });
        },
      );

      await t.test(
        'an order and its line: the number anew, the price as it is at the yes',
        async () => {
          // Made in Customize: the shipped application has no order of its own.
          await signed.goLive(LOOM_ORDERS);
          const own = (name: string) => `${NS}permission.${name}`;
          // The first five are lists that all companies share.
          const types = [
            'party',
            'item',
            'price_list',
            'price_list_assignment',
            'price_list_entry',
            ORDER,
            ORDER_LINE,
          ];
          const ASSIGNMENT = 'price_list_assignment';
          const acts = [
            `${ORDER}_create`,
            `${ORDER_LINE}_create`,
            `${ASSIGNMENT}_create`,
            `${ASSIGNMENT}_update`,
          ];
          await signed.member(
            signed.owner,
            await signed.role([
              ...types.map(
                (type) => [own(`${type}_read`), `${NS}entity.${type}`] as const,
              ),
              ...types.slice(0, 5).map(sharedRead),
              ...acts.map(
                (one) =>
                  [
                    own(one),
                    `${NS}entity.${one.replace(/_(?:create|update)$/u, '')}`,
                  ] as const,
              ),
            ]),
            null,
          );
          const shop = (
            reads: readonly string[],
            does: readonly string[],
          ): object => ({
            kind: 'saveStaffRole',
            role: {
              roleKey: 'shop-app',
              label: 'Shop app',
              applicationPermissions: [
                ...reads.map((type) => own(`${type}_read`)),
                ...does.map(own),
              ].sort(),
              choices: ['app', 'appShared'],
            },
          });
          const taken = async (design: object) => {
            await signed.goLive(design);
            assert.equal(await signed.choose('Shop app'), 'needsPasskey');
            await signed.sign();
          };
          const lineUnder = (above: string) => ({
            act: `${NS}operation.${ORDER_LINE}_create`,
            values: {
              [lineField('line_number')]: '1',
              [lineField('quantity')]: '2',
            },
            links: { [PARENT]: above, [ITEM]: signed.item },
          });
          const typed = await signed.create(
            ORDER,
            { mark: 'Blue', order_date: '2026-12-28', currency: 'CAD' },
            { customer: signed.customer },
          );
          try {
            // It names no record of a list that it may not read.
            await taken(
              shop(
                types.filter((type) => type !== ORDER),
                [`${ORDER_LINE}_create`],
              ),
            );
            const unread = await send('ask', {
              ...lineUnder(typed.recordId),
              key: 'an-order-unread',
            });
            assert.equal(unread.status, 404, JSON.stringify(unread.body));
            await taken(shop(types, acts));
            const order = (mark: string) =>
              ask({
                act: `${NS}operation.${ORDER}_create`,
                values: {
                  [orderField('mark')]: mark,
                  [orderField('currency')]: 'CAD',
                  [orderField('order_date')]: '2026-12-28',
                },
                links: { [CUSTOMER]: signed.customer },
              });
            // Whom a price list is for stands in a field, not in a link.
            const customerField = `${NS}field.${ASSIGNMENT}_party_id`;
            const priceList = await signed.create(
              'price_list',
              {
                code: 'LOOM',
                name: 'Loom list',
                currency: 'USD',
                priority: '10',
                status: `${NS}option.price_list_status_active`,
              },
              {},
              false,
            );
            const listFor = (customer: string) => ({
              act: `${NS}operation.${ASSIGNMENT}_create`,
              values: { [customerField]: customer },
              links: {
                [`${NS}relation.${ASSIGNMENT}_price_list`]: priceList.recordId,
              },
            });
            const { values } = await exampleOf(
              `${NS}operation.${ASSIGNMENT}_create`,
            );
            assert.equal(
              (values as Record<string, unknown>)[customerField],
              '(an id)',
            );
            // An ID in a field is a record too: it has to be there.
            for (const customer of [
              randomUUID(),
              typed.recordId,
              'Birch Ltd',
            ]) {
              const none = await send('ask', {
                ...listFor(customer),
                key: randomUUID(),
              });
              assert.equal(none.status, 404, JSON.stringify(none.body));
            }
            // Which fields those are the database reads from the design as we do.
            const { rows: said } = await pool.query<{
              field: string;
              type: string;
            }>(
              'SELECT n.* FROM platform.active_release_pointers p, north_star_internal.program_named_fields($1,$2,p.release_id) n WHERE (p.tenant_id,p.environment_id)=($1,$2)',
              [tenant, environment],
            );
            const { rows: plans } = await pool.query<{ relations: never }>(
              "SELECT north_star_internal.connection_release_storage($1,$2)->'relations' AS relations",
              [tenant, environment],
            );
            const ours = await app.runtime.entry.run(
              { headers: OWNER },
              (view) =>
                Promise.resolve(
                  fieldsNamingRecords({
                    surface: view.projections.surface.payload,
                    queries: (
                      view.projections.query.payload as unknown as {
                        queries: { queryId: string; sourceEntityId: string }[];
                      }
                    ).queries,
                    relations: plans[0]!.relations,
                  }),
                ),
            );
            assert.ok(ours.has(customerField) && ours.size > 5);
            assert.deepEqual(
              Object.fromEntries(said.map((one) => [one.field, one.type])),
              Object.fromEntries(ours),
            );
            assert.equal(said.length, ours.size, 'one type for each');
            // Both were read before either was made: each gets the next number.
            const [first, second] = [
              await order('Green'),
              await order('Amber'),
            ];
            const both = [
              await list.review('sayYes', first),
              await list.review('sayYes', second),
            ];
            const column = async (type: string, name: string) =>
              (
                await pool.query<{ c: string }>(
                  `SELECT quote_ident(c->>'physicalName') AS c FROM jsonb_array_elements(north_star_internal.connection_release_storage($1,$2)->'entities') e,
                   LATERAL jsonb_array_elements(e->'columns') c WHERE e->>'entityId'=$3 AND c->>'canonicalFieldId'=$4`,
                  [
                    tenant,
                    environment,
                    `${NS}entity.${type}`,
                    `${NS}field.${type}_${name}`,
                  ],
                )
              ).rows[0]!.c;
            const textOf = async (type: string, name: string, id: string) =>
              (
                await pool.query<{ text: string }>(
                  `SELECT ${await column(type, name)}::text AS text FROM ${await signed.tableOf(type)} WHERE record_id=$1`,
                  [id],
                )
              ).rows[0]!.text;
            // The customer by name, and no ID.
            const customer = await textOf('party', 'name', signed.customer);
            for (const review of both) {
              assert.ok(review.says.includes(`Customer ${customer}`));
              assert.doesNotMatch(asRead(review.says), AN_ID);
              assert.match(await review.yes(), /Done: /u);
            }
            const [elsewhere, above] = [
              (await stands(first)).record!,
              (await stands(second)).record!,
            ];
            const [other, number] = [
              await textOf(ORDER, 'number', elsewhere),
              await textOf(ORDER, 'number', above),
            ];
            assert.notEqual(other, number);
            // Which order it is on is told by us, by the name its list gives it,
            // before what the app says of it.
            const line = await ask({
              ...lineUnder(above),
              says: 'For Green, as agreed on the phone.',
            });
            const read = await list.review('sayYes', line);
            const told = read.says.indexOf('Parent Amber');
            assert.ok(
              told > 0,
              `the name of the order is missing: ${read.says}`,
            );
            assert.ok(told < read.says.indexOf('For Green, as agreed'));
            assert.doesNotMatch(asRead(read.says), AN_ID);
            // A change of whom a price list is for: both by name.
            const assigned = await signed.create(
              ASSIGNMENT,
              { party_id: signed.customer },
              { price_list: priceList.recordId },
              false,
            );
            const cedar = await signed.create(
              'party',
              { number: 'CEDAR-1', name: 'Cedar Ltd' },
              {},
              false,
            );
            const moved = await ask({
              act: `${NS}operation.${ASSIGNMENT}_update`,
              record: assigned.recordId,
              revision: 1,
              values: { [customerField]: cedar.recordId },
              says: 'The same customer, only spelled better.',
            });
            const change = await list.review('sayYes', moved);
            assert.ok(
              change.says.includes(`party id ${customer}`),
              change.says,
            );
            assert.match(change.says, /Cedar Ltd \(CEDAR-1\).*writes/u);
            assert.doesNotMatch(asRead(change.says), AN_ID);
            const price = await column('item', 'price_cad');
            const { rowCount } = await pool.query(
              `UPDATE ${await signed.tableOf('item')} SET ${price}=${price}+1 WHERE tenant_id=$1`,
              [tenant],
            );
            assert.ok(rowCount);
            await read.yes();
            assert.equal((await stands(line)).stands, 'waits');
            const again = await list.review('sayYes', line);
            assert.notEqual(again.says, read.says);
            assert.match(await again.yes(), /Done: /u);
            assert.equal((await stands(line)).stands, 'done');
          } finally {
            // The steps after this one work with the first role, however it went.
            if ((await signed.choose()) === 'needsPasskey') await signed.sign();
          }
        },
      );

      await t.test('no more than wait and are asked in a day', async () => {
        const fill = (n: number, age: string, status: string) =>
          pool.query(
            `INSERT INTO platform.workflow_proposals(tenant_id,environment_id,proposal_id,company_id,asked_by,connection_id,asked_with,act,record_type,ask_key,app_input,app_seen,contract_digest,until_at,proposed_at,status)
             SELECT q.tenant_id,q.environment_id,gen_random_uuid(),q.company_id,'app',q.connection_id,q.asked_with,q.act,q.record_type,gen_random_uuid(),q.app_input,q.app_seen,q.contract_digest,q.until_at,now()-$3::interval,$2
               FROM (SELECT * FROM platform.workflow_proposals WHERE asked_by='app' AND record_id IS NULL LIMIT 1) q, generate_series(1,$1) n`,
            [n, status, age],
          );
        const asked = () =>
          send('ask', {
            act: act('create'),
            key: randomUUID(),
            values: { [field('name')]: 'More' },
          });
        await fill(100, '2 days', 'open');
        const tooMany = await asked();
        assert.equal(tooMany.status, 429, JSON.stringify(tooMany.body));
        await pool.query(
          "UPDATE platform.workflow_proposals SET status='withdrawn' WHERE asked_by='app' AND status='open'",
        );
        assert.equal((await asked()).status, 200);
        await fill(100, '2 hours', 'withdrawn');
        assert.equal((await asked()).status, 429);
        await pool.query(
          "UPDATE platform.workflow_proposals SET proposed_at=now()-interval '3 days' WHERE asked_by='app'",
        );
      });

      await t.test('an ask lapses with what it rests on', async () => {
        const values = { [field('name')]: 'Late' };
        const fresh = () => ask({ act: act('create'), values });
        /** Read before, and pressed after what `why` does. */
        const lapsed = async (id: string, why: () => Promise<unknown>) => {
          const review = await list.review('sayYes', id);
          await why();
          await review.yes();
          assert.equal(
            (
              await pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM platform.workflow_proposals WHERE proposal_id=$1 AND status='done'",
                [id],
              )
            ).rows[0]!.n,
            0,
          );
          assert.ok(
            !(await list.rows(ASKED)).some(({ rowId }) => rowId === id),
          );
          const told = await list.review('sayYes', id);
          assert.match(told.says, /can no longer be answered/u);
        };
        const old = await fresh();
        await lapsed(old, () =>
          pool.query(
            'UPDATE platform.workflow_proposals SET until_at=1 WHERE proposal_id=$1',
            [old],
          ),
        );
        assert.equal((await stands(old)).stands, 'lapsed');
        const changed = await fresh();
        await lapsed(changed, () =>
          pool.query(
            "UPDATE platform.workflow_proposals SET contract_digest=repeat('0',64) WHERE proposal_id=$1",
            [changed],
          ),
        );
        // A key that runs out by plan leaves what was asked with it; one that is
        // ended at once takes it along, and only that.
        const planned = await fresh();
        const first = again.key;
        again.key = (
          await signed.newKey(
            { company, connection },
            new Date(Date.now() + 3_600_000),
          )
        ).key;
        assert.equal((await stands(planned)).stands, 'waits');
        const byNew = await fresh();
        const ofOld = (
          await pool.query<{ id: string }>(
            'SELECT asked_with::text AS id FROM platform.workflow_proposals WHERE proposal_id=$1',
            [planned],
          )
        ).rows[0]!.id;
        await lapsed(planned, () =>
          signed.byOwner('SELECT platform.connection_key_end($1,$2,$3)', [
            company,
            connection,
            ofOld,
          ]),
        );
        assert.notEqual(first, again.key);
        assert.equal((await stands(byNew)).stands, 'waits');
        await lapsed(byNew, async () => {
          again.key = (await signed.newKey({ company, connection })).key;
        });
        assert.equal((await stands(byNew)).stands, 'lapsed');
        // Turned off: it stays so when the app is on again.
        const off = await fresh();
        await lapsed(off, () => signed.turn('paused'));
        await signed.turn('active');
        assert.equal((await stands(off)).stands, 'lapsed');
        const change = {
          act: act('update', 'quillon'),
          record: (
            await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${await signed.tableOf('custom_quillon')} WHERE tenant_id=$1 AND archived_at IS NULL LIMIT 1`,
              [tenant],
            )
          ).rows[0]!.id,
          revision: 2,
          values: { [`${NS}field.custom_quillon_name`]: 'Birch' },
        };
        // The act is not in its role any more.
        const lost = await fresh();
        await lapsed(lost, async () => {
          await signed.goLive(role([right('read'), ...shared]));
          assert.equal(await signed.choose(), 'holds');
        });
        // Without a key nothing of it waits.
        const last = await ask(change);
        await lapsed(last, () =>
          signed.byOwner('SELECT platform.connection_key_end_all($1,$2)', [
            company,
            connection,
          ]),
        );
      });

      await t.test('the row of a question names one asker', async () => {
        const plant = (more: string) =>
          pool.query(
            `INSERT INTO platform.workflow_proposals(tenant_id,environment_id,proposal_id,company_id,asked_by,act,record_type ${more}`,
          );
        for (const asker of ['app', 'workflow', 'somebody'])
          await assert.rejects(
            plant(
              `) SELECT tenant_id,environment_id,gen_random_uuid(),company_id,'${asker}',act,record_type FROM platform.workflow_proposals LIMIT 1`,
            ),
            /workflow_proposals_asker_check/u,
          );
        await assert.rejects(
          pool.query(
            "UPDATE platform.workflow_proposals SET run_id=gen_random_uuid() WHERE asked_by='app'",
          ),
          /workflow_proposals_asker_check/u,
        );
      });
    },
  );
});
