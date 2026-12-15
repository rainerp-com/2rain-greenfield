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
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import {
  staffStockCommands,
  staffPricedReceipt,
} from '../helpers/staff-priced-receipt.js';
import { staffAppliedReceipt } from '../helpers/staff-applied-receipt.js';
import { staffIssuedInvoice } from '../helpers/staff-issued-invoice.js';
import {
  checkProgressChain,
  publishProgressChain,
} from '../helpers/staff-progress-chain.js';
import { staffBookedIssue } from '../helpers/staff-booked-issue.js';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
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
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  planningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { type transport, field } from '../helpers/staff-preview-client.js';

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

function stockList(
  f: BrowserStaffFixture,
  visit: ReturnType<typeof transport>,
  item: string,
) {
  const ns = 'northstar.app:';
  return async (onOrder: number, committed: number, onHand = 0) => {
    const page = await visit(
      '/?' +
        new URLSearchParams({
          surface: ns + 'surface.item_stock_list',
          [ns + 'parameter.item_stock_list_legal_entity_scope']: f.company,
        }),
    );
    assert.equal(page.status, 200, 'stock list unavailable');
    const row = [
      ...page.html.matchAll(
        /<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu,
      ),
    ].find((m) => m[1] === item);
    assert.ok(row, 'the stock list omitted the chosen item');
    const cells = Object.fromEntries(
      [
        ...row[2]!.matchAll(
          /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map((m) => [m[1]!, m[2]!.replace(/<[^>]+>/gu, '').trim()]),
    );
    for (const [column, value] of Object.entries({
      'On order': onOrder,
      Committed: committed,
      Projected: onHand + onOrder - committed,
    })) {
      const cell = cells[column];
      assert.ok(
        cell && /^-?[\d,]+(?:\.\d+)?$/u.test(cell),
        'missing numeric stock column ' +
          column +
          ' ' +
          JSON.stringify(cells).slice(0, 540),
      );
      assert.equal(
        Number(cell.replaceAll(',', '')),
        value,
        'wrong ' + column + ' on the signed-in stock list',
      );
    }
  };
}

async function grantStock(
  grant: ReturnType<typeof planGrant>,
  stock: ReturnType<typeof deriveLineStockIds>,
) {
  for (const id of [
    stock.draftPermissionId,
    stock.issuePermissionId,
    stock.returnPermissionId,
    ...[stock.slipEntityId, stock.slipLineEntityId, stock.returnEntityId].map(
      (id) => id.replace(':entity.', ':permission.') + '_read',
    ),
  ])
    await grant(id);
}

// Only the receipt binding and ledger setup are supplied. No outgoing document,
// grant for its actions, or outgoing stock route exists in the initial release.
test('a signed-in owner publishes a demand plan that posts and reverses its confirmed stock cost', async () => {
  const authored = withReceiptBooks(firstPartyAuthored);
  const initial = { authored, compiled: rentalApplication(authored, []) };
  await withStaffBrowser(
    async (f) => {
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
      } = await planningSession(f);
      const ns = 'northstar.app:';
      const local = 'custom_dispatch_orders';
      const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');
      const before = await active();
      assert.deepEqual(before.flows, []);
      assert.equal(
        before.permissions.some(
          (p: { permissionId: string }) =>
            p.permissionId === stock.issuePermissionId,
        ),
        false,
        'stock issue permission existed before publication',
      );
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Dispatch orders',
        previewHeaderLink: ns + 'entity.party',
        previewHeaderLinkLabel: 'Customer',
        previewLink: ns + 'entity.item',
        previewLinkLabel: 'Product',
        previewLines: 'Entries',
        previewValue: 'Requested',
        previewType: 'exactDecimal',
        previewStock: 'demandAndTakeWithCost',
        previewStockLimit: 'Batch size',
        previewColumn1: 'Discount',
        previewFormat1: 'money',
        previewColumn2: 'Charge',
        previewFormat2: 'money',
        previewInvoice: 'Customer bill',
        previewInvoiceAmount: 'Charge',
        previewInvoicePrefix: 'CB',
      });
      const proposal = await visit(builder, form);
      assert.equal(proposal.status, 200, 'expected a priced issue proposal');
      form.set('previewSave', field(proposal.html, 'previewSave'));
      const changedLimit = async () => {
        const other = new URLSearchParams(form);
        other.set('previewInvoiceAmount', 'Discount');
        assert.equal(
          (await visit(builder, other)).status,
          409,
          'the signed proposal accepted a different invoice amount',
        );
        const changed = new URLSearchParams(form);
        changed.set('previewStockLimit', 'Other limit');
        assert.equal(
          (await visit(builder, changed)).status,
          409,
          'the signed proposal accepted a changed stock limit',
        );
      };
      await changedLimit();
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'expected a saved plan');
      form.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      form.set('previewReview', token);
      await changedLimit();
      const sent = await visit(builder, form);
      assert.equal(sent.status, 200);
      assert.match(sent.html, /Sent for review/u);
      assert.equal(
        (await active()).release,
        before.release,
        'unapproved demand went live',
      );
      const patch = token.split('.')[0]!;
      const decisionTerms = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
FROM platform.release_activation_preparations
WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patch],
      );
      assert.equal(decisionTerms.rowCount, 1);
      const terms = decisionTerms.rows[0].terms;
      const decision = await review.approve(
        terms.preparation,
        actor.principalId,
      );
      assert.notEqual(decision.approver, actor.principalId);
      assert.equal((await review.activate(patch)).status, 'activated');
      const model = await active();
      assert.equal(model.release, terms.candidate);
      assert.notEqual(model.release, before.release);
      assert.deepEqual(
        model.flows.map((flow) => flow.settledStockOperationId),
        [stock.takeOperationId],
        'approved demand missing from the serving release',
      );

      const grant = planGrant(f, model.permissions);
      for (const suffix of [
        'read',
        'create',
        'lines_read',
        'lines_create',
        'action_open',
        'action_close',
      ]) {
        await grant(ns + 'permission.' + local + '_' + suffix);
      }
      await grantStock(grant, stock);
      for (const permission of [
        local + '_customer_bill_generate',
        'custom_customer_bill_read',
        'custom_customer_bill_update',
        'custom_customer_bill_lines_read',
        'custom_customer_bill_action_issue',
      ])
        await grant(ns + 'permission.' + permission);
      // The second proposal can reference only an already published invoice.
      // The same staff member must now have permission to read that type.
      const payments = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Customer receipt',
        previewReceiptTarget: ns + 'entity.custom_customer_bill',
        previewReceiptPrefix: 'RC',
        previewApplication: 'Payment allocation',
        previewType: 'text',
      });
      const preview = await visit(builder, payments);
      assert.equal(preview.status, 200, 'expected a receipt preview');
      payments.set('previewSave', field(preview.html, 'previewSave'));
      const tamper = async () => {
        const changed = new URLSearchParams(payments);
        changed.set('previewApplication', 'Other allocation');
        assert.equal(
          (await visit(builder, changed)).status,
          409,
          'the signed receipt accepted a different allocation',
        );
      };
      await tamper();
      const savedReceipt = await visit(builder, payments);
      assert.equal(
        savedReceipt.status,
        200,
        'expected a saved receipt proposal',
      );
      payments.delete('previewSave');
      const paymentToken = field(savedReceipt.html, 'previewReview');
      payments.set('previewReview', paymentToken);
      await tamper();
      const submitted = await visit(builder, payments);
      assert.equal(submitted.status, 200, 'expected a submitted receipt');
      assert.match(submitted.html, /Sent for review/u);
      assert.equal((await active()).release, model.release);
      const paymentPatch = paymentToken.split('.')[0]!;
      const pendingPayment = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
          FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, paymentPatch],
      );
      assert.equal(pendingPayment.rowCount, 1);
      const paymentTerms = pendingPayment.rows[0].terms;
      assert.notEqual(
        (await review.approve(paymentTerms.preparation, actor.principalId))
          .approver,
        actor.principalId,
      );
      assert.equal((await review.activate(paymentPatch)).status, 'activated');
      const paidModel = await active();
      assert.equal(paidModel.release, paymentTerms.candidate);
      assert.notEqual(paidModel.release, model.release);
      const grantPayment = planGrant(f, paidModel.permissions);
      for (const permission of [
        'custom_customer_receipt_read',
        'custom_customer_receipt_create',
        'custom_customer_receipt_action_issue',
        'custom_payment_allocation_create',
        'custom_payment_allocation_read',
        'custom_payment_allocation_archive',
        'custom_customer_bill_action_void',
        'custom_customer_receipt_action_void',
      ]) {
        await grantPayment(ns + 'permission.' + permission);
      }
      const scope = [tenantId, environmentId, f.company];
      await pool.query(
        "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
        scope,
      );
      await pool.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
        scope,
      );
      for (const [code, role] of [
        ['1050', 'undeposited_funds'],
        ['1100', 'receivable'],
        ['4000', 'revenue'],
      ] as const)
        await pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
          [...scope, code, 'northstar.ledger:role.' + role],
        );
      const books = await enrolBuilderBooks(pool, scope, false);
      const item = await createMaterial(f, handle);
      await books.check('receipt', await staffPricedReceipt(f, handle, item));
      const { create, invoke } = await staffStockCommands(f, handle);
      const customer = await create('party', {
        number: 'C-01',
        name: 'Customer A',
      });
      const check = stockList(f, visit, item);
      const open = async (name: string, batch: string) => {
        const recordId = await create(
          local,
          { name, currency: 'CAD' },
          { location: f.locationId, customer },
        );
        const lineId = await create(
          local + '_lines',
          {
            description: 'Six pieces',
            line_number: '1',
            requested: '6',
            discount: '1.23',
            charge: '33.06',
            batch_size: batch,
          },
          { parent: recordId, product: item },
        );
        await invoke(local + '_action_open', { recordId, expectedRevision: 1 });
        await check(0, 6, 10);
        return { recordId, lineId };
      };
      const complete = await open('Order 1', '8');
      await staffBookedIssue(f, handle, item, complete.recordId, stock, books);
      await check(0, 6, 10);
      await invoke(local + '_action_close', {
        recordId: complete.recordId,
        expectedRevision: 2,
      });
      await check(0, 0, 10);

      // Same product and plan. The second line has its own smaller maximum.
      const split = await open('Order 2', '4');
      const links = model.relations.filter(
        (r) =>
          r.sourceEntity.targetId === stock.slipLineEntityId &&
          r.targetEntity.targetId === ns + 'entity.' + local + '_lines',
      );
      assert.equal(links.length, 1);
      let correctSale: (() => Promise<void>) | undefined;
      await staffBookedIssue(f, handle, item, split.recordId, stock, books, {
        lineId: split.lineId,
        // Billing uses the full line charge while two units are still due.
        afterFirst: async () => {
          const invoice = await staffIssuedInvoice(
            f,
            handle,
            split.recordId,
            customer,
          );
          correctSale = await staffAppliedReceipt(f, handle, invoice, customer);
        },
        sourceLink: links[0]!.relationId,
        check,
      });
      await invoke(local + '_action_close', {
        recordId: split.recordId,
        expectedRevision: 2,
      });
      await check(0, 0, 10);

      assert.ok(correctSale);
      await correctSale();
      await check(0, 0, 10);

      // Identical product, location and requested quantity. Only the source
      // line distinguishes these two limits. Inspect the draft before posting.
      const pair = await create(
        local,
        { name: 'Order 3', currency: 'CAD' },
        { location: f.locationId, customer },
      );
      const prepareLine = (number: string, limit: string) =>
        create(
          local + '_lines',
          {
            description: 'Large batch',
            line_number: number,
            requested: '10000000000.000000002',
            discount: '1.23',
            charge: '33.06',
            batch_size: limit,
          },
          { parent: pair, product: item },
        );
      const firstLine = await prepareLine('1', '1.25');
      const secondLine = await prepareLine('2', '10000000000.000000001');
      await invoke(local + '_action_open', {
        recordId: pair,
        expectedRevision: 1,
      });
      await invoke(stock.takeOperationId.slice((ns + 'operation.').length), {
        recordId: pair,
      });
      const table = physicalNameFor('table', stock.slipLineEntityId);
      const link = physicalNameFor(
        'column',
        links[0]!.relationId + '/target-record-id',
      );
      const amount = physicalNameFor(
        'column',
        stock.slipLineEntityId.replace(':entity.', ':field.') + '_quantity',
      );
      const batches = await pool.query(
        `SELECT ${link} AS source, trim_scale(${amount})::text AS quantity
         FROM north_star_module.${table}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
           AND ${link} IN ($4,$5)
         ORDER BY ${amount}`,
        [...scope, firstLine, secondLine],
      );
      assert.deepEqual(
        batches.rows,
        [
          { source: firstLine, quantity: '1.25' },
          { source: secondLine, quantity: '10000000000.000000001' },
        ],
        'the draft reused a limit from another line of the same product',
      );
    },
    { drafts: true, initial },
  );
});
