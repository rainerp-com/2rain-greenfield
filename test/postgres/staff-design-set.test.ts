// postgres-suite: postgres-189 (estimate 150 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import {
  field,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';
import { designSetSteps, unescape } from '../helpers/staff-design-set.js';

const ns = 'northstar.app:';
const AUTHOR = [
  'northstar.runtime:permission.customize_author',
  'northstar.runtime:customization.application',
] as const;
// STAFF-PUBLISH-SET-1. On the served pages, with real database logins and the
// staff worker's own request step: a person ticks their saved designs, reads
// the whole set as its reviewer will, and sends it as one review; what may
// not be sent alone, is not theirs, or was saved again since, never travels
// in one.
test('saved designs travel in one review only when each is one’s own, unchanged and could be sent alone', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = realm;
      const session = await planningSession(f);
      const { visit, builder, actor, handle } = session;

      const { save, together, requests } = designSetSteps(f, session);
      const refusedWith = async (
        ids: readonly string[],
        sentence: RegExp,
        what: string,
        as = visit,
        asHandle = handle,
      ) => {
        const answer = await together(ids, undefined, as, asHandle);
        assert.equal(answer.status, 422, what + ' was offered for review');
        assert.match(unescape(answer.html), sentence, what);
      };
      const offered = async (preparation: string | null) =>
        (
          await pool.query<{ terms: unknown }>(
            `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
            [tenantId, environmentId, preparation],
          )
        ).rows[0]?.terms ?? null;

      // 1. Two designs of one's own, ticked, read whole, sent as one review.
      const first = await save('Requests', 'Entries');
      const other = await save('Site notes', 'Remarks');
      const listed = await visit(builder);
      for (const id of [first, other])
        assert.ok(
          listed.html.includes(`name="design.${id}"`),
          'a saved design is not on the list',
        );
      await refusedWith([first], /Choose at least two/u, 'one design');
      // Ticked in the other order: the set keeps the order they were saved in.
      const shown = await together([other, first]);
      assert.equal(shown.status, 200, unescape(shown.html));
      const text = unescape(
        /<h2>What the reviewer reads<\/h2><pre>([\s\S]*?)<\/pre>/u.exec(
          shown.html,
        )![1]!,
      );
      assert.match(
        unescape(shown.html),
        /This review holds 2 designs\. They go live together or not at all, in this order:<\/p><ol[^>]*><li>Requests: new record type[^<]*<\/li><li>Site notes: new record type/u,
      );
      const token = field(shown.html, 'designSetToken');
      const set = token.split('.')[0]!;
      const tampered = await together([first], token);
      assert.equal(tampered.status, 422, 'a token sent another choice');
      const sent = await together([other, first], token);
      assert.match(sent.html, /data-design-set-sent/u, unescape(sent.html));
      const [prepared] = await requests(set);
      assert.equal(prepared?.status, 'PREPARED', JSON.stringify(prepared));
      const stored = (
        await pool.query<{ diff: string }>(
          `SELECT reviewed_diff AS diff FROM platform.release_activation_preparations WHERE preparation_id=$1`,
          [prepared.preparation_id],
        )
      ).rows[0]!.diff;
      assert.equal(stored, text, 'the reviewer reads another text');
      assert.ok(await offered(prepared.preparation_id), 'the set is offered');
      t.diagnostic('set sent and prepared');

      // 2. One of them saved again: the undecided review of the set is
      // withdrawn with that save, and nobody can approve it.
      const newer = await save('Requests', 'Lines');
      assert.equal(
        (await requests(set))[0]?.status,
        'WITHDRAWN',
        'a set with a changed design is still open for approval',
      );
      assert.equal(
        await offered(prepared.preparation_id),
        null,
        'a set with a changed design is still offered on Decisions',
      );
      await refusedWith(
        [first, other],
        /You saved “Requests[^”]*” again after this/u,
        'an old version',
      );
      // The staff worker asks again itself: a request that reached the table
      // some other way is refused before anything is prepared.
      const forged = await pool.query<{ id: string }>(
        `INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,patch_id,principal_id,session_family_id,
           expected_pointer_id,expected_release_id,expected_fence,candidate_release_id)
         SELECT tenant_id,environment_id,patch_id,principal_id,session_family_id,
           expected_pointer_id,expected_release_id,expected_fence,candidate_release_id
           FROM platform.staff_customize_review_requests WHERE patch_id=$1 RETURNING request_id AS id`,
        [set],
      );
      assert.equal(forged.rowCount, 1);
      await review.prepareRequested();
      assert.deepEqual(
        (await requests(set)).map((r) => [r.status, r.refusal_code]),
        [
          ['WITHDRAWN', null],
          ['REFUSED', 'STALE'],
        ],
        'the staff worker prepared a set with a changed design',
      );

      // 3. What may not be sent alone may not travel in a set: a change the
      // Builder does not make, and a staff role.
      const base = (await session.active()).generation;
      const drafted = async (change: unknown, by = actor) =>
        review.drafting.draftStaffPreview(change, by, base);
      const loose = await drafted({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Loose record',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addField',
            entity: ns + 'entity.location',
            field: { type: 'text', label: 'Loose note' },
          },
        ],
      });
      assert.equal(loose.status, 'drafted', JSON.stringify(loose));
      assert.ok(loose.status === 'drafted');
      await refusedWith(
        [newer, loose.patchId],
        /“Loose record[^”]*” cannot be sent for review by itself, so it cannot be sent in a set/u,
        'a change that may not be sent alone',
      );
      const role = await drafted({
        kind: 'saveStaffRole',
        role: {
          roleKey: 'set-role',
          label: 'Set role',
          applicationPermissions: [
            ns + 'permission.inventory_transaction_read',
          ],
        },
      });
      assert.ok(role.status === 'drafted', JSON.stringify(role));
      await refusedWith(
        [newer, role.patchId],
        /“Staff role Set role” is a staff role\. A role is always reviewed by itself/u,
        'a staff role',
      );

      // 4. Somebody else's saved design never enters a person's set, on the
      // page or straight at the drafting service.
      const principal = randomUUID();
      await pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Second author','attended','active')",
        [tenantId, environmentId, principal, randomBytes(32)],
      );
      const roleId = randomUUID();
      await pool.query(
        `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
        [tenantId, environmentId, roleId, 'set-check-' + roleId],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         VALUES($1,$2,$3,$4,$5)`,
        [tenantId, environmentId, roleId, ...AUTHOR],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         VALUES($1,$2,$3,gen_random_uuid(),$4)`,
        [tenantId, environmentId, roleId, principal],
      );
      const secondHandle = await sessionFor(f, principal);
      const second = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(secondHandle),
        foreground: false,
      })).enter({});
      const own = await drafted(
        {
          kind: 'addField',
          entity: ns + 'entity.location',
          field: { type: 'text', label: 'Gate code' },
        },
        second,
      );
      assert.ok(own.status === 'drafted', JSON.stringify(own));
      await refusedWith(
        [own.patchId, newer],
        /not a design you saved/u,
        'somebody else’s design',
        transport(f, secondHandle),
        secondHandle,
      );
      const payload = async (patch: string) =>
        (
          await pool.query<{ change: { patches?: unknown[] } }>(
            `SELECT convert_from(payload,'UTF8')::jsonb AS change FROM platform.customization_patches WHERE patch_id=$1`,
            [patch],
          )
        ).rows[0]!.change;
      const members = async (patch: string) => {
        const change = await payload(patch);
        return change.patches ?? [change];
      };
      const theirs = await members(newer);
      const stolen = await drafted(
        {
          kind: 'changeSet',
          patches: [...(await members(own.patchId)), ...theirs],
          designs: [
            { saved: own.patchId, changes: 1 },
            { saved: newer, changes: theirs.length },
          ],
        },
        second,
      );
      assert.equal(
        stolen.status,
        'refused',
        'a set took somebody else’s saved design',
      );
      assert.match(
        'message' in stolen ? stolen.message : '',
        /is not one of your own saved designs/u,
      );
      // The AI drafter's channel never writes the list of designs itself.
      const byAi = await review.drafting.draftByAi(
        {
          kind: 'changeSet',
          patches: [...(await members(other)), ...theirs],
          designs: [
            { saved: other, changes: (await members(other)).length },
            { saved: newer, changes: theirs.length },
          ],
        },
        actor,
      );
      assert.equal(byAi.status, 'refused', JSON.stringify(byAi));

      // 5. The author's reads are asked again for every design of the set.
      const partyReads = await pool.query(
        `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
           FROM platform.current_policy_memberships m
          WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
            AND m.principal_id=$1 AND g.permission_id=$2 AND g.revoked_at IS NULL
          RETURNING g.role_id`,
        [actor.principalId, ns + 'permission.party_read'],
      );
      assert.ok(partyReads.rowCount, 'the owner held no party read');
      await refusedWith(
        [other, newer],
        /You can no longer open a record type/u,
        'a design naming a record type its author can no longer open',
      );
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
          WHERE role_id=ANY($1::uuid[]) AND permission_id=$2`,
        [
          partyReads.rows.map((row: { role_id: string }) => row.role_id),
          ns + 'permission.party_read',
        ],
      );
    },
    { drafts: true },
  );
});
