"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const record_invoiced_read_js_1 = require("../../packages/postgres-provider/src/record-invoiced-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const JOB = 'custom_jobs';
const BILL = 'custom_customer_bill';
function application() {
    const design = (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse((0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, NS + 'entity.location', 'Jobs', 'exactDecimal', {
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
    })));
    const applied = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [design], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return (0, line_totals_fixture_js_1.rentalApplication)(applied.authored, (0, index_js_2.customPermissionBindings)(applied.authored));
}
(0, node_test_1.default)('REPAIR-EDGES-1: a record shows what was invoiced from it and the invoice links back', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('record-invoiced', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: application(),
            databaseUrl,
            tenantSlug: 'record-invoiced',
            port: 0,
        });
        // The stored link is read as the ERP's own login, as the page reads it.
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
        const links = (0, record_invoiced_read_js_1.storedInvoiceLinks)(runtimePool);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const invoke = async (local, input) => {
                const result = await world.invoke(local, input);
                strict_1.default.equal(result.outcome, 'succeeded', local + JSON.stringify(result));
                return result;
            };
            const scope = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve([view.tenantId, view.environmentId, agent_world_js_1.COMPANY]));
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, role] of [
                ['1100', 'receivable'],
                ['4000', 'revenue'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, 'northstar.ledger:role.' + role]);
            const location = (0, node_crypto_1.randomUUID)();
            await invoke('location_create', {
                recordId: location,
                relations: {},
                values: {
                    [NS + 'field.location_code']: 'MAIN',
                    [NS + 'field.location_name']: 'Main',
                    [NS + 'field.location_type']: NS + 'option.warehouse',
                },
            });
            const customer = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId: customer,
                values: {
                    [NS + 'field.party_number']: 'C-77',
                    [NS + 'field.party_name']: 'Account A',
                    [NS + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            const product = (0, node_crypto_1.randomUUID)();
            await invoke('item_create', {
                recordId: product,
                relations: {},
                values: {
                    [NS + 'field.item_sku']: 'UNIT-77',
                    [NS + 'field.item_name']: 'Sample',
                    [NS + 'field.item_base_unit']: 'EA',
                },
            });
            const job = async (name, charges, open = true) => {
                const { recordId } = await world.create(JOB, { name, currency: 'CAD' }, { customer, location });
                for (const [at, charge] of charges.entries())
                    await world.create(JOB + '_lines', {
                        line_number: String(at + 1),
                        description: `Work ${String(at + 1)}`,
                        quantity: '1',
                        charge,
                    }, { parent: recordId, product });
                if (open)
                    await invoke(JOB + '_action_open', {
                        recordId,
                        expectedRevision: 1,
                    });
                return recordId;
            };
            const bill = async (recordId, expectedRevision = 2) => (await invoke(JOB + '_customer_bill_generate', {
                recordId,
                expectedRevision,
            })).capabilityResult.documentId;
            const page = async (local, recordId) => {
                const response = await fetch(`${app.baseUrl}/?surface=${NS}surface.${local}_detail&record=${recordId}&${NS}parameter.${local}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`, { headers: { cookie: 'northstar-demo-actor=manager' } });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html);
                return html;
            };
            /** The margin panel's part about invoices, as words. */
            const invoiced = async (recordId) => {
                const html = await page(JOB, recordId);
                const part = (0, record_part_pages_js_1.knownText)(html, 'northstar.costing:source.invoiced', 'northstar.costing:source.invoices');
                strict_1.default.ok(part, 'the margin panel says nothing about invoices');
                return part;
            };
            const issue = async (invoice, total) => {
                const { rows } = await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
                const { revision } = await world.read(BILL, invoice);
                const dated = await invoke(BILL + '_update', {
                    recordId: invoice,
                    expectedRevision: revision,
                    patch: { [`${NS}field.${BILL}_document_date`]: rows[0].day },
                });
                const lines = await world.list(`${NS}query.${BILL}_lines_list`, {
                    parentScope: {
                        recordId: invoice,
                        relationId: `${NS}relation.${BILL}_lines_parent`,
                    },
                });
                const operation = BILL + '_action_issue';
                const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, invoice);
                await invoke(operation, {
                    recordId: invoice,
                    expectedRevision: dated.readBack.revision,
                    arguments: {
                        total,
                        postingDigest,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lines.map(({ recordId, revision }) => ({
                            recordId,
                            revision,
                        }))),
                    },
                });
            };
            /** Runs with one permission taken from every role, then restored. */
            const without = async (permission, run) => {
                const id = `${NS}permission.${permission}`;
                const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text', [scope[0], scope[1], id]);
                strict_1.default.ok(taken.rowCount, 'nobody held ' + id);
                try {
                    await run();
                }
                finally {
                    await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [scope[0], scope[1], id, taken.rows.map((r) => r.role_id)]);
                }
            };
            const first = await job('Job 1', ['45', '120']);
            const second = await job('Job 2', ['10']);
            const unbilled = await job('Job 3', ['30']);
            strict_1.default.equal(await invoiced(first), 'Nothing is invoiced from this record.');
            const invoice = await bill(first);
            const other = await bill(second);
            t.diagnostic(invoice === other ? 'one invoice' : 'two invoices');
            const draft = await invoiced(first);
            t.diagnostic(draft);
            strict_1.default.match(draft, /CAD 0\.00 165\.00 0\.00 .*Draft customer bill · CAD 165\.00 · not issued yet/u, 'a draft is not shown as a draft of its own lines');
            await issue(invoice, invoice === other ? '175' : '165');
            const sent = await invoiced(first);
            t.diagnostic(sent);
            strict_1.default.match(sent, /Invoiced from this record Currency Invoiced In draft Posted cost CAD 165\.00 0\.00 0\.00 .*CB-000001 · CAD 165\.00$/u, 'the issued invoice is not shown beside the cost');
            const linked = await page(BILL, invoice);
            strict_1.default.match(linked, new RegExp(`<h2>Raised from</h2><div data-known="northstar.origin:source.raised_from"><p[^>]*>[^<]*: <a href="[^"]*record=${first}[^"]*">Job 1</a>`, 'u'), 'the invoice does not link back to its record');
            // The same read with the stored link answered here: one of the two
            // lines, as when the other came from somewhere else.
            const billLines = await world.list(`${NS}query.${BILL}_lines_list`, {
                parentScope: {
                    recordId: invoice,
                    relationId: `${NS}relation.${BILL}_lines_parent`,
                },
            });
            const linkedTo = (lineIds) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, record_invoiced_read_js_1.recordInvoicedRead)(app.runtime.queryGateway, {
                creditsOf: () => Promise.resolve({ credits: [], forRecord: new Set() }),
                linesOf: () => Promise.resolve(lineIds.map((lineId) => ({ lineId, itemId: invoice }))),
                sourcesOf: () => Promise.resolve([]),
            })(view, agent_world_js_1.COMPANY, {
                entityId: `${NS}entity.${JOB}`,
                recordId: first,
            }));
            const small = billLines.find((line) => Number(line.values[`${NS}field.${BILL}_lines_amount`]) === 45);
            strict_1.default.ok(small, 'the invoice has no line of 45');
            const part = await linkedTo([small.recordId]);
            strict_1.default.deepEqual(part?.status === 'ready' && part.totals, [
                {
                    currency: 'CAD',
                    invoiced: '45.00',
                    draft: '0.00',
                    credited: '0.00',
                    booked: '0.00',
                },
            ], 'another line of the invoice is counted on this record');
            await without(BILL + '_read', async () => {
                const hidden = await invoiced(first);
                strict_1.default.match(hidden, /is not shown to you/u, 'an unreadable invoice is not said to be withheld');
                strict_1.default.doesNotMatch(hidden, /\d/u, 'a withheld amount is shown as a number');
            });
            await without(BILL + '_lines_read', async () => {
                const hidden = await invoiced(first);
                strict_1.default.match(hidden, /is not shown to you/u, 'an unreadable invoice line is not said to be withheld');
                strict_1.default.doesNotMatch(hidden, /\d/u, 'a withheld line amount is shown as a number');
            });
            await without(JOB + '_read', async () => {
                const blind = await page(BILL, invoice);
                strict_1.default.match(blind, />A record you cannot open<\/p>/u);
                strict_1.default.doesNotMatch(blind, /Job 1/u, 'the invoice names a record its reader may not open');
            });
            strict_1.default.equal(await invoiced(first), sent);
            const asManager = (read) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, read);
            const firstJob = {
                entityId: `${NS}entity.${JOB}`,
                recordId: first,
            };
            const denials = async () => (await pool.query("SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome = 'DENIED'")).rows[0].n;
            // Looking at a billed record asks for nothing the person may not
            // read, so it leaves no denied read behind.
            await without(BILL + '_lines_read', async () => {
                const before = await denials();
                await page(JOB, first);
                strict_1.default.equal(await denials(), before, 'looking at a billed record records a denied read');
            });
            await without(JOB + '_lines_read', async () => {
                const before = await denials();
                strict_1.default.deepEqual(await asManager((view) => app.runtime.recordInvoiced(view, agent_world_js_1.COMPANY, firstJob)), { status: 'withheld' }, 'what unreadable lines were billed at is shown');
                strict_1.default.equal(await denials(), before, 'asking after unreadable lines records a denied read');
            });
            // Whoever may not read invoices cannot tell a billed record.
            for (const permission of ['_read', '_lines_read'])
                await without(BILL + permission, async () => {
                    strict_1.default.equal(await invoiced(unbilled), await invoiced(first), 'the words tell a billed record from one that is not');
                });
            strict_1.default.equal(await invoiced(unbilled), 'Nothing is invoiced from this record.');
            // A job may be billed before it is opened. A line on an issued invoice
            // stays then (EVERY-LINKED-1); one removed before that rule existed
            // is archived here in the table, and takes nothing off the figure.
            const early = await job('Job 4', ['45', '120'], false);
            const earlyJob = { ...firstJob, recordId: early };
            await issue(await bill(early, 1), '165');
            const earlySent = await invoiced(early);
            strict_1.default.match(earlySent, /CAD 165\.00 0\.00 .*CB-000002 · CAD 165\.00$/u);
            const workLines = await world.list(`${NS}query.${JOB}_lines_list`, {
                parentScope: {
                    recordId: early,
                    relationId: `${NS}relation.${JOB}_lines_parent`,
                },
            });
            const { rows: tables } = await pool.query(`SELECT e->>'physicalTableName' AS name
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links l USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links c USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs b ON b.content_hash = c.chunk_hash
                AND b.artifact_kind = 'projectionChunk'
              CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes, 'UTF8')::jsonb->'entities') e
              WHERE p.tenant_id = $1 AND p.environment_id = $2 AND e->>'entityId' = $3
                AND l.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [scope[0], scope[1], `${NS}entity.${JOB}_lines`]);
            strict_1.default.equal(tables.length, 1);
            const lineTable = tables[0].name;
            for (const charge of [120, 45]) {
                const line = workLines.find((row) => Number(row.values[`${NS}field.${JOB}_lines_charge`]) === charge);
                strict_1.default.ok(line, `the job has no line of ${String(charge)}`);
                await strict_1.default.rejects(world.invoke(JOB + '_lines_archive', {
                    recordId: line.recordId,
                    expectedRevision: line.revision,
                }), /cannot be archived: it is on issued customer bill CB-000002\. Void that invoice first/u, 'a line on an issued invoice was removed');
                strict_1.default.equal((await pool.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(lineTable)}
                      SET archived_at = now(), revision = revision + 1 WHERE record_id = $1`, [line.recordId])).rowCount, 1);
                strict_1.default.equal(await invoiced(early), earlySent, 'removing a billed line lowers what was invoiced');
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
                };
                return (0, record_invoiced_read_js_1.recordInvoicedRead)({
                    invoke: (_, request) => app.runtime.queryGateway.invoke(view, request),
                    previewEligibility: (_, queryId, company) => app.runtime.queryGateway.previewEligibility(view, queryId, company),
                }, {
                    linesOf: (_, ...asked) => links.linesOf(view, ...asked),
                    creditsOf: (_, ...asked) => links.creditsOf(view, ...asked),
                    sourcesOf: (_, itemId) => links.sourcesOf(view, itemId),
                })(without, agent_world_js_1.COMPANY, earlyJob);
            });
            strict_1.default.deepEqual(retired?.status === 'ready' && retired.totals, [
                {
                    currency: 'CAD',
                    invoiced: '165.00',
                    draft: '0.00',
                    credited: '0.00',
                    booked: '0.00',
                },
            ], 'an invoice of a retired button is not counted');
            // 53 records on one invoice: 50 are listed, 3 are counted, and no
            // more than four are read at a time.
            let reading = 0;
            let most = 0;
            const raised = await asManager((view) => (0, record_invoiced_read_js_1.raisedFromRead)({
                invoke: (...asked) => app.runtime.queryGateway.invoke(...asked),
                previewEligibility: async (...asked) => {
                    most = Math.max(most, (reading += 1));
                    try {
                        return await app.runtime.queryGateway.previewEligibility(...asked);
                    }
                    finally {
                        reading -= 1;
                    }
                },
            }, {
                linesOf: () => Promise.resolve([]),
                creditsOf: () => Promise.resolve({ credits: [], forRecord: new Set() }),
                sourcesOf: () => Promise.resolve([
                    firstJob,
                    ...Array.from({ length: 52 }, () => ({
                        ...firstJob,
                        recordId: (0, node_crypto_1.randomUUID)(),
                    })),
                ]),
            })(view, agent_world_js_1.COMPANY, {
                entityId: `${NS}entity.${BILL}`,
                recordId: invoice,
            }));
            strict_1.default.deepEqual([raised.records.length, raised.more], [50, 3], 'records an invoice was raised from are left out unsaid');
            strict_1.default.equal(raised.records[0]?.record?.recordId, first);
            strict_1.default.ok(most <= 4, `${String(most)} records are read at once`);
            await invoke(BILL + '_action_void', {
                recordId: invoice,
                expectedRevision: (await world.read(BILL, invoice)).revision,
                arguments: {},
            });
            strict_1.default.equal(await invoiced(first), 'Nothing is invoiced from this record.', 'a voided invoice is still counted');
            strict_1.default.doesNotMatch(await page(BILL, invoice), /origin:source\.raised_from/u);
            strict_1.default.deepEqual(await linkedTo(billLines.map((line) => line.recordId)), { status: 'ready', totals: [], invoices: [] }, 'an invoice voided after its link was read is counted');
        }
        finally {
            await runtimePool.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
