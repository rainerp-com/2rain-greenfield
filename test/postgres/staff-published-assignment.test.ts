// postgres-suite: postgres-107 (estimate 430 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  launchStaffBrowser,
  passkeyDevice,
  enroll,
  signIn,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import pg from 'pg';
import { figuresArgument } from '../../apps/web/src/list-declaration.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { itemFlowFigureIds } from '../../packages/canonical-model/src/item-flow.js';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { createMaterial, field } from '../helpers/staff-preview-client.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { readFileSync } from 'node:fs';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { proposeStaffRole } from '../../packages/customization/src/staff-role-selection.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { compileCandidateEnvelope } from '../helpers/composed-application-suite.js';

// BUILDER-STAFF-ASSIGN-1: the company role assignment path for an
// owner-published stock action, driven by real passkey sign-ins. The only
// staff member who could assign the role is the owner, and a staff owner may
// grant only with a release approver eligibility (0118 staff_membership_
// authority). OWNER-SEAT-1: the attended install step records that licence,
// so no operator supplies it; the owner still cannot assign a role to
// themself (0118's self-assignment refusal).
//
// BUILDER-STAFF-PUBLISHED-GRANT-1: the supported workflow: the owner assigns
// and later removes the published Admin version on the decisions page with a
// passkey, the verifier login applies each proof, and the invited member's
// own signed-in session shows the published stock action available only
// between the verified grant and the verified revocation.
//
// BUILDER-STAFF-ASSIGNED-WRITE-1: an invited member must be able to
// create both kinds of order against existing parties. Opening either
// order must leave physical inventory unchanged. Stock list access is separate
// from reading these two order types and remains an open issue.
// The member receives the published role only through the verified
// assignment above.

const ns = 'northstar.app:';

/** Publish both directions before choosing the company role version. */
async function publishStockAction(f: BrowserStaffFixture) {
  const session = await planningSession(f);
  const { pool, review, handle, visit, builder, tenantId, environmentId } =
    session;
  const stock = deriveLineStockIds(ns + 'entity.custom_dispatch_orders_lines');
  const publish = async (settings: Record<string, string>) => {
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
      ...settings,
    });
    const proposal = await visit(builder, form);
    assert.equal(proposal.status, 200, 'expected a stock proposal');
    form.set('previewSave', field(proposal.html, 'previewSave'));
    const saved = await visit(builder, form);
    assert.equal(saved.status, 200, 'expected a saved plan');
    form.delete('previewSave');
    const token = field(saved.html, 'previewReview');
    form.set('previewReview', token);
    const sent = await visit(builder, form);
    assert.ok(sent.html.includes('Sent for review'));
    const patch = token.split('.')[0]!;
    const terms = (
      await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
        WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patch],
      )
    ).rows[0].terms;
    await review!.approve(terms.preparation, session.actor.principalId);
    assert.equal((await review!.activate(patch)).status, 'activated');
    const live = await session.active();
    assert.notEqual(live.release, before.release);
    return live;
  };
  const outbound = await publish({
    previewLabel: 'Dispatch orders',
    previewHeaderLinkLabel: 'Customer',
    previewStock: 'demandAndTakeWithCost',
  });
  assert.deepEqual(
    outbound.flows.map((flow) => flow.settledStockOperationId),
    [stock.takeOperationId],
  );
  const live = await publish({
    previewLabel: 'Source requests',
    previewHeaderLinkLabel: 'Supplier',
    previewStock: 'supply',
    previewColumn1: 'Unit',
    previewFormat1: 'shortCode',
    previewColumn2: 'Unit rate',
    previewFormat2: 'exactDecimal',
    previewColumn3: 'Amount',
    previewFormat3: 'money',
  });
  const supply = live.flows.find(
    (flow) =>
      flow.quantityFieldId ===
      ns + 'field.custom_source_requests_lines_requested',
  );
  assert.ok(supply && supply.direction === 'supply');
  assert.deepEqual(supply.states, [ns + 'state.custom_source_requests_open']);
  assert.deepEqual(
    live.flows,
    [...outbound.flows, supply],
    'publishing supply must keep the demand plan',
  );
  // The owner creates the customer. A company role need not include
  // authority to create a new shared customer for an employee to use one.
  const { create } = await staffStockCommands(f, handle);
  const customer = await create('party', {
    number: 'C-01',
    name: 'Customer A',
  });
  const supplier = await create('party', {
    number: 'S-01',
    name: 'Supplier A',
  });
  const item = await createMaterial(f, handle);
  return {
    stock,
    live,
    owner: session.actor.principalId,
    customer,
    supplier,
    item,
  };
}

test('a signed-in owner seated at install assigns the role that covers a published stock action, never to themself', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool } = f;
      const { tenantId, environmentId } = r;
      const browser = await launchStaffBrowser(f);
      try {
        const { page: ownerPage } = await ownerPageFor(browser, f);
        const { stock, live, owner, customer, supplier, item } =
          await publishStockAction(f);
        const issuePair = [stock.issuePermissionId, stock.slipEntityId];
        const admin = (
          await pool.query<{
            version: string;
            release_id: string;
            grants: [string, string][];
          }>(
            `SELECT version::text, release_id::text, grants
               FROM north_star_internal.staff_role_catalog($1,$2)
              WHERE role_key='admin'`,
            [tenantId, environmentId],
          )
        ).rows;
        assert.equal(admin.length, 1);
        assert.equal(admin[0]!.release_id, live.release);
        assert.equal(
          admin[0]!.grants.filter(
            ([p, res]) => p === issuePair[0] && res === issuePair[1],
          ).length,
          1,
          'the published Admin version does not cover the issue action',
        );
        const adminVersion = admin[0]!.version;

        // The owner invites a second staff member, who enrolls on a device
        // of their own.
        await ownerPage.goto(r.identityOrigin + '/staff');
        await ownerPage
          .getByLabel('Staff name', { exact: true })
          .fill('Stock clerk');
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
        const member = (
          await pool.query<{ principal_id: string }>(
            `SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Stock clerk' AND status='active'`,
            [tenantId, environmentId],
          )
        ).rows;
        assert.equal(member.length, 1);
        const subject = member[0]!.principal_id;
        const grantedCompanies = async (pair: readonly string[]) =>
          (
            await pool.query<{ company: string | null }>(
              `SELECT m.legal_entity_id::text AS company FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                  AND (g.permission_id,g.resource_id)=($4,$5)`,
              [tenantId, environmentId, subject, ...pair],
            )
          ).rows.map(({ company }) => company);
        const holdsIssue = async () =>
          (await grantedCompanies(issuePair)).length;
        assert.equal(await holdsIssue(), 0);

        // The owner's own signed-in session, on the decisions page.
        await ownerPage.goto(r.identityOrigin + '/decisions');
        const call = (path: string, body: Record<string, unknown>) =>
          ownerPage.evaluate(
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
              return { status: res.status, body: await res.json() };
            },
            { path, body },
          );
        // The same session is accepted where it needs no grant authority.
        const choices = await call('/choices', {});
        assert.equal(choices.status, 200, JSON.stringify(choices));
        assert.ok(Array.isArray(choices.body));
        const refused = {
          status: 403,
          body: { message: 'Staff access could not be verified.' },
        };
        // OWNER-SEAT-1: the install step recorded the owner's licence to
        // assign, so the company roles are offered without operator setup.
        const offered = await call('/company-roles', { company: f.company });
        assert.equal(offered.status, 200, JSON.stringify(offered));
        assert.ok(
          (offered.body as { version: string }[]).some(
            (row) => row.version === adminVersion,
          ),
          'the seated owner was not offered the published Admin version',
        );
        // Never to themself: 0118's self-assignment refusal still holds.
        assert.deepEqual(
          await call('/review', {
            kind: 'grant',
            outcome: 'grant',
            company: f.company,
            targets: [owner, adminVersion],
          }),
          refused,
          'the owner reviewed an assignment of a role to themself',
        );
        const facts = (
          await pool.query(
            `SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS owner,
                    (SELECT count(*)::int FROM platform.release_approver_eligibility_events
                      WHERE tenant_id=$1 AND principal_id=$3 AND eligible) AS eligibility,
                    north_star_internal.staff_membership_within_ceiling($1,$2,$3,$4,$5::jsonb) AS ceiling,
                    (SELECT count(*)::int FROM platform.staff_decision_proofs
                      WHERE tenant_id=$1 AND environment_id=$2 AND decision_kind='grant') AS proofs,
                    (SELECT count(*)::int FROM platform.current_policy_memberships
                      WHERE tenant_id=$1 AND environment_id=$2 AND staff_company_assignment) AS assignments`,
            [
              tenantId,
              environmentId,
              owner,
              f.company,
              JSON.stringify(admin[0]!.grants),
            ],
          )
        ).rows[0];
        assert.deepEqual(facts, {
          owner: true,
          eligibility: 1,
          ceiling: true,
          proofs: 0,
          assignments: 0,
        });
        assert.equal(await holdsIssue(), 0);

        // The licence is what lets a staff owner grant (0118:83-85). An owner
        // WITHOUT eligibility cannot assign: disclosed fixture state withdraws
        // it (an operator-written `false` event), the same session is refused,
        // and a second fixture event restores it for the rest of the test.
        const eligibility = (eligible: boolean) =>
          pool.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
            [tenantId, owner, eligible, randomUUID(), randomUUID()],
          );
        await eligibility(false);
        assert.deepEqual(
          await call('/company-roles', { company: f.company }),
          refused,
          'the owner was offered company roles without grant authority',
        );
        assert.deepEqual(
          await call('/review', {
            kind: 'grant',
            outcome: 'grant',
            company: f.company,
            targets: [subject, adminVersion],
          }),
          refused,
          'the owner reviewed the Admin assignment without grant authority',
        );
        await eligibility(true);

        // The member signs in to the ERP with their own passkey. Their
        // eligibility is read through that issued session.
        await signIn(memberPage, f);
        const memberSession = (await memberContext.cookies(r.erpOrigin)).find(
          (c) => c.name === '__Host-erp-session',
        );
        assert.ok(memberSession, 'the member has no signed-in ERP session');
        const signedIn = await staffDocumentGateway(f, memberSession.value);
        const available = () =>
          Promise.all(
            [stock.takeOperationId, stock.issueOperationId].map((operation) =>
              signedIn.entry.run({}, (view) => {
                assert.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(
                  view,
                  [operation],
                  f.company,
                );
              }),
            ),
          );
        const assignedRole = async () =>
          (
            await pool.query<{ role: string }>(
              `SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                  AND staff_company_assignment AND revoked_at IS NULL`,
              [tenantId, environmentId, subject, f.company],
            )
          ).rows.map((row) => row.role);
        assert.deepEqual(await available(), ['ineligible', 'ineligible']);

        // One verified role, one pre-existing item and two independent
        // designs. Exercise the same member session across all decisions.
        const memberCommands = await staffStockCommands(f, memberSession.value);
        const prepareOrder = async (
          order: string,
          relation: string,
          party: string,
          header: Record<string, string>,
          values: Record<string, string> & { requested: string },
        ) => {
          const entity = ns + 'entity.' + order;
          const permission = ns + 'permission.' + order + '_create';
          assert.equal(
            admin[0]!.grants.filter(
              ([p, res]) => p === permission && res === entity,
            ).length,
            1,
          );

          const createOrder = () =>
            memberCommands.create(
              order,
              { name: 'Assigned order', ...header },
              { location: f.locationId, [relation]: party },
            );
          const partyColumn = physicalNameFor(
            'column',
            ns + 'relation.' + order + '_' + relation + '/target-record-id',
          );
          const stateColumn = physicalNameFor(
            'column',
            ns + 'derived_state_field.machine.' + order,
          );
          const stored = async () =>
            (
              await pool.query<{
                record_id: string;
                revision: string;
                legal_entity_id: string;
                party: string | null;
                state: string;
              }>(
                `SELECT record_id::text, revision::text, legal_entity_id::text, ${partyColumn} AS party, ${stateColumn} AS state
               FROM north_star_module.${physicalNameFor('table', entity)}
              WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`,
                [tenantId, environmentId],
              )
            ).rows;
          const denied = {
            code: 'SEMANTIC_OPERATION_POLICY_DENIED',
            operationId: ns + 'operation.' + order + '_create',
            pinnedReleaseId: live.release,
          };
          // Compare with all existing rows, including any already archived.
          const baseline = await stored();
          await assert.rejects(
            createOrder(),
            denied,
            'the member created an order before assignment',
          );
          assert.deepEqual(await stored(), baseline);

          return async function openAssignedOrder() {
            const assigned = await createOrder();
            const expected = (revision: string, state: string) =>
              [
                ...baseline,
                {
                  record_id: assigned,
                  revision,
                  legal_entity_id: f.company,
                  party,
                  state: ns + 'state.' + order + '_' + state,
                },
              ].sort((a, b) => a.record_id.localeCompare(b.record_id));
            assert.deepEqual(
              await stored(),
              expected('1', 'draft'),
              'the assigned member left no stored order',
            );
            const readBack = await signedIn.entry.run({}, (view) => {
              assert.equal(view.principalId, subject);
              assert.equal(view.release.releaseId, live.release);
              return signedIn.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ns + 'query.' + order + '_get',
                arguments: {
                  recordId: assigned,
                  [ns + 'parameter.' + order + '_get_legal_entity_scope']:
                    f.company,
                },
              });
            });
            assert.equal(readBack.outcome, 'exact');
            assert.deepEqual(
              readBack.records.map((record) => [
                record.recordId,
                record.revision,
                record.values[ns + 'field.' + order + '_name'],
              ]),
              [[assigned, 1, 'Assigned order']],
            );

            // The member adds a product and opens the order before revocation.
            const line = await memberCommands.create(
              order + '_lines',
              { description: 'Pieces', line_number: '1', ...values },
              { parent: assigned, product: item },
            );
            await memberCommands.invoke(order + '_action_open', {
              recordId: assigned,
              expectedRevision: 1,
            });
            assert.deepEqual(await stored(), expected('2', 'open'));
            const lines = entity + '_lines';
            const link = (name: string) =>
              physicalNameFor(
                'column',
                ns +
                  'relation.' +
                  order +
                  '_lines_' +
                  name +
                  '/target-record-id',
              );
            const amount = physicalNameFor(
              'column',
              ns + 'field.' + order + '_lines_requested',
            );
            assert.deepEqual(
              (
                await pool.query(
                  `SELECT ${link('parent')} AS parent, ${link('product')} AS product, trim_scale(${amount})::text AS requested
             FROM north_star_module.${physicalNameFor('table', lines)}
             WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4 AND archived_at IS NULL`,
                  [tenantId, environmentId, f.company, line],
                )
              ).rows,
              [
                {
                  parent: assigned,
                  product: item,
                  requested: values.requested,
                },
              ],
            );

            return async function checkRevoked() {
              await assert.rejects(
                createOrder(),
                denied,
                'the member created an order after revocation',
              );
              assert.deepEqual(
                await stored(),
                expected('2', 'open'),
                'a denied write changed the stored orders',
              );
            };
          };
        };
        const sell = await prepareOrder(
          'custom_dispatch_orders',
          'customer',
          customer,
          {},
          { requested: '6' },
        );
        const buy = await prepareOrder(
          'custom_source_requests',
          'supplier',
          supplier,
          { currency: 'CAD' },
          { requested: '10', unit: 'EA', unit_rate: '3', amount: '30' },
        );
        // The owner decides on the decisions page and confirms with the
        // owner's passkey; the verifier login then applies the proof.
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
            const confirm = ownerPage.getByRole('button', {
              name: 'Confirm with passkey',
            });
            await ownerPage.waitForFunction(
              () =>
                !(
                  document.querySelector(
                    'button[value=decision]',
                  ) as HTMLButtonElement
                ).disabled,
            );
            await confirm.click();
            const confirmed = ownerPage.getByText(
              /Confirmed\. Decision reference /u,
            );
            await confirmed.waitFor();
            const proof = (await confirmed.textContent())!
              .split('Decision reference ')[1]!
              .trim();
            return proof;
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
          const fill = async (kind: string) => {
            await ownerPage.locator('select[name=kind]').selectOption(kind);
            await ownerPage.locator('textarea[name=targets]').fill(subject);
            await ownerPage.locator('input[name=company]').fill(f.company);
          };
          const granted = await decide(async () => {
            await fill('grant');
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
              [subject, adminVersion],
              'the offered Admin role is not the published version',
            );
          });
          assert.deepEqual(await available(), ['ineligible', 'ineligible']);
          assert.deepEqual(await assignedRole(), []);
          await verify(granted);
          assert.deepEqual(await assignedRole(), [adminVersion]);
          assert.equal(await holdsIssue(), 1);
          assert.deepEqual(
            await available(),
            ['eligible', 'eligible'],
            'the verified grant did not make the published action available',
          );

          // Check the two actual header controls on both owner-published
          // order forms without supplying any IDs through the form.
          for (const [order, party, term] of [
            ['custom_source_requests', 'supplier', 'Supplier A'],
            ['custom_dispatch_orders', 'customer', 'Customer A'],
          ] as const) {
            const surface = ns + 'surface.' + order + '_form';
            const url = new URL('/', r.erpOrigin);
            url.searchParams.set('surface', surface);
            await memberPage.goto(url.href);
            const editor = memberPage.locator('form#draft-editor-form');
            if (!(await editor.count())) {
              await memberPage
                .locator(
                  `a.workspace-company[data-legal-entity-id="${f.company}"]`,
                )
                .click();
              if (!(await editor.count()))
                await memberPage
                  .locator(
                    `a[href*="${encodeURIComponent(surface)}"][href*="${f.company}"]`,
                  )
                  .first()
                  .click();
            }
            await editor.waitFor({ state: 'attached' });
            for (const [link, text] of [
              ['location', 'North depot'],
              [party, term],
            ] as const) {
              const relation = ns + 'relation.' + order + '_' + link;
              const box = memberPage.locator(
                `input[data-reference-search][name$=":${relation}"]`,
              );
              const picker = memberPage
                .locator('[data-reference-field]')
                .filter({ has: box });
              assert.equal(await box.count(), 1, 'missing ' + relation);
              const name = await box.getAttribute('name');
              assert.ok(name);
              // Focus searches all records. Typing then searches for the
              // seeded record. Check the response for each distinct term.
              for (const search of ['', text]) {
                // This fixture alternates servers on each root request.
                // Route each search back to the server holding the draft.
                assert.ok(
                  await memberPage.evaluate(
                    async () => (await fetch(location.href)).ok,
                  ),
                );
                const [response] = await Promise.all([
                  memberPage.waitForResponse((res): boolean => {
                    const request = res.request();
                    return (
                      request.method() === 'POST' &&
                      new URLSearchParams(request.postData() ?? '').get(
                        name,
                      ) === search
                    );
                  }),
                  search ? box.fill(search) : box.focus(),
                ]);
                assert.equal(
                  response.headers()['x-rain-fragment'],
                  'fragment',
                  relation,
                );
                assert.equal(
                  response.status(),
                  422,
                  relation + ' search status',
                );
                const seq = new URLSearchParams(
                  response.request().postData() ?? '',
                ).get('draftLookupSeq');
                assert.ok(seq);
                const alert = picker.locator(
                  `[data-reference-lookup][data-reference-seq="${seq}"] [role="alert"]`,
                );
                await alert.waitFor();
                assert.equal(
                  await alert.getAttribute('data-message'),
                  'OPERATION_PERMISSION_DENIED',
                  relation,
                );
                assert.match(await alert.innerText(), /Access denied/);
                assert.equal(
                  await picker
                    .locator('[role="option"].reference-option')
                    .count(),
                  0,
                  relation,
                );
              }
            }
          }

          // Opening an order is a commitment, not a receipt or an issue.
          // Check directly against the movement journal, independently of
          // the employee's permission to see aggregate stock figures.
          const checkNoMovements = async () => {
            const effects = await pool.query(
              `SELECT movement_id FROM platform.inventory_movement_facts
               WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4`,
              [tenantId, environmentId, f.company, item],
            );
            assert.deepEqual(
              effects.rows,
              [],
              'unexpected movement for the ordered item',
            );
          };
          // The employee can read the order totals separately. Reuse both
          // published totals and every sum they require, including the
          // original order types. Usable and Projected need location status
          // and are deliberately outside this read.
          const figures = await signedIn.entry.run({}, async (view) => {
            const list = readCompiledSurfaceManifest(view).surfaces.find(
              (surface) => surface.surfaceId === ns + 'surface.item_stock_list',
            )?.list;
            assert.ok(list);
            return figuresArgument(list, undefined);
          });
          assert.ok(figures?.totals);
          const ids = itemFlowFigureIds('northstar.app', 'item_stock_list');
          const totals = figures.totals.filter((t) =>
            [ids.onOrder, ids.committed].includes(t.figureId),
          );
          assert.equal(totals.length, 2);
          const needed = new Set(
            totals.flatMap((t) =>
              [...t.plus, ...t.minus].map((term) => {
                assert.ok('figureId' in term);
                return term.figureId;
              }),
            ),
          );
          assert.ok(needed.has(ids.incoming) && needed.has(ids.openDemand));
          const sums = figures.sums.filter((sum) => needed.has(sum.figureId));
          assert.equal(sums.length, needed.size);
          assert.equal(
            sums.filter((sum) => sum.figureId.startsWith(ids.flowPrefix))
              .length,
            2,
          );
          const readOrders = (full = false) =>
            signedIn.entry.run({}, (view) => {
              assert.equal(view.principalId, subject);
              assert.equal(view.release.releaseId, live.release);
              return signedIn.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ns + 'query.item_stock_list',
                arguments: {
                  includeArchived: false,
                  [ns + 'parameter.item_stock_list_legal_entity_scope']:
                    f.company,
                  list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 50,
                    relationLabels: [],
                    schemaVersion: 'northstar.shared-list-query/v1',
                    search: '',
                    sort: [],
                    figures: full ? figures : { sums, totals },
                  },
                },
              });
            });
          const checkOrders = async (onOrder: string, committed: string) => {
            const result = await readOrders();
            assert.equal(result.outcome, 'exact');
            const rows = result.records.filter((row) => row.recordId === item);
            assert.equal(rows.length, 1);
            const values = rows[0]!.values;
            assert.deepEqual(
              [values[ids.onOrder], values[ids.committed]],
              [onOrder, committed],
            );
            assert.equal(values[ids.projected], undefined);
            assert.equal(values[ids.usable], undefined);
          };
          await checkNoMovements();
          await checkOrders('0', '0');
          const denyPurchase = await buy();
          await checkNoMovements();
          await checkOrders('10', '0');
          const denySale = await sell();
          await checkNoMovements();
          await checkOrders('10', '6');
          // These published reference lists have no company parameter.
          // Check the employee's actual company grants and ask each list
          // directly, so a single failed stock figure cannot hide the other
          // blockers for filling out the order form.
          for (const resource of ['location', 'party', 'item']) {
            const pair = [
              ns + 'permission.' + resource + '_read',
              ns + 'entity.' + resource,
            ];
            assert.deepEqual(
              await grantedCompanies(pair),
              [f.company],
              resource + ' read must be granted for this company alone',
            );
            const queryId = ns + 'query.' + resource + '_list';
            await assert.rejects(
              signedIn.entry.run({}, (view) => {
                assert.equal(view.principalId, subject);
                assert.equal(view.release.releaseId, live.release);
                return signedIn.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId,
                  arguments: {
                    includeArchived: false,
                    list: {
                      cursor: null,
                      matchMode: 'substring',
                      pageSize: 1,
                      relationLabels: [],
                      schemaVersion: 'northstar.shared-list-query/v1',
                      search: '',
                      sort: [],
                    },
                  },
                });
              }),
              {
                code: 'SEMANTIC_QUERY_POLICY_DENIED',
                queryId,
                pinnedReleaseId: live.release,
              },
            );
          }
          await assert.rejects(readOrders(true), {
            code: 'SEMANTIC_QUERY_POLICY_DENIED',
            queryId: ns + 'query.location_list',
            pinnedReleaseId: live.release,
          });

          const revoked = await decide(() => fill('revoke'));
          assert.deepEqual(await available(), ['eligible', 'eligible']);
          await verify(revoked);
          assert.deepEqual(
            await assignedRole(),
            [],
            'the verified revocation left the company assignment',
          );
          assert.equal(await holdsIssue(), 0);
          assert.deepEqual(
            await available(),
            ['ineligible', 'ineligible'],
            'the verified revocation left the published action available',
          );
          await denySale();
          await denyPurchase();
          await checkNoMovements();
          await assert.rejects(readOrders(), {
            code: 'SEMANTIC_QUERY_POLICY_DENIED',
            pinnedReleaseId: live.release,
          });
        } finally {
          await verifier.end();
        }
      } finally {
        await browser.close();
      }
    },
    { drafts: true },
  );
});

// BUILDER-ROLE-CATALOG-PROOF-1: a staff role made by proposeStaffRole, not the
// Admin role. The test installs a release whose staff roles are exactly the
// proposal, through the existing test-only installation paths
// (compileCandidateEnvelope runs the release compiler on the edited authored
// definition; withStaffBrowser's `initial` installs that envelope). This is
// NOT a product path: no reviewed Customize change adds a staff role yet.
// The first grantor is the same disclosed test-only operator setup as above.
// Everything else is the supported signed-in workflow: the owner assigns the
// proposed role version on the decisions page with a passkey, the verifier
// login applies the proof, and only the member's own session shows its effect.
const selectedRole = {
  roleKey: 'stock-count-desk',
  label: 'Stock count desk',
  permissionIds: [
    ns + 'permission.inventory_transaction_create',
    ns + 'permission.inventory_transaction_read',
  ],
};

async function proposedRoleRelease() {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const compiled = JSON.parse(
    readFileSync('apps/web/release/app.compiled.json', 'utf8'),
  ) as unknown;
  const released = parseNormalizedApplicationPackageJson(
    parseCompiledApplication(compiled).application.normalizedDefinitionBytes,
  );
  const proposal = proposeStaffRole(released, selectedRole);
  assert.equal(proposal.status, 'proposed', JSON.stringify(proposal));
  if (proposal.status !== 'proposed') throw new Error('unreachable');
  assert.deepEqual(proposal.role, {
    roleKey: selectedRole.roleKey,
    label: selectedRole.label,
    applicationPermissions: [...selectedRole.permissionIds].sort(),
    manageStaff: false,
  });
  // The authored and normalized role lists share one shape.
  const candidate = {
    ...authored,
    staffRoles: structuredClone(proposal.staffRoles),
  };
  return {
    authored: candidate,
    compiled: await compileCandidateEnvelope(compiled, candidate, false),
    proposal,
  };
}

test('a role proposed from selected permissions is assigned and revoked through the signed-in workflow', async () => {
  const installed = await proposedRoleRelease();
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool } = f;
      const { tenantId, environmentId } = r;
      const browser = await launchStaffBrowser(f);
      try {
        const { page: ownerPage } = await ownerPageFor(browser, f);
        const transaction = ns + 'entity.inventory_transaction';
        const createPair = [
          ns + 'permission.inventory_transaction_create',
          transaction,
        ];
        const updatePair = [
          ns + 'permission.inventory_transaction_update',
          transaction,
        ];

        // The released catalog versions the proposed role from the
        // installed definition, with exactly the selected application pairs.
        const catalog = (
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
        assert.deepEqual(
          catalog.map((row) => row.role_key),
          installed.proposal.staffRoles.map((role) => role.roleKey),
        );
        const desk = catalog.find(
          (row) => row.role_key === selectedRole.roleKey,
        );
        assert.ok(desk);
        assert.equal(desk.label, selectedRole.label);
        assert.deepEqual(
          desk.grants.filter(([p]) => p.startsWith(ns)),
          [...selectedRole.permissionIds]
            .sort()
            .map((permission) => [permission, transaction]),
          'the catalog role differs from the selection',
        );
        // The platform adds only its own runtime boundaries, never staff
        // management, to a role that does not ask for it.
        assert.deepEqual(
          desk.grants
            .filter(([p]) => !p.startsWith(ns))
            .map(([p]) => p)
            .sort(),
          [
            'northstar.runtime:permission.legal-entity-read-scope',
            'northstar.runtime:permission.semantic-operation-boundary',
            'northstar.runtime:permission.semantic-query-boundary',
          ],
        );
        const admin = catalog.find((row) => row.role_key === 'admin');
        assert.ok(admin);
        assert.equal(
          admin.grants.filter(
            ([p, res]) => p === updatePair[0] && res === updatePair[1],
          ).length,
          1,
          'the unselected permission must exist on the same resource',
        );

        // A member enrolls on a device of their own.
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
        const member = (
          await pool.query<{ principal_id: string }>(
            `SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Count clerk' AND status='active'`,
            [tenantId, environmentId],
          )
        ).rows;
        assert.equal(member.length, 1);
        const subject = member[0]!.principal_id;
        const holds = async (pair: readonly string[]) =>
          (
            await pool.query<{ company: string | null }>(
              `SELECT m.legal_entity_id::text AS company FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                  AND (g.permission_id,g.resource_id)=($4,$5)`,
              [tenantId, environmentId, subject, ...pair],
            )
          ).rows.map(({ company }) => company);
        const assignedRole = async () =>
          (
            await pool.query<{ role: string }>(
              `SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                  AND staff_company_assignment AND revoked_at IS NULL`,
              [tenantId, environmentId, subject, f.company],
            )
          ).rows.map((row) => row.role);

        // OWNER-SEAT-1: no operator setup; the install step licensed the owner.

        // The member's own signed-in ERP session.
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
        const available = () =>
          Promise.all(
            operations.map((operation) =>
              signedIn.entry.run({}, (view) => {
                assert.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(
                  view,
                  [operation],
                  f.company,
                );
              }),
            ),
          );
        const write = (operationId: string, input: ImmutableJsonValue) =>
          signedIn.entry.run({}, (view) => {
            assert.equal(view.principalId, subject);
            const operation = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((op) => op.operationId === operationId);
            assert.ok(operation, 'missing operation ' + operationId);
            return signedIn.operationGateway.invoke(
              view,
              {
                operationId,
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                idempotencyKey: randomUUID(),
                input,
                confirmationGrant:
                  operation.confirmation === 'humanRequired'
                    ? signedIn.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input,
                      )
                    : null,
              },
              signedIn.operationMediation.issueInvocation(view, 'UI'),
            );
          });
        const effective = new Date().toISOString();
        const draft = (recordId: string) =>
          write(operations[0]!, {
            recordId,
            legalEntityId: f.company,
            values: Object.fromEntries(
              Object.entries({
                actor_id: 'count clerk',
                effective_at: effective,
                recorded_at: effective,
                reason_code: 'COUNT',
                reason_narrative: 'Selected role count',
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
        const narrativeColumn = physicalNameFor(
          'column',
          ns + 'field.inventory_transaction_reason_narrative',
        );
        const stored = async () =>
          (
            await pool.query<{
              record_id: string;
              revision: string;
              narrative: string;
            }>(
              `SELECT record_id::text, revision::text, ${narrativeColumn} AS narrative
                 FROM north_star_module.${physicalNameFor('table', transaction)}
                WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`,
              [tenantId, environmentId],
            )
          ).rows;
        const denied = { code: 'SEMANTIC_OPERATION_POLICY_DENIED' };

        // Before the grant: nothing is available and a new draft is refused.
        const baseline = await stored();
        assert.deepEqual(await available(), [
          'ineligible',
          'ineligible',
          'ineligible',
        ]);
        await assert.rejects(draft(randomUUID()), denied);
        assert.deepEqual(await stored(), baseline);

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
            const proof = (await confirmed.textContent())!
              .split('Decision reference ')[1]!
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

          await decide(async () => {
            await fill('grant');
            await ownerPage
              .getByRole('button', { name: 'Find company staff roles' })
              .click();
            await ownerPage
              .getByRole('button', { name: selectedRole.label, exact: true })
              .click();
            assert.deepEqual(
              (
                await ownerPage.locator('textarea[name=targets]').inputValue()
              ).split('\n'),
              [subject, desk.version],
              'the offered role is not the proposed version',
            );
          });
          assert.deepEqual(await assignedRole(), [desk.version]);
          assert.deepEqual(await holds(createPair), [f.company]);
          assert.deepEqual(
            await holds(updatePair),
            [],
            'the unselected permission was granted',
          );

          // Positive: the selected create and read, by the member's session.
          assert.deepEqual(
            await available(),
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
              revision: '1',
              narrative: 'Selected role count',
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

          // Negative: the unselected update of that same draft is refused
          // by policy and changes nothing.
          await assert.rejects(
            write(operations[1]!, {
              recordId: assigned,
              expectedRevision: 1,
              patch: {
                [ns + 'field.inventory_transaction_reason_narrative']:
                  'Changed without update',
              },
            }),
            denied,
            'the member updated without the unselected permission',
          );
          assert.deepEqual(await stored(), afterCreate);

          // After the verified revocation the selection is gone again.
          await decide(() => fill('revoke'));
          assert.deepEqual(await assignedRole(), []);
          assert.deepEqual(await holds(createPair), []);
          assert.deepEqual(await available(), [
            'ineligible',
            'ineligible',
            'ineligible',
          ]);
          await assert.rejects(draft(randomUUID()), denied);
          assert.deepEqual(await stored(), afterCreate);
        } finally {
          await verifier.end();
        }
      } finally {
        await browser.close();
      }
    },
    {
      drafts: true,
      initial: { authored: installed.authored, compiled: installed.compiled },
    },
  );
});
