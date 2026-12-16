// postgres-suite: postgres-88 (estimate 470 s)
import {
  PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
  PREDICATE_POSITION_PROFILE_VERSION,
  canonicalizeAndHash,
} from '../../packages/canonical-model/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import assert from 'node:assert/strict';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withReceiptBooks } from '../helpers/builder-stock-books.js';
import {
  stockList,
  grantStock,
  staffFulfilledSale,
} from '../helpers/staff-fulfilled-sale.js';
import {
  checkProgressChain,
  publishProgressChain,
} from '../helpers/staff-progress-chain.js';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  issueFromStaffDocument,
  staffDocumentGateway,
} from '../helpers/staff-document-stock.js';
import { createMaterial } from '../helpers/staff-preview-client.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { csrf, digest, secret } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  planningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';
import {
  composeServingGateways,
  loadServingRelease,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { readPublishedStockAccess } from '../../packages/postgres-provider/src/published-stock-access-read.js';
import type { BrowserStaffFixture } from '../helpers/staff-browser-fixture.js';

test('an owner publishes independent supply and demand plans through signed-in decisions', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const {
        pool,
        review,
        handle,
        visit,
        builder,
        tenantId,
        environmentId,
        actor,
        active,
      } = session;
      // Use a proposal with no line reference. Otherwise its grant check
      // could hide a missing policy binding for the header alone.
      // BUILDER-STAFF-ROLE-LIVE-1: the verified staff role catalog, and the
      // staff role versions and company assignments, before this test
      // publishes anything.
      const roleCatalog = async () =>
        (
          await pool.query<{
            version: string;
            role_key: string;
            release_id: string;
            fence: string;
            grants: [string, string][];
          }>(
            `SELECT version::text, role_key, release_id::text, fence::text, grants
               FROM north_star_internal.staff_role_catalog($1,$2)`,
            [tenantId, environmentId],
          )
        ).rows;
      const staffAssignments = async () =>
        (
          await pool.query<{ versions: number; assignments: number }>(
            `SELECT (SELECT count(*)::int FROM platform.current_policy_roles
                      WHERE tenant_id=$1 AND environment_id=$2 AND staff_role_version) AS versions,
                    (SELECT count(*)::int FROM platform.current_policy_memberships
                      WHERE tenant_id=$1 AND environment_id=$2 AND staff_company_assignment) AS assignments`,
            [tenantId, environmentId],
          )
        ).rows[0];
      const catalogBefore = await roleCatalog();
      assert.deepEqual(await staffAssignments(), {
        versions: 0,
        assignments: 0,
      });
      const partyRead = async (enabled: boolean) => {
        const result = await pool.query(
          `UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id='northstar.app:permission.party_read'`,
          [tenantId, environmentId, enabled],
        );
        assert.equal(result.rowCount, 1);
      };
      const headerOnly = async () =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Partner request',
          previewLines: 'Entries',
          previewValue: 'Units',
          previewType: 'number',
          previewHeaderLink: 'northstar.app:entity.party',
          previewHeaderLinkLabel: 'Partner',
        });
      await partyRead(false);
      assert.equal(
        (await visit(builder, await headerOnly())).status,
        422,
        'unreadable header target was allowed',
      );
      await partyRead(true);
      const single = await headerOnly();
      const preview = await visit(builder, single);
      assert.equal(preview.status, 200, 'header-only proposal unavailable');
      single.set('previewSave', field(preview.html, 'previewSave'));
      let interrupted = false;
      review.beforeWriter = async (action) => {
        assert.equal(action, 'save');
        interrupted = true;
        await partyRead(false);
      };
      try {
        const result = await visit(builder, single);
        assert.ok(
          interrupted,
          'the header read grant did not change at the writer',
        );
        assert.equal(
          result.status,
          409,
          'saved a header link after its read grant changed',
        );
        const saved = await pool.query(
          'SELECT count(*)::int AS total FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2',
          [tenantId, environmentId],
        );
        assert.equal(saved.rows[0].total, 0, 'revoked access stored a draft');
      } finally {
        delete review.beforeWriter;
        await partyRead(true);
      }
      // Either placement is a valid proposal on its own. Moving the only
      // reference must still invalidate each previously signed decision.
      const proposalForm = await headerOnly();
      const ready = await visit(builder, proposalForm);
      const moved = new URLSearchParams(proposalForm);
      for (const suffix of ['', 'Label']) {
        moved.set(
          'previewLink' + suffix,
          proposalForm.get('previewHeaderLink' + suffix)!,
        );
        moved.delete('previewHeaderLink' + suffix);
      }
      const other = await visit(builder, moved);
      assert.equal(
        other.status,
        200,
        'the alternative line placement must be eligible',
      );
      assert.notEqual(
        field(other.html, 'previewSave'),
        field(ready.html, 'previewSave'),
        'placement was absent from the proposal',
      );
      const token = field(ready.html, 'previewSave');
      moved.set('previewSave', token);
      assert.equal(
        (await visit(builder, moved)).status,
        409,
        'save accepted a header link moved to the line',
      );
      proposalForm.set('previewSave', token);
      const draft = await visit(builder, proposalForm);
      assert.equal(draft.status, 200, 'header-only proposal did not save');
      moved.delete('previewSave');
      moved.set('previewReview', field(draft.html, 'previewReview'));
      assert.equal(
        (await visit(builder, moved)).status,
        409,
        'review accepted a header link moved to the line',
      );
      const first = await active();
      assert.deepEqual(first.flows, []);
      const ns = 'northstar.app:';
      const issuePlan = 'custom_releases';
      const stock = deriveLineStockIds(ns + 'entity.' + issuePlan + '_lines');
      const expected = [];
      for (const [direction, label, local, item, quantity] of [
        [
          'supply',
          'Incoming requests',
          'custom_incoming_requests',
          'Material',
          'Expected',
        ],
        [
          'demand',
          'Outgoing requests',
          'custom_outgoing_requests',
          'Product',
          'Requested',
        ],
        ['demand', 'Releases', issuePlan, 'Product', 'Requested'],
      ] as const) {
        const combinedPlan = local === issuePlan;
        const before = await active();
        const partner = direction === 'supply' ? 'Supplier' : 'Customer';
        const opened = await visit(builder);
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(opened.html, 'previewBase'),
          previewLabel: label,
          previewHeaderLink: 'northstar.app:entity.party',
          previewHeaderLinkLabel: partner,
          previewColumn1: 'Unit rate',
          previewFormat1: 'exactDecimal',
          previewColumn2: 'Amount',
          previewFormat2: 'money',
          previewLink: 'northstar.app:entity.item',
          previewLinkLabel: item,
          previewLines: 'Entries',
          previewValue: quantity,
          previewType: 'exactDecimal',
        });
        assert.ok(
          opened.html
            .match(
              /<select name="previewHeaderLink">([\s\S]*?)<\/select>/u,
            )?.[1]
            ?.includes('value="northstar.app:entity.party"'),
          'Party missing from header choices',
        );
        const available = await visit(builder, form);
        assert.equal(available.status, 200);
        assert.ok(
          available.html.includes('value="' + direction + '"'),
          'planning direction missing from the form',
        );
        form.set('previewStock', direction);
        const plain = await visit(builder, form);
        assert.equal(plain.status, 200);
        assert.ok(
          plain.html.includes('name="previewProgress"'),
          'the plan cannot offer a progress record',
        );
        if (combinedPlan) {
          assert.ok(
            available.html.includes('value="demandAndTake"'),
            'no combined option on this plan',
          );
          assert.ok(
            available.html.includes('value="demandAndTakeWithCost"'),
            'missing valued demand choice',
          );
          form.set('previewStock', 'demandAndTakeWithCost');
        }
        const progressLabel = direction === 'supply' ? 'Intake' : 'Dispatch';
        if (!combinedPlan) form.set('previewProgress', progressLabel);
        if (direction === 'supply') {
          form.set('previewProgressRate', 'Received rate');
          form.set('previewProgressBaseUnit', 'yes');
        }
        const proposal = await visit(builder, form);
        assert.equal(
          proposal.status,
          200,
          'no planning preview for ' + direction,
        );
        assert.ok(proposal.html.includes('while this record is Open'));
        if (combinedPlan)
          assert.ok(
            proposal.html.includes('A confirmed issue reduces the commitment.'),
          );
        form.set('previewSave', field(proposal.html, 'previewSave'));
        const switched = async (step: string) => {
          if (combinedPlan) {
            const quantityOnly = new URLSearchParams(form);
            quantityOnly.set('previewStock', 'demandAndTake');
            assert.equal(
              (await visit(builder, quantityOnly)).status,
              409,
              step + ' accepted a change to the chosen cost method',
            );
          }
          if (direction === 'supply') {
            const unchecked = new URLSearchParams(form);
            unchecked.delete('previewProgressBaseUnit');
            assert.equal(
              (await visit(builder, unchecked)).status,
              409,
              step + ' accepted removal of the item unit check',
            );
            const changedRate = new URLSearchParams(form);
            changedRate.set('previewProgressRate', 'Other rate');
            assert.equal(
              (await visit(builder, changedRate)).status,
              409,
              step + ' accepted a changed progress rate field',
            );
          }
          const untracked = new URLSearchParams(form);
          untracked.delete('previewProgressRate');
          untracked.delete('previewProgressBaseUnit');
          if (combinedPlan) untracked.set('previewStock', 'demand');
          else untracked.delete('previewProgress');
          assert.equal(
            (await visit(builder, untracked)).status,
            409,
            step +
              (combinedPlan
                ? ' accepted removal of the stock button'
                : ' accepted removal of the linked progress record'),
          );
          const whole = new URLSearchParams(form);
          whole.delete('previewProgress');
          whole.delete('previewProgressRate');
          whole.delete('previewProgressBaseUnit');
          whole.set('previewType', 'number');
          assert.equal(
            (await visit(builder, whole)).status,
            409,
            step + ' accepted a whole number instead of the chosen decimal',
          );
          const untyped = new URLSearchParams(form);
          untyped.set('previewFormat2', 'exactDecimal');
          assert.equal(
            (await visit(builder, untyped)).status,
            409,
            step + ' accepted a currency-free amount',
          );
          const renamed = new URLSearchParams(form);
          renamed.set('previewHeaderLinkLabel', 'Different partner');
          assert.equal(
            (await visit(builder, renamed)).status,
            409,
            step + ' ignored a changed header link',
          );
          const changed = new URLSearchParams(form);
          changed.set(
            'previewStock',
            direction === 'supply' ? 'demand' : 'supply',
          );
          assert.equal(
            (await visit(builder, changed)).status,
            409,
            step + ' silently reversed the stock plan',
          );
        };
        await switched('save');
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'could not save ' + direction);
        form.delete('previewSave');
        const token = field(saved.html, 'previewReview');
        form.set('previewReview', token);
        await switched('submit');
        const sent = await visit(builder, form);
        assert.equal(sent.status, 200, 'could not submit ' + direction);
        assert.match(sent.html, /Sent for review/u);
        assert.deepEqual(
          await active(),
          before,
          'submission changed live stock planning',
        );
        const patchId = token.split('.')[0]!;
        const pending = await pool.query(
          `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
          [tenantId, environmentId, patchId],
        );
        assert.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        assert.equal(terms.patches.length, 1);
        assert.deepEqual(
          terms.patches[0].change.patches[3],
          {
            kind: 'addLink',
            entity: 'northstar.app:entity.' + local,
            target: 'northstar.app:entity.party',
            label: partner,
            required: true,
          },
          'review did not bind the header party',
        );
        const parts = terms.patches[0].change.patches;
        const flow = parts[combinedPlan ? 7 : 6];
        assert.equal(flow.direction, direction);
        assert.deepEqual(flow.settled, {
          kind: combinedPlan ? 'lineStock' : 'none',
        });
        const tracked = parts.at(combinedPlan ? -2 : -1);
        if (combinedPlan) {
          assert.equal(tracked.kind, 'declareLineStock');
          assert.equal(
            tracked.costing,
            'withCost',
            'lost the approved cost method',
          );
          assert.deepEqual(tracked.take, { when: 'button' });
          assert.equal(tracked.returnPanel, true);
          assert.equal(
            tracked.quantity,
            ns + 'field.' + issuePlan + '_lines_requested',
          );
          assert.equal(
            tracked.item,
            ns + 'relation.' + issuePlan + '_lines_product',
          );
          assert.deepEqual(tracked.location, {
            on: 'header',
            link: ns + 'relation.' + issuePlan + '_location',
          });
          assert.deepEqual(tracked.ids, stock);
        } else {
          const headerFields = parts.at(-4).fields;
          const entryFields = parts.at(-3).fields;
          if (direction === 'supply') {
            assert.equal(
              flow.baseUnitField,
              tracked.progress.cap.unit,
              'review lost the linked unit check',
            );
            assert.deepEqual(headerFields.at(-1), {
              label: 'Currency',
              type: 'currency',
              required: true,
            });
            assert.deepEqual(
              entryFields.at(-1),
              {
                label: 'Received rate',
                type: 'exactDecimal',
                precision: 38,
                scale: 18,
                required: true,
              },
              'the reviewed intake lost its chosen rate',
            );
          } else {
            assert.deepEqual(
              headerFields.map((field: { label: string }) => field.label),
              ['Name'],
            );
            assert.deepEqual(
              entryFields.map((field: { label: string }) => field.label),
              ['Quantity', 'Unit'],
            );
          }
          assert.equal(
            tracked.entity,
            'northstar.app:entity.custom_' + progressLabel.toLowerCase(),
          );
          assert.deepEqual(
            tracked.progress.cap,
            {
              kind: 'stored',
              quantity:
                'northstar.app:field.' +
                local +
                '_lines_' +
                quantity.toLowerCase(),
              unit: 'northstar.app:field.' + local + '_lines_unit',
            },
            'review did not bind the quantity and unit on the original line',
          );
        }
        const decision = await review.approve(
          terms.preparation,
          actor.principalId,
        );
        assert.notEqual(decision.approver, actor.principalId);
        assert.equal((await review.activate(patchId)).status, 'activated');
        const current = await active();
        assert.equal(current.release, terms.candidate);
        if (combinedPlan)
          assert.equal(
            current.flows.find((f) => f.quantityFieldId === flow.quantity)
              ?.settledStockOperationId,
            stock.takeOperationId,
            'the live demand lost its issue action',
          );
        expected.push({
          direction,
          item:
            'northstar.app:relation.' + local + '_lines_' + item.toLowerCase(),
          quantity:
            'northstar.app:field.' + local + '_lines_' + quantity.toLowerCase(),
          states: ['northstar.app:state.' + local + '_open'],
        });
        assert.deepEqual(
          current.flows
            .map((flow) => ({
              direction: flow.direction,
              item: flow.itemRelationId,
              quantity: flow.quantityFieldId,
              states: flow.states,
            }))
            .sort((a, b) => a.item.localeCompare(b.item)),
          [...expected].sort((a, b) => a.item.localeCompare(b.item)),
          'the live release lost a planning choice',
        );
      }
      // Publish creates definitions only. Grant the owner exactly the new
      // permissions used by this test, then issue commands through staff entry.
      const model = await publishProgressChain(f, session);
      const grant = planGrant(f, model.permissions);
      const incoming = 'custom_incoming_requests';
      const outgoing = 'custom_outgoing_requests';
      for (const local of [
        incoming,
        outgoing,
        issuePlan,
        'custom_intake',
        'custom_dispatch',
        'custom_send_back',
        'custom_bill_quantity',
      ]) {
        // The four source types already had read access at chain design time.
        const needsRead = [
          issuePlan,
          'custom_send_back',
          'custom_bill_quantity',
        ].includes(local);
        for (const suffix of [
          ...(needsRead ? ['read', 'lines_read'] : []),
          'create',
          'lines_create',
          ...(local === 'custom_intake' || local === incoming
            ? ['lines_update']
            : []),
          ...(local === incoming || local === outgoing || local === issuePlan
            ? [
                'action_open',
                local !== outgoing ? 'action_close' : 'action_cancel',
              ]
            : ['action_confirm', 'action_reopen']),
        ]) {
          const id = ns + 'permission.' + local + '_' + suffix;
          await grant(id);
        }
      }
      await grantStock(grant, stock);
      const item = await createMaterial(f, handle);
      const gateway = await staffDocumentGateway(f, handle);
      const { entry, operationGateway, operationMediation } = gateway;
      // BUILDER-STAFF-ACCESS-LIVE-1: the stock setup plan for the released
      // issue action, decided by the current-policy evaluator for this
      // signed-in owner. It is advisory: the operation checks below still
      // decide every command, and no decision promises a record.
      {
        const access = await stockAccessReader(f, handle);
        const live = await active();
        assert.equal(access.servingReleaseId, live.release);
        const read = async () => {
          const result = await access.read(stock.takeOperationId, f.company);
          assert.equal(result.status, 'evaluated', JSON.stringify(result));
          assert.equal(result.releaseId, live.release);
          assert.equal(result.legalEntityId, f.company);
          assert.equal(result.companyScope, 'ALLOW');
          assert.equal(result.recordAccess, 'notGuaranteed');
          assert.equal(result.plan.operationId, stock.takeOperationId);
          assert.equal(result.plan.direction, 'demand');
          assert.equal(result.plan.policyVersion, result.policyVersion);
          assert.deepEqual(result.plan.unrelatedDecisions, []);
          return result;
        };
        const decisions = (result: Awaited<ReturnType<typeof read>>) =>
          Object.fromEntries(
            Object.entries(result.plan.requirements).map(([group, list]) => [
              group,
              Object.fromEntries(
                list.map((r) => [
                  r.permissionId + ' ' + r.resourceId,
                  r.decision,
                ]),
              ),
            ]),
          );
        const before = await read();
        const granted = decisions(before);
        assert.deepEqual(
          before.plan.missing,
          { read: [], execute: [], return: [] },
          'the granted owner lacks a stock requirement',
        );
        // Exactly the stock action's own operations, each allowed.
        assert.deepEqual(granted.execute, {
          [stock.draftPermissionId + ' ' + stock.slipEntityId]: 'allowed',
          [stock.issuePermissionId + ' ' + stock.slipEntityId]: 'allowed',
        });
        assert.deepEqual(granted.return, {
          [stock.draftPermissionId + ' ' + stock.slipEntityId]: 'allowed',
          [stock.returnPermissionId + ' ' + stock.returnEntityId]: 'allowed',
        });
        for (const entity of [
          ns + 'entity.' + issuePlan,
          ns + 'entity.' + issuePlan + '_lines',
          stock.slipEntityId,
          stock.slipLineEntityId,
          stock.returnEntityId,
        ])
          assert.equal(
            granted.read![
              entity.replace(':entity.', ':permission.') + '_read ' + entity
            ],
            'allowed',
            'the plan omits the read of ' + entity,
          );
        assert.ok(
          Object.values(granted.read!).every((d) => d === 'allowed'),
          'a listed read was not allowed',
        );
        // A real change to one grant of the owner's role, outside any view.
        const takeGrant = async (enabled: boolean) => {
          const result = await pool.query(
            `UPDATE platform.current_policy_permission_grants AS g
                SET revoked_at=CASE WHEN $4::boolean THEN NULL ELSE now() END
               FROM platform.current_policy_roles AS r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                AND g.permission_id=$3`,
            [tenantId, environmentId, stock.issuePermissionId, enabled],
          );
          assert.equal(result.rowCount, 1);
        };
        await takeGrant(false);
        try {
          const revoked = await read();
          assert.notEqual(
            revoked.policyVersion,
            before.policyVersion,
            'a revoked grant left the policy version unchanged',
          );
          const issue = stock.issuePermissionId + ' ' + stock.slipEntityId;
          assert.deepEqual(
            decisions(revoked),
            { ...granted, execute: { ...granted.execute, [issue]: 'denied' } },
            'revoking the issue grant changed another decision',
          );
          assert.deepEqual(revoked.plan.missing.execute, [
            stock.issuePermissionId,
          ]);
          assert.deepEqual(revoked.plan.missing.read, []);
          assert.deepEqual(revoked.plan.missing.return, []);
          // The plan reports the gateway's own advisory eligibility check.
          assert.equal(
            await entry.run({}, (view) =>
              operationGateway.previewTaskEligibility(
                view,
                [stock.issueOperationId],
                f.company,
              ),
            ),
            'ineligible',
          );
        } finally {
          await takeGrant(true);
        }
        const restored = await read();
        assert.deepEqual(decisions(restored), granted);
        assert.deepEqual(restored.plan.missing, before.plan.missing);
        assert.deepEqual(restored.conditionalReads, before.conditionalReads);

        // BUILDER-STAFF-ROLE-LIVE-1: can a second staff member receive the
        // released issue action through a company role assignment? The
        // catalog role that covers it, and the authority the real owner
        // lacks to assign it. Nothing here grants, assigns or signs.
        const catalogAfter = await roleCatalog();
        const role = (rows: typeof catalogAfter, key: string) => {
          const found = rows.filter((row) => row.role_key === key);
          assert.equal(found.length, 1, 'catalog role ' + key);
          return found[0]!;
        };
        const pairs = (row: (typeof catalogAfter)[number]) =>
          row.grants.map(
            ([permission, resource]) => permission + ' ' + resource,
          );
        const issuePair = stock.issuePermissionId + ' ' + stock.slipEntityId;
        const stockPairs = [
          stock.draftPermissionId + ' ' + stock.slipEntityId,
          issuePair,
          stock.returnPermissionId + ' ' + stock.returnEntityId,
        ];
        assert.deepEqual(
          catalogAfter.map((row) => row.role_key).sort(),
          catalogBefore.map((row) => row.role_key).sort(),
        );
        for (const row of catalogAfter) {
          assert.equal(row.release_id, live.release);
          assert.equal(row.fence, String(live.generation.fence));
        }
        for (const row of catalogBefore)
          assert.notEqual(row.release_id, live.release);
        const adminBefore = role(catalogBefore, 'admin');
        const adminAfter = role(catalogAfter, 'admin');
        assert.notEqual(
          adminAfter.version,
          adminBefore.version,
          'publication kept the Admin role version',
        );
        for (const pair of stockPairs) {
          assert.equal(
            pairs(adminAfter).filter((p) => p === pair).length,
            1,
            'the new Admin version lacks ' + pair,
          );
          assert.ok(
            !pairs(adminBefore).includes(pair),
            'the earlier Admin version already held ' + pair,
          );
        }
        const fieldBefore = role(catalogBefore, 'mechanic-driver');
        const fieldAfter = role(catalogAfter, 'mechanic-driver');
        assert.equal(fieldAfter.version, fieldBefore.version);
        assert.ok(!pairs(fieldAfter).includes(issuePair));
        // Publication made no role version and assigned no one.
        assert.deepEqual(await staffAssignments(), {
          versions: 0,
          assignments: 0,
        });
        // The owner is exempt from the grant ceiling. What blocks the owner
        // is the grant authority: a staff owner may grant only with a
        // current release approver eligibility, and this owner has none.
        // No other staff member manages a company, and every eligible
        // approver is neither an owner nor assigned to a company.
        const facts = (
          await pool.query(
            `SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS owner,
                    EXISTS (SELECT FROM platform.current_policy_epochs
                             WHERE (tenant_id,environment_id)=($1,$2)) AS epoch,
                    EXISTS (SELECT FROM platform.workflow_definitions
                             WHERE tenant_id=$1 AND automation_principal_id=$3) AS automation,
                    (SELECT count(*)::int FROM platform.release_approver_eligibility_events
                      WHERE tenant_id=$1 AND principal_id=$3) AS eligibility,
                    north_star_internal.staff_membership_within_ceiling($1,$2,$3,$4,$5::jsonb) AS ceiling`,
            [
              tenantId,
              environmentId,
              actor.principalId,
              f.company,
              JSON.stringify(adminAfter.grants),
            ],
          )
        ).rows[0];
        assert.deepEqual(facts, {
          owner: true,
          epoch: true,
          automation: false,
          eligibility: 0,
          ceiling: true,
        });
        const approvers = (
          await pool.query<{ principal: string; owner: boolean }>(
            `SELECT DISTINCT e.principal_id::text AS principal,
                    platform.staff_has_role($1,$2,e.principal_id,'staff-owner') AS owner
               FROM platform.release_approver_eligibility_events e
               JOIN platform.staff_accounts a
                 ON (a.tenant_id,a.environment_id,a.principal_id)=($1,$2,e.principal_id)
              WHERE e.tenant_id=$1 AND e.eligible AND a.status='active'
              ORDER BY 1`,
            [tenantId, environmentId],
          )
        ).rows;
        assert.ok(approvers.length > 0, 'no second staff member to assign');
        assert.ok(approvers.every((a) => !a.owner));
        // The ceiling would refuse the new Admin version to any grantor
        // without these pairs in the company, as for this staff member.
        const subject = approvers[0]!.principal;
        assert.equal(
          (
            await pool.query(
              'SELECT north_star_internal.staff_membership_within_ceiling($1,$2,$3,$4,$5::jsonb) AS ceiling',
              [
                tenantId,
                environmentId,
                subject,
                f.company,
                JSON.stringify(adminAfter.grants),
              ],
            )
          ).rows[0].ceiling,
          false,
        );
        // The owner's own signed-in identity session, the fixture's sign-in
        // for this same principal. It only reads the refusal and is revoked.
        const ownerIdentity = secret();
        await pool.query(
          `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
             identity_digest,application_digest,handoff_deadline,browser_binding)
           VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`,
          [
            tenantId,
            environmentId,
            actor.principalId,
            randomUUID(),
            digest(ownerIdentity),
            digest(secret()),
            randomBytes(32),
          ],
        );
        try {
          await assert.rejects(
            f.identity.companyRoleChoices(f.company, ownerIdentity),
            { message: 'decision authority refused' },
            'the owner was offered company roles without grant authority',
          );
          await assert.rejects(
            f.identity.review(
              {
                kind: 'grant',
                outcome: 'grant',
                company: f.company,
                targets: [subject, adminAfter.version],
              },
              ownerIdentity,
            ),
            { message: 'decision authority refused' },
            'the owner reviewed an Admin assignment without grant authority',
          );
        } finally {
          await pool.query(
            'UPDATE platform.staff_sessions SET revoked_at=now() WHERE identity_digest=$1',
            [digest(ownerIdentity)],
          );
        }
        assert.deepEqual(await staffAssignments(), {
          versions: 0,
          assignments: 0,
        });
        assert.deepEqual(decisions(await read()), granted);
      }
      const invoke = async (local: string, input: ImmutableJsonValue) => {
        const operationId = ns + 'operation.' + local;
        const result = await entry.run({}, (view) => {
          const op = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find((o) => o.operationId === operationId);
          assert.ok(op, 'missing plan operation ' + local);
          return operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant:
                op.confirmation === 'humanRequired'
                  ? operationMediation.issueConfirmationGrant(
                      view,
                      operationId,
                      input,
                    )
                  : null,
            },
            operationMediation.issueInvocation(view, 'UI'),
          );
        });
        assert.equal(
          result.outcome,
          'succeeded',
          'staff operation failed ' +
            operationId +
            ' ' +
            JSON.stringify(result).slice(0, 260),
        );
      };
      const add = async (
        local: string,
        description: string,
        quantity: string,
        units: string,
        material: string,
      ) => {
        const recordId = randomUUID();
        const partner = randomUUID();
        const role = local === incoming ? 'supplier' : 'customer';
        const rate = local === incoming ? '3.25' : '5.5';
        const currency = local === incoming ? 'CAD' : 'USD';
        // Deliberately differ from quantity times rate. The entered amount
        // must survive even if the author also chose a numeric rate.
        const amount = local === incoming ? '32.47' : '33.06';
        await invoke('party_create', {
          recordId: partner,
          values: {
            [ns + 'field.party_number']:
              'P-' + role + (local === issuePlan ? '-2' : ''),
            [ns + 'field.party_name']: description + ' partner',
            [ns + 'field.party_contact_summary']: 'Terms confirmed',
          },
        });
        await invoke(local + '_create', {
          recordId,
          legalEntityId: f.company,
          values: {
            [ns + 'field.' + local + '_name']: description,
            [ns + 'field.' + local + '_currency']: currency,
          },
          relations: {
            [ns + 'relation.' + local + '_location']: f.locationId,
            [ns + 'relation.' + local + '_' + role]: partner,
          },
        });
        const line = local + '_lines';
        const lineId = randomUUID();
        const unitId = ns + 'field.' + line + '_unit';
        const qtyId = ns + 'field.' + line + '_' + quantity;
        const createLine = (unit: string, count = units) =>
          invoke(line + '_create', {
            recordId: lineId,
            legalEntityId: f.company,
            values: {
              [ns + 'field.' + line + '_description']: description,
              [ns + 'field.' + line + '_line_number']: '1',
              ...(local === issuePlan ? {} : { [unitId]: unit }),
              [ns + 'field.' + line + '_unit_rate']: rate,
              [ns + 'field.' + line + '_amount']: amount,
              [qtyId]: count,
            },
            relations: {
              [ns + 'relation.' + line + '_parent']: recordId,
              [ns + 'relation.' + line + '_' + material]: item,
            },
          });
        if (local === incoming) {
          await assert.rejects(
            createLine('BOX'),
            {
              code: 'MODULE_VALIDATION_REFUSED',
            },
            'incoming line accepted a unit different from its item',
          );
        }
        // Use the same record and item in the correct unit, then change
        // the planned quantity without changing its unit.
        await createLine('EA', local === incoming ? '1' : units);
        if (local === incoming) {
          await assert.rejects(
            invoke(line + '_update', {
              recordId: lineId,
              expectedRevision: 1,
              patch: { [unitId]: 'BOX' },
            }),
            { code: 'MODULE_VALIDATION_REFUSED' },
            'editing the incoming line bypassed the item unit check',
          );
          const updateQuantity = (value: string) =>
            invoke(line + '_update', {
              recordId: lineId,
              expectedRevision: 1,
              patch: { [qtyId]: value },
            });
          await assert.rejects(
            updateQuantity('0'),
            { code: 'MODULE_VALIDATION_REFUSED' },
            'plan accepted a zero quantity',
          );
          await updateQuantity(units);
        }
        const table = (id: string) =>
          'north_star_module.' + physicalNameFor('table', ns + 'entity.' + id);
        const relation = (id: string) =>
          physicalNameFor(
            'column',
            ns + 'relation.' + id + '/target-record-id',
          );
        const price = physicalNameFor(
          'column',
          ns + 'field.' + line + '_unit_rate',
        );
        const amountColumn = physicalNameFor(
          'column',
          ns + 'field.' + line + '_amount',
        );
        const currencyColumn = physicalNameFor(
          'column',
          ns + 'field.' + local + '_currency',
        );
        const stored = await pool.query(
          `SELECT h.${relation(local + '_' + role)} AS partner,h.${relation(local + '_location')} AS location,
                  l.${relation(line + '_' + material)} AS item, l.${price}=$5::numeric AS exact_rate,
                  h.${currencyColumn} AS currency, l.${amountColumn}=$6::numeric AS exact_amount
                  ${local === incoming ? ', l.' + physicalNameFor('column', unitId) + ' AS unit, l.revision::text AS revision' : ''}
           FROM ${table(local)} h JOIN ${table(line)} l
           ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.${relation(line + '_parent')}) =
              (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
           WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.legal_entity_id=$3 AND h.record_id=$4`,
          [tenantId, environmentId, f.company, recordId, rate, amount],
        );
        assert.deepEqual(
          stored.rows,
          [
            {
              partner,
              location: f.locationId,
              item,
              exact_rate: true,
              ...(local === incoming ? { unit: 'EA', revision: '2' } : {}),
              currency,
              exact_amount: true,
            },
          ],
          'stored plan lost a header, line or rate',
        );
        return { recordId, lineId };
      };
      const supply = await add(
        incoming,
        'Expected delivery',
        'expected',
        '10.75',
        'material',
      );
      const demand = await add(
        outgoing,
        'Pending dispatch',
        'requested',
        '6.125',
        'product',
      );
      const check = stockList(f, visit, item);
      await check(0, 0);
      await invoke(incoming + '_action_open', {
        recordId: supply.recordId,
        expectedRevision: 1,
      });
      await check(10.75, 0);
      await invoke(outgoing + '_action_open', {
        recordId: demand.recordId,
        expectedRevision: 1,
      });
      await check(10.75, 6.125);
      // Separate progress adjusts only its allocation. Both planning figures
      // remain at the original quantity until a closing transition.
      for (const [local, source] of [
        ['custom_intake', supply],
        ['custom_dispatch', demand],
      ] as const) {
        const recordId = randomUUID(),
          lineId = randomUUID(),
          line = local + '_lines';
        const priced = local === 'custom_intake';
        const rate = '3.375000000000000001';
        const rateId = ns + 'field.' + line + '_received_rate';
        const correction = () =>
          invoke(line + '_update', {
            recordId: lineId,
            expectedRevision: 1,
            patch: { [rateId]: '3.5' },
          });
        const storedRate = async (expectedRate = rate) => {
          const table = (id: string) =>
            'north_star_module.' +
            physicalNameFor('table', ns + 'entity.' + id);
          const link = (id: string) =>
            physicalNameFor(
              'column',
              ns + 'relation.' + line + '_' + id + '/target-record-id',
            );
          const currency = physicalNameFor(
            'column',
            ns + 'field.' + local + '_currency',
          );
          const value = physicalNameFor('column', rateId);
          const result = await pool.query(
            `SELECT h.${currency} AS currency,l.${link('origin')} AS origin, trim_scale(l.${value})::text AS rate
             FROM ${table(local)} h JOIN ${table(line)} l
               ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.${link('parent')}) =
                  (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
             WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.legal_entity_id=$3
               AND h.record_id=$4 AND l.record_id=$5 AND h.archived_at IS NULL AND l.archived_at IS NULL`,
            [tenantId, environmentId, f.company, recordId, lineId],
          );
          assert.deepEqual(
            result.rows,
            [{ currency: 'CAD', origin: source.lineId, rate: expectedRate }],
            'the progress rate, currency or source line changed',
          );
        };
        const allocated = async () =>
          (
            await pool.query(
              `SELECT trim_scale(coalesce(sum(quantity),0))::text AS qty FROM platform.progress_allocations WHERE tenant_id=$1 AND environment_id=$2 AND source_line_id=$3 AND measure_id=$4`,
              [tenantId, environmentId, source.lineId, ns + 'measure.' + local],
            )
          ).rows[0].qty;
        await invoke(local + '_create', {
          recordId,
          legalEntityId: f.company,
          values: {
            [ns + 'field.' + local + '_name']: 'Partial',
            ...(priced ? { [ns + 'field.' + local + '_currency']: 'CAD' } : {}),
          },
          relations: {},
        });
        await invoke(line + '_create', {
          recordId: lineId,
          legalEntityId: f.company,
          values: {
            ...(priced ? { [rateId]: rate } : {}),
            [ns + 'field.' + line + '_unit']: 'EA',
            [ns + 'field.' + line + '_quantity']: '2.000000001',
            [ns + 'field.' + line + '_line_number']: '1',
          },
          relations: {
            [ns + 'relation.' + line + '_parent']: recordId,
            [ns + 'relation.' + line + '_origin']: source.lineId,
          },
        });
        assert.equal(
          await allocated(),
          '0',
          'a draft consumed part of the source',
        );
        if (priced) await storedRate();
        await invoke(local + '_action_confirm', {
          recordId,
          expectedRevision: 1,
        });
        assert.equal(
          await allocated(),
          '2.000000001',
          'confirmation did not count the exact partial quantity',
        );
        if (priced) {
          await storedRate();
          await assert.rejects(correction(), {
            code: 'MODULE_OPERATION_PRECONDITION_REFUSED',
          });
          await storedRate();
          assert.equal(await allocated(), '2.000000001');
        }
        await check(10.75, 6.125);
        await invoke(local + '_action_reopen', {
          recordId,
          expectedRevision: 2,
        });
        assert.equal(
          await allocated(),
          '0',
          'reopening did not undo the allocation',
        );
        if (priced) {
          await storedRate();
          // Use the identical staff command and line revision to distinguish
          // the confirmed parent guard from a missing grant or stale line.
          await correction();
          await storedRate('3.5');
          assert.equal(await allocated(), '0');
        }
      }
      await checkProgressChain(f, gateway, invoke, supply.lineId);
      await check(10.75, 6.125);
      await invoke(outgoing + '_action_cancel', {
        recordId: demand.recordId,
        expectedRevision: 2,
      });
      await check(10.75, 0);
      await invoke(incoming + '_action_close', {
        recordId: supply.recordId,
        expectedRevision: 2,
      });
      await check(0, 0);
      const release = await add(
        issuePlan,
        'Goods to issue',
        'requested',
        '17',
        'product',
      );
      await check(0, 0);
      await invoke(issuePlan + '_action_open', {
        recordId: release.recordId,
        expectedRevision: 1,
      });
      await check(0, 17);
      const linkTo = (target: string) => {
        const links = model.relations.filter(
          (r) =>
            r.sourceEntity.targetId === stock.returnEntityId &&
            r.targetEntity.targetId === target &&
            r.ownership === 'reference' &&
            r.required,
        );
        assert.equal(links.length, 1, 'missing return reference to ' + target);
        return links[0]!.relationId;
      };
      await issueFromStaffDocument(
        f,
        handle,
        release.recordId,
        item,
        stock,
        true,
        {
          host: linkTo(ns + 'entity.' + issuePlan),
          slip: linkTo(stock.slipEntityId),
        },
        {
          prepared: () => check(0, 17, 20),
          issued: async () => {
            // The plan is still open. The confirmed issue, not closing, must
            // remove its commitment, leaving the same projection of three.
            await check(0, 0, 3);
            // The item is visible but the issue is hidden by a row policy.
            // A projected total must not reveal that issue.
            const hidden =
              stock.slipEntityId.replace(':entity.', ':query.') + '_list';
            const narrowed = await staffDocumentGateway(f, handle, {
              async narrow({ definition }) {
                const value = definition.queryId !== hidden;
                const filter = {
                  kind: 'booleanPredicate',
                  schemaVersion: 'v6',
                  value,
                };
                return {
                  filter,
                  filterPlan: {
                    costClass: 'tenantBoundedScan',
                    kind: 'predicateLoweringPlan',
                    positionProfileVersion: PREDICATE_POSITION_PROFILE_VERSION,
                    predicateDigest: canonicalizeAndHash(filter).contentHash,
                    root: { kind: 'booleanPredicate', value },
                    schemaVersion:
                      PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
                  },
                };
              },
            });
            const flow = model.flows.find(
              (flow) => flow.settledStockOperationId === stock.takeOperationId,
            );
            assert.ok(flow);
            const readList = (net: boolean) =>
              narrowed.entry.run({}, (view) =>
                narrowed.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: ns + 'query.item_stock_list',
                  arguments: {
                    includeArchived: false,
                    [ns + 'parameter.item_stock_list_legal_entity_scope']:
                      f.company,
                    list: {
                      cursor: null,
                      matchMode: 'substring',
                      pageSize: 10,
                      relationLabels: [],
                      schemaVersion: 'northstar.shared-list-query/v1',
                      search: '',
                      sort: [],
                      figures: {
                        sums: [
                          {
                            figureId: flow.figureId,
                            rows: {
                              matchThrough: 'relation',
                              matchFieldId: flow.itemRelationId,
                              quantityFieldId: flow.quantityFieldId,
                              queryId: flow.lineQueryId,
                            },
                            within: {
                              fieldId: flow.stateFieldId,
                              queryId: flow.recordQueryId,
                              relationId: flow.parentRelationId,
                              values: [...flow.states],
                            },
                            ...(net
                              ? {
                                  sum: 'remaining',
                                  settledStockOperationId:
                                    stock.takeOperationId,
                                }
                              : { sum: 'rows' }),
                          },
                        ],
                      },
                    },
                  },
                }),
              );
            const plain = await readList(false);
            assert.equal(plain.outcome, 'exact');
            assert.ok(
              plain.records.some((row) => row.recordId === item),
              'the item should be visible',
            );
            const withheld = await readList(true);
            assert.equal(
              withheld.unsupportedReason,
              'stock-remainder-policy-unsupported',
              'a hidden issue could change visible demand',
            );
            assert.deepEqual(withheld.records, []);
            for (const entity of [
              stock.slipEntityId,
              stock.slipLineEntityId,
              stock.returnEntityId,
            ]) {
              const permission =
                entity.replace(':entity.', ':permission.') + '_read';
              const revoke = async (block: boolean) => {
                const result = await pool.query(
                  `UPDATE platform.current_policy_permission_grants g
                SET revoked_at=CASE WHEN $4::boolean THEN now() ELSE NULL END
                FROM platform.current_policy_roles r
                WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                  AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                  AND g.permission_id=$3`,
                  [tenantId, environmentId, permission, block],
                );
                assert.equal(result.rowCount, 1);
              };
              await revoke(true);
              try {
                const denied = await visit(
                  '/?' +
                    new URLSearchParams({
                      surface: ns + 'surface.item_stock_list',
                      [ns + 'parameter.item_stock_list_legal_entity_scope']:
                        f.company,
                    }),
                );
                assert.match(
                  denied.html,
                  /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u,
                  'stock planning without ' + permission,
                );
                assert.ok(
                  !denied.html.includes('data-record-id="' + item + '"'),
                  'denied list exposed the item row',
                );
                assert.doesNotMatch(
                  denied.html,
                  /data-column-label="(?:Committed|Projected)"/u,
                );
              } finally {
                await revoke(false);
              }
            }
            await check(0, 0, 3);
          },
          returnReady: () => check(0, 0, 3),
        },
      );
      await check(0, 17, 20);
      await invoke(issuePlan + '_action_close', {
        recordId: release.recordId,
        expectedRevision: 2,
      });
      await check(0, 0, 20);
    },
    { drafts: true },
  );
});

// Only the receipt binding and ledger setup are supplied. No outgoing document,
// grant for its actions, or outgoing stock route exists in the initial release.
test('a signed-in owner publishes a demand plan that posts and reverses its confirmed stock cost', async () => {
  const authored = withReceiptBooks(firstPartyAuthored);
  const initial = { authored, compiled: rentalApplication(authored, []) };
  await withStaffBrowser(
    async (f) => {
      await staffFulfilledSale(f, 'installed');
    },
    { drafts: true, initial },
  );
});

// The staff document gateways composed as `staffDocumentGateway` composes
// them, keeping the serving release's current-policy evaluator. The stock
// access read takes each view from the same signed-in entry.
async function stockAccessReader(f: BrowserStaffFixture, handle: string) {
  assert.ok(f.review);
  const pool = f.review.runtime;
  const { tenantId, environmentId } = f.realm;
  const service = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId,
    environmentId,
    principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
  })).enter({});
  const pointer = await readVerifiedServing(pool, service);
  assert.ok(pointer);
  const serving = await loadServingRelease(pool, service, pointer.releaseId);
  const { policy, operationGateway } = composeServingGateways(
    pool,
    pool,
    service,
    serving,
    new ObservabilityMetrics(),
    {
      approvalPool: f.review.approvals,
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    },
  );
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    staffRequestEntry(pool, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })),
    new PostgresRequestRuntimeViewService(pool),
    policy,
  );
  return {
    servingReleaseId: serving.releaseId,
    // A fresh signed-in view per read: a view issued before a policy change
    // is stale by design.
    read: (operationId: string, legalEntityId: string) =>
      entry.run({}, (view) =>
        readPublishedStockAccess(
          { pool, currentPolicy: policy, operations: operationGateway },
          view,
          operationId,
          legalEntityId,
        ),
      ),
  };
}
