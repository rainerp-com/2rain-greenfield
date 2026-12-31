// postgres-suite: postgres-795 (estimate 159 s)
/**
 * UPGRADE-REPAIR-1 (owner, 30 December 2026: "Yes, allow it"): somebody who runs
 * a company alone takes a new version of ours that carries the company's own
 * changes, in the real sign-in, from the notice until it is live. Only while
 * nobody else could approve it, only when it replays the live design and
 * nothing else, and recorded for ever that nobody else checked it.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { bootstrapStaff, scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { openStaffPublisher } from '../../apps/api/src/staff-publisher.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { upgradeIdOf } from '../../packages/postgres-provider/src/customization-service.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { ANSWERS_SHUT } from '../helpers/answers-signed-world.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { leaves } from '../helpers/answered-chain.js';
import { plantTwin } from '../helpers/planted-upgrade.js';
import { pending } from '../helpers/staff-passkey-review.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { firstCompany } from '../helpers/staff-second-company.js';

const ALONE = 'decision requires a separate approver';
const WAITS = `${ALONE} (another approver can now decide)`;
const SENTENCE =
  'You are the only person who can approve a new version, so you are approving this one yourself. Nobody else has checked it with your own changes. To have a second person check new versions, name a second approver.';
const refusal = (error: Error & { detail?: string }) =>
  error.detail ? `${error.message} (${error.detail})` : error.message;
const note = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  field: { type: 'text', label },
  screens: 'record',
});

test('a sole owner takes a new version that carries the changes of the company, and only while nobody else could approve it', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const company = await firstCompany(f);
      // What it says of answers holds while they are shut.
      await pool.query(ANSWERS_SHUT);
      const replica = async <T>(
        work: (client: pg.PoolClient) => Promise<T>,
        end: 'COMMIT' | 'ROLLBACK' = 'ROLLBACK',
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          const done = await work(client);
          await client.query(end);
          return done;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      };

      // Two changes are live: one of the owner, one of somebody who left.
      const changes: string[] = [];
      for (const label of ['Shelf note', 'Crate note']) {
        const patch = await company.send(note(label));
        assert.deepEqual(await company.pass(), ['PREPARED']);
        await company.approve(patch);
        assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
        changes.push(patch);
      }
      await replica(
        (client) =>
          client.query(
            'UPDATE platform.customization_patches SET authored_by=gen_random_uuid() WHERE patch_id=$1',
            [changes[1]],
          ),
        'COMMIT',
      );

      // A server of ours starts with a newer version, and the worker puts it up.
      const ship = async (
        names: readonly string[],
        before: unknown,
        answered = false,
      ) => {
        const next = shippedVersion(
          withOurs(
            names.map((label) => ({ label })),
            '1.0.0',
          ),
          { envelope: before },
        );
        const booted = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication: next.envelope,
          customization: {
            acknowledgement: next.acknowledgement,
            firstPartyAuthored: next.authored,
          },
          databaseUrl: review.databaseUrl('postgres'),
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        const drafted = booted.customizationUpgrade;
        await booted.close();
        assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
        const release = {
          authored: next.authored,
          compiled: next.envelope,
          acknowledgement: next.acknowledgement,
        };
        // One that was answered before the company had staff accounts is not
        // put up for a decision: the yes to it would be refused.
        if (answered) {
          const was = (
            await pool.query<{ payload: Buffer }>(
              'SELECT payload FROM platform.customization_upgrades WHERE upgrade_id=$1',
              [drafted.upgradeId],
            )
          ).rows[0]!.payload;
          const bytes = Buffer.from(
            canonicalize({
              ...(JSON.parse(was.toString('utf8')) as object),
              answers: [leaves({ patchId: changes[0]!, member: 0 })],
            }),
          );
          const becomes = (payload: Buffer, from: string, to: string) =>
            replica(
              (client) =>
                client.query(
                  `UPDATE platform.customization_upgrades SET upgrade_id=$3, payload=$2, payload_digest=encode(sha256($2),'hex')
                    WHERE upgrade_id=$1`,
                  [from, payload, to],
                ),
              'COMMIT',
            );
          await becomes(bytes, drafted.upgradeId, upgradeIdOf(bytes));
          const none: { status: string }[] = [];
          await review.activations({
            release,
            staging: new Map(),
            staged: none,
          });
          assert.deepEqual(
            none,
            [],
            'a version that nobody may approve is put up for a decision',
          );
          await becomes(was, upgradeIdOf(bytes), drafted.upgradeId);
        }
        const staged: { status: string; preparationId?: MintedUuid }[] = [];
        await review.activations({ release, staging: new Map(), staged });
        const preparation = staged[0]?.preparationId;
        assert.ok(preparation, JSON.stringify(staged));
        return { drafted, release, preparation };
      };
      const { drafted, release, preparation } = await ship(
        ['Dock note'],
        readCompiledRelease('apps/web/release/app.compiled'),
        true,
      );
      // Answering a new version is not open in the real sign-in, by no way in:
      // the row itself is refused, in the very place of one that stands there.
      const withAnswers = (answers: readonly number[]) =>
        `UPDATE platform.customization_upgrades u SET payload=n.payload, payload_digest=encode(sha256(n.payload),'hex')
           FROM (SELECT upgrade_id, convert_to((convert_from(payload,'UTF8')::jsonb||'{"answers":[${answers.map((one) => `{"answer":${String(one)}}`).join()}]}')::text,'UTF8') AS payload
             FROM platform.customization_upgrades) n WHERE n.upgrade_id=u.upgrade_id AND u.upgrade_id=$1`;
      const written = (
        upgradeId: string,
        answers: readonly number[],
        live?: { readonly upgradeId: string; readonly answers: number[] },
      ) =>
        replica(async (client) => {
          if (live)
            await client.query(withAnswers(live.answers), [live.upgradeId]);
          await client.query(withAnswers(answers), [upgradeId]);
          await client.query(
            `CREATE TEMP TABLE answered ON COMMIT DROP AS
               SELECT * FROM platform.customization_upgrades WHERE upgrade_id='${upgradeId}'`,
          );
          await client.query(
            'DELETE FROM platform.customization_upgrades WHERE upgrade_id=$1',
            [upgradeId],
          );
          await client.query('SET LOCAL session_replication_role = origin');
          return client
            .query(
              'INSERT INTO platform.customization_upgrades SELECT * FROM answered',
            )
            .then(
              () => 'written',
              (error: Error) => error.message,
            );
        });
      assert.equal(await written(drafted.upgradeId, []), 'written');
      assert.equal(
        await written(drafted.upgradeId, [1]),
        'upgrade.answersClosed',
        'an answered upgrade was written in the real sign-in',
      );
      // She reads the notice, and then the review on Decisions.
      const app = await ownerSession(f);
      const person = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(app),
        foreground: false,
      })).enter({});
      const owner = person.principalId;
      const at = await openStaffDraftingService(
        review.databaseUrl('north_star_runtime'),
        realm,
        release,
      );
      review.onClose(() => at.close());
      const stands = async () =>
        (await at.customize.status(person)).upgradeStands?.state;
      assert.equal(await stands(), 'waits');
      const handle = randomBytes(32).toString('base64url');
      await pool.query(
        `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
        [
          tenantId,
          environmentId,
          owner,
          digest(handle),
          randomBytes(32),
          randomBytes(32),
        ],
      );
      const choiceOf = (of: MintedUuid) => ({
        kind: 'customize',
        company: null,
        targets: [of],
      });
      const choice = choiceOf(preparation);
      interface Reviewed {
        digest: string;
        terms: { targets: { ownApproval?: Record<string, unknown> }[] };
      }
      const asOwner = (of = choice) =>
        (f.identity.review(of, handle) as Promise<Reviewed>).then(
          ({ terms }) => {
            const { reason, approvers, draftedBy, sentence } =
              terms.targets[0]!.ownApproval ?? {};
            return { reason, approvers, draftedBy, sentence };
          },
          (error: Error) => refusal(error),
        );
      // Who approved the two changes above can approve no more: she is alone.
      await pool.query(
        `SELECT platform.set_release_approver_eligibility($1,a.principal_id,false,$2,gen_random_uuid())
           FROM platform.staff_accounts a WHERE a.tenant_id=$1 AND a.principal_id<>$2::uuid`,
        [tenantId, owner],
      );
      const offered = {
        reason: 'sole-owner',
        approvers: 1,
        draftedBy: 'platform',
        sentence: SENTENCE,
      };
      assert.deepEqual(
        await asOwner(),
        offered,
        'a sole owner cannot take a new version with changes of the company',
      );
      const target = (
        client: pg.PoolClient | pg.Pool,
        principal = owner as string,
        says: (error: Error & { hint?: string }) => unknown = refusal,
      ) =>
        client
          .query<{ item: { ownApproval?: { reason: string } } }>(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
            [tenantId, environmentId, principal, preparation],
          )
          .then(
            ({ rows }) =>
              rows[0]!.item.ownApproval?.reason ?? 'as somebody else',
            (error: Error) => says(error),
          );

      // A second approver, before anything is pressed: it is theirs to decide.
      const second = randomUUID();
      const role = randomUUID();
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Second person','attended','active')`,
        [tenantId, environmentId, second, randomBytes(32)],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
        [tenantId, environmentId, role, 'decision-' + role],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
        [tenantId, environmentId, second, role],
      );
      const approver = (eligible: boolean) =>
        pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
          [tenantId, second, eligible, owner, randomUUID()],
        );
      await approver(true);
      assert.equal(
        await asOwner(),
        WAITS,
        'the author of an upgrade was offered it while somebody else can approve',
      );
      assert.equal(await target(pool, second), 'as somebody else');
      // That person made one of the changes in it: nobody here may, and she is
      // not told to wait for them.
      const bothMade = <T>(ask: (client: pg.PoolClient) => Promise<T>) =>
        replica(async (client) => {
          await client.query(
            'UPDATE platform.customization_patches SET authored_by=$2 WHERE patch_id=$1',
            [changes[1], second],
          );
          return ask(client);
        });
      assert.equal(await bothMade((client) => target(client, second)), ALONE);
      assert.equal(
        await bothMade((client) => target(client, owner, ({ hint }) => hint)),
        'nobody here may approve this new version. It carries the changes of your company, and everybody who can approve made one of them. Name another second approver, who made none.',
      );
      await approver(false);
      assert.deepEqual(await asOwner(), offered);
      // Somebody who reviews designs only can approve no new version, so she is
      // still the only one.
      assert.equal(
        await replica(async (client) => {
          await client.query('SET LOCAL session_replication_role = origin');
          await client.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,gen_random_uuid())',
            [tenantId, second, owner],
          );
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `INSERT INTO platform.staff_decision_proofs (tenant_id,environment_id,principal_id,family_id,session_generation,decision_kind,
               outcome,target_ids,terms,decision_digest,method,assurance,authenticated_at,expires_at,proof_id)
             SELECT e.tenant_id,$3,e.principal_id,gen_random_uuid(),'\\x00','reviewer','appoint',ARRAY[e.principal_id],'{}',
               decode(repeat('00',32),'hex'),'webauthn','user-verified-passkey',now(),now()+interval '1 minute',e.authority_event_id
               FROM platform.release_approver_eligibility_events e
              WHERE e.tenant_id=$1 AND e.principal_id=$2 ORDER BY e.policy_version DESC LIMIT 1`,
            [tenantId, second, environmentId],
          );
          return target(client);
        }),
        'sole-owner',
        'a design reviewer counted as somebody who can approve a new version',
      );

      // Something in it that is not the live design: another text of a change.
      const with_ = (sql: string, values: unknown[] = []) =>
        replica(async (client) => {
          await client.query(sql, values);
          return target(client);
        });
      assert.equal(
        await with_(
          `UPDATE platform.customization_patches SET payload=payload||convert_to(' ','UTF8'),
             payload_digest=encode(sha256(payload||convert_to(' ','UTF8')),'hex') WHERE patch_id=$1`,
          [changes[1]],
        ),
        ALONE,
        'a sole owner was offered an upgrade with a change that is not live',
      );
      // One change fewer than are live.
      assert.equal(
        await with_(
          `UPDATE platform.customization_upgrades u SET payload=n.payload, payload_digest=encode(sha256(n.payload),'hex')
             FROM (SELECT convert_to(jsonb_set(convert_from(payload,'UTF8')::jsonb,'{patchIds}',
                 (convert_from(payload,'UTF8')::jsonb->'patchIds')-1)::text,'UTF8') AS payload
               FROM platform.customization_upgrades WHERE upgrade_id=$1) n WHERE u.upgrade_id=$1`,
          [drafted.upgradeId],
        ),
        ALONE,
        'a sole owner was offered an upgrade that drops a live change',
      );
      // The same changes in another order, in a row beside the prepared one.
      const replays = async (upgrade: string) =>
        (
          await pool.query<{ exactly: boolean }>(
            'SELECT north_star_internal.staff_upgrade_replays_live($1,$2,$3) AS exactly',
            [tenantId, environmentId, upgrade],
          )
        ).rows[0]!.exactly;
      const twin = await plantTwin(
        pool,
        drafted.upgradeId,
        changes.toReversed(),
      );
      assert.equal(await replays(drafted.upgradeId), true);
      assert.equal(
        await replays(twin.upgradeId),
        false,
        'an upgrade with the live changes in another order counted as the same',
      );
      await twin.takeAway();
      // A change that nobody approved, tied to the release she would approve.
      assert.equal(
        await with_(
          `INSERT INTO platform.customization_patches
           SELECT (jsonb_populate_record(NULL::platform.customization_patches, to_jsonb(k) || jsonb_build_object(
                     'patch_id', gen_random_uuid(), 'parent_revision_id', gen_random_uuid(),
                     'resulting_release_id', p.target_release_id))).*
             FROM platform.customization_patches k JOIN platform.release_activation_preparations p ON p.preparation_id=$2
            WHERE k.patch_id=$1`,
          [changes[0], preparation],
        ),
        ALONE,
        'a sole owner was offered an upgrade with a drafted change beside it',
      );
      // Without the owner's seat nobody approves what they made, even alone.
      assert.equal(
        await with_(
          `UPDATE platform.current_policy_memberships m SET revoked_at=now() FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
              AND r.role_key='staff-owner' AND m.principal_id=$1`,
          [owner],
        ),
        ALONE,
        'an author without the seat approved an upgrade alone',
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
      const stranger = (
        await pool.query<{ principal_id: string }>(
          'SELECT principal_id::text FROM platform.staff_accounts WHERE tenant_id=$1',
          [other.tenantId],
        )
      ).rows[0]!.principal_id;
      const answer = await pool.query<{ answer: unknown }>(
        'SELECT north_star_internal.staff_sole_owner($1,$2,$3,$4) AS answer',
        [tenantId, environmentId, stranger, preparation],
      );
      assert.equal(answer.rows[0]!.answer, null, 'another company’s owner');

      // Pressed, and somebody else can approve before it is recorded: not
      // applied, for good. Pressed again, alone: recorded, and live.
      const press = async (of = choice) => {
        const reviewed = (await f.identity.review(of, handle)) as Reviewed;
        return scoped(
          f.identity.pool,
          realm,
          async (client) =>
            (
              await client.query<{ id: MintedUuid }>(
                `SELECT platform.staff_issue_decision($1,$2,$3,$4,NULL,'customize',$5,$6,clock_timestamp()+interval '5 minutes') AS id`,
                [
                  tenantId,
                  environmentId,
                  digest(handle),
                  owner,
                  of.targets,
                  reviewed.digest,
                ],
              )
            ).rows[0]!.id,
        );
      };
      const verifier = new pg.Pool({
        ...pool.options,
        user: 'north_star_activation_verifier',
      });
      verifier.on('error', () => undefined);
      review.onClose(() => verifier.end());
      const verify = async (proof: string) =>
        (await runDecisionVerifier(verifier, realm)).flatMap((row) =>
          'proof' in row && row.proof === proof ? [row.status] : [],
        );
      const late = await press();
      await approver(true);
      assert.deepEqual(await verify(late), ['refused']);
      await approver(false);

      // And in the browser: she finds it on Decisions by its name, reads that
      // nobody else checked it and how to name somebody, and approves it.
      const browser = await launchStaffBrowser(f);
      review.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const rows = (await pending(page, realm.identityOrigin)).filter(
        ({ kind }) => kind === 'customize',
      );
      const index = rows.findIndex((row) => row.target === preparation);
      assert.ok(index >= 0, 'the sole owner cannot find the new version');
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
          .getByRole('link', { name: 'name a second approver' })
          .getAttribute('href'),
        '/staff',
      );
      assert.match(
        (await page.locator('#terms [data-own-approval-help]').textContent()) ??
          '',
        /^Invite the person on Staff first, then choose “Name second approver” here on Decisions\. A design reviewer cannot approve a new version\./u,
      );
      await page
        .getByRole('button', { name: 'Approve this new version myself' })
        .click();
      const confirmed = page.getByText(/Confirmed\. Decision reference /u);
      await confirmed.waitFor();
      const proof = (await confirmed.textContent())!
        .split('Decision reference ')[1]!
        .trim();
      assert.deepEqual(await verify(proof), ['recorded']);
      const approved = await pool.query<{
        own: { reason: string; author: string; departures: { name: string }[] };
      }>(
        'SELECT staff_own_approval AS own FROM platform.release_approvals WHERE preparation_id=$1',
        [preparation],
      );
      assert.equal(approved.rowCount, 1);
      assert.equal(approved.rows[0]!.own.reason, 'sole-owner');
      assert.equal(approved.rows[0]!.own.author, owner);
      // Who could approve and stopped counting in the last 30 days is named.
      assert.ok(
        approved.rows[0]!.own.departures.some(
          ({ name }) => name === 'Second person',
        ),
      );
      // The row itself asks once more what the review and the verifier asked.
      const again = (sql?: string, of = changes[1]) =>
        replica(async (client) => {
          await client.query(
            'ALTER TABLE platform.release_approvals ENABLE ALWAYS TRIGGER zzz_staff_own_approval, ENABLE ALWAYS TRIGGER upgrade_answers_closed',
          );
          if (sql) await client.query(sql, [of]);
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
      assert.equal(
        await again(
          `UPDATE platform.customization_patches SET payload=payload||convert_to(' ','UTF8'),
             payload_digest=encode(sha256(payload||convert_to(' ','UTF8')),'hex') WHERE patch_id=$1`,
        ),
        ALONE,
        'the approval row did not ask whether the upgrade replays the live design',
      );
      // One that was answered before the company had staff accounts.
      assert.equal(
        await again(withAnswers([1]), drafted.upgradeId),
        'upgrade.answersClosed',
        'an answered upgrade was approved in the real sign-in',
      );
      assert.equal(await stands(), 'approved');
      assert.deepEqual(
        (await review.activations({ release, staging: new Map() })).map(
          ({ status }) => status,
        ),
        ['SWAPPED_VERIFIED'],
      );
      assert.equal(await stands(), undefined);
      // Said to everybody who opens the Builder.
      const visit = transport(f, app);
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /<h2>Approved by one person alone<\/h2><ul><li data-own-approval><strong>New version of the application<\/strong>: approved on [^<]* by the only person who could approve it then/u,
      );

      // A change of her own in between, made on the new version and approved by
      // her alone as well.
      const live = await readVerifiedServing(review.runtime, person);
      assert.ok(live);
      const on = {
        pointerId: live.pointerId,
        releaseId: live.releaseId,
        fence: live.fence,
      };
      const own = await at.drafting.draftStaffPreview(
        note('Rack note'),
        person,
        on,
      );
      assert.ok(own.status === 'drafted', JSON.stringify(own).slice(0, 900));
      await at.drafting.requestStaffReview(own.patchId, person, on);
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
      const { rows: sent } = await pool.query<{ preparation_id: MintedUuid }>(
        'SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1',
        [own.patchId],
      );
      assert.deepEqual(
        await verify(await press(choiceOf(sent[0]!.preparation_id))),
        ['recorded'],
      );
      assert.deepEqual(
        (await review.activations({ release, staging: new Map() })).map(
          ({ status }) => status,
        ),
        ['SWAPPED_VERIFIED'],
      );

      // And the version after it, on top of a new version she approved herself
      // and of that change.
      const after = await ship(['Dock note', 'Gate note'], release.compiled);
      // Answers that are live already go along with it, and no others.
      const answeredLive = { upgradeId: drafted.upgradeId, answers: [1] };
      assert.equal(
        await written(after.drafted.upgradeId, [1], answeredLive),
        'written',
        'a company with old answers cannot take another version',
      );
      assert.equal(
        await written(after.drafted.upgradeId, [1, 2], answeredLive),
        'upgrade.answersClosed',
      );
      const last = choiceOf(after.preparation);
      assert.deepEqual(await asOwner(last), offered);
      assert.deepEqual(await verify(await press(last)), ['recorded']);
      assert.deepEqual(
        (
          await review.activations({
            release: after.release,
            staging: new Map(),
          })
        ).map(({ status }) => status),
        ['SWAPPED_VERIFIED'],
      );
    },
    { drafts: true },
  );
});
