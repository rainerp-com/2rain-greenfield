// postgres-suite: postgres-203 (estimate 160 s)
/**
 * BILL-TAKEN-1 on PostgreSQL, through the operations a person's pages use: an
 * order for 10 at CAD 5 takes 7, then 3, is billed 35.00 and 15.00 for exactly
 * that, and never twice: not pressed again, not pressed twice at once, not
 * after goods came back and left again, not beside a bill of the whole line.
 * A draft of goods that came back cannot be issued. The design is the staff
 * Builder's own order with an invoice priced per unit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BILL,
  NS,
  ORDER,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = deriveLineStockIds(`${NS}entity.${ORDER}_lines`);
const local = (operationId: string) =>
  operationId.slice(`${NS}operation.`.length);
const role = (name: string) => `northstar.ledger:role.${name}`;

test('BILL-TAKEN-1: an order is billed for what its slips took, once', async (t) => {
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [takenOrderChange()],
    undefined,
    true,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  const compiledApplication = rentalApplication(
    applied.authored as never,
    customPermissionBindings(applied.authored),
  );
  await withEphemeralPostgres(
    'bill-taken',
    async ({ pool, connection }) => {
      const runtime = await createComposedApplicationRuntime({
        compiledApplication,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'bill-taken',
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        const scope = await runtime.entry.run(MANAGER, async (v) => [
          v.tenantId,
          v.environmentId,
          COMPANY,
        ]);
        await pool.query(
          "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
          scope,
        );
        await pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
          scope,
        );
        for (const [code, kind] of [
          ['1100', 'receivable'],
          ['4000', 'revenue'],
        ] as const)
          await pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
            [...scope, code, role(kind)],
          );
        const invoke = async (
          operation: string,
          input: Record<string, ImmutableJsonValue>,
        ) => {
          const r = await world.invoke(operation, input);
          assert.equal(r.outcome, 'succeeded', operation + JSON.stringify(r));
          return r;
        };
        const master = async (
          kind: string,
          values: Record<string, string>,
          relations = true,
        ) => {
          const recordId = randomUUID();
          await invoke(`${kind}_create`, {
            recordId,
            ...(relations && { relations: {} }),
            values: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [
                `${NS}field.${kind}_${k}`,
                v,
              ]),
            ),
          });
          return recordId;
        };
        const location = await master('location', {
          code: 'MAIN',
          name: 'Main',
          type: `${NS}option.warehouse`,
        });
        const customer = await master(
          'party',
          { number: 'C-01', name: 'Account A', contact_summary: 'Terms' },
          false,
        );
        const product = await master('item', {
          sku: 'UNIT-1',
          name: 'Sample',
          base_unit: 'EA',
        });

        const table = (entity: string) =>
          `north_star_module.${physicalNameFor('table', `${NS}entity.${entity}`)}`;
        const col = (field: string) =>
          physicalNameFor('column', `${NS}field.${field}`);
        const link = (relation: string) =>
          physicalNameFor(
            'column',
            `${NS}relation.${relation}/target-record-id`,
          );
        const revision = async (entity: string, id: string) =>
          (
            await pool.query<{ revision: number }>(
              `SELECT revision::int FROM ${table(entity)} WHERE tenant_id=$1 AND record_id=$2`,
              [scope[0], id],
            )
          ).rows[0]!.revision;

        const confirm = async (operationId: string, id: string) => {
          const reviewed = await runtime.entry.run(MANAGER, (view) =>
            runtime.operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              id,
              COMPANY,
            ),
          );
          const result = await runtime.entry.run(MANAGER, (view) =>
            runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: randomUUID(),
              },
              runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        {
          const opening = randomUUID();
          const at = new Date().toISOString();
          await world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: at,
              recorded_at: at,
              reason_code: 'SETUP',
              reason_narrative: 'Opening balance',
              source_id: opening,
              source_type: 'inventoryTransaction',
              state: `${NS}option.inventory_transaction_state_draft`,
              type: `${NS}option.inventory_transaction_type_adjustment`,
            },
            {},
            opening,
          );
          await world.create(
            'inventory_transaction_line',
            {
              item_id: product,
              to_location_id: location,
              line_number: '1',
              quantity: '1000',
              unit_id: 'EA',
            },
            { transaction: opening },
          );
          const post = `${NS}operation.inventory_transaction_post`;
          if (
            await runtime.entry.run(MANAGER, async (view) =>
              requiresIssueReview(view, post),
            )
          )
            await confirm(post, opening);
          else
            await invoke('inventory_transaction_post', {
              recordId: opening,
              expectedRevision: 1,
            });
        }

        const order = async (
          name: string,
          lines: readonly {
            readonly quantity: string;
            readonly price: string;
            readonly total: string;
            readonly perSlip: string;
          }[],
        ) => {
          const { recordId } = await world.create(
            ORDER,
            { name, currency: 'CAD' },
            { customer, location },
          );
          const ids: string[] = [];
          for (const [k, line] of lines.entries())
            ids.push(
              (
                await world.create(
                  `${ORDER}_lines`,
                  {
                    line_number: String(k + 1),
                    description: k ? `Kit ${String(k + 1)}` : 'Seal kit',
                    requested: line.quantity,
                    quote: line.price,
                    charge: line.total,
                    batch_size: line.perSlip,
                  },
                  { parent: recordId, product },
                )
              ).recordId,
            );
          await invoke(`${ORDER}_action_open`, {
            recordId,
            expectedRevision: 1,
          });
          return { id: recordId, lines: ids };
        };
        /** Take what the order's limit lets out, and confirm the slip. */
        const ship = async (recordId: string) => {
          await invoke(local(STOCK.takeOperationId), { recordId });
          const slip = (
            await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${table(STOCK.slipEntityId.split(':entity.')[1]!)}
                WHERE tenant_id=$1 AND ${link(`${STOCK.slipEntityId.split(':entity.')[1]!}_dispatch_orders`)}=$2
                ORDER BY ${col(`${STOCK.slipEntityId.split(':entity.')[1]!}_taken_at`)} DESC LIMIT 1`,
              [scope[0], recordId],
            )
          ).rows[0]!.id;
          await confirm(STOCK.issueOperationId, slip);
          return slip;
        };
        const putBack = async (slip: string) => {
          const made = await invoke(local(STOCK.putBackOperationId), {
            recordId: slip,
          });
          await confirm(STOCK.returnOperationId, made.readBack!.recordId);
        };
        const press = async (recordId: string) =>
          (
            await invoke(`${ORDER}_customer_bill_generate`, {
              recordId,
              expectedRevision: await revision(ORDER, recordId),
            })
          ).capabilityResult as {
            documentId: string | null;
            drafted: number;
            withdrawn: number;
            notes: string[];
          };
        const refusal = async (run: Promise<unknown>) => {
          try {
            await run;
          } catch (error) {
            return (error as Error).message;
          }
          return 'accepted';
        };
        const billLines = async (bill: string) =>
          (
            await pool.query<{
              id: string;
              revision: number;
              item: string;
              amount: string;
            }>(
              `SELECT record_id::text AS id, revision::int, ${col(`${BILL}_lines_item`)} AS item,
                      ${col(`${BILL}_lines_amount`)}::text AS amount
                 FROM ${table(`${BILL}_lines`)}
                WHERE tenant_id=$1 AND ${link(`${BILL}_lines_parent`)}=$2 AND archived_at IS NULL
                ORDER BY 3`,
              [scope[0], bill],
            )
          ).rows;
        const shown = async (bill: string) =>
          (await billLines(bill)).map((l) => [l.item, l.amount]);
        const today = (
          await pool.query<{ day: string }>(
            'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
            [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
          )
        ).rows[0]!.day;
        const issue = async (bill: string, total: string) => {
          await invoke(`${BILL}_update`, {
            recordId: bill,
            expectedRevision: await revision(BILL, bill),
            patch: { [`${NS}field.${BILL}_document_date`]: today },
          });
          const operation = `${BILL}_action_issue`;
          await invoke(operation, {
            recordId: bill,
            expectedRevision: await revision(BILL, bill),
            arguments: {
              total,
              postingDigest: (
                await previewPosting(pool, world, operation, bill)
              ).postingDigest,
              lineSetDigest: openItemLineSetDigest(
                (await billLines(bill)).map((l) => ({
                  recordId: l.id,
                  revision: l.revision,
                })),
              ),
            },
          });
        };
        const revenue = async () =>
          (
            await pool.query<{ net: string }>(
              `SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
                 FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id=$2`,
              [scope[0], role('revenue')],
            )
          ).rows[0]!.net;
        const ten = {
          quantity: '10',
          price: '5',
          total: '50',
          perSlip: '7',
        };

        const first = await order('Order 1', [ten]);
        let firstSlip = '';
        let firstBill = '';
        await t.test('7 of 10 taken is billed 35.00, once', async () => {
          assert.equal(
            await refusal(press(first.id)),
            'Nothing new to bill on Order 1.',
            'an order that took nothing was billed',
          );
          firstSlip = await ship(first.id);
          const drafted = await press(first.id);
          assert.deepEqual(
            [drafted.drafted, drafted.withdrawn, drafted.notes],
            [1, 0, []],
          );
          firstBill = drafted.documentId!;
          assert.deepEqual(
            await shown(firstBill),
            [['7 EA · Order 1/1', '35.00']],
            'the bill is not the quantity taken times the price',
          );
          assert.equal(
            await refusal(press(first.id)),
            'Nothing new to bill on Order 1.',
          );
          await issue(firstBill, '35');
          assert.equal(await revenue(), '3500');
          assert.equal(
            await refusal(press(first.id)),
            'Nothing new to bill on Order 1.',
          );
        });

        await t.test('the other 3 are billed 15.00 on their own', async () => {
          await ship(first.id);
          const { documentId } = await press(first.id);
          assert.notEqual(
            documentId,
            firstBill,
            'the second shipment joined the first bill',
          );
          assert.deepEqual(await shown(documentId!), [
            ['3 EA · Order 1/2', '15.00'],
          ]);
          await issue(documentId!, '15');
          assert.equal(await revenue(), '5000');
        });

        await t.test(
          'goods that came back and left again wait for the first bill to be voided',
          async () => {
            await putBack(firstSlip);
            assert.equal(
              await refusal(press(first.id)),
              'Nothing new to bill on Order 1.',
              'a return alone is not billed',
            );
            await ship(first.id);
            assert.equal(
              await refusal(press(first.id)),
              '7 of Seal kit on CB-000001 came back. Void that bill before billing more of this line.',
            );
            await invoke(`${BILL}_action_void`, {
              recordId: firstBill,
              expectedRevision: await revision(BILL, firstBill),
              arguments: {},
            });
            const { documentId } = await press(first.id);
            assert.deepEqual(await shown(documentId!), [
              ['7 EA · Order 1/3', '35.00'],
            ]);
            await issue(documentId!, '35');
            assert.equal(await revenue(), '5000', 'never 85.00 for 10 at 5');
          },
        );

        await t.test(
          'a draft of goods that came back is not issued; the next press removes it',
          async () => {
            const two = await order('Order 2', [
              { ...ten, perSlip: '4', quantity: '4', total: '20' },
              { quantity: '2', price: '1.5', total: '3', perSlip: '2' },
            ]);
            const slip = await ship(two.id);
            const { documentId, drafted } = await press(two.id);
            assert.equal(drafted, 2);
            await putBack(slip);
            assert.equal(
              await refusal(issue(documentId!, '23')),
              'openItem.supplyOverTaken',
            );
            assert.equal(await revenue(), '5000', 'the books changed');
            const again = await press(two.id);
            assert.deepEqual(
              [again.drafted, again.withdrawn, await shown(documentId!)],
              [0, 2, []],
            );
            assert.match(
              again.notes.join(' '),
              /Seal kit taken on Order 2\/1 came back and was taken off its draft bill\./u,
            );
          },
        );

        await t.test(
          'two presses at once draft one bill line; new slips join the open draft',
          async () => {
            const three = await order('Order 3', [ten]);
            await ship(three.id);
            const pressed = await Promise.allSettled([
              press(three.id),
              press(three.id),
            ]);
            const drafted = pressed.flatMap((p) =>
              p.status === 'fulfilled' ? [p.value] : [],
            );
            assert.equal(drafted.length, 1, 'both presses drafted a bill');
            await ship(three.id);
            const joined = await press(three.id);
            assert.equal(joined.documentId, drafted[0]!.documentId);
            assert.deepEqual(
              await shown(joined.documentId!),
              [
                ['3 EA · Order 3/2', '15.00'],
                ['7 EA · Order 3/1', '35.00'],
              ],
              'the draft is not what both slips took',
            );
          },
        );

        await t.test(
          'a typed total that is not quantity times price is said, and the price is billed',
          async () => {
            const four = await order('Order 4', [
              { quantity: '6', price: '1.23', total: '33.06', perSlip: '2.5' },
            ]);
            await ship(four.id);
            const { documentId, notes } = await press(four.id);
            // 2.5 at 1.23 is 3.075: half to even, 3.08.
            assert.deepEqual(
              await shown(documentId!),
              [['2.5 EA · Order 4/1', '3.08']],
              'the price per unit was not billed',
            );
            assert.deepEqual(notes, [
              'Seal kit on Order 4: 6 at 1.23 is 7.38, not the 33.06 typed on the line; the price was billed.',
            ]);
          },
        );

        await t.test(
          'a line an earlier design billed whole is never billed again by slip',
          async () => {
            const five = await order('Order 5', [ten]);
            // The row "Bill lines" wrote before this order had the new
            // button: whole line, no quantity (0159).
            await pool.query(
              `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,
                 line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id,consume_once,issued_at)
               SELECT tenant_id,environment_id,legal_entity_id,item_id,gen_random_uuid(),1,counterparty_id,currency,supplier,
                 'earlier',$2::jsonb,invocation_id,true,now()
                 FROM platform.open_item_supplied_lines WHERE item_id=$1 LIMIT 1`,
              [
                firstBill,
                JSON.stringify([
                  {
                    entityId: `${NS}entity.${ORDER}_lines`,
                    recordId: five.lines[0],
                    revision: 1,
                  },
                ]),
              ],
            );
            await ship(five.id);
            assert.equal(
              await refusal(press(five.id)),
              'Seal kit on Order 5 is already billed in full on CB-000001.',
              'the earlier bill was not named',
            );
          },
        );

        await t.test(
          'without the right to read slips the press refuses, slips or none',
          async () => {
            const read = `${STOCK.slipEntityId.replace(':entity.', ':permission.')}_read`;
            const allow = (on: boolean) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`,
                [scope[0], read, on],
              );
            const none = await order('Order 6', [ten]);
            const some = await order('Order 7', [ten]);
            await ship(some.id);
            await allow(false);
            try {
              for (const id of [none.id, some.id])
                assert.equal(
                  await refusal(press(id)),
                  'Billing what was taken needs permission to read its stock slips. Ask whoever manages roles.',
                  'a person without the slip right was answered',
                );
            } finally {
              await allow(true);
            }
            assert.equal((await press(some.id)).drafted, 1);
          },
        );
        const size = await pool.query<{ mb: string }>(
          'SELECT round((pg_database_size(current_database())+(SELECT sum(size) FROM pg_ls_waldir()))/1048576.0)::text AS mb',
        );
        t.diagnostic(`database and log: ${size.rows[0]!.mb} MB`);
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
