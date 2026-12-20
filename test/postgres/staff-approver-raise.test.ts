// postgres-suite: postgres-140 (estimate 330 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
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
// the worker; removing the approver stops their stored approval at once.
// No service call stages, approves or activates anything in this test.

const ns = 'northstar.app:';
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
              'Raised person · sign-in name Raised person · now design reviewer',
            ],
            [
              later,
              'Later person · sign-in name Later person · now no approval role',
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
        const compiled: unknown = JSON.parse(
          await readFile('apps/web/release/app.compiled.json', 'utf8'),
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
        // The old release's worker stages nothing; the new one stages once.
        assert.deepEqual(await review.activations(), []);
        assert.deepEqual(await staged(), []);
        assert.deepEqual(await review.activations({ release }), []);
        assert.deepEqual(await review.activations({ release }), []);
        const preparations = await staged();
        assert.equal(
          preparations.length,
          1,
          'staging twice gave ' + preparations.length + ' decisions',
        );
        const upgradePrep = preparations[0]!.preparation_id;
        // A prepared storage generation: the storage-changing branch.
        assert.equal(preparations[0]!.storage, true, 'no storage was prepared');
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
        assert.match(removal.terms, /removal takes effect at once/u);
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
      } finally {
        await verifier.end();
        await browser.close();
      }
    },
    { drafts: true, blank: true },
  );
});
