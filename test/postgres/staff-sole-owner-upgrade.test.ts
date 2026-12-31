// postgres-suite: postgres-913 (estimate 240 s)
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
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

const ALONE = 'decision requires a separate approver';
const WAITS = `${ALONE} (another approver can now decide)`;
const SENTENCE =
  'You are the only person who can approve changes, so you are approving this new version yourself. Nobody else has checked it with your own changes. To have a second person check changes, name a reviewer.';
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

      const next = shippedVersion(withOurs([{ label: 'Dock note' }], '1.0.0'), {
        envelope: readCompiledRelease('apps/web/release/app.compiled'),
      });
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
      const staged: { status: string; preparationId?: MintedUuid }[] = [];
      await review.activations({ release, staging: new Map(), staged });
      const preparation = staged[0]?.preparationId;
      assert.ok(preparation, JSON.stringify(staged));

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
      const choice = {
        kind: 'customize',
        company: null,
        targets: [preparation],
      };
      interface Reviewed {
        digest: string;
        terms: { targets: { ownApproval?: Record<string, unknown> }[] };
      }
      const asOwner = () =>
        (f.identity.review(choice, handle) as Promise<Reviewed>).then(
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
      ) =>
        client
          .query<{ item: { ownApproval?: { reason: string } } }>(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
            [tenantId, environmentId, principal, preparation],
          )
          .then(
            ({ rows }) =>
              rows[0]!.item.ownApproval?.reason ?? 'as somebody else',
            (error: Error) => refusal(error),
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
      await approver(false);
      assert.deepEqual(await asOwner(), offered);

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
      const press = async () => {
        const reviewed = (await f.identity.review(choice, handle)) as Reviewed;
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
                  [preparation],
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
      const proof = await press();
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
        /<li data-own-approval><strong>New version of the application<\/strong>: approved by the only person who can approve/u,
      );
    },
    { drafts: true },
  );
});
