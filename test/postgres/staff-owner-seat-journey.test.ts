// postgres-suite: postgres-102 (estimate 200 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Page } from '@playwright/test';
import pg from 'pg';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { bootstrapStaff } from '../../apps/api/src/staff-identity.js';
import { csrf, type StaffRealm } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { staffStartBooks } from '../helpers/staff-books-start.js';
import { confirm, pending } from '../helpers/staff-passkey-review.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field, ownerSession } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

// OWNER-SEAT-1: a blank company run by the owner the attended install step
// created, with none of the five fixture grants (owner working permissions,
// bookkeeping role, owner's assign licence, reviewer membership and
// eligibility, location-create role). The install step seats the owner; the
// owner starts the books, names a reviewer by passkey, the reviewer approves
// the owner's design, the seat follows the verified design, and the owner
// assigns a published role. Disclosed remaining fixture state: the Builder's
// customize_author grant (planningSession's grantPreview), which is not a
// permission of the published design and so not part of the seat.

const ns = 'northstar.app:';
const BOOKS_CONFIGURE = 'northstar.ledger:permission.books_configure';
const refused = {
  status: 403,
  body: { message: 'Staff access could not be verified.' },
};

/** A JSON request from the signed-in identity page's own session. */
const caller = (page: Page) => (path: string, body: Record<string, unknown>) =>
  page.evaluate(
    async ({ path, body }) => {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          'x-erp-csrf': document
            .querySelector('meta[name=csrf]')!
            .getAttribute('content')!,
        },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as unknown };
    },
    { path, body },
  );

test('a blank company is run by its seated owner: books, a named reviewer, an approved design and an assigned role, with no fixture grant', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = r;
      const sorted = (rows: { pair: [string, string] }[]) =>
        rows
          .map(({ pair }) => pair)
          .sort((x, y) => x.join(' ').localeCompare(y.join(' ')));
      const seatOf = async (scope: {
        tenantId: string;
        environmentId: string;
      }) =>
        sorted(
          (
            await pool.query<{ pair: [string, string] }>(
              `SELECT ARRAY[g.permission_id,g.resource_id] AS pair
                 FROM platform.current_policy_permission_grants g
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                WHERE (role.tenant_id,role.environment_id)=($1,$2) AND role.role_key='staff-owner'
                  AND role.revoked_at IS NULL AND g.revoked_at IS NULL`,
              [scope.tenantId, scope.environmentId],
            )
          ).rows,
        );
      const verifiedDesign = async () =>
        sorted(
          (
            await pool.query<{ pair: [string, string] }>(
              `SELECT ARRAY[pair->>0,pair->>1] AS pair
                 FROM north_star_internal.staff_verified_app($1,$2) app
                 CROSS JOIN LATERAL jsonb_array_elements(
                   north_star_internal.staff_selected_grants(app.definition,'"all"'::jsonb,false)) pair`,
              [tenantId, environmentId],
            )
          ).rows,
        );
      const eligible = async (principal: string) =>
        (
          await pool.query<{ eligible: boolean | null }>(
            `SELECT (SELECT eligible FROM platform.release_approver_eligibility_events
                      WHERE tenant_id=$1 AND principal_id=$2
                      ORDER BY policy_version DESC LIMIT 1) AS eligible`,
            [tenantId, principal],
          )
        ).rows[0]!.eligible;

      // A second tenant with its own installed owner and no verified design.
      const other: StaffRealm = {
        ...r,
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

      // 1. The install step seated the owner with the verified design.
      const installed = await verifiedDesign();
      assert.ok(
        installed.some(([permission]) => permission === BOOKS_CONFIGURE),
      );
      assert.deepEqual(await seatOf(r), installed, 'the owner seat');
      assert.deepEqual(await seatOf(other), [], 'the other tenant seat');
      assert.equal(
        (
          await pool.query(
            `SELECT FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              WHERE (role.tenant_id,role.environment_id)=($1,$2) AND role.role_key='staff-member'`,
            [tenantId, environmentId],
          )
        ).rowCount,
        0,
        'the member role holds a grant',
      );

      const browser = await launchStaffBrowser(f);
      try {
        const { page: ownerPage } = await ownerPageFor(browser, f);
        // The seated owner creates the company's first location (the Builder
        // opens on a location record); no installer location-create role.
        const { invoke } = await staffStockCommands(f, await ownerSession(f));
        const locationId = randomUUID();
        await invoke('location_create', {
          recordId: locationId,
          relations: {},
          values: {
            [ns + 'field.location_code']: 'NORTH',
            [ns + 'field.location_name']: 'North depot',
            [ns + 'field.location_type']: ns + 'option.warehouse',
          },
        });
        f.locationId = locationId;
        const session = await planningSession(f);
        const owner = session.actor.principalId;
        assert.equal(await eligible(owner), true, 'the install licence');

        // 2. The owner starts the books under the seat alone.
        const accounts = await staffStartBooks(
          f,
          session.handle,
          owner,
          f.company,
          '2026-01-01',
          [{ code: '1300', kind: 'inventory_asset', label: 'Inventory' }],
          'form',
        );
        assert.ok(accounts.inventory_asset, 'the seated owner started books');

        // 3. The owner invites a reviewer, who enrolls on their own device.
        await ownerPage.goto(r.identityOrigin + '/staff');
        await ownerPage
          .getByLabel('Staff name', { exact: true })
          .fill('Design reviewer');
        await ownerPage
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await ownerPage
          .getByRole('button', { name: 'Invite staff member' })
          .click();
        const link = ownerPage.getByLabel('Enrollment link');
        await link.waitFor();
        const token = (await link.inputValue()).split('#invite=')[1]!;
        const reviewerContext = await browser.newContext();
        const reviewerPage = await reviewerContext.newPage();
        reviewerPage.setDefaultTimeout(15000);
        await passkeyDevice(reviewerContext, reviewerPage);
        await enroll(reviewerPage, f, token);
        await signIn(reviewerPage, f);
        const reviewer = (
          await pool.query<{ principal_id: string }>(
            `SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Design reviewer' AND status='active'`,
            [tenantId, environmentId],
          )
        ).rows[0]!.principal_id;
        assert.ok(reviewer);
        const footprint = async (principal: string) =>
          (
            await pool.query<{ grants: number; assignments: number }>(
              `SELECT (SELECT count(*)::int FROM platform.current_policy_memberships m
                         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                          AND m.revoked_at IS NULL AND g.revoked_at IS NULL) AS grants,
                      (SELECT count(*)::int FROM platform.current_policy_memberships
                        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
                          AND staff_company_assignment AND revoked_at IS NULL) AS assignments`,
              [tenantId, environmentId, principal],
            )
          ).rows[0]!;
        assert.deepEqual(await footprint(reviewer), {
          grants: 0,
          assignments: 0,
        });
        assert.equal(await eligible(reviewer), null);

        // 4. The owner sends a design for review.
        const { visit, builder, handle } = session;
        const before = await session.active();
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewHeaderLink: ns + 'entity.party',
          previewLink: ns + 'entity.item',
          previewLinkLabel: 'Product',
          previewLines: 'Entries',
          previewValue: 'Requested',
          previewType: 'exactDecimal',
          previewLabel: 'Dispatch orders',
          previewHeaderLinkLabel: 'Customer',
          previewStock: 'demandAndTakeWithCost',
        });
        const proposal = await visit(builder, form);
        assert.equal(proposal.status, 200, 'expected a stock proposal');
        form.set('previewSave', field(proposal.html, 'previewSave'));
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'expected a saved plan');
        form.delete('previewSave');
        const reviewToken = field(saved.html, 'previewReview');
        form.set('previewReview', reviewToken);
        assert.ok(
          (await visit(builder, form)).html.includes('Sent for review'),
        );
        const patch = reviewToken.split('.')[0]!;
        const preparation = (
          await pool.query<{ preparation_id: MintedUuid }>(
            `SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patch],
          )
        ).rows[0]!.preparation_id;
        assert.ok(
          !(await pending(reviewerPage, r.identityOrigin)).some(
            (row) => row.target === preparation,
          ),
          'an invitation alone authorized a review',
        );

        // 5. The owner names the reviewer by passkey, never themself.
        await ownerPage.goto(r.identityOrigin + '/decisions');
        const ownerCall = caller(ownerPage);
        assert.deepEqual(
          await ownerCall('/review', {
            kind: 'reviewer',
            outcome: 'appoint',
            company: null,
            targets: [owner],
          }),
          refused,
          'the owner reviewed naming themself reviewer',
        );
        const verifier = new pg.Pool({
          ...pool.options,
          user: 'north_star_activation_verifier',
        });
        try {
          const decide = async (choose: () => Promise<void>) => {
            await ownerPage.goto(r.identityOrigin + '/decisions');
            await choose();
            await ownerPage
              .getByRole('button', { name: 'Review terms' })
              .click();
            await ownerPage.waitForFunction(
              () =>
                !(
                  document.querySelector(
                    'button[value=decision]',
                  ) as HTMLButtonElement
                ).disabled,
            );
            await ownerPage
              .getByRole('button', { name: 'Confirm with passkey' })
              .click();
            const confirmed = ownerPage.getByText(
              /Confirmed\. Decision reference /u,
            );
            await confirmed.waitFor();
            return (await confirmed.textContent())!
              .split('Decision reference ')[1]!
              .trim();
          };
          const verify = async (proof: string) => {
            const results = await runDecisionVerifier(verifier, r);
            assert.deepEqual(
              results
                .filter((row) => 'proof' in row && row.proof === proof)
                .map((row) => row.status),
              ['recorded'],
              'the verifier did not record the signed decision',
            );
          };
          const named = await decide(async () => {
            await ownerPage
              .locator('select[name=kind]')
              .selectOption({ label: 'Name design reviewer · appoint' });
            await ownerPage.locator('textarea[name=targets]').fill(reviewer);
          });
          assert.equal(await eligible(reviewer), null, 'named before verify');
          await verify(named);
          assert.equal(await eligible(reviewer), true, 'the named reviewer');
          assert.deepEqual(await footprint(reviewer), {
            grants: 0,
            assignments: 0,
          });

          // 6. The reviewer approves the owner's design; it is activated.
          const { proof: approval } = await confirm(
            reviewerPage,
            r.identityOrigin,
            preparation,
          );
          await verify(approval);
          assert.equal((await review.activate(patch)).status, 'activated');
          const live = await session.active();
          assert.notEqual(live.release, before.release);

          // The seat followed the verified design, in this tenant only.
          const designed = await verifiedDesign();
          const create = ns + 'permission.custom_dispatch_orders_create';
          assert.ok(designed.some(([permission]) => permission === create));
          assert.ok(!installed.some(([permission]) => permission === create));
          assert.deepEqual(await seatOf(r), designed, 'the re-synced seat');
          assert.deepEqual(await seatOf(other), [], 'the other tenant seat');

          // 7. The owner assigns a published role; the reviewer, as a member
          // holding nothing, can offer or assign none, and the owner cannot
          // assign it to themself.
          const admin = (
            await pool.query<{ version: string }>(
              `SELECT version::text FROM north_star_internal.staff_role_catalog($1,$2)
                WHERE role_key='admin'`,
              [tenantId, environmentId],
            )
          ).rows;
          assert.equal(admin.length, 1);
          const adminVersion = admin[0]!.version;
          await reviewerPage.goto(r.identityOrigin + '/decisions');
          const reviewerCall = caller(reviewerPage);
          assert.deepEqual(
            await reviewerCall('/company-roles', { company: f.company }),
            refused,
            'a member without a role was offered company roles',
          );
          assert.deepEqual(
            await reviewerCall('/review', {
              kind: 'grant',
              outcome: 'grant',
              company: f.company,
              targets: [owner, adminVersion],
            }),
            refused,
            'a member without a role reviewed an assignment',
          );
          await ownerPage.goto(r.identityOrigin + '/decisions');
          assert.deepEqual(
            await ownerCall('/review', {
              kind: 'grant',
              outcome: 'grant',
              company: f.company,
              targets: [owner, adminVersion],
            }),
            refused,
            'the owner reviewed assigning a role to themself',
          );
          const granted = await decide(async () => {
            await ownerPage.locator('select[name=kind]').selectOption('grant');
            await ownerPage.locator('textarea[name=targets]').fill(reviewer);
            await ownerPage.locator('input[name=company]').fill(f.company);
            await ownerPage
              .getByRole('button', { name: 'Find company staff roles' })
              .click();
            await ownerPage
              .getByRole('button', { name: 'Admin', exact: true })
              .click();
            assert.deepEqual(
              (
                await ownerPage.locator('textarea[name=targets]').inputValue()
              ).split('\n'),
              [reviewer, adminVersion],
            );
          });
          await verify(granted);
          assert.deepEqual(
            (
              await pool.query<{ role: string }>(
                `SELECT role_id::text AS role FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                    AND staff_company_assignment AND revoked_at IS NULL`,
                [tenantId, environmentId, reviewer, f.company],
              )
            ).rows.map((row) => row.role),
            [adminVersion],
            'the verified assignment',
          );
          // The owner holds no company assignment of their own.
          assert.equal((await footprint(owner)).assignments, 0);
        } finally {
          await verifier.end();
        }
      } finally {
        await browser.close();
      }
    },
    { drafts: true, blank: true },
  );
});
