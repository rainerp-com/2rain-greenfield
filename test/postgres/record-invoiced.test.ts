// postgres-suite: postgres-587 (estimate 108 s)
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
 *   is not shown: no number and no 0.00, and the same words before anything
 *   was billed. Looking records no denied read.
 * - A line on an issued invoice cannot be removed. One that was removed
 *   before that rule, or retiring the button that billed it, takes nothing
 *   off what was invoiced.
 * - An invoice of more records than its page lists says how many more, and
 *   reads a few of them at a time.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { knownText } from '../helpers/record-part-pages.js';
import { marginCompany } from '../helpers/margin-papers.js';
import { escapeIdentifier } from 'pg';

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
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  raisedFromRead,
  recordInvoicedRead,
  storedInvoiceLinks,
} from '../../packages/postgres-provider/src/record-invoiced-read.js';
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
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          compiledApplication: application(),
          databaseUrl,
          tenantSlug: 'record-invoiced',
          port: 0,
        });
        // The stored link is read as the ERP's own login, as the page reads it.
        const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 2);
        const links = storedInvoiceLinks(runtimePool);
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
          const job = async (
            name: string,
            charges: readonly string[],
            open = true,
          ) => {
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
            if (open)
              await invoke(JOB + '_action_open', {
                recordId,
                expectedRevision: 1,
              });
            return recordId;
          };
          const bill = async (recordId: string, expectedRevision = 2) =>
            (
              (
                await invoke(JOB + '_customer_bill_generate', {
                  recordId,
                  expectedRevision,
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
            const part = knownText(
              html,
              'northstar.costing:source.invoiced',
              'northstar.costing:source.invoices',
            );
            assert.ok(part, 'the margin panel says nothing about invoices');
            return part;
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
          const unbilled = await job('Job 3', ['30']);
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
            /Invoiced from this record Currency Invoiced In draft Posted cost CAD 165\.00 0\.00 0\.00 .*CB-000001 · CAD 165\.00$/u,
            'the issued invoice is not shown beside the cost',
          );
          const linked = await page(BILL, invoice);
          assert.match(
            linked,
            new RegExp(
              `<h2>Raised from</h2><div data-known="northstar.origin:source.raised_from"><p[^>]*>[^<]*: <a href="[^"]*record=${first}[^"]*">Job 1</a>`,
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
                  creditsOf: () =>
                    Promise.resolve({ credits: [], forRecord: new Set() }),
                  linesOf: () =>
                    Promise.resolve(
                      lineIds.map((lineId) => ({
                        entityId: `${NS}entity.${BILL}`,
                        lineId,
                        itemId: invoice,
                      })),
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
            [
              {
                currency: 'CAD',
                invoiced: '45.00',
                draft: '0.00',
                credited: '0.00',
                booked: '0.00',
              },
            ],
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
            assert.match(blind, />A record you cannot open<\/p>/u);
            assert.doesNotMatch(
              blind,
              /Job 1/u,
              'the invoice names a record its reader may not open',
            );
          });
          assert.equal(await invoiced(first), sent);

          const asManager = <T>(
            read: (
              view: Parameters<typeof app.runtime.recordInvoiced>[0],
            ) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              read,
            );
          const firstJob = {
            entityId: `${NS}entity.${JOB}`,
            recordId: first,
          };
          const denials = async () =>
            (
              await pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome = 'DENIED'",
              )
            ).rows[0]!.n;

          // Looking at a billed record asks for nothing the person may not
          // read, so it leaves no denied read behind.
          await without(BILL + '_lines_read', async () => {
            const before = await denials();
            await page(JOB, first);
            assert.equal(
              await denials(),
              before,
              'looking at a billed record records a denied read',
            );
          });
          await without(JOB + '_lines_read', async () => {
            const before = await denials();
            assert.deepEqual(
              await asManager((view) =>
                app.runtime.recordInvoiced(view, COMPANY, firstJob),
              ),
              { status: 'withheld' },
              'what unreadable lines were billed at is shown',
            );
            assert.equal(
              await denials(),
              before,
              'asking after unreadable lines records a denied read',
            );
          });

          // Whoever may not read invoices cannot tell a billed record.
          for (const permission of ['_read', '_lines_read'])
            await without(BILL + permission, async () => {
              assert.equal(
                await invoiced(unbilled),
                await invoiced(first),
                'the words tell a billed record from one that is not',
              );
            });
          assert.equal(
            await invoiced(unbilled),
            'Nothing is invoiced from this record.',
          );

          // A job may be billed before it is opened. A line on an issued invoice
          // stays then (EVERY-LINKED-1); one removed before that rule existed
          // is archived here in the table, and takes nothing off the figure.
          const early = await job('Job 4', ['45', '120'], false);
          const earlyJob = { ...firstJob, recordId: early };
          const earlyInvoice = await bill(early, 1);
          await issue(earlyInvoice, '165');
          await marginCompany(pool, links, asManager, earlyJob, {
            entityId: `${NS}entity.${BILL}`,
            recordId: earlyInvoice,
          });
          const earlySent = await invoiced(early);
          assert.match(
            earlySent,
            /CAD 165\.00 0\.00 .*CB-000002 · CAD 165\.00$/u,
          );
          const workLines = await world.list(`${NS}query.${JOB}_lines_list`, {
            parentScope: {
              recordId: early,
              relationId: `${NS}relation.${JOB}_lines_parent`,
            },
          });
          const { rows: tables } = await pool.query<{ name: string }>(
            `SELECT e->>'physicalTableName' AS name
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links l USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links c USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs b ON b.content_hash = c.chunk_hash
                AND b.artifact_kind = 'projectionChunk'
              CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes, 'UTF8')::jsonb->'entities') e
              WHERE p.tenant_id = $1 AND p.environment_id = $2 AND e->>'entityId' = $3
                AND l.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
            [scope[0], scope[1], `${NS}entity.${JOB}_lines`],
          );
          assert.equal(tables.length, 1);
          const lineTable = tables[0]!.name;
          for (const charge of [120, 45]) {
            const line = workLines.find(
              (row) =>
                Number(row.values[`${NS}field.${JOB}_lines_charge`]) === charge,
            );
            assert.ok(line, `the job has no line of ${String(charge)}`);
            await assert.rejects(
              world.invoke(JOB + '_lines_archive', {
                recordId: line.recordId,
                expectedRevision: line.revision,
              }),
              /cannot be archived: it is on issued customer bill CB-000002\. Void that invoice first/u,
              'a line on an issued invoice was removed',
            );
            assert.equal(
              (
                await pool.query(
                  `UPDATE north_star_module.${escapeIdentifier(lineTable)}
                      SET archived_at = now(), revision = revision + 1 WHERE record_id = $1`,
                  [line.recordId],
                )
              ).rowCount,
              1,
            );
            assert.equal(
              await invoiced(early),
              earlySent,
              'removing a billed line lowers what was invoiced',
            );
          }

          // The same person on a release whose button was retired and whose
          // page shows no lines: only what the release declares differs.
          const retired = await asManager((view) => {
            const without = {
              ...view,
              projections: {
                ...view.projections,
                surface: { ...view.projections.surface, payload: {} },
              },
            } as typeof view;
            return recordInvoicedRead(
              {
                invoke: (_, request) =>
                  app.runtime.queryGateway.invoke(view, request),
                previewEligibility: (_, queryId, company) =>
                  app.runtime.queryGateway.previewEligibility(
                    view,
                    queryId,
                    company,
                  ),
              },
              {
                linesOf: (_, ...asked) => links.linesOf(view, ...asked),
                creditsOf: (_, ...asked) => links.creditsOf(view, ...asked),
                sourcesOf: (_, ...asked) => links.sourcesOf(view, ...asked),
              },
            )(without, COMPANY, earlyJob);
          });
          assert.deepEqual(
            retired?.status === 'ready' && retired.totals,
            [
              {
                currency: 'CAD',
                invoiced: '165.00',
                draft: '0.00',
                credited: '0.00',
                booked: '0.00',
              },
            ],
            'an invoice of a retired button is not counted',
          );

          // 53 records on one invoice: 50 are listed, 3 are counted, and no
          // more than four are read at a time.
          let reading = 0;
          let most = 0;
          const raised = await asManager((view) =>
            raisedFromRead(
              {
                invoke: (...asked) => app.runtime.queryGateway.invoke(...asked),
                previewEligibility: async (...asked) => {
                  most = Math.max(most, (reading += 1));
                  try {
                    return await app.runtime.queryGateway.previewEligibility(
                      ...asked,
                    );
                  } finally {
                    reading -= 1;
                  }
                },
              },
              {
                linesOf: () => Promise.resolve([]),
                creditsOf: () =>
                  Promise.resolve({ credits: [], forRecord: new Set() }),
                sourcesOf: () =>
                  Promise.resolve([
                    firstJob,
                    ...Array.from({ length: 52 }, () => ({
                      ...firstJob,
                      recordId: randomUUID(),
                    })),
                  ]),
              },
            )(view, COMPANY, {
              entityId: `${NS}entity.${BILL}`,
              recordId: invoice,
            }),
          );
          assert.deepEqual(
            [raised.records.length, raised.more],
            [50, 3],
            'records an invoice was raised from are left out unsaid',
          );
          assert.equal(raised.records[0]?.record?.recordId, first);
          assert.ok(most <= 4, `${String(most)} records are read at once`);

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
          assert.doesNotMatch(
            await page(BILL, invoice),
            /origin:source\.raised_from/u,
          );
          assert.deepEqual(
            await linkedTo(billLines.map((line) => line.recordId)),
            { status: 'ready', totals: [], invoices: [] },
            'an invoice voided after its link was read is counted',
          );
        } finally {
          await runtimePool.end();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
