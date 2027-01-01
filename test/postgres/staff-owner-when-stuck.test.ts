// postgres-suite: postgres-885 (estimate 170 s)
/**
 * OWNER-WHEN-STUCK-1 (owner, 31 December 2026: "Owner, when stuck. The owner may
 * approve, but only if nobody without own changes can."): two people can approve
 * and both made changes. The owner takes a new version of ours from the notice
 * until it is live, in the real sign-in; never while somebody without a change
 * could approve it, and never a design.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { bootstrapStaff } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { openStaffPublisher } from '../../apps/api/src/staff-publisher.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { upgradeNotice } from '../../apps/web/src/customize-upgrade-answers.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  aside,
  bootVersion,
  decidingPerson,
  type OwnApproval,
  refusal,
  type Refused,
  verified,
} from '../helpers/owner-decides.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { pending } from '../helpers/staff-passkey-review.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

const ALONE = 'decision requires a separate approver';
const WAITS = `${ALONE} (another approver can now decide)`;
const OWNER_CAN = `${ALONE} (the owner can decide)`;
const NOBODY = `${ALONE} (nobody can decide)`;
const SENTENCE =
  'Everybody who can approve a new version has made changes that this one carries, so you are approving it yourself, as the owner. Nobody who made none of them has checked it. To have somebody else check, name a second approver who has made no changes.';
const note = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  field: { type: 'text', label },
  screens: 'record',
});

test('the owner approves a new version where everybody who can approve made changes, and only while nobody without one could', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const company = await firstCompany(f);
      const changes: string[] = [];
      for (const label of ['Shelf note', 'Crate note']) {
        const patch = await company.send(note(label));
        assert.deepEqual(await company.pass(), ['PREPARED']);
        await company.approve(patch);
        assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
        changes.push(patch);
      }
      const app = await ownerSession(f);
      const person = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(app),
        foreground: false,
      })).enter({});
      const owner = person.principalId as string;
      const approver = (principal: string, eligible: boolean) =>
        pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
          [tenantId, principal, eligible, owner, randomUUID()],
        );
      // Who approved these two can approve no more. Wes can, and made the second.
      await pool.query(
        `SELECT platform.set_release_approver_eligibility($1,a.principal_id,false,$2,gen_random_uuid())
           FROM platform.staff_accounts a WHERE a.tenant_id=$1 AND a.principal_id<>$2::uuid`,
        [tenantId, owner],
      );
      const wes = await anotherApprover(pool, realm, 'Wes Maker');
      await aside(
        pool,
        (client) =>
          client.query(
            'UPDATE platform.customization_patches SET authored_by=$2 WHERE patch_id=$1',
            [changes[1], wes],
          ),
        'COMMIT',
      );

      const next = shippedVersion(withOurs([{ label: 'Dock note' }], '1.0.0'), {
        envelope: readCompiledRelease('apps/web/release/app.compiled'),
      });
      const drafted = await bootVersion(
        review.databaseUrl('postgres'),
        'staff-browser',
        next,
      );
      assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
      const release = {
        authored: next.authored,
        compiled: next.envelope,
        acknowledgement: next.acknowledgement,
      };
      const staged: { status: string; preparationId?: MintedUuid }[] = [];
      await review.activations({ release, staging: new Map(), staged });
      const preparation = staged[0]?.preparationId;
      assert.ok(preparation, JSON.stringify(staged));

      const at = await openStaffDraftingService(
        review.databaseUrl('north_star_runtime'),
        realm,
        release,
      );
      review.onClose(() => at.close());
      const stands = async () =>
        (await at.customize.status(person)).upgradeStands;
      // The notice, to everybody who opens Customize.
      assert.match(
        upgradeNotice(await stands()),
        /finds it under Decisions\. Whoever made one of your changes cannot approve it, except the owner, when everybody who can approve has made one\. If nobody finds it there, name another second approver who made none of them\.<\/p>/u,
      );

      const her = await decidingPerson(pool, realm, f.identity, owner);
      const his = await decidingPerson(pool, realm, f.identity, wes);
      const offered: OwnApproval & { departures?: unknown } = {
        reason: 'owner-when-stuck',
        approvers: 2,
        draftedBy: 'platform',
        makers: [{ person: wes, name: 'Wes Maker' }],
        sentence: SENTENCE,
      };
      const stuck = async () => {
        const said = await her.offered(preparation);
        if (typeof said === 'string') return said;
        const { departures, ...rest } = said as typeof offered;
        assert.ok(Array.isArray(departures));
        return rest;
      };
      assert.deepEqual(
        await stuck(),
        offered,
        'the owner cannot take a new version where everybody made changes',
      );
      // The other one is no owner: refused as before, and told who can.
      assert.equal(
        await his.offered(preparation),
        OWNER_CAN,
        'an approver who is no owner was offered what they made a part of',
      );
      assert.equal(
        await his.told(preparation),
        'you made one of the changes that this new version carries, and so did everybody else who can approve. The owner can approve it now.',
      );

      // An owner who made none approves it as anybody does, and he is told no more
      // than is so.
      const withoutHers = (principal: string) =>
        aside(pool, async (client) => {
          await client.query(
            'UPDATE platform.customization_patches SET authored_by=gen_random_uuid() WHERE patch_id=$1',
            [changes[0]],
          );
          return client
            .query<{ item: { ownApproval?: unknown } }>(
              `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
              [tenantId, environmentId, principal, preparation],
            )
            .then(
              ({ rows: [row] }) => row!.item.ownApproval ?? 'as somebody else',
              (error: Refused) => [refusal(error), error.hint],
            );
        });
      assert.equal(await withoutHers(owner), 'as somebody else');
      assert.deepEqual(
        await withoutHers(wes),
        [
          OWNER_CAN,
          'you made one of the changes that this new version carries. The owner can approve it now.',
        ],
        'an approver was told that the owner made a change, who made none',
      );

      // Somebody without a change can approve: it is theirs, and the owner waits.
      const tess = await anotherApprover(pool, realm, 'Tess None');
      const hers = await decidingPerson(pool, realm, f.identity, tess);
      assert.equal(
        await stuck(),
        WAITS,
        'the owner was offered a new version while somebody without a change can approve it',
      );
      assert.equal(await his.offered(preparation), ALONE);
      assert.equal(await hers.offered(preparation), 'as somebody else');
      // The same while that person is in recovery, and she reads whom she waits for.
      const recovery = async (principal: string, on: boolean) => {
        await pool.query(
          on
            ? `INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,token_digest,kind,issuer_id,expires_at)
               VALUES($1,$2,$3,$4,'recover',$5,now()+interval '1 day')`
            : 'DELETE FROM platform.staff_invitations WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND $4::bytea IS NOT NULL AND $5::uuid IS NOT NULL',
          [tenantId, environmentId, principal, randomBytes(32), owner],
        );
        await pool.query(
          'UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
          [tenantId, environmentId, principal, on ? 'pending' : 'active'],
        );
      };
      await recovery(tess, true);
      assert.equal(
        await stuck(),
        WAITS,
        'a person in recovery without a change did not count',
      );
      assert.equal(
        await her.told(preparation),
        'Tess None is re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve this new version yourself. Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.',
      );
      await approver(tess, false);
      // One in recovery who made a change is one of the makers.
      await recovery(wes, true);
      assert.deepEqual(await stuck(), offered);
      await recovery(wes, false);
      await recovery(tess, false);

      // Whoever cannot be told to have made a part counts as one who can approve.
      const asked = <T>(sql: string, values: unknown[]) =>
        pool.query<{ said: T }>(`SELECT ${sql} AS said`, values);
      const decides = async (
        principal: string,
        upgrade: string | null = drafted.upgradeId,
      ) =>
        (
          await asked<OwnApproval | null>(
            'north_star_internal.staff_owner_decides($1,$2,$3,$4,$5)',
            [tenantId, environmentId, principal, preparation, upgrade],
          )
        ).rows[0]!.said?.reason ?? null;
      assert.equal(await decides(owner), 'owner-when-stuck');
      assert.equal(
        await decides(owner, randomUUID()),
        null,
        'somebody of whom nobody can tell counted as a maker',
      );
      assert.equal(
        await decides(owner, null),
        null,
        'a design was let through',
      );
      assert.equal(await decides(wes), null, 'an approver without the seat');
      // As a maker they are kept away where nobody can tell, as before.
      assert.equal(
        (
          await asked<boolean>(
            'north_star_internal.staff_upgrade_made_by($1,$2,$3,$4)',
            [tenantId, environmentId, randomUUID(), owner],
          )
        ).rows[0]!.said,
        true,
      );
      // The owner of another company decides nothing here.
      const other = {
        ...realm,
        tenantId: randomUUID(),
        environmentId: randomUUID(),
      };
      await pool.query(
        'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
        [other.tenantId],
      );
      await pool.query(
        'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
        [other.tenantId, other.environmentId],
      );
      await bootstrapStaff(pool, other, {
        name: 'Other owner',
        contact: 'attended channel',
      });
      const stranger = await pool.query<{ principal_id: string }>(
        'SELECT principal_id::text FROM platform.staff_accounts WHERE tenant_id=$1',
        [other.tenantId],
      );
      assert.equal(
        await decides(stranger.rows[0]!.principal_id),
        null,
        'the owner of another company decided here',
      );
      // Without an owner's seat among them nobody can, and both read it.
      const unseated = (principal: string) =>
        aside(pool, async (client) => {
          await client.query(
            `UPDATE platform.current_policy_memberships m SET revoked_at=now() FROM platform.current_policy_roles r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
                AND r.role_key='staff-owner' AND m.tenant_id=$1 AND m.principal_id=$2`,
            [tenantId, owner],
          );
          // She keeps the right to approve, by a role that is no owner's.
          const role = randomUUID();
          await client.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [tenantId, environmentId, role, 'decision-' + role],
          );
          await client.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
            [tenantId, environmentId, owner, role],
          );
          return client
            .query(
              `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)`,
              [tenantId, environmentId, principal, preparation],
            )
            .then(
              () => 'let through',
              (error: Refused) => [refusal(error), error.hint],
            );
        });
      const nobody = [
        NOBODY,
        'nobody here may approve this new version. It carries the changes of your company, and everybody who can approve made one of them. Name another second approver, who made none.',
      ];
      assert.deepEqual(await unseated(owner), nobody);
      assert.deepEqual(await unseated(wes), nobody);

      // Pressed, and Tess can approve before it is recorded: not applied, for
      // good, and it waits for her.
      const verifier = new pg.Pool({
        ...pool.options,
        user: 'north_star_activation_verifier',
      });
      verifier.on('error', () => undefined);
      review.onClose(() => verifier.end());
      const late = await her.press(preparation);
      await approver(tess, true);
      assert.deepEqual(await verified(verifier, realm, late), ['refused']);
      assert.equal(
        (
          await pool.query<{ reason: string }>(
            'SELECT refusal_reason AS reason FROM platform.staff_decision_receipts WHERE proof_id=$1',
            [late],
          )
        ).rows[0]!.reason,
        'decision waits for another approver',
      );
      await approver(tess, false);

      // In the browser: he reads who can, she reads what she does and does it.
      const browser = await launchStaffBrowser(f);
      review.onClose(() => browser.close());
      const elsewhere = await browser.newContext();
      await elsewhere.addCookies([
        {
          name: '__Host-identity-session',
          value: his.handle,
          url: realm.identityOrigin,
          secure: true,
          httpOnly: true,
          sameSite: 'Strict',
        },
      ]);
      const seat = await elsewhere.newPage();
      seat.setDefaultTimeout(15000);
      assert.ok(
        !(await pending(seat, realm.identityOrigin)).some(
          ({ target }) => target === preparation,
        ),
        'an approver who made a change finds the new version',
      );
      await seat.locator('select[name=kind]').selectOption('customize');
      await seat.getByLabel('Target IDs').fill(preparation);
      await seat.getByRole('button', { name: 'Review terms' }).click();
      await seat
        .getByText(
          'Not approved: you made one of the changes that this new version carries, and so did everybody else who can approve. The owner can approve it now.',
        )
        .waitFor();
      const { page } = await ownerPageFor(browser, f);
      const rows = (await pending(page, realm.identityOrigin)).filter(
        ({ kind }) => kind === 'customize',
      );
      const index = rows.findIndex(({ target }) => target === preparation);
      assert.ok(index >= 0, 'the owner cannot find the new version');
      const button = page
        .getByRole('button', { name: /^customize ·/u })
        .nth(index);
      assert.match(
        (await button.textContent()) ?? '',
        /New version of the application/u,
      );
      await button.click();
      await page.getByRole('button', { name: 'Review terms' }).click();
      const words = page.locator('#terms [data-own-approval]');
      await words.waitFor();
      assert.equal((await words.textContent())?.trim(), SENTENCE);
      assert.equal(
        await words
          .getByRole('link', {
            name: 'name a second approver who has made no changes',
          })
          .getAttribute('href'),
        '/staff',
      );
      assert.match(
        (await page.locator('#terms [data-own-approval-help]').textContent()) ??
          '',
        /^Invite the person on Staff first, .* Wes Maker can approve new versions too, and made changes that this one carries\./u,
      );
      assert.ok(
        !((await page.locator('#terms').textContent()) ?? '').includes(
          'the only person who can approve',
        ),
      );
      await page
        .getByRole('button', { name: 'Approve this new version myself' })
        .click();
      const confirmed = page.getByText(/Confirmed\. Decision reference /u);
      await confirmed.waitFor();
      const proof = (await confirmed.textContent())!
        .split('Decision reference ')[1]!
        .trim();
      assert.deepEqual(await verified(verifier, realm, proof), ['recorded']);
      const { rows: kept } = await pool.query<{
        own: OwnApproval & { author: string; departures: { name: string }[] };
      }>(
        'SELECT staff_own_approval AS own FROM platform.release_approvals WHERE preparation_id=$1',
        [preparation],
      );
      assert.equal(kept.length, 1);
      const { own } = kept[0]!;
      assert.deepEqual(
        [own.reason, own.approvers, own.author, own.makers],
        ['owner-when-stuck', 2, owner, offered.makers],
        'the record does not name who else could approve and made a change',
      );
      assert.ok(own.departures.some(({ name }) => name === 'Tess None'));

      // The row itself asks once more, and knows two words only.
      const again = (reason?: string) =>
        aside(pool, async (client) => {
          await client.query(
            'ALTER TABLE platform.release_approvals ENABLE ALWAYS TRIGGER zzz_staff_own_approval',
          );
          if (reason) {
            const { rowCount } = await client.query(
              `UPDATE platform.staff_decision_proofs SET terms=jsonb_set(terms,'{targets,0,ownApproval,reason}',to_jsonb($2::text)) WHERE proof_id=$1`,
              [late, reason],
            );
            assert.equal(rowCount, 1);
          }
          return client
            .query<{ own: { proof?: string } | null }>(
              `INSERT INTO platform.release_approvals
               SELECT (jsonb_populate_record(NULL::platform.release_approvals, to_jsonb(a) || $2::jsonb)).*
                 FROM platform.release_approvals a WHERE a.staff_proof_id=$1
               RETURNING staff_own_approval AS own`,
              [
                proof,
                JSON.stringify({
                  approval_id: randomUUID(),
                  activation_attempt_id: randomUUID(),
                  staff_proof_id: late,
                  staff_review_target: null,
                  staff_own_approval: null,
                }),
              ],
            )
            .then(
              ({ rows: [row] }) => row?.own?.proof === late,
              (error: Error) => error.message,
            );
        });
      assert.equal(await again(), true);
      await approver(tess, true);
      assert.equal(
        await again(),
        ALONE,
        'the approval row did not ask whether somebody without a change can approve',
      );
      await approver(tess, false);
      for (const word of ['sole-owner', 'somebody'])
        assert.equal(
          await again(word),
          ALONE,
          'the approval row took a reason that does not hold',
        );
      // That moved the approvers' policy, and an approval from before it is
      // void: she presses once more.
      const last = await her.press(preparation);
      assert.deepEqual(await verified(verifier, realm, last), ['recorded']);
      assert.deepEqual(
        (await review.activations({ release, staging: new Map() }))
          .map(({ status }) => status)
          .filter((status) => status === 'SWAPPED_VERIFIED'),
        ['SWAPPED_VERIFIED'],
      );
      assert.equal(await stands(), undefined);
      const visit = transport(f, app);
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /<strong>New version of the application<\/strong>: approved on [^<]* by the owner; everybody who could approve it then had made changes that it carries, and nobody who made none of them checked it/u,
      );

      // A design is no new version. With the changes of both in it neither may
      // approve it, and her own one waits for Wes.
      const live = await readVerifiedServing(review.runtime, person);
      assert.ok(live);
      const on = {
        pointerId: live.pointerId,
        releaseId: live.releaseId,
        fence: live.fence,
      };
      const design = await at.drafting.draftStaffPreview(
        note('Rack note'),
        person,
        on,
      );
      assert.ok(design.status === 'drafted', JSON.stringify(design));
      await at.drafting.requestStaffReview(design.patchId, person, on);
      const worker = await openStaffPublisher(
        review.databaseUrl('postgres'),
        realm,
        review.verifier,
        release,
      );
      review.onClose(async () => {
        await worker.close();
      });
      assert.deepEqual(
        (await worker.publisher.prepareRequestedReviews()).map(
          ({ status }) => status,
        ),
        ['PREPARED'],
      );
      const sent = (
        await pool.query<{ preparation_id: MintedUuid }>(
          'SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1',
          [design.patchId],
        )
      ).rows[0]!.preparation_id;
      assert.equal(
        await her.offered(sent),
        WAITS,
        'the owner was offered a design while somebody else can approve',
      );
      const both = (principal: string) =>
        aside(pool, async (client) => {
          await client.query(
            `INSERT INTO platform.customization_patches
             SELECT (jsonb_populate_record(NULL::platform.customization_patches, to_jsonb(k) || jsonb_build_object(
                       'patch_id', gen_random_uuid(), 'parent_revision_id', gen_random_uuid(), 'authored_by', $2::text))).*
               FROM platform.customization_patches k WHERE k.patch_id=$1`,
            [design.patchId, wes],
          );
          // One of several changes, as designs were before a review held one.
          await client.query(
            'UPDATE platform.release_activation_preparations SET staff_review_patch_id=NULL WHERE preparation_id=$1',
            [sent],
          );
          return client
            .query<{ item: { ownApproval?: unknown } | null }>(
              `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
              [tenantId, environmentId, principal, sent],
            )
            .then(
              ({ rows: [row] }) => (row!.item ? 'let through' : 'no design'),
              refusal,
            );
        });
      for (const principal of [owner, wes])
        assert.equal(
          await both(principal),
          ALONE,
          'a design with the changes of both was let through',
        );
    },
    { drafts: true },
  );
});
