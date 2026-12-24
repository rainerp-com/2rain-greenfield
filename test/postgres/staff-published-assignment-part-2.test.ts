// postgres-suite: postgres-127 (estimate 143 s)
/**
 * CI-SPEED-1: part 2 of 3 of staff-published-assignment.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-published-assignment-suite.ts.
 */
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
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  ns,
  proposedRoleRelease,
  selectedRole,
} from '../helpers/staff-published-assignment-suite.js';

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
