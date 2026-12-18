// postgres-suite: postgres-111 (estimate 600 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { inviteReviewer } from '../helpers/staff-passkey-review.js';
import { planningSessionFor } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// ROLE-PUBLISH-SIGNED-1: the signed-in owner composes a company staff role in
// the Builder from permissions the published definition declares, as an
// ordinary reviewed Customize change: preview, save, send for review, a
// different person's passkey approval, and the existing activation. The owner
// then assigns it with the existing passkey flow; the employee can do exactly
// the two selected things, in the assigned company only, until revocation.
//
// Disclosed test-only operator setup (another packet owns first grants in a
// blank company): the owner's Customize author grant (grantPreview, inside
// planningSessionFor), the reviewer's decision membership and approver
// eligibility (inviteReviewer), and the owner's approver eligibility, which a
// staff owner needs to grant a role (staff-published-assignment.test.ts).
// Activation after approval is the same service call every Customize change
// uses today.

const ns = 'northstar.app:';
const transaction = ns + 'entity.inventory_transaction';
const create = ns + 'permission.inventory_transaction_create';
const read = ns + 'permission.inventory_transaction_read';
const update = ns + 'permission.inventory_transaction_update';
const archive = ns + 'permission.inventory_transaction_archive';
const roleLabel = 'Stock count desk';

test('a signed-in owner composes a two-permission role, another person approves it, and the assigned employee can do exactly that until revocation', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const { realm: r, pool } = f;
      const { tenantId, environmentId } = r;
      const browser = await launchStaffBrowser(f);
      try {
        const { context: ownerContext, page: ownerPage } = await ownerPageFor(
          browser,
          f,
        );
        const cookie = (await ownerContext.cookies(r.erpOrigin)).find(
          (entry) => entry.name === '__Host-erp-session',
        );
        assert.ok(cookie?.secure && cookie.httpOnly && cookie.value);
        const ownerIdentity = (
          await ownerContext.cookies(r.identityOrigin)
        ).find((entry) => entry.name === '__Host-identity-session');
        assert.ok(ownerIdentity?.value);
        const approve = await inviteReviewer(f, browser, ownerPage, 'browser');
        const session = await planningSessionFor(f, cookie.value);
        const { visit, builder, handle } = session;
        const owner = session.actor.principalId;

        // What the owner and the reviewer hold before any role exists.
        const grantsOf = async (principal: string) =>
          (
            await pool.query<{ grant: string }>(
              `SELECT g.permission_id||' '||g.resource_id||' '||coalesce(m.legal_entity_id::text,'*') AS grant
                 FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                ORDER BY 1`,
              [tenantId, environmentId, principal],
            )
          ).rows.map((row) => row.grant);
        const patches = async () =>
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0]!.n;
        const catalog = async () =>
          (
            await pool.query<{
              role_key: string;
              label: string;
              version: string;
              grants: [string, string][];
            }>(
              `SELECT role_key, label, version::text, grants
                 FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key`,
              [tenantId, environmentId],
            )
          ).rows;

        // The Builder offers the declared permissions the owner holds.
        const opened = await visit(builder);
        assert.equal(opened.status, 200);
        for (const id of [create, read, update])
          assert.ok(
            opened.html.includes(`name="previewRolePermission" value="${id}"`),
            'the role composer does not offer ' + id,
          );
        let base = field(opened.html, 'previewBase');
        const form = (permissions: readonly string[], extra = {}) => {
          const body = new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: base,
            previewLabel: roleLabel,
            ...extra,
          });
          for (const id of permissions)
            body.append('previewRolePermission', id);
          return body;
        };

        // A permission the definition does not declare is refused and
        // nothing is saved.
        const before = await patches();
        const undeclared = await visit(
          builder,
          form([create, ns + 'permission.inventory_transaction_approve_all']),
        );
        assert.equal(
          undeclared.status,
          422,
          'an undeclared permission previewed',
        );
        assert.equal(await patches(), before);

        // Preview, save and send for review: the ordinary staff draft path.
        const ownerBefore = await grantsOf(owner);
        const previewed = await visit(builder, form([create, read]));
        assert.equal(previewed.status, 200, 'no role preview');
        assert.match(previewed.html, /allows exactly/u);
        const saved = await visit(
          builder,
          form([create, read], {
            previewSave: field(previewed.html, 'previewSave'),
          }),
        );
        assert.equal(saved.status, 200, 'no saved role');
        const reviewToken = field(saved.html, 'previewRoleReview');
        const patchId = reviewToken.split('.')[0]! as MintedUuid;
        const recorded = (
          await pool.query<{
            patch_kind: string;
            authored_by: string;
            channel: string;
          }>(
            `SELECT patch_kind, authored_by::text, channel FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [tenantId, environmentId, patchId],
          )
        ).rows;
        assert.deepEqual(recorded, [
          {
            patch_kind: 'saveStaffRole',
            authored_by: owner,
            channel: 'visualBuilder',
          },
        ]);
        const live = await session.active();
        const sent = await visit(
          builder,
          form([create, read], { previewRoleReview: reviewToken }),
        );
        assert.equal(sent.status, 200, 'no role submission');
        assert.match(sent.html, /Sent for review/u);
        assert.equal(
          (await session.active()).release,
          live.release,
          'a submitted role went live before its review',
        );
        assert.ok(
          !(await catalog()).some((role) => role.label === roleLabel),
          'the role is offered before its review',
        );
        const terms = (
          await pool.query(
            `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
               FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patchId],
          )
        ).rows;
        assert.equal(terms.length, 1, 'the role was not prepared for review');
        const preparation = terms[0].terms.preparation as MintedUuid;
        assert.match(
          terms[0].terms.diff,
          /Adds the staff role “Stock count desk” with exactly these permissions: .*inventory_transaction_create.*inventory_transaction_read.*Nobody holds it until an owner assigns it\./u,
          'the reviewer is not shown the exact permissions',
        );

        // The owner cannot approve their own role, even with approver
        // eligibility (the disclosed operator setup the assignment needs).
        await pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [tenantId, owner, randomUUID(), randomUUID()],
        );
        await assert.rejects(
          f.identity.review(
            { kind: 'customize', company: null, targets: [preparation] },
            ownerIdentity.value,
          ),
          'the owner reviewed their own role',
        );

        // A different person approves with a passkey; the same activation as
        // every Customize change publishes exactly that release.
        const decided = await approve(preparation, owner);
        assert.notEqual(decided.approver, owner);
        const reviewerBefore = await grantsOf(decided.approver);
        assert.equal((await f.review.activate(patchId)).status, 'activated');
        const published = await session.active();
        assert.equal(published.release, terms[0].terms.candidate);
        const desk = (await catalog()).find((role) => role.label === roleLabel);
        assert.ok(desk, 'the approved role is not offered');
        assert.deepEqual(
          desk.grants.filter(([p]) => p.startsWith(ns)),
          [
            [create, transaction],
            [read, transaction],
          ],
          'the published role differs from the selection',
        );
        assert.deepEqual(
          desk.grants.filter(([p]) => !p.startsWith(ns)).map(([p]) => p),
          [
            'northstar.runtime:permission.legal-entity-read-scope',
            'northstar.runtime:permission.semantic-operation-boundary',
            'northstar.runtime:permission.semantic-query-boundary',
          ],
          'the platform added more than its runtime boundaries',
        );
        // Composing and approving granted neither person anything.
        assert.deepEqual(await grantsOf(owner), ownerBefore);
        assert.deepEqual(await grantsOf(decided.approver), reviewerBefore);

        // A second company, created by the owner's ordinary command.
        const ownerGateway = await staffDocumentGateway(f, cookie.value);
        const invokeAs = (
          gateway: Awaited<ReturnType<typeof staffDocumentGateway>>,
          operationId: string,
          input: ImmutableJsonValue,
        ) =>
          gateway.entry.run({}, (view) => {
            const operation = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((op) => op.operationId === operationId);
            assert.ok(operation, 'missing operation ' + operationId);
            return gateway.operationGateway.invoke(
              view,
              {
                operationId,
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                idempotencyKey: randomUUID(),
                input,
                confirmationGrant:
                  operation.confirmation === 'humanRequired'
                    ? gateway.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input,
                      )
                    : null,
              },
              gateway.operationMediation.issueInvocation(view, 'UI'),
            );
          });
        const second = randomUUID();
        const company = await invokeAs(
          ownerGateway,
          ns + 'operation.legal_entity_create',
          {
            recordId: second,
            relations: {},
            values: {
              [ns + 'field.legal_entity_name']: 'Second company',
              [ns + 'field.legal_entity_code']: 'SECOND',
              [ns + 'field.legal_entity_is_default']: false,
              [ns + 'field.legal_entity_status']:
                ns + 'option.legal_entity_status_active',
            },
          },
        );
        assert.equal(company.outcome, 'succeeded', JSON.stringify(company));

        // Three people share one local address, and the identity service
        // allows 30 requests from one source per 15 minutes. Let that window
        // elapse here, between the review and the assignment, as it would
        // for an office; the limit itself is unchanged.
        const elapse = () =>
          pool.query(
            `UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes'
              WHERE tenant_id=$1 AND environment_id=$2`,
            [tenantId, environmentId],
          );
        await elapse();

        // The employee enrolls on a device of their own and signs in.
        await ownerPage.goto(r.identityOrigin + '/staff');
        await ownerPage
          .getByLabel('Staff name', { exact: true })
          .fill('Count clerk');
        await ownerPage
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await ownerPage
          .getByRole('button', { name: 'Invite staff member' })
          .click();
        const link = ownerPage.getByLabel('Enrollment link');
        await link.waitFor();
        const memberToken = (await link.inputValue()).split('#invite=')[1]!;
        const memberContext = await browser.newContext();
        const memberPage = await memberContext.newPage();
        memberPage.setDefaultTimeout(15000);
        await passkeyDevice(memberContext, memberPage);
        await enroll(memberPage, f, memberToken);
        const subject = (
          await pool.query<{ principal_id: string }>(
            `SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Count clerk' AND status='active'`,
            [tenantId, environmentId],
          )
        ).rows[0]!.principal_id;
        await signIn(memberPage, f);
        const memberSession = (await memberContext.cookies(r.erpOrigin)).find(
          (c) => c.name === '__Host-erp-session',
        );
        assert.ok(memberSession, 'the member has no signed-in ERP session');
        const signedIn = await staffDocumentGateway(f, memberSession.value);
        const operations = [
          ns + 'operation.inventory_transaction_create',
          ns + 'operation.inventory_transaction_update',
          ns + 'operation.inventory_transaction_archive',
        ];
        const available = (legalEntity: string) =>
          Promise.all(
            operations.map((operation) =>
              signedIn.entry.run({}, (view) => {
                assert.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(
                  view,
                  [operation],
                  legalEntity,
                );
              }),
            ),
          );
        const effective = new Date().toISOString();
        const draft = (recordId: string, legalEntityId = f.company) =>
          invokeAs(signedIn, operations[0]!, {
            recordId,
            legalEntityId,
            values: Object.fromEntries(
              Object.entries({
                actor_id: 'count clerk',
                effective_at: effective,
                recorded_at: effective,
                reason_code: 'COUNT',
                reason_narrative: 'Composed role count',
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: ns + 'option.inventory_transaction_state_draft',
                type: ns + 'option.inventory_transaction_type_adjustment',
              }).map(([name, value]) => [
                ns + 'field.inventory_transaction_' + name,
                value,
              ]),
            ),
            relations: {},
          });
        const narrative = physicalNameFor(
          'column',
          ns + 'field.inventory_transaction_reason_narrative',
        );
        const stored = async () =>
          (
            await pool.query<{
              record_id: string;
              legal_entity_id: string;
              revision: string;
              narrative: string;
            }>(
              `SELECT record_id::text, legal_entity_id::text, revision::text, ${narrative} AS narrative
                 FROM north_star_module.${physicalNameFor('table', transaction)}
                WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id IN ($3,$4)
                ORDER BY record_id`,
              // Activation verification writes its own sample records in
              // other companies; compare the two companies under test.
              [tenantId, environmentId, f.company, second],
            )
          ).rows;
        const assignedRole = async () =>
          (
            await pool.query<{ role: string }>(
              `SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
                  AND staff_company_assignment AND revoked_at IS NULL`,
              [tenantId, environmentId, subject],
            )
          ).rows.map((row) => row.role);
        const denied = { code: 'SEMANTIC_OPERATION_POLICY_DENIED' };
        const none = ['ineligible', 'ineligible', 'ineligible'];

        // Before the assignment: nothing.
        const baseline = await stored();
        assert.deepEqual(await available(f.company), none);
        await assert.rejects(draft(randomUUID()), denied);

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
            // Observe a refusal immediately instead of waiting for a success
            // that cannot arrive.
            const outcome =
              (await ownerPage
                .getByRole('status')
                .filter({ hasText: /\S/u })
                .textContent()) ?? '';
            assert.ok(
              outcome.startsWith('Confirmed. Decision reference '),
              'decision confirmation refused: ' + outcome,
            );
            const proof = outcome
              .slice('Confirmed. Decision reference '.length)
              .trim();
            assert.deepEqual(
              (await runDecisionVerifier(verifier, r))
                .filter((row) => 'proof' in row && row.proof === proof)
                .map((row) => row.status),
              ['recorded'],
              'the verifier did not record the signed decision',
            );
          };
          const fill = async (kind: string) => {
            await ownerPage.locator('select[name=kind]').selectOption(kind);
            await ownerPage.locator('textarea[name=targets]').fill(subject);
            await ownerPage.locator('input[name=company]').fill(f.company);
          };

          // The owner assigns the published role by the existing passkey flow.
          await decide(async () => {
            await fill('grant');
            await ownerPage
              .getByRole('button', { name: 'Find company staff roles' })
              .click();
            await ownerPage
              .getByRole('button', { name: roleLabel, exact: true })
              .click();
            assert.deepEqual(
              (
                await ownerPage.locator('textarea[name=targets]').inputValue()
              ).split('\n'),
              [subject, desk.version],
              'the offered role is not the published version',
            );
          });
          assert.deepEqual(await assignedRole(), [desk.version]);

          // Exactly the two selected things, in the assigned company only.
          assert.deepEqual(
            await available(f.company),
            ['eligible', 'ineligible', 'ineligible'],
            'the assignment did not grant exactly the selection',
          );
          const assigned = randomUUID();
          const created = await draft(assigned);
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const afterCreate = [
            ...baseline,
            {
              record_id: assigned,
              legal_entity_id: f.company,
              revision: '1',
              narrative: 'Composed role count',
            },
          ].sort((a, b) => a.record_id.localeCompare(b.record_id));
          assert.deepEqual(await stored(), afterCreate);
          const readBack = await signedIn.entry.run({}, (view) =>
            signedIn.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: ns + 'query.inventory_transaction_get',
              arguments: {
                recordId: assigned,
                [ns + 'parameter.inventory_transaction_get_legal_entity_scope']:
                  f.company,
              },
            }),
          );
          assert.equal(readBack.outcome, 'exact');
          assert.deepEqual(
            readBack.records.map((record) => [
              record.recordId,
              record.revision,
            ]),
            [[assigned, 1]],
          );
          await assert.rejects(
            invokeAs(signedIn, operations[1]!, {
              recordId: assigned,
              expectedRevision: 1,
              patch: {
                [ns + 'field.inventory_transaction_reason_narrative']:
                  'Changed without update',
              },
            }),
            denied,
            'the employee updated without the unselected permission',
          );
          assert.deepEqual(
            await available(second),
            none,
            'the role is usable in another company',
          );
          await assert.rejects(
            draft(randomUUID(), second),
            denied,
            'the employee wrote in another company',
          );
          assert.deepEqual(await stored(), afterCreate);

          // Widening the live role is a new reviewed change. Publishing it
          // gives nobody the wider version: the employee keeps the one held.
          base = field((await visit(builder)).html, 'previewBase');
          const widened = new URLSearchParams(form([create, read, update]));
          const widenPreview = await visit(builder, widened);
          assert.equal(widenPreview.status, 200, 'no widening preview');
          assert.match(widenPreview.html, /Added to the current role/u);
          widened.set('previewSave', field(widenPreview.html, 'previewSave'));
          const widenSaved = await visit(builder, widened);
          assert.equal(widenSaved.status, 200);
          widened.delete('previewSave');
          const widenToken = field(widenSaved.html, 'previewRoleReview');
          widened.set('previewRoleReview', widenToken);
          const widenSent = await visit(builder, widened);
          assert.match(widenSent.html, /Sent for review/u);
          const widenPatch = widenToken.split('.')[0]! as MintedUuid;
          const widenTerms = (
            await pool.query(
              `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
                 FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
              [tenantId, environmentId, widenPatch],
            )
          ).rows[0].terms;
          assert.match(
            widenTerms.diff,
            /Changes the staff role “Stock count desk”: adds .*inventory_transaction_update/u,
          );
          assert.deepEqual(
            (await catalog()).find((role) => role.label === roleLabel)?.version,
            desk.version,
            'a widening went live before its review',
          );
          await approve(widenTerms.preparation, owner);
          assert.equal(
            (await f.review.activate(widenPatch)).status,
            'activated',
          );
          const wider = (await catalog()).find(
            (role) => role.label === roleLabel,
          );
          assert.ok(wider && wider.version !== desk.version);
          assert.deepEqual(await assignedRole(), [desk.version]);
          assert.deepEqual(
            await available(f.company),
            ['eligible', 'ineligible', 'ineligible'],
            'publishing a wider role widened an existing assignment',
          );

          // After the verified revocation the employee can do nothing.
          await elapse();
          await decide(() => fill('revoke'));
          assert.deepEqual(await assignedRole(), []);
          assert.deepEqual(
            await available(f.company),
            none,
            'the employee kept access after revocation',
          );
          await assert.rejects(
            draft(randomUUID()),
            denied,
            'the employee wrote after revocation',
          );
          assert.deepEqual(await stored(), afterCreate);
        } finally {
          await verifier.end();
        }

        // An author can only put permissions they hold into a role.
        await pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
             FROM platform.current_policy_roles r
            WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$3`,
          [tenantId, environmentId, archive],
        );
        const narrowed = await visit(builder);
        assert.ok(
          !narrowed.html.includes(`value="${archive}"`),
          'a permission the author lost is still offered',
        );
        const kept = await patches();
        const refusedRole = await visit(
          builder,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field(narrowed.html, 'previewBase'),
            previewLabel: 'Archive desk',
            previewRolePermission: archive,
          }),
        );
        assert.equal(refusedRole.status, 422);
        const direct = await f.review.draft(
          {
            kind: 'saveStaffRole',
            role: {
              roleKey: 'archive-desk',
              label: 'Archive desk',
              applicationPermissions: [archive],
            },
          },
          session.actor,
          (await session.active()).generation,
        );
        assert.equal(direct.status, 'refused');
        assert.equal(
          direct.status === 'refused' && direct.code,
          'CUSTOMIZE_ROLE_NOT_DELEGABLE',
        );
        assert.equal(await patches(), kept);
      } finally {
        await browser.close();
      }
    },
    { drafts: true },
  );
});
