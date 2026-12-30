// postgres-suite: postgres-198 (estimate 430 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import type { Browser, Page } from '@playwright/test';
import pg from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { bootstrapStaff } from '../../apps/api/src/staff-identity.js';
import { csrf, type StaffRealm } from '../../apps/api/src/staff-protocol.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CompanyCodeNoRoom } from '../../packages/postgres-provider/src/company-code-place.js';
import { CustomizationServiceRefusal } from '../../packages/postgres-provider/src/customization-service.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { confirm, pending } from '../helpers/staff-passkey-review.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field, ownerSession } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

// OWNER-SEAT-3: the owner raises a design reviewer to full approver (its own
// eligibility event; the policy trigger refuses every other unchanged event),
// picking the person from a list on the decisions screen; a decision the
// verifier refuses reads "Not applied, because ..." instead of "Confirmed";
// a drafted platform upgrade is staged by the staff worker of the new release
// (once, however many passes), decided by the raised approver and made live by
// the worker; removing the approver stops their stored approval when the
// worker applies it. Review fixes (OWNER-SEAT-3 round 2): exact terms for a
// one-company person and for removal; the people list pages, searches and
// tells same-named people apart, after every pending decision; an upgrade the
// worker cannot stage is shown on Customize and not prepared again each pass;
// the storage login is checked before staging; an older release's worker
// never stages a downgrade.
// No service call stages, approves or activates anything in this test.

const ns = 'northstar.app:';
const ONE_COMPANY =
  "With a staff role for one company only, they can still retry or cancel that company's workflows and decide its workflow approval steps (when they also hold that step's permission).";
const REMOVAL =
  'Removal takes effect when the staff worker next applies decisions (every 30 seconds by default), not at the moment you confirm; until then they can still approve. From then on they approve nothing that needs this standing, and approvals they stored that are not yet live can no longer go live. If the removal cannot be applied, Find receipt says why.';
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

test('the owner raises a design reviewer to full approver from a list; a refused decision says so; the worker stages a drafted upgrade once and the raised approver takes it live; removal stops a stored approval', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = r;
      const origin = r.identityOrigin;
      const latest = async (principal: string) =>
        (
          await pool.query<{
            eligible: boolean;
            changed_by: string;
            kind: string | null;
            outcome: string | null;
            proof: string;
          }>(
            `SELECT e.eligible, e.changed_by::text, p.decision_kind AS kind, p.outcome,
                    e.authority_event_id::text AS proof
               FROM platform.release_approver_eligibility_events e
               LEFT JOIN platform.staff_decision_proofs p
                 ON p.proof_id=e.authority_event_id AND p.tenant_id=e.tenant_id
              WHERE e.tenant_id=$1 AND e.principal_id=$2
              ORDER BY e.policy_version DESC LIMIT 1`,
            [tenantId, principal],
          )
        ).rows[0] ?? null;
      const events = async (principal: string) =>
        (
          await pool.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM platform.release_approver_eligibility_events
              WHERE tenant_id=$1 AND principal_id=$2`,
            [tenantId, principal],
          )
        ).rows[0]!.n;
      const designOnly = async (principal: string) =>
        (
          await pool.query<{ only: boolean }>(
            'SELECT north_star_internal.staff_design_review_only($1,$2) AS only',
            [tenantId, principal],
          )
        ).rows[0]!.only;
      /** A fixture staff account (active, never signed in). */
      const person = async (name: string, invited = false) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,decode(md5(random()::text)||md5(random()::text),'hex'),$4,'attended','active')`,
          [tenantId, environmentId, id, name],
        );
        // A fresh invitation (as a person invited today has).
        if (invited)
          await pool.query(
            `INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,token_digest,kind,expires_at)
             VALUES($1,$2,$3,decode(md5(random()::text)||md5(random()::text),'hex'),'invite',now()+interval '24 hours')`,
            [tenantId, environmentId, id],
          );
        return id;
      };
      // Every browser here shares one address; age the identity server's
      // per-address request window between steps (as OWNER-SEAT-2 does).
      const nextWindow = () =>
        pool.query(
          "UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2",
          [tenantId, environmentId],
        );

      // A second company (tenant) with its own installed owner.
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

      const browser = await launchStaffBrowser(f);
      const verifier = new pg.Pool({
        ...pool.options,
        user: 'north_star_activation_verifier',
      });
      try {
        const { page: ownerPage } = await ownerPageFor(browser, f);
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

        const invite = async (name: string, browser: Browser) => {
          await ownerPage.goto(origin + '/staff');
          await ownerPage.getByLabel('Staff name', { exact: true }).fill(name);
          await ownerPage
            .getByLabel('Verified recovery contact')
            .fill('attended handoff');
          await ownerPage
            .getByRole('button', { name: 'Invite staff member' })
            .click();
          const link = ownerPage.getByLabel('Enrollment link');
          await link.waitFor();
          const token = (await link.inputValue()).split('#invite=')[1]!;
          const context = await browser.newContext();
          const page = await context.newPage();
          page.setDefaultTimeout(15000);
          await passkeyDevice(context, page);
          await enroll(page, f, token);
          await signIn(page, f);
          const principal = (
            await pool.query<{ principal_id: string }>(
              `SELECT principal_id::text FROM platform.staff_accounts
                WHERE tenant_id=$1 AND environment_id=$2 AND display_name=$3 AND status='active'`,
              [tenantId, environmentId, name],
            )
          ).rows[0]!.principal_id;
          assert.ok(principal);
          return { page, principal };
        };
        const { page: raisedPage, principal: raised } = await invite(
          'Raised person',
          browser,
        );
        const { principal: later } = await invite('Later person', browser);

        // Review the chosen decision and confirm it with the passkey.
        const sign = async () => {
          await ownerPage.getByRole('button', { name: 'Review terms' }).click();
          await ownerPage.waitForFunction(
            () =>
              !(
                document.querySelector(
                  'button[value=decision]',
                ) as HTMLButtonElement
              ).disabled,
          );
          const terms = (await ownerPage.locator('#terms').textContent())!;
          await ownerPage
            .getByRole('button', { name: 'Confirm with passkey' })
            .click();
          const confirmed = ownerPage.getByText(
            /Confirmed\. Decision reference /u,
          );
          await confirmed.waitFor();
          const proof = (await confirmed.textContent())!
            .split('Decision reference ')[1]!
            .trim();
          return { proof, terms };
        };
        const typed = async (kind: string, outcome: string, target: string) => {
          await ownerPage.goto(origin + '/decisions');
          await ownerPage
            .locator('select[name=kind]')
            .selectOption({ label: kind + ' · ' + outcome });
          await ownerPage.locator('textarea[name=targets]').fill(target);
          return sign();
        };
        /** The owner picks a person from the decisions screen's list. */
        const listed = async () =>
          (await pending(ownerPage, origin)).filter(
            (row) => row.kind === 'approver',
          ) as { kind: string; target: string; label: string }[];
        const pick = async (name: string) => {
          const rows = await listed();
          const index = rows.findIndex((row) =>
            row.label.startsWith(name + ' ·'),
          );
          assert.ok(
            index >= 0,
            name + ' is not in the list of appointable people',
          );
          await ownerPage
            .getByRole('button', { name: /^approver ·/u })
            .nth(index)
            .click();
          assert.equal(
            await ownerPage.locator('textarea[name=targets]').inputValue(),
            rows[index]!.target,
          );
          return sign();
        };
        const verify = async (proof: string, what = 'decision') => {
          const results = await runDecisionVerifier(verifier, r);
          assert.deepEqual(
            results
              .filter((row) => 'proof' in row && row.proof === proof)
              .map((row) => row.status),
            ['recorded'],
            'the verifier did not record the ' + what,
          );
        };

        // 1. The owner names a design reviewer by passkey.
        await verify(
          (await typed('Name design reviewer', 'appoint', raised)).proof,
        );
        assert.equal(await designOnly(raised), true);
        assert.equal(await events(raised), 1);

        // 2. The list: the people who may be appointed, by name, sign-in
        // name and what they are now; never the owner; not another company's.
        const choices = await listed();
        assert.deepEqual(
          choices.map((row) => [row.target, row.label]).sort(),
          [
            [
              raised,
              'Raised person · Staff ID ' + raised + ' · now design reviewer',
            ],
            [
              later,
              'Later person · Staff ID ' + later + ' · now no approval role',
            ],
          ].sort(),
          'the appointable people are not listed by name and standing',
        );
        assert.deepEqual(
          (
            await pool.query<{ id: string }>(
              'SELECT id::text FROM north_star_internal.staff_approver_choices($1,$2)',
              [other.tenantId, other.environmentId],
            )
          ).rows.filter((row) => [raised, later, owner].includes(row.id)),
          [],
          'another company lists this company people',
        );

        // 3. The raise, picked from the list. The terms state the truth.
        const raise = await pick('Raised person');
        for (const fact of [
          'every company and every environment',
          'a workflow approval step',
          'voids every approval that is stored but not yet live',
          'only while they hold a staff role for all companies',
          ONE_COMPANY,
        ])
          assert.ok(raise.terms.includes(fact), 'the terms omit: ' + fact);
        await verify(raise.proof, 'raise');
        assert.deepEqual(
          await latest(raised),
          {
            eligible: true,
            changed_by: owner,
            kind: 'approver',
            outcome: 'appoint',
            proof: raise.proof,
          },
          'the raise did not take effect',
        );
        assert.equal(await designOnly(raised), false);
        assert.equal(await events(raised), 2, 'the raise is not its own event');
        // The trigger still refuses any other unchanged event.
        await assert.rejects(
          pool.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
            [tenantId, raised, owner, randomUUID()],
          ),
          /must change current eligibility/u,
        );
        // Lowering a full approver to design reviewer is refused before
        // signing (remove first); raised is no longer offered for appoint.
        const ownerCall = caller(ownerPage);
        assert.deepEqual(
          await ownerCall('/review', {
            kind: 'reviewer',
            outcome: 'appoint',
            company: null,
            targets: [raised],
          }),
          refused,
          'a full approver was offered for lowering',
        );
        assert.ok(
          !(await listed()).some((row) => row.target === raised),
          'a full approver is offered for appointment again',
        );
        // Review fix M1: the exact terms for a person whose only staff role
        // is for one company (a fixture account and membership).
        const oneCompany = await person('Zed one company');
        await pool.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, oneCompany, 'one-company-' + oneCompany],
        );
        await pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,$3,$4,$5,$6)',
          [
            tenantId,
            environmentId,
            randomUUID(),
            oneCompany,
            oneCompany,
            f.company,
          ],
        );
        const oneCompanyTerms = (await ownerCall('/review', {
          kind: 'approver',
          outcome: 'appoint',
          company: null,
          targets: [oneCompany],
        })) as {
          status: number;
          body: { terms: { targets: { needs: string }[] } };
        };
        assert.equal(oneCompanyTerms.status, 200);
        assert.equal(
          oneCompanyTerms.body.terms.targets[0]!.needs,
          'They approve releases, upgrades and designs only while they hold a staff role for all companies; they hold none now, so they cannot approve those until you give them one. ' +
            ONE_COMPANY,
          'the terms for a one-company person are not the exact truth',
        );
        await nextWindow();

        // 4. A decision the verifier refuses is shown as not applied. The
        // owner signs "design reviewer" for Later person, then "approver"
        // from the list; the first goes through first, so the second's
        // reviewed terms no longer hold.
        const first = await typed('Name design reviewer', 'appoint', later);
        const second = await pick('Later person');
        const results = await runDecisionVerifier(verifier, r);
        assert.deepEqual(
          results
            .filter(
              (row) =>
                'proof' in row &&
                [first.proof, second.proof].includes(row.proof),
            )
            .map((row) => row.status),
          ['recorded', 'refused'],
          'a decision whose reviewed terms changed was applied',
        );
        await ownerPage.getByRole('button', { name: 'Find receipt' }).click();
        const shown = ownerPage
          .getByRole('status')
          .filter({ hasText: /Not applied|Confirmed|Awaiting|recorded/u });
        await shown.waitFor();
        assert.equal(
          await shown.textContent(),
          'Not applied, because the terms changed after you reviewed them. Review the decision again.',
          'a refused decision is not shown as not applied',
        );
        assert.equal(
          (await runDecisionVerifier(verifier, r)).filter(
            (row) => 'proof' in row && row.proof === second.proof,
          ).length,
          0,
          'a refused decision is retried',
        );
        assert.equal(await designOnly(later), true);
        await nextWindow();
        // BATCH-248: the page itself asks for receipts after a confirmation.
        // They have their own allowance, as limited as the one to decide.
        const asked: number[] = [];
        for (let i = 0; i < 31; i++)
          asked.push(
            (
              (await ownerCall('/receipt', { reference: second.proof })) as {
                status: number;
              }
            ).status,
          );
        assert.equal(asked[0], 200, 'the receipt could not be read');
        assert.equal(asked.at(-1), 403, 'receipts are not limited');
        assert.equal(
          (
            (await ownerCall('/choices', { search: '', after: '' })) as {
              status: number;
            }
          ).status,
          200,
          'asking for receipts used up the allowance to decide',
        );
        await nextWindow();

        // 5. The owner drafts a design; the raised approver approves it and
        // the staff worker makes it live.
        const { visit, builder, handle } = session;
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
        const designPrep = (
          await pool.query<{ preparation_id: MintedUuid }>(
            `SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patch],
          )
        ).rows[0]!.preparation_id;
        const { proof: designApproval } = await confirm(
          raisedPage,
          origin,
          designPrep,
        );
        assert.deepEqual(
          (await review.activations()).map((row) => row.status),
          ['SWAPPED_VERIFIED'],
          'the approved design did not go live',
        );
        assert.ok(designApproval);
        const designed = await session.active();
        await nextWindow();

        // 6. A platform upgrade arrives: the new release boots (drafting the
        // replay of the owner's patch) and its staff worker, on its passes,
        // stages it once for a decision.
        const authored = JSON.parse(
          await readFile('apps/web/release/app.authored.json', 'utf8'),
        ) as Record<string, unknown>;
        const compiled: unknown = readCompiledRelease(
          'apps/web/release/app.compiled',
        );
        // The new platform release also adds an optional purchase order
        // field: its upgrade changes storage (the materializer branch).
        const next = platformLabelVariant(
          'Upgraded stock code',
          false,
          undefined,
          compiled,
          false,
          true,
          authored,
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
        const candidate = (
          await pool.query<{ candidate: string }>(
            `SELECT candidate_release_id::text AS candidate FROM platform.customization_upgrades
              WHERE tenant_id=$1 AND environment_id=$2 AND upgrade_id=$3`,
            [tenantId, environmentId, drafted.upgradeId],
          )
        ).rows[0]!.candidate;
        const staged = async () =>
          (
            await pool.query<{ preparation_id: MintedUuid; storage: boolean }>(
              `SELECT p.preparation_id, EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                        WHERE g.tenant_id=p.tenant_id AND g.environment_id=p.environment_id
                          AND g.preparation_id=p.preparation_id) AS storage
                 FROM platform.release_activation_preparations p
                WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.target_release_id=$3`,
              [tenantId, environmentId, candidate],
            )
          ).rows;
        const generations = async () =>
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::integer AS n FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3`,
              [tenantId, environmentId, candidate],
            )
          ).rows[0]!.n;
        // The owner's Customize page (the builder), where approved changes
        // that are waiting are shown too.
        const customizeShows = async () => {
          const page = await visit(builder);
          assert.equal(page.status, 200);
          return page.html;
        };
        type Staging = { status: string; code?: string; held?: boolean };

        // Review fix 7: the storage login is fully checked before staging. A
        // worker opened while it could not log in, with a login that then
        // logs in holding CREATEDB, stages nothing (and says why).
        const storageLogin = {
          materializer: review.databaseUrl('north_star_module_materializer'),
        };
        const loginStaged: Staging[] = [];
        await pool.query(
          'ALTER ROLE north_star_module_materializer NOLOGIN CREATEDB',
        );
        try {
          await review.activations({
            release,
            logins: storageLogin,
            staging: new Map(),
            staged: loginStaged,
          });
          await pool.query('ALTER ROLE north_star_module_materializer LOGIN');
          await review.activations({
            release,
            logins: storageLogin,
            staging: new Map(),
            staged: loginStaged,
          });
        } finally {
          await pool.query(
            'ALTER ROLE north_star_module_materializer LOGIN NOCREATEDB',
          );
        }
        assert.equal(
          await generations(),
          0,
          'a storage login that fails its check prepared storage',
        );
        assert.deepEqual(
          loginStaged.map((row) => row.code),
          [
            'CUSTOMIZE_UPGRADE_STORAGE_LOGIN',
            'CUSTOMIZE_UPGRADE_STORAGE_LOGIN',
          ],
          'a storage login that fails its check was used to stage: ' +
            JSON.stringify(loginStaged),
        );
        assert.match(
          await customizeShows(),
          /could not be put up for a decision, because the staff worker&#39;s storage login could not log in or did not pass its check/u,
          'a staging refused for its storage login is not shown on Customize',
        );

        // Review fixes 2 and 3: a staging refused after its storage was
        // prepared (a test seam refuses admission) is remembered by that
        // worker: later passes at the same live pointer prepare nothing
        // again. The owner reads why on Customize, in a plain sentence.
        let storagePrepared = 0;
        const refusing = {
          afterStagedStorage: async () => {
            storagePrepared += 1;
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_TARGET_NOT_FOUND',
              'admission refused this candidate in the test',
            );
          },
        };
        const memory = new Map();
        const refusedStaged: Staging[] = [];
        // STAFF-APPROVAL-MERGE-1 (review M1): the worker's clock, injected.
        let clock = 0;
        const stagingClock = () => clock;
        for (let pass = 0; pass < 3; pass += 1)
          await review.activations({
            release,
            seams: refusing,
            staging: memory,
            staged: refusedStaged,
            stagingClock,
          });
        assert.equal(
          storagePrepared,
          1,
          'a refused upgrade prepared storage again on a later pass',
        );
        assert.equal(await generations(), 1);
        assert.deepEqual(
          refusedStaged.map((row) => [row.status, row.code, row.held ?? false]),
          [
            ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', false],
            ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', true],
            ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', true],
          ],
        );
        assert.match(
          await customizeShows(),
          /A platform upgrade is not ready for a decision<\/h2><p>This platform upgrade could not be put up for a decision, because admission refused this candidate in the test\. Your current release stays live\. The staff worker prepared storage for it, so it tries again by itself in 30 minutes\.<\/p>/u,
          'a refused staging is not shown to the owner on Customize',
        );
        // STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1, M3): 30 minutes
        // later it is tried again by itself, with no restart; the storage the
        // refused attempt prepared was retired, not left behind.
        const preparedGenerations = async () =>
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::integer AS n FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 AND state='PREPARED'`,
              [tenantId, environmentId, candidate],
            )
          ).rows[0]!.n;
        assert.equal(
          await preparedGenerations(),
          0,
          'a refused staging left its storage prepared',
        );
        clock += 30 * 60_000 - 1;
        await review.activations({
          release,
          seams: refusing,
          staging: memory,
          stagingClock,
        });
        assert.equal(storagePrepared, 1, 'it was retried before 30 minutes');
        clock += 1;
        await review.activations({
          release,
          seams: refusing,
          staging: memory,
          stagingClock,
        });
        assert.equal(
          storagePrepared,
          2,
          'a refused staging was not tried again by itself after 30 minutes',
        );
        // M3: an error that clears by itself (a statement timeout) is retried
        // on the next passes, but the third in a row is remembered; no pass
        // leaves its storage behind.
        let timedOut = 0;
        const timingOut = {
          afterStagedStorage: async () => {
            timedOut += 1;
            throw Object.assign(
              new Error('canceling statement due to statement timeout'),
              {
                code: '57014',
              },
            );
          },
        };
        const timeoutMemory = new Map();
        for (let pass = 0; pass < 5; pass += 1)
          await review.activations({
            release,
            seams: timingOut,
            staging: timeoutMemory,
            stagingClock,
          });
        assert.equal(
          timedOut,
          3,
          'a recurring database error prepared storage on every pass',
        );
        assert.equal(
          await preparedGenerations(),
          0,
          'a staging that failed with a database error left its storage prepared',
        );
        assert.deepEqual(await staged(), []);

        // CODE-ROOM-1: no room for a company's programs is a wait and never a
        // refusal, however often: it is tried again after the same time each
        // time, no try is counted, and the owner is told that it waits, from
        // the second time on, and of no refusal.
        let noRoom = 0;
        const roomless = {
          afterStagedStorage: async () => {
            noRoom += 1;
            throw new CompanyCodeNoRoom();
          },
        };
        const roomMemory = new Map();
        const roomStaged: Staging[] = [];
        const passWithout = () =>
          review.activations({
            release,
            seams: roomless,
            staging: roomMemory,
            staged: roomStaged,
            stagingClock,
          });
        for (let time = 1; time <= 4; time += 1) {
          await passWithout();
          assert.equal(noRoom, time, 'a wait for a room grew longer');
          await passWithout();
          assert.equal(noRoom, time, 'storage was prepared on every pass');
          assert.equal(
            /This platform upgrade waits and was not refused/u.test(
              await customizeShows(),
            ),
            time > 1,
            'the owner is not told that an upgrade waits, or at once',
          );
          clock += 30 * 60_000;
        }
        assert.deepEqual(
          [...new Set(roomStaged.map((row) => `${row.status} ${row.code}`))],
          ['waiting COMPANY_CODE_NO_ROOM'],
          'an upgrade was refused because no room was there',
        );
        assert.equal(await preparedGenerations(), 0);

        // CONTROLS-MAIN-1: a staging cut before its own clean-up could run
        // (the retire is refused here, as if the process had died) leaves its
        // storage prepared; the next staging retires it before preparing its
        // own (kept, it makes that staging refused, so the upgrade is stuck).
        await pool.query(`
          CREATE FUNCTION north_star_internal.cut_test_retire() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test cut before the clean-up'; END $$;
          CREATE TRIGGER cut_test_retire BEFORE UPDATE ON north_star_internal.module_storage_generations
            FOR EACH ROW WHEN (NEW.state = 'EXPIRED')
            EXECUTE FUNCTION north_star_internal.cut_test_retire()`);
        try {
          await review.activations({
            release,
            seams: {
              afterStagedStorage: async () => {
                throw new Error('test cut after storage');
              },
            },
            staging: new Map(),
          });
        } finally {
          await pool.query(
            'DROP TRIGGER cut_test_retire ON north_star_internal.module_storage_generations',
          );
        }
        const cutGenerations = (
          await pool.query<{ generation_id: string }>(
            `SELECT generation_id FROM north_star_internal.module_storage_generations
              WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 AND state='PREPARED'`,
            [tenantId, environmentId, candidate],
          )
        ).rows;
        assert.equal(
          cutGenerations.length,
          1,
          'the cut staging left no prepared storage to clean up',
        );

        // The old release's worker stages nothing; the new one (restarted:
        // an empty memory) stages once.
        assert.deepEqual(await review.activations(), []);
        assert.deepEqual(await staged(), []);
        // STAFF-APPROVAL-MERGE-1 review M4: the first staging's insert
        // commits and its reply is lost (the seam throws right after the
        // commit). The staged decision keeps its storage; the next pass finds
        // it as already staged.
        const lostReply: Staging[] = [];
        await review.activations({
          release,
          seams: {
            afterUpgradePreparationInserted: async () => {
              throw new Error('Connection terminated unexpectedly');
            },
          },
          staging: new Map(),
          staged: lostReply,
        });
        assert.deepEqual(
          (
            await pool.query<{ state: string }>(
              'SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1',
              [cutGenerations[0]!.generation_id],
            )
          ).rows,
          [{ state: 'EXPIRED' }],
          'storage a cut upgrade staging left behind was not retired by the next staging',
        );
        // A dropped connection is an error that clears by itself: the pass
        // reports it and the next pass tries again.
        assert.deepEqual(
          lostReply.map((row) => row.status),
          ['FAILED'],
        );
        assert.deepEqual(await review.activations({ release }), []);
        assert.deepEqual(await review.activations({ release }), []);
        const preparations = await staged();
        assert.equal(
          preparations.length,
          1,
          'staging twice gave ' + preparations.length + ' decisions',
        );
        const upgradePrep = preparations[0]!.preparation_id;
        assert.deepEqual(
          (
            await pool.query<{ state: string }>(
              `SELECT state FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
              [tenantId, environmentId, upgradePrep],
            )
          ).rows.map((row) => row.state),
          ['PREPARED'],
          'a staged upgrade whose reply was lost had its storage retired',
        );
        assert.equal(
          await preparedGenerations(),
          1,
          'the staging after a cut did not leave exactly one prepared generation',
        );
        // A prepared storage generation: the storage-changing branch.
        assert.equal(preparations[0]!.storage, true, 'no storage was prepared');
        // Staged: the refusal is no longer shown.
        assert.doesNotMatch(
          await customizeShows(),
          /could not be put up for a decision/u,
          'a staging refusal is still shown after the upgrade was staged',
        );
        // It appears by itself on the raised approver's screen, once; never
        // on the owner's (the owner authored the replayed patch).
        assert.deepEqual(
          (await pending(raisedPage, origin))
            .filter((row) => row.kind === 'customize')
            .map((row) => row.target),
          [upgradePrep],
        );
        assert.ok(
          !(await pending(ownerPage, origin)).some(
            (row) => row.target === upgradePrep,
          ),
          'the owner is offered an upgrade replaying their own patch',
        );
        await nextWindow();

        // Review fixes 4 and 5: sixty more people, all invited today, two of
        // them with the same name. The staged upgrade keeps its place in the
        // raised approver's list; the owner's list says more people match,
        // pages through all of them and searches them by name; the two
        // same-named people are told apart by their Staff ID.
        const twins = [
          await person('Sam Lee', true),
          await person('Sam Lee', true),
        ];
        for (let n = 1; n <= 58; n += 1)
          await person('Zed bulk ' + String(n).padStart(2, '0'), true);
        assert.deepEqual(
          (await pending(raisedPage, origin))
            .filter((row) => row.kind === 'customize')
            .map((row) => row.target),
          [upgradePrep],
          'people pushed the staged upgrade out of the pending list',
        );
        type Choice = { kind: string; target: string; label: string };
        const firstPage = (await pending(ownerPage, origin)) as Choice[];
        const more = firstPage.find((row) => row.kind === 'more');
        assert.ok(
          more,
          'more than 50 people match, and the list does not say so',
        );
        await ownerPage
          .getByText(/^More than 50 people match\. Type part of a name/u)
          .waitFor();
        const secondPage = (await ownerCall('/choices', { after: more.target }))
          .body as Choice[];
        const everyone = [...firstPage, ...secondPage]
          .filter((row) => row.kind === 'approver')
          .map((row) => row.target);
        assert.equal(
          firstPage.filter((row) => row.kind === 'approver').length,
          50,
        );
        assert.ok(!secondPage.some((row) => row.kind === 'more'));
        // Later person, Zed one company, the two Sam Lees and 58 more.
        assert.equal(
          new Set(everyone).size,
          62,
          'paging lost or repeated people',
        );
        assert.ok(
          everyone.includes(later) && twins.every((t) => everyone.includes(t)),
        );
        const sams = (
          (await ownerCall('/choices', { search: 'sam LEE' })).body as Choice[]
        ).filter((row) => row.kind === 'approver');
        assert.deepEqual(
          sams.map((row) => row.label).sort(),
          twins
            .map((t) => 'Sam Lee · Staff ID ' + t + ' · now no approval role')
            .sort(),
          'two people with the same name cannot be told apart',
        );
        await nextWindow();

        // 7. The raised approver approves it; before the worker runs, the
        // owner removes them. The worker's next pass applies the removal
        // first, then refuses their stored approval: it never goes live.
        const { proof: storedApproval } = await confirm(
          raisedPage,
          origin,
          upgradePrep,
        );
        await verify(storedApproval);
        const removal = await typed('Name second approver', 'remove', raised);
        // Review fix M2: the exact removal terms.
        assert.ok(
          removal.terms.includes(REMOVAL),
          'the removal terms are not the exact truth: ' + removal.terms,
        );
        const afterRemoval = await review.activations({ release });
        assert.equal(
          (await session.active()).release,
          designed.release,
          'a removed approver stored approval went live',
        );
        assert.deepEqual(
          afterRemoval.map((row) => row.status),
          ['REFUSED'],
        );
        assert.deepEqual(await latest(raised), {
          eligible: false,
          changed_by: owner,
          kind: 'approver',
          outcome: 'remove',
          proof: removal.proof,
        });
        await nextWindow();

        // 8. The owner names them again from the list; they approve again
        // (the earlier approval was voided) and the worker takes it live.
        await verify((await pick('Raised person')).proof);
        assert.deepEqual(
          (await staged()).map((row) => row.preparation_id),
          [upgradePrep],
          'a refused approval made the worker stage the upgrade again',
        );
        await confirm(raisedPage, origin, upgradePrep);
        assert.deepEqual(
          (await review.activations({ release })).map((row) => row.status),
          // The voided approval stays refused; the new one goes live.
          ['REFUSED', 'SWAPPED_VERIFIED'],
          'the approved upgrade did not go live',
        );
        assert.equal((await session.active()).release, candidate);

        // Review fix 6: the older release starts again after the upgrade
        // went live (a rollback of the deployment, or a straggler). Here the
        // upgrade added storage, so drafting the way back is already refused
        // (storage is never dropped) and its worker stages nothing. Where the
        // downgrade does draft, its worker refuses it: staff-second-approver.
        const older = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication: compiled,
          customization: {
            acknowledgement: readUnboundPermissionAcknowledgementFor(
              'apps/web/release/app.authored.json',
              (authored as { package: { packageId: string } }).package
                .packageId,
            ),
            firstPartyAuthored: authored,
          },
          databaseUrl: review.databaseUrl('postgres'),
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        const downgrade = older.customizationUpgrade;
        await older.close();
        assert.equal(downgrade?.status, 'rejected', JSON.stringify(downgrade));
        const allPreparations = async () =>
          (
            await pool.query<{ n: number }>(
              'SELECT count(*)::integer AS n FROM platform.release_activation_preparations WHERE tenant_id=$1 AND environment_id=$2',
              [tenantId, environmentId],
            )
          ).rows[0]!.n;
        const before = await allPreparations();
        const olderStaged: Staging[] = [];
        assert.deepEqual(await review.activations({ staged: olderStaged }), []);
        assert.equal(
          await allPreparations(),
          before,
          'an older release worker staged a downgrade',
        );
        assert.deepEqual(olderStaged, []);
      } finally {
        await verifier.end();
        await browser.close();
      }
    },
    { drafts: true, blank: true },
  );
});
