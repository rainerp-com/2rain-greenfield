"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-183 (estimate 439 s)
/**
 * BILLABLE-SOURCES-1 on PostgreSQL through the Customize service a person
 * uses: a "Collect billable" button on a draft invoice gathers the open
 * billable records of three owner-built record types (Time entry: Hours x
 * Rate once Approved; Part use: Qty x the linked Part's Price once Consumed;
 * Delivery: Qty x Rate once Delivered) for the invoice's customer, currency,
 * company and period, one line per record, and issue posts exactly them.
 *
 * - C1: approved time entries and consumed parts land on one invoice;
 *   unapproved time, another customer's time and time outside the period do
 *   not; 1.25 h x 10.10 is 12.62 (half-even); issue posts the line total.
 * - C2: a collected record is billed once: a second invoice for the same
 *   customer and period collects nothing, and a second live row under the
 *   same key is refused by the consume-once index.
 * - C3: voiding the invoice frees its records; the next invoice collects them.
 * - C4: three deliveries in one month land on one invoice per customer.
 * - C5: a record changed after it was collected holds the invoice; the next
 *   press replaces its line and the invoice issues.
 * - C8 (RATED-SOURCES-2): two invoice types collect one record type; a
 *   record belongs to the first open draft that collected it, the other
 *   type's press says which draft holds it, and that draft still issues.
 *
 * Time entries, parts and deliveries are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const one_day_js_1 = require("../helpers/one-day.js");
const b = billable_fixture_js_1.BILLABLE;
const f = b.field;
const role = (name) => `northstar.ledger:role.${name}`;
const canon = (value) => value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const day = one_day_js_1.utcDay;
(0, node_test_1.default)('BILLABLE-SOURCES-1: a draft invoice collects open billable records of several types for its customer and period, once each, and issue posts them', { timeout: 1_500_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billable-sources', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'billable-sources',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated');
            };
            for (const change of (0, billable_fixture_js_1.billableTypes)())
                await ship(change);
            await ship((0, billable_fixture_js_1.collectBillable)());
            await ship((0, billable_fixture_js_1.progressInvoiceType)());
            await ship((0, billable_fixture_js_1.collectProgress)());
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const { tenant, environment } = (await pool.query(`SELECT tenant_id::text AS tenant, environment_id::text AS environment
                 FROM platform.active_release_pointers WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0];
            // The company's books and one account per role (the test owner).
            await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [tenant, environment, agent_world_js_1.COMPANY, '2000-01-01']);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [tenant, environment, agent_world_js_1.COMPANY]);
            for (const [accountCode, kind] of [
                ['1100', 'receivable'],
                ['4000', 'revenue'],
                ['4500', 'other_income'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)', [
                    tenant,
                    environment,
                    agent_world_js_1.COMPANY,
                    (0, node_crypto_1.randomUUID)(),
                    accountCode,
                    role(kind),
                ]);
            const plan = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenant])).rows[0].plan;
            const entity = (entityId) => plan.entities.find((e) => e.entityId === entityId);
            const tableOf = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(entity(entityId).physicalTableName)}`;
            const col = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(entity(entityId).columns.find((c) => c.canonicalFieldId === fieldId).physicalName);
            const rel = (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === relationId)
                .relationColumn.physicalName);
            const revision = async (entityId, recordId) => Number((await pool.query(`SELECT revision::text FROM ${tableOf(entityId)} WHERE tenant_id=$1 AND record_id=$2`, [tenant, recordId])).rows[0].revision);
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const create = async (local, values, relations = {}, company = true) => succeeded(await world.invoke(`custom_${local}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                ...(company && { legalEntityId: agent_world_js_1.COMPANY }),
                values,
                relations,
            })).recordId;
            const client = (name) => create('client', { [f('client_name')]: name }, {}, false);
            const acme = await client('Acme');
            const beta = await client('Beta');
            const filter = await create('part', { [f('part_name')]: 'Filter', [f('part_price')]: '12.5' }, {}, false);
            const move = async (local, id, action) => succeeded(await world.invoke(`custom_${local}_action_${action}`, {
                recordId: id,
                expectedRevision: await revision(`northstar.app:entity.custom_${local}`, id),
            }));
            const time = async (name, who, hours, rate, on, approve = true) => {
                const id = await create('time_entry', {
                    [f('time_entry_name')]: name,
                    [f('time_entry_currency')]: 'CAD',
                    [f('time_entry_hours')]: canon(hours),
                    [f('time_entry_rate')]: canon(rate),
                    [f('time_entry_worked_on')]: on,
                }, { [b.timeClient]: who });
                if (approve)
                    await move('time_entry', id, 'approve');
                return id;
            };
            const partUse = async (name, who, qty, on) => {
                const id = await create('part_use', {
                    [f('part_use_name')]: name,
                    [f('part_use_currency')]: 'CAD',
                    [f('part_use_qty')]: canon(qty),
                    [f('part_use_used_on')]: on,
                }, { [b.useClient]: who, [b.usePart]: filter });
                await move('part_use', id, 'consume');
                return id;
            };
            const delivery = async (name, who, qty, rate, on) => {
                const id = await create('delivery', {
                    [f('delivery_name')]: name,
                    [f('delivery_currency')]: 'CAD',
                    [f('delivery_qty')]: canon(qty),
                    [f('delivery_rate')]: canon(rate),
                    [f('delivery_delivered_on')]: on,
                }, { [b.deliveryClient]: who });
                await move('delivery', id, 'deliver');
                return id;
            };
            const invoice = async (who, from, to, name = 'Statement') => create('invoice', {
                [f('invoice_name')]: name,
                [f('invoice_currency')]: 'CAD',
                [f('invoice_period_from')]: from,
                [f('invoice_period_to')]: to,
            }, { [b.invoiceClient]: who });
            const press = async (id) => {
                const result = await world.invoke('custom_invoice_collect_generate', {
                    recordId: id,
                    expectedRevision: await revision(b.invoice, id),
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.capabilityResult;
            };
            const refusal = async (id) => {
                try {
                    await press(id);
                }
                catch (error) {
                    return error.message;
                }
                return 'pressed';
            };
            /** The invoice's live lines: item, amount, role (sorted by item). */
            const lines = async (invoiceId) => (await pool.query(`SELECT record_id::text AS id, revision::int AS revision,
                        ${col(b.invoiceLines, f('invoice_lines_item'))} AS item,
                        ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount,
                        ${col(b.invoiceLines, f('invoice_lines_posting_role'))}::text AS role
                   FROM ${tableOf(b.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 3`, [tenant, invoiceId])).rows;
            const issue = async (invoiceId, total) => {
                succeeded(await world.invoke('custom_invoice_update', {
                    recordId: invoiceId,
                    expectedRevision: await revision(b.invoice, invoiceId),
                    patch: { [f('invoice_document_date')]: day(-1) },
                }));
                try {
                    const result = await world.invoke('custom_invoice_action_issue', {
                        recordId: invoiceId,
                        expectedRevision: await revision(b.invoice, invoiceId),
                        arguments: {
                            total: canon(total),
                            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_invoice_action_issue', invoiceId)).postingDigest,
                            lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)((await lines(invoiceId)).map((l) => ({
                                recordId: l.id,
                                revision: l.revision,
                            }))),
                        },
                    });
                    return result.outcome;
                }
                catch (error) {
                    return `${String(error.code)} ${error.message}`;
                }
            };
            const journal = async (invoiceId) => (await pool.query(`SELECT l.role_id AS role, l.side, l.amount::text AS amount
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                    AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                  ORDER BY l.role_id, l.side`, [tenant, environment, invoiceId])).rows.map((r) => [r.role, r.side, r.amount]);
            const live = async (recordId) => Number((await pool.query(`SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND released_at IS NULL AND supply_key LIKE '%' || $2 || '%'`, [tenant, recordId])).rows[0].n);
            // Records of the first period (all days in the past).
            const from = day(-40);
            const to = day(-2);
            const t1 = await time('Survey 1.25 h', acme, '1.25', '10.10', day(-10));
            const t2 = await time('Repair 2 h', acme, '2', '40', day(-9));
            const pending = await time('Draft 3 h', acme, '3', '40', day(-9), false);
            const old = await time('Old 1 h', acme, '1', '40', day(-60));
            const other = await time('Beta 4 h', beta, '4', '40', day(-9));
            const p1 = await partUse('Filter x2', acme, '2', day(-8));
            let first = '';
            await t.test('C1: approved time entries and consumed parts land on one invoice for the customer and period; 1.25 h x 10.10 is 12.62; issue posts exactly the line total', async () => {
                first = await invoice(acme, from, to);
                const result = await press(first);
                strict_1.default.equal(result.drafted, 3, JSON.stringify(result));
                strict_1.default.deepEqual((await lines(first)).map((l) => [l.item, l.amount, l.role]), [
                    ['Filter x2', '25.00', role('revenue')],
                    ['Repair 2 h', '80.00', role('other_income')],
                    ['Survey 1.25 h', '12.62', role('other_income')],
                ], 'one line per approved or consumed Acme record in the period, half-even to the cent');
                for (const id of [pending, old, other])
                    strict_1.default.equal(await live(id), 0, 'not collected');
                strict_1.default.match(await refusal(first), /Nothing new to collect for this customer and period\./u);
                strict_1.default.equal(await issue(first, '117.62'), 'succeeded');
                strict_1.default.deepEqual(await journal(first), [
                    [role('other_income'), 'C', '9262'],
                    [role('receivable'), 'D', '11762'],
                    [role('revenue'), 'C', '2500'],
                ], 'the posting equals the collected lines, cent for cent');
            });
            await t.test("C3b: another customer's records never reach this customer's invoice", async () => {
                const betaInvoice = await invoice(beta, from, to);
                const result = await press(betaInvoice);
                strict_1.default.equal(result.drafted, 1);
                strict_1.default.deepEqual((await lines(betaInvoice)).map((l) => [l.item, l.amount]), [['Beta 4 h', '160.00']], "Beta's invoice holds only Beta's record");
                strict_1.default.ok(!(await lines(first)).some((l) => l.item === 'Beta 4 h'), "Acme's invoice never holds Beta's record");
            });
            let second = '';
            await t.test('C2: a collected record is billed once: a second invoice for the same customer and period collects nothing, and a second live row is refused', async () => {
                second = await invoice(acme, from, to, 'Statement again');
                strict_1.default.match(await refusal(second), /Nothing new to collect for this customer and period\./u);
                strict_1.default.deepEqual(await lines(second), []);
                for (const id of [t1, t2, p1])
                    strict_1.default.equal(await live(id), 1, 'each record is supplied once');
                const row = (await pool.query(`SELECT * FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND consume_once AND released_at IS NULL
                      AND supply_key LIKE '%' || $2 || '%' LIMIT 1`, [tenant, t1])).rows[0];
                await strict_1.default.rejects(pool.query(`INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id,
                     line_id, line_revision, counterparty_id, currency, supplier, supply_key, sources, invocation_id,
                     consume_once)
                   VALUES ($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11,true)`, [
                    row.tenant_id,
                    row.environment_id,
                    row.legal_entity_id,
                    second,
                    (0, node_crypto_1.randomUUID)(),
                    row.counterparty_id,
                    row.currency,
                    row.supplier,
                    row.supply_key,
                    JSON.stringify(row.sources),
                    row.invocation_id,
                ]), /open_item_supplied_lines_consumed_key/u, 'a second live row under a billed key is refused by the consume-once index');
            });
            await t.test('C3: voiding the invoice frees its records; the next invoice collects them again', async () => {
                succeeded(await world.invoke('custom_invoice_action_void', {
                    recordId: first,
                    expectedRevision: await revision(b.invoice, first),
                    arguments: {},
                }));
                for (const id of [t1, t2, p1])
                    strict_1.default.equal(await live(id), 0, 'the void released the row');
                const again = await press(second);
                strict_1.default.equal(again.drafted, 3, 'the freed records are collected');
                strict_1.default.deepEqual((await lines(second)).map((l) => l.amount), ['25.00', '80.00', '12.62']);
            });
            await t.test('C4: three deliveries in one month land on one invoice per customer', async () => {
                const start = day(-120);
                const end = day(-91);
                await delivery('D-1', acme, '3', '15.00', day(-118));
                await delivery('D-2', acme, '1.5', '15.00', day(-105));
                await delivery('D-3', acme, '10', '2.25', day(-92));
                await delivery('D-4 next month', acme, '1', '15.00', day(-80));
                await delivery('B-1', beta, '2', '15.00', day(-110));
                await delivery('B-2', beta, '1', '15.00', day(-100));
                const acmeMonth = await invoice(acme, start, end, 'Acme month');
                const betaMonth = await invoice(beta, start, end, 'Beta month');
                strict_1.default.equal((await press(acmeMonth)).drafted, 3);
                strict_1.default.equal((await press(betaMonth)).drafted, 2);
                strict_1.default.deepEqual((await lines(acmeMonth)).map((l) => [l.item, l.amount]), [
                    ['D-1', '45.00'],
                    ['D-2', '22.50'],
                    ['D-3', '22.50'],
                ]);
                strict_1.default.deepEqual((await lines(betaMonth)).map((l) => [l.item, l.amount]), [
                    ['B-1', '30.00'],
                    ['B-2', '15.00'],
                ]);
                strict_1.default.equal(await issue(acmeMonth, '90.00'), 'succeeded');
                strict_1.default.deepEqual(await journal(acmeMonth), [
                    [role('receivable'), 'D', '9000'],
                    [role('revenue'), 'C', '9000'],
                ]);
            });
            await t.test('C5: a record changed after it was collected holds the invoice until the next press replaces its line', async () => {
                const t3 = await time('Late 1 h', acme, '1', '50', day(-5));
                const late = await invoice(acme, day(-6), day(-4), 'Late');
                strict_1.default.equal((await press(late)).drafted, 1);
                succeeded(await world.invoke('custom_time_entry_update', {
                    recordId: t3,
                    expectedRevision: await revision(b.time, t3),
                    patch: { [f('time_entry_hours')]: '2' },
                }));
                strict_1.default.match(await issue(late, '50.00'), /lineSourceChanged|changed/u, 'the changed record holds the invoice');
                const again = await press(late);
                strict_1.default.deepEqual([again.withdrawn, again.drafted], [1, 1]);
                strict_1.default.deepEqual((await lines(late)).map((l) => l.amount), ['100.00']);
                strict_1.default.equal(await issue(late, '100.00'), 'succeeded');
                // PRICED-SUPPLY-1: a line taken off and not drafted again is named.
                const zero = await time('Zeroed', acme, '1', '50', day(-9));
                const kept = await invoice(acme, day(-9), day(-9), 'Zeroed day');
                strict_1.default.equal((await press(kept)).drafted, 1);
                succeeded(await world.invoke('custom_time_entry_update', {
                    recordId: zero,
                    expectedRevision: await revision(b.time, zero),
                    patch: { [f('time_entry_hours')]: '0' },
                }));
                const off = await press(kept);
                strict_1.default.deepEqual([off.withdrawn, off.drafted], [1, 0]);
                strict_1.default.match(off.notes.join(' '), /Zeroed.* comes to 0\.00 and was not billed\. .*Zeroed.* was taken off this invoice\./u);
            });
            await t.test('C6: a record on a draft invoice that is later archived, or whose line is archived by hand, is released and collected by the next press; the restored draft bills nothing twice', async () => {
                const start = day(-170);
                const end = day(-141);
                const a1 = await delivery('A-1', acme, '2', '10.00', day(-165));
                const a2 = await delivery('A-2', acme, '3', '10.00', day(-160));
                const archived = await invoice(acme, start, end, 'Wrong ref');
                strict_1.default.equal((await press(archived)).drafted, 2);
                // The generic archive of a draft (an invoice type that
                // declares one): the document row is archived, nothing else.
                const archive = (on) => pool.query(`UPDATE ${tableOf(b.invoice)} SET archived_at = ${on ? 'clock_timestamp()' : 'NULL'}, revision = revision + 1
                    WHERE tenant_id=$1 AND record_id=$2`, [tenant, archived]);
                await archive(true);
                const fresh = await invoice(acme, start, end, 'Starts over');
                const result = await press(fresh);
                strict_1.default.equal(result.drafted, 2, `a record stranded on an archived draft is collected again: ${JSON.stringify(result)}`);
                strict_1.default.deepEqual((await lines(fresh)).map((l) => [l.item, l.amount]), [
                    ['A-1', '20.00'],
                    ['A-2', '30.00'],
                ]);
                for (const id of [a1, a2])
                    strict_1.default.equal(await live(id), 1, 'exactly one live row each');
                await archive(false);
                strict_1.default.deepEqual(await lines(archived), [], 'the restored draft holds none of its withdrawn lines: it cannot bill them a second time');
                // A collected line archived by hand on another live draft.
                const a3 = await delivery('A-3', acme, '1', '10.00', day(-150));
                const hand = await invoice(acme, day(-151), day(-149), 'Hand');
                strict_1.default.equal((await press(hand)).drafted, 1);
                const [line] = await lines(hand);
                succeeded(await world.invoke('custom_invoice_lines_archive', {
                    recordId: line.id,
                    expectedRevision: line.revision,
                }));
                const next = await invoice(acme, day(-151), day(-149), 'Next');
                strict_1.default.equal((await press(next)).drafted, 1, 'a record whose line was archived by hand is collected again');
                strict_1.default.equal(await live(a3), 1);
            });
            await t.test('C7: a record on an issued invoice is never billed again by a later invoice', async () => {
                const start = day(-230);
                const end = day(-201);
                const i1 = await delivery('I-1', acme, '4', '10.00', day(-220));
                const issued = await invoice(acme, start, end, 'Issued');
                strict_1.default.equal((await press(issued)).drafted, 1);
                strict_1.default.equal(await issue(issued, '40.00'), 'succeeded');
                const later = await invoice(acme, start, end, 'Later');
                strict_1.default.equal(await refusal(later), 'Nothing new to collect for this customer and period.', 'a record on an issued invoice is never billed again');
                strict_1.default.equal(await live(i1), 1, 'a record on an issued invoice keeps one live row');
            });
            await t.test("C8: two invoice types collecting one record type never take a record from each other's draft; the second press names the draft that holds it, and that draft issues", async () => {
                const start = day(-300);
                const end = day(-271);
                const progress = async (name, from = start, to = end) => create('progress_invoice', {
                    [f('progress_invoice_name')]: name,
                    [f('progress_invoice_currency')]: 'CAD',
                    [f('progress_invoice_period_from')]: from,
                    [f('progress_invoice_period_to')]: to,
                }, { [b.progressClient]: acme });
                const pressProgress = async (id) => {
                    try {
                        const result = await world.invoke('custom_progress_invoice_collect_generate', {
                            recordId: id,
                            expectedRevision: await revision(b.progress, id),
                        });
                        return result.outcome === 'succeeded'
                            ? result.capabilityResult
                            : JSON.stringify(result);
                    }
                    catch (error) {
                        return error.message;
                    }
                };
                const r1 = await delivery('X-1', acme, '2', '10.00', day(-290));
                const x = await invoice(acme, start, end, 'Draft X');
                strict_1.default.equal((await press(x)).drafted, 1);
                const y = await progress('Draft Y');
                strict_1.default.equal(await pressProgress(y), 'Nothing new to collect for this customer and period. X-1 (delivery) is already on draft invoice “Draft X”; it stays there.', "the other invoice type's press says plainly which draft holds the record");
                strict_1.default.equal(await live(r1), 1, 'one live row: still on draft X');
                strict_1.default.deepEqual((await lines(x)).map((l) => [l.item, l.amount]), [['X-1', '20.00']]);
                strict_1.default.equal(await issue(x, '20.00'), 'succeeded', 'draft X issues: its row was never released');
                strict_1.default.equal(await pressProgress(y), 'Nothing new to collect for this customer and period.', 'an issued record is not offered again');
                // The other way round: a Progress invoice draft that is
                // archived does not strand its record; an Invoice collects it.
                const r2 = await delivery('X-2', acme, '1', '10.00', day(-280));
                const z = await progress('Draft Z');
                const onZ = await pressProgress(z);
                strict_1.default.equal(typeof onZ === 'string' ? onZ : onZ.drafted, 1, 'the archived-draft case starts from a Progress invoice draft');
                await pool.query(`UPDATE ${tableOf(b.progress)} SET archived_at = clock_timestamp(), revision = revision + 1
                  WHERE tenant_id=$1 AND record_id=$2`, [tenant, z]);
                const w = await invoice(acme, start, end, 'Draft W');
                const result = await press(w);
                strict_1.default.equal(result.drafted, 1, JSON.stringify(result));
                strict_1.default.deepEqual((await lines(w)).map((l) => [l.item, l.amount]), [['X-2', '10.00']], "a record on another type's archived draft is released and collected");
                strict_1.default.equal(await live(r2), 1);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
