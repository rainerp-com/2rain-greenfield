// postgres-suite: postgres-229 (estimate 160 s)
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
import { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import { submitCompositionAction } from '../../apps/web/src/surface-composition.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ASSISTED,
  BILL,
  EARLIER,
  LISTED,
  NS,
  ORDER,
  recorded,
  takenOrderChange,
  withOtherRoutes,
} from '../helpers/taken-billing-fixture.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = deriveLineStockIds(`${NS}entity.${ORDER}_lines`);
const local = (operationId: string) =>
  operationId.slice(`${NS}operation.`.length);
const role = (name: string) => `northstar.ledger:role.${name}`;

test('BILL-TAKEN-1: an order is billed for what its slips took, once', async (t) => {
  // The owner lets a bill name its order, by hand and optional; other order
  // types got the same button in the other ways there are.
  const { patches } = recorded([takenOrderChange()], {
    kind: 'addLink',
    entity: `${NS}entity.${BILL}`,
    target: `${NS}entity.${ORDER}`,
    label: 'Order',
  });
  const authored = withOtherRoutes(patches).authored as Record<string, unknown>;
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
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
      // The page reads what bills claim as the application's own login.
      const reader = new Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 1,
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
        const work = await master('item', {
          sku: 'WORK-1',
          name: 'Service',
          base_unit: 'EA',
          inventory_policy: `${NS}option.item_inventory_policy_non_stocked`,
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
            /** Left out where the line works it out. */
            readonly total?: string;
            readonly percent?: string;
            readonly agreed?: string;
            readonly perSlip: string;
            readonly item?: string;
            readonly name?: string;
          }[],
          buyer = customer,
          kind = ORDER,
          currency = 'CAD',
        ) => {
          const { recordId } = await world.create(
            kind,
            { name, currency },
            { customer: buyer, location },
          );
          const ids: string[] = [];
          for (const [k, line] of lines.entries())
            ids.push(
              (
                await world.create(
                  `${kind}_lines`,
                  {
                    line_number: String(k + 1),
                    description:
                      line.name ?? (k ? `Kit ${String(k + 1)}` : 'Seal kit'),
                    requested: line.quantity,
                    quote: line.price,
                    ...(line.total !== undefined && { charge: line.total }),
                    ...(line.percent !== undefined && {
                      percent_off: line.percent,
                    }),
                    ...(line.agreed !== undefined && {
                      agreed_total: line.agreed,
                    }),
                    batch_size: line.perSlip,
                  },
                  { parent: recordId, product: line.item ?? product },
                )
              ).recordId,
            );
          await invoke(`${kind}_action_open`, {
            recordId,
            expectedRevision: 1,
          });
          return { id: recordId, lines: ids };
        };
        /** Take what the order's limit lets out, and confirm the slip. */
        const ship = async (recordId: string, kind = ORDER) => {
          const stock = deriveLineStockIds(`${NS}entity.${kind}_lines`);
          const slips = stock.slipEntityId.split(':entity.')[1]!;
          await invoke(local(stock.takeOperationId), { recordId });
          const slip = (
            await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${table(slips)}
                WHERE tenant_id=$1 AND ${link(`${slips}_${kind.replace('custom_', '')}`)}=$2
                ORDER BY ${col(`${slips}_taken_at`)} DESC LIMIT 1`,
              [scope[0], recordId],
            )
          ).rows[0]!.id;
          await confirm(stock.issueOperationId, slip);
          return slip;
        };
        const putBack = async (slip: string) => {
          const made = await invoke(local(STOCK.putBackOperationId), {
            recordId: slip,
          });
          await confirm(STOCK.returnOperationId, made.readBack!.recordId);
        };
        const press = async (recordId: string, kind = ORDER) =>
          (
            await invoke(`${kind}_customer_bill_generate`, {
              recordId,
              expectedRevision: await revision(kind, recordId),
            })
          ).capabilityResult as {
            documentId: string | null;
            drafted: number;
            withdrawn: number;
            notes: string[];
          };
        const positions = lineStockPositionRead(runtime.queryGateway, reader);
        /** The record page's own button: what is read before and after it. */
        const pressPage = async (recordId: string, kind = ORDER) => {
          const billing = `${NS}operation.${kind}_customer_bill_generate`;
          let token = '';
          const post = (submission: Record<string, string>) =>
            runtime.entry.run(MANAGER, async (view) => {
              const surface = readCompiledSurfaceManifest(view).surfaces.find(
                (s) =>
                  s.surfaceRole === 'record' &&
                  s.composition?.actions.some((a) =>
                    a.steps.some((x) => x.operation.targetId === billing),
                  ),
              )!;
              const action = surface.composition!.actions.find((a) =>
                a.steps.some((x) => x.operation.targetId === billing),
              )!;
              const { html } = await submitCompositionAction(
                view,
                surface,
                `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${recordId}&${encodeURIComponent(`${NS}parameter.${kind}_get_legal_entity_scope`)}=${COMPANY}`,
                {
                  compositionAction: action.actionId,
                  ...(token && { taskToken: token }),
                  ...submission,
                },
                {
                  queryGateway: runtime.queryGateway,
                  operationGateway: runtime.operationGateway,
                  operationMediation: runtime.operationMediation,
                  lineStockPosition: positions,
                },
                (html, _data, statusCode) => ({ html, statusCode }),
              );
              token =
                /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
              return html;
            });
          await post({});
          const review = await post({ taskStage: 'prepare' });
          const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
            review,
          )?.[1];
          assert.ok(preparedId, review.slice(-1500));
          return {
            review,
            result: () => post({ taskStage: 'confirm', preparedId }),
          };
        };
        /** What the record page says under its table of owed stock. */
        const pageNotes = async (recordId: string, kind = ORDER) => {
          const [table] = await runtime.entry.run(MANAGER, (view) =>
            positions(view, COMPANY, {
              entityId: `${NS}entity.${kind}`,
              recordId,
            }),
          );
          return linePositionWords(table!)?.notes ?? [];
        };
        // The Builder's order closes its lines once it is Open; an owner's own
        // lifecycle may not. The stored edit is made here directly.
        const editLine = (lineId: string, patch: Record<string, string>) =>
          pool.query(
            `UPDATE ${table(`${ORDER}_lines`)} SET revision=revision+1, ${Object.keys(
              patch,
            )
              .map((k, n) => `${col(`${ORDER}_lines_${k}`)}=$${String(n + 3)}`)
              .join(', ')} WHERE tenant_id=$1 AND record_id=$2`,
            [scope[0], lineId, ...Object.values(patch)],
          );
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
            const standing =
              'Seal kit on Order 1: 7 EA taken on Order 1/1 is billed on CB-000001, but 7 of it came back. Void CB-000001 to correct it.';
            for (const time of ['first', 'second'])
              assert.equal(
                await refusal(press(first.id)),
                `${standing} Nothing new to bill on Order 1.`,
                `the ${time} press does not name the bill of returned goods`,
              );
            assert.deepEqual(
              await pageNotes(first.id),
              [
                'Line 1 · Sample: 10 EA billed by button, but only 3 EA still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one must be voided.',
              ],
              'the page hides that returned goods are still billed',
            );
            await ship(first.id);
            assert.equal(
              await refusal(press(first.id)),
              `${standing} 7 of Seal kit on CB-000001 came back. Void that bill before billing more of this line.`,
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
              "Seal kit on Order 4: 6 at 1.23 is 7.38, not the line's Charge of 33.06; the price per unit is what is billed.",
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
          'a typed total that differs is read before Confirm and after it',
          async () => {
            const eight = await order('Order 8', [{ ...ten, total: '45' }]);
            await ship(eight.id);
            const { review, result } = await pressPage(eight.id);
            assert.match(
              review,
              /data-task-cautions>.*Line 1 · Sample: 10 at 5 is 50\.00, not the line&#39;s Charge of 45\.00; the price per unit is what is billed\..*value="confirm"/su,
              'both amounts were not said before Confirm',
            );
            const done = await result();
            assert.match(done, /: done, with notes</u);
            assert.match(
              done,
              /Seal kit on Order 8: 10 at 5 is 50\.00, not the line&#39;s Charge of 45\.00/u,
              'both amounts were not said after the press',
            );
          },
        );

        await t.test(
          'a part taken is billed at the price of that part, never the whole line',
          async () => {
            const parts = await order('Order 15', [{ ...ten, perSlip: '4' }]);
            await ship(parts.id);
            const { documentId } = await press(parts.id);
            assert.deepEqual(
              await shown(documentId!),
              [['4 EA · Order 15/1', '20.00']],
              '4 of 10 at 5.00 is not billed 20.00',
            );
            await issue(documentId!, '20');
            await editLine(parts.lines[0]!, { batch_size: '6' });
            await ship(parts.id);
            const rest = await press(parts.id);
            assert.deepEqual(
              await shown(rest.documentId!),
              [['6 EA · Order 15/2', '30.00']],
              'the other 6 are not billed 30.00',
            );
          },
        );

        await t.test(
          'a line that never takes stock is named on every press',
          async () => {
            const nine = await order('Order 9', [
              ten,
              {
                quantity: '1',
                price: '120',
                total: '120',
                perSlip: '1',
                item: work,
                name: 'Installation',
              },
            ]);
            const said =
              'Installation on Order 9, 120.00, does not come from stock and is not billed by this button.';
            await ship(nine.id);
            const { review, result } = await pressPage(nine.id);
            assert.match(
              review,
              /Line 2 · Service, 120\.00, does not come from stock/u,
              'the line was not named before Confirm',
            );
            assert.ok(
              (await result()).includes(said),
              'the first press left out the line in silence',
            );
            assert.equal(
              await refusal(press(nine.id)),
              `${said} Nothing new to bill on Order 9.`,
              'a later press left out the line in silence',
            );
          },
        );

        await t.test(
          'after an edited line the words say what is billed and what is still to bill',
          async () => {
            const ten2 = await order('Order 10', [ten]);
            await ship(ten2.id);
            const { documentId } = await press(ten2.id);
            await issue(documentId!, '35');
            await editLine(ten2.lines[0]!, { requested: '12', charge: '60' });
            const text = await refusal(press(ten2.id));
            assert.match(
              text,
              /^Seal kit on Order 10 changed after it was billed\. 35\.00 stays billed on CB-\d+; 5 EA of 12 EA is still to bill, at 5 each, once it is taken\. Nothing new to bill on Order 10\.$/u,
              'the words after an edit are not what is billed and still to bill',
            );
            await ship(ten2.id);
            const more = await press(ten2.id);
            assert.deepEqual(await shown(more.documentId!), [
              ['5 EA · Order 10/2', '25.00'],
            ]);
            const rest =
              /^Seal kit on Order 10 changed after it was billed\. 35\.00 stays billed on CB-\d+; 25\.00 is on the draft customer bill of CAD 25\.00 \(it has no number yet\); nothing more of it is to bill\.$/u;
            assert.equal(more.notes.length, 1, more.notes.join(' | '));
            assert.match(
              more.notes[0]!,
              rest,
              'the draft of this press is not counted',
            );
            // A person who presses again must not type those 5 by hand.
            for (const time of ['third', 'fourth']) {
              const again = await refusal(press(ten2.id));
              assert.match(
                again.replace(' Nothing new to bill on Order 10.', ''),
                rest,
                `the ${time} press says goods on a draft are still to bill`,
              );
            }
            await issue(more.documentId!, '25');
            assert.match(
              await refusal(press(ten2.id)),
              /60\.00 stays billed on CB-\d+ and CB-\d+; nothing more of it is to bill\./u,
            );
          },
        );

        await t.test(
          'a refused press counts the lines that wait on their draft',
          async () => {
            const sold = await order('Order 17', [{ ...ten, perSlip: '4' }]);
            await ship(sold.id);
            const four = (await press(sold.id)).documentId!;
            assert.deepEqual(
              await shown(four),
              [['4 EA · Order 17/1', '20.00']],
              'the bill is not the quantity taken times the price',
            );
            await issue(four, '20');
            await ship(sold.id);
            await press(sold.id);
            await editLine(sold.lines[0]!, { requested: '14', quote: '-1' });
            const text = await refusal(press(sold.id));
            assert.match(text, /stays on its open invoice as it was/u);
            assert.match(
              text,
              /20\.00 stays billed on CB-\d+; 20\.00 is on the draft customer bill of CAD 20\.00 \(it has no number yet\); 6 EA of 14 EA is still to bill/u,
              'a line that waits on its draft is said to be still to bill',
            );
          },
        );

        // Bill lines on an invoice, the assistant, and a stored button that
        // names no line total: 10 at 5.00 where 45.00 was agreed.
        for (const [kind, route, line] of [
          [LISTED, 'added to an existing order type', { total: '45' }],
          [ASSISTED, 'drafted by the assistant', { percent: '10' }],
          [EARLIER, 'published without a line total', { total: '45' }],
        ] as const)
          await t.test(
            `a discount is said before and after a press of a button ${route}`,
            async () => {
              const agreed = await order(
                `Agreed ${kind}`,
                [{ quantity: '10', price: '5', perSlip: '7', ...line }],
                customer,
                kind,
              );
              await ship(agreed.id, kind);
              const both =
                '10 at 5 is 50.00, not the line&#39;s Charge of 45.00; the price per unit is what is billed.';
              const { review, result } = await pressPage(agreed.id, kind);
              const before = review.slice(0, review.indexOf('value="confirm"'));
              assert.ok(
                before.includes(both),
                'both amounts were not said before Confirm',
              );
              const done = await result();
              assert.ok(
                done.includes(both),
                'both amounts were not said after the press',
              );
              assert.match(done, /: done, with notes</u);
              const unnamed =
                '“Bill taken” was set up without a line total to compare with. It bills the quantity taken times Quote; Agreed total and Charge on the same line are not billed. Check each line before you issue.';
              const page = await pageNotes(agreed.id, kind);
              assert.deepEqual(
                [before, done].map((html) => html.includes(unnamed)),
                kind === EARLIER ? [true, true] : [false, false],
                'a button without a line total does not say so',
              );
              assert.equal(page.includes(unnamed), kind === EARLIER);
              await ship(agreed.id, kind);
              const rest = await press(agreed.id, kind);
              assert.ok(
                rest.notes.some((n) => n.includes('Charge of 45.00')),
                'the second part was billed in silence',
              );
              assert.deepEqual(
                await shown(rest.documentId!),
                [
                  [`3 EA · Agreed ${kind}/2`, '15.00'],
                  [`7 EA · Agreed ${kind}/1`, '35.00'],
                ],
                'the bill is not the quantity taken times the price',
              );
            },
          );

        await t.test(
          'a total that is always in one currency is compared in it, and said not to be in another',
          async () => {
            for (const [currency, said] of [
              [
                'CAD',
                "10 at 5 is 50.00, not the line's Agreed total of 45.00; the price per unit is what is billed.",
              ],
              [
                'USD',
                "the line's Agreed total of 45.00 is in CAD and this record is in USD, so it was not compared; the price per unit is what is billed.",
              ],
            ] as const) {
              const name = `Fixed ${currency}`;
              const agreed = await order(
                name,
                [
                  {
                    quantity: '10',
                    price: '5',
                    total: '50',
                    perSlip: '10',
                    agreed: '45',
                  },
                ],
                customer,
                EARLIER,
                currency,
              );
              await ship(agreed.id, EARLIER);
              const { review, result } = await pressPage(agreed.id, EARLIER);
              const shownText = said.replace(/'/gu, '&#39;');
              assert.ok(
                review
                  .slice(0, review.indexOf('value="confirm"'))
                  .includes(`Line 1 · Sample: ${shownText}`),
                `the ${currency} order's agreed total was not told before Confirm`,
              );
              assert.ok(
                (await result()).includes(`Seal kit on ${name}: ${shownText}`),
                `the ${currency} order's agreed total was not told by the press`,
              );
            }
          },
        );

        await t.test(
          'a refused line keeps its draft and its claim; corrected, it is billed once',
          async () => {
            const two = await order('Order 11', [
              { quantity: '2', price: '1.5', total: '3', perSlip: '2' },
              { quantity: '4', price: '5', total: '20', perSlip: '4' },
            ]);
            await ship(two.id);
            const { documentId } = await press(two.id);
            const before = await shown(documentId!);
            await editLine(two.lines[0]!, { quote: '-1', charge: '-2' });
            await editLine(two.lines[1]!, { quote: '6', charge: '24' });
            const text = await refusal(press(two.id));
            assert.match(text, /has a negative amount/u);
            assert.match(text, /2 lines of Order 11 stay on their open/u);
            assert.deepEqual(
              await shown(documentId!),
              before,
              'a refused press took a line off its draft',
            );
            await editLine(two.lines[0]!, { quote: '1.5', charge: '3' });
            const again = await press(two.id);
            assert.deepEqual([again.drafted, again.withdrawn], [2, 2]);
            assert.deepEqual(await shown(again.documentId!), [
              ['2 EA · Order 11/1', '3.00'],
              ['4 EA · Order 11/1', '24.00'],
            ]);
          },
        );

        await t.test(
          'a draft of a changed slip line is drafted again, as issue would refuse it',
          async () => {
            const twelve = await order('Order 12', [ten]);
            const slip = await ship(twelve.id);
            await press(twelve.id);
            const line = `${STOCK.slipEntityId.split(':entity.')[1]!}_lines`;
            await pool.query(
              `UPDATE ${table(line)} SET revision=revision+1 WHERE tenant_id=$1 AND ${link(`${line}_parent`)}=$2`,
              [scope[0], slip],
            );
            const again = await press(twelve.id).catch((error: Error) => ({
              drafted: error.message,
              withdrawn: 0,
            }));
            assert.deepEqual(
              [again.drafted, again.withdrawn],
              [1, 1],
              'only the first source of the draft line was compared',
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
        await t.test(
          'a person who may not read bills is not told a bill number',
          async () => {
            const sold = await order('Order 13', [ten]);
            const slip = await ship(sold.id);
            const { documentId } = await press(sold.id);
            await issue(documentId!, '35');
            await putBack(slip);
            const allow = (on: boolean) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`,
                [scope[0], `${NS}permission.${BILL}_read`, on],
              );
            await allow(false);
            try {
              assert.equal(
                await refusal(press(sold.id)),
                'Goods billed from this record came back, and their bill still charges for them. Ask someone who may read the lines of this record. Nothing new to bill on Order 13.',
                'a bill was named to a person who may not read bills',
              );
            } finally {
              await allow(true);
            }
            assert.match(await refusal(press(sold.id)), /Void CB-\d+/u);
          },
        );
        await t.test(
          'what was taken is told only to a person who may read slip lines',
          async () => {
            const mixed = await order('Order 14', [
              {
                quantity: '1',
                price: '120',
                total: '120',
                perSlip: '1',
                item: work,
                name: 'Installation',
              },
            ]);
            const read = `${STOCK.slipEntityId.replace(':entity.', ':permission.')}_lines_read`;
            const allow = async (on: boolean) =>
              assert.ok(
                (
                  await pool.query(
                    `UPDATE platform.current_policy_permission_grants
                        SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                      WHERE tenant_id=$1 AND permission_id=$2`,
                    [scope[0], read, on],
                  )
                ).rowCount,
              );
            await allow(false);
            try {
              assert.equal(
                await refusal(press(mixed.id)),
                'A line of this record does not come from stock and is not billed by this button. Ask someone who may read the lines of this record. Nothing new to bill on Order 14.',
                'a quantity was told to a person who may not read slip lines',
              );
            } finally {
              await allow(true);
            }
          },
        );
        await t.test(
          'a bill typed by hand is named before Confirm and by the press',
          async () => {
            const buyer = await master(
              'party',
              { number: 'C-02', name: 'Account B', contact_summary: 'Terms' },
              false,
            );
            const sold = await order('Order 16', [ten], buyer);
            await ship(sold.id);
            const typedBill = async (amount: string, named?: string) => {
              const { recordId } = await world.create(
                BILL,
                { currency: 'CAD' },
                { customer: buyer, ...(named && { order: named }) },
              );
              await world.create(
                `${BILL}_lines`,
                { line_number: '1', item: 'Seal kits', amount },
                { parent: recordId },
              );
              return recordId;
            };
            const issued = await typedBill('35', sold.id);
            await issue(issued, '35');
            const number = (
              await pool.query<{ number: string }>(
                `SELECT ${col(`${BILL}_number`)} AS number FROM ${table(BILL)} WHERE tenant_id=$1 AND record_id=$2`,
                [scope[0], issued],
              )
            ).rows[0]!.number;
            await typedBill('12.5');
            // It names another order: not about this one.
            await typedBill('99', first.id);
            const said = (record: string) => [
              `Check ${number} (35.00 typed by hand) for ${record} before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.`,
              'Check a draft bill (12.50 typed by hand) of the same customer before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.',
            ];
            const { review } = await pressPage(sold.id);
            assert.ok(
              !review.includes('99.00'),
              'a bill of another order was named',
            );
            for (const sentence of said('this record'))
              assert.ok(
                review.includes(sentence),
                'the typed bills were not named before Confirm',
              );
            // The amounts add up bill lines: another right than the bill's.
            const allow = (on: boolean) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`,
                [scope[0], `${NS}permission.${BILL}_lines_read`, on],
              );
            assert.ok((await allow(false)).rowCount);
            try {
              const hidden = await pressPage(sold.id);
              const pressed = await press(sold.id);
              for (const [where, text] of [
                ['before Confirm', hidden.review],
                ['by the press', pressed.notes.join(' ')],
              ] as const) {
                assert.ok(
                  !text.includes('35.00 typed') && !text.includes('12.50'),
                  `an amount of bill lines was told ${where}`,
                );
                assert.ok(
                  text.includes(`Check ${number} (lines typed by hand) for `),
                  `the typed bill was not named ${where}`,
                );
              }
              assert.deepEqual(
                await shown(pressed.documentId!),
                [['7 EA · Order 16/1', '35.00']],
                'the bill is not the quantity taken times the price',
              );
              await issue(pressed.documentId!, '35');
            } finally {
              await allow(true);
            }
            await ship(sold.id);
            const done = await (await pressPage(sold.id)).result();
            for (const sentence of said('Order 16'))
              assert.ok(
                done.includes(sentence),
                'the typed bills were not named by the press',
              );
            assert.ok(
              !done.includes('99.00'),
              'the press named a bill of another order',
            );
            // Nothing left to bill: nothing to warn about.
            assert.equal(
              await refusal(press(sold.id)),
              'Nothing new to bill on Order 16.',
            );
          },
        );
        const size = await pool.query<{ mb: string }>(
          'SELECT round((pg_database_size(current_database())+(SELECT sum(size) FROM pg_ls_waldir()))/1048576.0)::text AS mb',
        );
        t.diagnostic(`database and log: ${size.rows[0]!.mb} MB`);
      } finally {
        await reader.end();
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
