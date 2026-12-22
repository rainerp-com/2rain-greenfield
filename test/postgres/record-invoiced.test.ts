// postgres-suite: postgres-203 (estimate 90 s)
/**
 * REPAIR-EDGES-1: what was invoiced from a record stands beside its costs,
 * and the invoice links back to the record. The record type, its invoice and
 * its cost link are the signed-in Builder's own "New record with lines"
 * draft; the pages are the served ones.
 *
 * - A draft is not counted as invoiced; an issued invoice is; a voided one
 *   is not.
 * - An invoice that also holds lines of something else counts only the lines
 *   linked to this record, and one voided after the link was read is left
 *   out by its own state (both read with the link answered by the test).
 * - A person who may not read the invoice, or its lines, is told the amount
 *   is not shown: no number and no 0.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { recordInvoicedRead } from '../../packages/postgres-provider/src/record-invoiced-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const JOB = 'custom_jobs';
const BILL = 'custom_customer_bill';

function application() {
  const design = preparePatchForRecording(
    CustomizationPatchSchema.parse(
      draftLinkedDocument(
        firstPartyAuthored,
        NS + 'entity.location',
        'Jobs',
        'exactDecimal',
        {
          linesLabel: 'Work lines',
          valueLabel: 'Quantity',
          columns: [{ label: 'Charge', format: 'money' }],
          headerReference: { label: 'Customer', target: NS + 'entity.party' },
          reference: { label: 'Product', target: NS + 'entity.item' },
          stock: 'demandAndTakeWithCost',
          recordCost: true,
          invoice: {
            label: 'Customer bill',
            amountLabel: 'Charge',
            prefix: 'CB',
          },
        },
      ),
    ),
  );
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [design],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return rentalApplication(
    applied.authored,
    customPermissionBindings(applied.authored),
  );
}

test(
  'REPAIR-EDGES-1: a record shows what was invoiced from it and the invoice links back',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'record-invoiced',
      async ({ connection, pool }) => {
        const app = await startComposedApplication({
          compiledApplication: application(),
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'record-invoiced',
          port: 0,
        });
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const invoke = async (local: string, input: ImmutableJsonValue) => {
            const result = await world.invoke(local, input);
            assert.equal(
              result.outcome,
              'succeeded',
              local + JSON.stringify(result),
            );
            return result;
          };
          const scope = await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve([view.tenantId, view.environmentId, COMPANY]),
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, role] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, 'northstar.ledger:role.' + role],
            );

          const location = randomUUID();
          await invoke('location_create', {
            recordId: location,
            relations: {},
            values: {
              [NS + 'field.location_code']: 'MAIN',
              [NS + 'field.location_name']: 'Main',
              [NS + 'field.location_type']: NS + 'option.warehouse',
            },
          });
          const customer = randomUUID();
          await invoke('party_create', {
            recordId: customer,
            values: {
              [NS + 'field.party_number']: 'C-77',
              [NS + 'field.party_name']: 'Account A',
              [NS + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const product = randomUUID();
          await invoke('item_create', {
            recordId: product,
            relations: {},
            values: {
              [NS + 'field.item_sku']: 'UNIT-77',
              [NS + 'field.item_name']: 'Sample',
              [NS + 'field.item_base_unit']: 'EA',
            },
          });
          const job = async (name: string, charges: readonly string[]) => {
            const { recordId } = await world.create(
              JOB,
              { name, currency: 'CAD' },
              { customer, location },
            );
            for (const [at, charge] of charges.entries())
              await world.create(
                JOB + '_lines',
                {
                  line_number: String(at + 1),
                  description: `Work ${String(at + 1)}`,
                  quantity: '1',
                  charge,
                },
                { parent: recordId, product },
              );
            await invoke(JOB + '_action_open', {
              recordId,
              expectedRevision: 1,
            });
            return recordId;
          };
          const bill = async (recordId: string) =>
            (
              (
                await invoke(JOB + '_customer_bill_generate', {
                  recordId,
                  expectedRevision: 2,
                })
              ).capabilityResult as { documentId: string }
            ).documentId;
          const page = async (local: string, recordId: string) => {
            const response = await fetch(
              `${app.baseUrl}/?surface=${NS}surface.${local}_detail&record=${recordId}&${NS}parameter.${local}_get_legal_entity_scope=${COMPANY}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            const html = await response.text();
            assert.equal(response.status, 200, html);
            return html;
          };
          /** The margin panel's part about invoices, as words. */
          const invoiced = async (recordId: string) => {
            const html = await page(JOB, recordId);
            const part =
              /<div data-record-invoiced="[a-z]+">([\s\S]*?)<\/div>/u.exec(
                html,
              );
            assert.ok(part, 'the margin panel says nothing about invoices');
            return part[1]!
              .replace(/<[^>]+>/gu, ' ')
              .replace(/\s+/gu, ' ')
              .trim();
          };
          const issue = async (invoice: string, total: string) => {
            const { rows } = await pool.query<{ day: string }>(
              'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
              [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
            );
            const { revision } = await world.read(BILL, invoice);
            const dated = await invoke(BILL + '_update', {
              recordId: invoice,
              expectedRevision: revision,
              patch: { [`${NS}field.${BILL}_document_date`]: rows[0]!.day },
            });
            const lines = await world.list(`${NS}query.${BILL}_lines_list`, {
              parentScope: {
                recordId: invoice,
                relationId: `${NS}relation.${BILL}_lines_parent`,
              },
            });
            const operation = BILL + '_action_issue';
            const { postingDigest } = await previewPosting(
              pool,
              world,
              operation,
              invoice,
            );
            await invoke(operation, {
              recordId: invoice,
              expectedRevision: dated.readBack!.revision,
              arguments: {
                total,
                postingDigest,
                lineSetDigest: openItemLineSetDigest(
                  lines.map(({ recordId, revision }) => ({
                    recordId,
                    revision,
                  })),
                ),
              },
            });
          };
          /** Runs with one permission taken from every role, then restored. */
          const without = async (
            permission: string,
            run: () => Promise<void>,
          ) => {
            const id = `${NS}permission.${permission}`;
            const taken = await pool.query<{ role_id: string }>(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text',
              [scope[0], scope[1], id],
            );
            assert.ok(taken.rowCount, 'nobody held ' + id);
            try {
              await run();
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
                [scope[0], scope[1], id, taken.rows.map((r) => r.role_id)],
              );
            }
          };

          const first = await job('Job 1', ['45', '120']);
          const second = await job('Job 2', ['10']);
          assert.equal(
            await invoiced(first),
            'Nothing is invoiced from this record.',
          );

          const invoice = await bill(first);
          const other = await bill(second);
          t.diagnostic(invoice === other ? 'one invoice' : 'two invoices');
          const draft = await invoiced(first);
          t.diagnostic(draft);
          assert.match(
            draft,
            /CAD 0\.00 165\.00 0\.00 .*Draft customer bill · CAD 165\.00 · not issued yet/u,
            'a draft is not shown as a draft of its own lines',
          );

          await issue(invoice, invoice === other ? '175' : '165');
          const sent = await invoiced(first);
          t.diagnostic(sent);
          assert.match(
            sent,
            /Invoiced from this record Currency Invoiced In draft Cost CAD 165\.00 0\.00 0\.00 .*These invoices are not in the margin\. .*CB-000001 · CAD 165\.00$/u,
            'the issued invoice is not shown beside the cost',
          );
          const linked = await page(BILL, invoice);
          assert.match(
            linked,
            new RegExp(
              `data-raised-from><h2>Raised from</h2><ul><li>[^<]*: <a href="[^"]*record=${first}[^"]*">Job 1</a>`,
              'u',
            ),
            'the invoice does not link back to its record',
          );

          // The same read with the stored link answered here: one of the two
          // lines, as when the other came from somewhere else.
          const billLines = await world.list(`${NS}query.${BILL}_lines_list`, {
            parentScope: {
              recordId: invoice,
              relationId: `${NS}relation.${BILL}_lines_parent`,
            },
          });
          const linkedTo = (lineIds: readonly string[]) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                recordInvoicedRead(app.runtime.queryGateway, {
                  linesOf: () =>
                    Promise.resolve(
                      lineIds.map((lineId) => ({ lineId, itemId: invoice })),
                    ),
                  sourcesOf: () => Promise.resolve([]),
                })(view, COMPANY, {
                  entityId: `${NS}entity.${JOB}`,
                  recordId: first,
                }),
            );
          const small = billLines.find(
            (line) =>
              Number(line.values[`${NS}field.${BILL}_lines_amount`]) === 45,
          );
          assert.ok(small, 'the invoice has no line of 45');
          const part = await linkedTo([small.recordId]);
          assert.deepEqual(
            part?.status === 'ready' && part.totals,
            [{ currency: 'CAD', invoiced: '45.00', draft: '0.00' }],
            'another line of the invoice is counted on this record',
          );

          await without(BILL + '_read', async () => {
            const hidden = await invoiced(first);
            assert.match(
              hidden,
              /is not shown to you/u,
              'an unreadable invoice is not said to be withheld',
            );
            assert.doesNotMatch(
              hidden,
              /\d/u,
              'a withheld amount is shown as a number',
            );
          });
          await without(BILL + '_lines_read', async () => {
            const hidden = await invoiced(first);
            assert.match(
              hidden,
              /is not shown to you/u,
              'an unreadable invoice line is not said to be withheld',
            );
            assert.doesNotMatch(
              hidden,
              /\d/u,
              'a withheld line amount is shown as a number',
            );
          });
          await without(JOB + '_read', async () => {
            const blind = await page(BILL, invoice);
            assert.match(blind, /<li>A record you cannot open<\/li>/u);
            assert.doesNotMatch(
              blind,
              /Job 1/u,
              'the invoice names a record its reader may not open',
            );
          });
          assert.equal(await invoiced(first), sent);

          await invoke(BILL + '_action_void', {
            recordId: invoice,
            expectedRevision: (await world.read(BILL, invoice)).revision,
            arguments: {},
          });
          assert.equal(
            await invoiced(first),
            'Nothing is invoiced from this record.',
            'a voided invoice is still counted',
          );
          assert.doesNotMatch(await page(BILL, invoice), /data-raised-from/u);
          assert.deepEqual(
            await linkedTo(billLines.map((line) => line.recordId)),
            { status: 'ready', totals: [], invoices: [] },
            'an invoice voided after its link was read is counted',
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
