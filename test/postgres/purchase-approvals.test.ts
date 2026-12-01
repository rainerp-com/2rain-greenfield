// postgres-suite: postgres-commercial-2
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import test from 'node:test';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredSemanticQueryFromPinnedView,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { SemanticOperationPolicyDeniedError } from '../../packages/runtime/src/semantic-operation-gateway.js';

const ns = 'northstar.app';
const field = (local: string, name: string) => `${ns}:field.${local}_${name}`;
const quantity = (value: unknown) =>
  String(value)
    .replace(/(\.\d*?)0+$/u, '$1')
    .replace(/\.$/u, '');

test(
  'APPROVAL-PO: trusted decisions, exact revision gating, replay, staged amendments and continued receiving',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(
      async (f) => {
        const read = (
          local: string,
          args: Record<string, ImmutableJsonValue> = {},
          actor: 'buyer' | 'manager' = 'buyer',
        ) =>
          f.app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) => {
              const definition = registeredSemanticQueryFromPinnedView(
                view,
                `${ns}:query.${local}`,
              )!;
              return f.app.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: definition.queryId,
                arguments: {
                  includeArchived: false,
                  ...args,
                  ...(definition.legalEntityScope
                    ? {
                        [definition.legalEntityScope.operand.parameterId]:
                          f.scope,
                      }
                    : {}),
                },
              });
            },
          );
        const get = async (local: string, id: string) =>
          (await read(`${local}_get`, { recordId: id })).records[0]!;
        const requests = async () =>
          (await read('purchase_order_approval_list')).records;
        const pending = async () =>
          (await requests()).find(
            (r) =>
              r.values[field('purchase_order_approval', 'state')] ===
              `${ns}:option.purchase_order_approval_state_pending`,
          )!;
        const order = await f.create('purchase_order', {
          supplier_party_id: f.customer,
          order_date: new Date().toISOString(),
          expected_date: null,
          currency: 'CAD',
          notes: null,
        });
        const line = await f.create(
          'purchase_order_line',
          {
            line_number: '1',
            item_id: f.item,
            ordered_quantity: '5',
            unit_price: '12.5',
          },
          { order: order.recordId },
        );
        const operate = async (
          operation: string,
          local: string,
          id: string,
          args: Record<string, ImmutableJsonValue> = {},
          actor: 'buyer' | 'manager' = 'buyer',
          key = randomUUID(),
        ) => {
          const current = await get(local, id);
          return f.invoke(
            operation,
            {
              recordId: id,
              expectedRevision: current.revision,
              ...(Object.keys(args).length ? { arguments: args } : {}),
            },
            key,
            actor,
          );
        };
        const decide = async (
          decision: 'approve' | 'reject',
          reason: string,
          actor: 'buyer' | 'manager' = 'manager',
        ) => {
          const request = await pending();
          return operate(
            `purchase_order_approval_${decision}`,
            'purchase_order_approval',
            request.recordId,
            { reason },
            actor,
          );
        };
        await assert.rejects(
          operate('purchase_order_release', 'purchase_order', order.recordId),
          /current header and line revision/u,
        );
        const submitInput = {
          recordId: order.recordId,
          expectedRevision: order.revision,
        };
        const submitKey = randomUUID();
        const submitted = await f.invoke(
          'purchase_order_submit',
          submitInput,
          submitKey,
        );
        const replay = await f.invoke(
          'purchase_order_submit',
          submitInput,
          submitKey,
        );
        assert.deepEqual(replay.trust, submitted.trust);
        assert.equal((await requests()).length, 1);
        const first = await pending();
        await assert.rejects(
          decide(
            'approve',
            'Buyer must not have the approve permission',
            'buyer',
          ),
          (error: unknown) =>
            error instanceof SemanticOperationPolicyDeniedError,
        );
        assert.equal(
          (await get('purchase_order_approval', first.recordId)).revision,
          1,
        );
        await decide('reject', 'Please correct the quantity');
        const rejected = await get('purchase_order_approval', first.recordId);
        assert.equal(
          rejected.values[field('purchase_order_approval', 'decision_reason')],
          'Please correct the quantity',
        );
        const manager = await f.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) => view.principalId,
        );
        assert.equal(
          rejected.values[field('purchase_order_approval', 'decided_by')],
          manager,
        );
        assert.equal(
          first.values[field('purchase_order_approval', 'requested_by')],
          f.app.runtime.identity.principalId,
        );
        assert.notEqual(manager, f.app.runtime.identity.principalId);
        await operate(
          'purchase_order_submit',
          'purchase_order',
          order.recordId,
        );
        const stale = await pending();
        await f.invoke('purchase_order_line_update', {
          recordId: line.recordId,
          expectedRevision: line.revision,
          patch: { [field('purchase_order_line', 'ordered_quantity')]: '6' },
        });
        await assert.rejects(
          decide('approve', 'Old revision'),
          /purchase order changed/u,
        );
        await decide('reject', 'Superseded by an edit');
        assert.equal(
          (await get('purchase_order_approval', stale.recordId)).values[
            field('purchase_order_approval', 'state')
          ],
          `${ns}:option.purchase_order_approval_state_rejected`,
        );
        await operate(
          'purchase_order_submit',
          'purchase_order',
          order.recordId,
        );
        const approved = await pending();
        await decide('approve', 'Checked supplier and quantity');
        await operate(
          'purchase_order_release',
          'purchase_order',
          order.recordId,
          { supplierReference: 'SUP-7781' },
        );
        const placed = await get('purchase_order', order.recordId);
        assert.equal(
          placed.values[
            `${ns}:derived_state_field.machine.purchase_order_lifecycle`
          ],
          `${ns}:state.purchase_order_released`,
        );
        assert.equal(
          placed.values[field('purchase_order', 'supplier_reference')],
          'SUP-7781',
        );
        assert.equal(
          (await get('purchase_order_approval', approved.recordId)).values[
            field('purchase_order_approval', 'state')
          ],
          `${ns}:option.purchase_order_approval_state_consumed`,
        );

        const receive = async (amount: string) => {
          const receipt = await f.create(
            'goods_receipt',
            {
              state: `${ns}:option.goods_receipt_state_draft`,
              kind: `${ns}:option.goods_receipt_kind_initial`,
              effective_at: new Date().toISOString(),
              location_id: f.location,
              reason_code: 'RECEIVE',
              reason_narrative: 'Receiving while amendment is pending',
            },
            { order: order.recordId },
          );
          await f.create(
            'goods_receipt_line',
            {
              line_number: '1',
              item_id: f.item,
              quantity: amount,
              unit_id: 'EA',
              cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
              unit_cost: null,
              currency: null,
              reversal_of_movement_id: null,
            },
            { receipt: receipt.recordId, order_line: line.recordId },
          );
          const result = await f.invoke('goods_receipt_post', {
            recordId: receipt.recordId,
            expectedRevision: receipt.revision,
          });
          assert.equal(result.outcome, 'succeeded');
        };
        await operate(
          'purchase_order_line_amend',
          'purchase_order_line',
          line.recordId,
          { quantity: '9', reason: 'Review this exact proposal' },
        );
        const tamperedRequest = await pending();
        const proposalId = String(
          tamperedRequest.values[
            field('purchase_order_approval', 'amendment_id')
          ],
        );
        const proposal = await get('purchase_order_amendment', proposalId);
        await f.invoke('purchase_order_amendment_update', {
          recordId: proposalId,
          expectedRevision: proposal.revision,
          patch: { [field('purchase_order_amendment', 'quantity')]: '11' },
        });
        await assert.rejects(
          decide('approve', 'The displayed nine is not the edited eleven'),
          /staged amendment changed/u,
        );
        assert.equal(
          quantity(
            (await get('purchase_order_line', line.recordId)).values[
              field('purchase_order_line', 'ordered_quantity')
            ],
          ),
          '6',
        );
        await decide('reject', 'Request a new proposal');
        await operate(
          'purchase_order_line_amend',
          'purchase_order_line',
          line.recordId,
          { quantity: '8', reason: 'More stock needed' },
        );
        assert.equal(
          quantity(
            (await get('purchase_order_line', line.recordId)).values[
              field('purchase_order_line', 'ordered_quantity')
            ],
          ),
          '6',
        );
        await receive('2');
        await decide('reject', 'Keep the existing order');
        assert.equal(
          quantity(
            (await get('purchase_order_line', line.recordId)).values[
              field('purchase_order_line', 'ordered_quantity')
            ],
          ),
          '6',
        );
        await operate(
          'purchase_order_line_amend',
          'purchase_order_line',
          line.recordId,
          { quantity: '8', reason: 'Demand confirmed' },
        );
        await receive('1');
        await decide('approve', 'Supplier agreed');
        assert.equal(
          quantity(
            (await get('purchase_order_line', line.recordId)).values[
              field('purchase_order_line', 'ordered_quantity')
            ],
          ),
          '8',
        );
        await operate(
          'purchase_order_line_amend',
          'purchase_order_line',
          line.recordId,
          { quantity: '2', reason: 'Below receipts' },
        );
        await assert.rejects(
          decide('approve', 'Cannot discard the three received units'),
          /below received quantity/u,
        );
        assert.equal(
          (await pending()).values[field('purchase_order_approval', 'state')],
          `${ns}:option.purchase_order_approval_state_pending`,
        );
        assert.equal(
          quantity(
            (await get('purchase_order_line', line.recordId)).values[
              field('purchase_order_line', 'ordered_quantity')
            ],
          ),
          '8',
        );
        await decide('reject', 'Receipt floor respected');
        assert.equal(
          (await requests()).filter(
            (r) =>
              r.values[field('purchase_order_approval', 'state')] ===
              `${ns}:option.purchase_order_approval_state_pending`,
          ).length,
          0,
        );
        // A2 is permission-gated, not maker-checker: a Manager may decide their own request.
        const ownOrder = await f.create('purchase_order', {
          supplier_party_id: f.customer,
          order_date: new Date().toISOString(),
          expected_date: null,
          currency: 'CAD',
          notes: null,
        });
        await f.create(
          'purchase_order_line',
          {
            line_number: '1',
            item_id: f.item,
            ordered_quantity: '1',
            unit_price: '12.5',
          },
          { order: ownOrder.recordId },
        );
        await operate(
          'purchase_order_submit',
          'purchase_order',
          ownOrder.recordId,
          {},
          'manager',
        );
        const ownRequest = await pending();
        assert.equal(
          ownRequest.values[field('purchase_order_approval', 'requested_by')],
          manager,
        );
        await decide('approve', 'Manager holds the approve permission');
        assert.equal(
          (await get('purchase_order_approval', ownRequest.recordId)).values[
            field('purchase_order_approval', 'decided_by')
          ],
          manager,
        );
        await operate(
          'purchase_order_release',
          'purchase_order',
          ownOrder.recordId,
          {},
          'manager',
        );
        // A tenant has no approval requirement unless it opts in. Turn it off through its governed setting, not SQL.
        const setting = (await read('purchasing_settings_list', {}, 'manager'))
          .records[0]!;
        await f.invoke(
          'purchasing_settings_update',
          {
            recordId: setting.recordId,
            expectedRevision: setting.revision,
            patch: {
              [field('purchasing_settings', 'require_approval')]: false,
            },
          },
          randomUUID(),
          'manager',
        );
        const unrequired = await f.create('purchase_order', {
          supplier_party_id: f.customer,
          order_date: new Date().toISOString(),
          expected_date: null,
          currency: 'CAD',
          notes: null,
        });
        await operate(
          'purchase_order_release',
          'purchase_order',
          unrequired.recordId,
        );
        assert.equal(
          (await get('purchase_order', unrequired.recordId)).values[
            `${ns}:derived_state_field.machine.purchase_order_lifecycle`
          ],
          `${ns}:state.purchase_order_released`,
        );
        // The declared amendment runs the receiving writer inside the approved
        // update's transaction. The order already has three received units.
        const database = f.pool.options;
        const editing = await openCustomizeService({
          databaseUrl: `postgresql://${database.user}@${database.host}:${database.port}/${database.database}`,
          tenantSlug: 'order-entry',
        });
        const approvalPool = new pg.Pool({
          ...database,
          user: 'north_star_runtime',
        });
        try {
          const draft = await editing.service.draft(
            {
              kind: 'requireApproval',
              entity: ns + ':entity.purchase_order_line',
              changes: true,
              whileIn: ['Released'],
              requesterMayDecide: true,
            },
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await editing.service.approve(draft.patchId);
          await editing.service.activate(draft.patchId);
          const service = new PostgresMoveApprovalService(approvalPool);
          const operationId = ns + ':operation.purchase_order_line_update';
          const orderedField = field('purchase_order_line', 'ordered_quantity');
          const propose = async (value: string) => {
            const current = await get('purchase_order_line', line.recordId);
            return f.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) =>
                service.proposeChange(
                  view,
                  trustedContextForRequestRuntimeView(view),
                  {
                    operationId,
                    input: {
                      recordId: line.recordId,
                      expectedRevision: current.revision,
                      patch: { [orderedField]: value },
                    },
                  },
                ),
            );
          };
          const apply = (
            approvalId: string,
            actor: 'buyer' | 'manager' = 'manager',
          ) =>
            f.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=' + actor } },
              (view) =>
                service.applyChange(
                  view,
                  trustedContextForRequestRuntimeView(view),
                  {
                    approvalId,
                    recordId: order.recordId,
                    operationId,
                    reason: 'Use the reviewed quantity',
                  },
                  (id, input, key) =>
                    f.invoke(
                      id.split(':operation.')[1]!,
                      input as ImmutableJsonValue,
                      key as ReturnType<typeof randomUUID>,
                      actor,
                    ),
                ),
            );
          const below = await propose('2');
          assert.equal((await apply(below, 'buyer')).outcome, 'notDecidable');
          await assert.rejects(
            apply(below),
            { code: 'RECEIPT_QUANTITY_OUT_OF_BOUNDS' },
            'X9 approved a quantity below received goods',
          );
          const stored = async (id: string) =>
            (
              await f.pool.query(
                'SELECT status, decision_reason FROM platform.record_move_approvals WHERE approval_id=$1',
                [id],
              )
            ).rows[0];
          assert.deepEqual(await stored(below), {
            status: 'PENDING',
            decision_reason: null,
          });
          assert.equal(
            quantity(
              (await get('purchase_order_line', line.recordId)).values[
                orderedField
              ],
            ),
            '8',
          );
          await f.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              assert.equal(
                await service.decide(
                  view,
                  trustedContextForRequestRuntimeView(view),
                  {
                    approvalId: below,
                    recordId: order.recordId,
                    operationId,
                    decision: 'DECLINED',
                    reason: 'Three already received',
                  },
                ),
                'decided',
              );
            },
          );
          const valid = await propose('9');
          await receive('1');
          const result = await apply(valid);
          assert.equal(result.outcome, 'decided');
          const receipt = (
            result.result as Awaited<ReturnType<typeof f.invoke>>
          ).trust;
          assert.ok(
            receipt?.changeDocumentId &&
              receipt.domainEventId &&
              receipt.invocationId &&
              receipt.outboxId,
          );
          const replayed = await apply(valid);
          assert.equal(replayed.outcome, 'decided');
          assert.deepEqual(
            (replayed.result as Awaited<ReturnType<typeof f.invoke>>).trust,
            receipt,
          );
          assert.equal(
            quantity(
              (await get('purchase_order_line', line.recordId)).values[
                orderedField
              ],
            ),
            '9',
          );
          assert.deepEqual(await stored(valid), {
            status: 'CONSUMED',
            decision_reason: 'Use the reviewed quantity',
          });
        } finally {
          await approvalPool.end();
          await editing.close();
        }
      },
      'demo',
      0,
      0,
      undefined,
      true,
    );
  },
);
