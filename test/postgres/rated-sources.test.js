"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-84 (estimate 588 s)
/**
 * RATED-SOURCES-1 on PostgreSQL through the Customize service a person
 * uses: one "Collect billable" button on a draft invoice bills three
 * owner-built record types whose price or quantity is not a plain field:
 *
 * - Shipment: Weight x the Per kg of the Freight rate row of its zone and
 *   sheet with the largest From weight at or below its weight (a zone and
 *   weight-break table; a second rate sheet is more rows);
 * - Trip: Miles (a formula: End reading - Start reading) x the Per mile of
 *   the Mileage rate band its Miles fall in;
 * - Rental: Billable days (max(all days, Minimum days)) x a price formula
 *   (the weekend rate when it spans a weekend, less the discount of its
 *   CUSTOMER read from the client record at the press, half even).
 * - Express shipment: the same Freight rate table, its Express per kg
 *   column, matched on other keys; Visit: a price on a company-owned price
 *   list it links to.
 *
 * - R1: every line is exact (a weight on a band edge takes the band that
 *   starts there, a second sheet prices its own rows, half-even once) and
 *   issue posts exactly the lines.
 * - R2: a re-press and a second invoice bill nothing again.
 * - R3: a rate table row of another company is never read.
 * - R4: a value no band covers is refused by name; nothing is drafted.
 * - R5: changing the table after issue does not reprice the issued invoice;
 *   the next invoice reads the new rate.
 * - R6: a draft follows the table until it is issued (a re-press reprices
 *   it); after issue a changed rate never reprices it, and a re-press on the
 *   issued invoice is refused.
 * - R7: two record types priced from one table read their own columns and
 *   keys in one press.
 * - R8: another company's records and another company's linked price are
 *   never billed on this company's invoice.
 * - R9 (RATED-SOURCES-2): the rental's price reads its customer's discount
 *   through the link at each press: a changed discount reprices the draft
 *   (the rental's stored copy is not used), and is frozen at issue.
 *
 * Freight, mileage and rentals are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const rated_fixture_js_1 = require("../helpers/rated-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const one_day_js_1 = require("../helpers/one-day.js");
const r = rated_fixture_js_1.RATED;
const f = r.field;
const role = (name) => `northstar.ledger:role.${name}`;
const day = one_day_js_1.utcDay;
(0, node_test_1.default)('RATED-SOURCES-1: a draft invoice collects records priced from an owner rate table and by formulas, exactly, once, in its company, and never reprices an issued invoice', { timeout: 1_500_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('rated-sources', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'rated-sources',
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
            for (const change of [
                ...(0, billable_fixture_js_1.billableTypes)(),
                (0, rated_fixture_js_1.ratedTypes)(),
                (0, rated_fixture_js_1.ratedLinkedTypes)(),
                (0, rated_fixture_js_1.ratedFormulas)(),
                (0, rated_fixture_js_1.collectRated)(),
            ])
                await ship(change);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const { tenant, environment } = (await pool.query(`SELECT tenant_id::text AS tenant, environment_id::text AS environment
                 FROM platform.active_release_pointers WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0];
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
            const rel = (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((x) => x.relationId === relationId)
                .relationColumn.physicalName);
            const revision = async (entityId, recordId) => Number((await pool.query(`SELECT revision::text FROM ${tableOf(entityId)} WHERE tenant_id=$1 AND record_id=$2`, [tenant, recordId])).rows[0].revision);
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const create = async (local, values, relations = {}, company = agent_world_js_1.COMPANY) => succeeded(await world.invoke(`custom_${local}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                ...(company && { legalEntityId: company }),
                values,
                relations,
            })).recordId;
            const finish = async (local, id) => succeeded(await world.invoke(`custom_${local}_action_finish`, {
                recordId: id,
                expectedRevision: await revision(`northstar.app:entity.custom_${local}`, id),
            }));
            const client = (name, discount) => create('client', {
                [f('client_name')]: name,
                [f('client_discount_percent')]: discount,
            }, {}, null);
            // The customer's discount lives on the customer record.
            const acme = await client('Acme', '10');
            const beta = await client('Beta', '0');
            const freight = (zone, sheet, from, perKg, company = agent_world_js_1.COMPANY, express) => create('freight_rate', {
                [f('freight_rate_name')]: `${zone}/${sheet} from ${from}`,
                [f('freight_rate_zone')]: zone,
                [f('freight_rate_sheet')]: sheet,
                [f('freight_rate_from_weight')]: from,
                [f('freight_rate_per_kg')]: perKg,
                ...(express !== undefined && {
                    [f('freight_rate_express_per_kg')]: express,
                }),
            }, {}, company);
            const mileage = (from, perMile) => create('mileage_rate', {
                [f('mileage_rate_name')]: `from ${from}`,
                [f('mileage_rate_from_miles')]: from,
                [f('mileage_rate_per_mile')]: perMile,
            });
            const shipment = async (name, who, zone, sheet, weight, on) => {
                const id = await create('shipment', {
                    [f('shipment_name')]: name,
                    [f('shipment_currency')]: 'CAD',
                    [f('shipment_zone')]: zone,
                    [f('shipment_sheet')]: sheet,
                    [f('shipment_weight')]: weight,
                    [f('shipment_shipped_on')]: on,
                }, { [r.shipmentClient]: who });
                await finish('shipment', id);
                return id;
            };
            const trip = async (name, start, end, on) => {
                const id = await create('trip', {
                    [f('trip_name')]: name,
                    [f('trip_currency')]: 'CAD',
                    [f('trip_start_reading')]: start,
                    [f('trip_end_reading')]: end,
                    [f('trip_driven_on')]: on,
                }, { [r.tripClient]: acme });
                await finish('trip', id);
                return id;
            };
            const rental = async (name, out, back, dayRate, weekendRate) => {
                const id = await create('rental', {
                    [f('rental_name')]: name,
                    [f('rental_currency')]: 'CAD',
                    [f('rental_out')]: out,
                    [f('rental_back')]: back,
                    [f('rental_day_rate')]: dayRate,
                    [f('rental_weekend_rate')]: weekendRate,
                    [f('rental_minimum_days')]: '2',
                }, { [r.rentalClient]: acme });
                await finish('rental', id);
                return id;
            };
            const invoice = (who, from, to, name) => create('invoice', {
                [f('invoice_name')]: name,
                [f('invoice_currency')]: 'CAD',
                [f('invoice_period_from')]: from,
                [f('invoice_period_to')]: to,
            }, { [r.invoiceClient]: who });
            const press = async (id) => {
                const result = await world.invoke('custom_invoice_collect_generate', { recordId: id, expectedRevision: await revision(r.invoice, id) });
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
            const lines = async (invoiceId) => (await pool.query(`SELECT record_id::text AS id, revision::int AS revision,
                        ${col(r.invoiceLines, f('invoice_lines_item'))} AS item,
                        ${col(r.invoiceLines, f('invoice_lines_amount'))}::text AS amount
                   FROM ${tableOf(r.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(r.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 3`, [tenant, invoiceId])).rows;
            const shown = async (invoiceId) => (await lines(invoiceId)).map((l) => [l.item, l.amount]);
            const issue = async (invoiceId, total) => {
                succeeded(await world.invoke('custom_invoice_update', {
                    recordId: invoiceId,
                    expectedRevision: await revision(r.invoice, invoiceId),
                    patch: { [f('invoice_document_date')]: day(-1) },
                }));
                const result = await world.invoke('custom_invoice_action_issue', {
                    recordId: invoiceId,
                    expectedRevision: await revision(r.invoice, invoiceId),
                    arguments: {
                        total,
                        postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_invoice_action_issue', invoiceId)).postingDigest,
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)((await lines(invoiceId)).map((l) => ({
                            recordId: l.id,
                            revision: l.revision,
                        }))),
                    },
                });
                return result.outcome;
            };
            const journal = async (invoiceId) => (await pool.query(`SELECT l.role_id AS role, l.side, l.amount::text AS amount
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                    AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                  ORDER BY l.role_id, l.side`, [tenant, environment, invoiceId])).rows.map((x) => [x.role, x.side, x.amount]);
            const live = async (recordId) => Number((await pool.query(`SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND released_at IS NULL AND supply_key LIKE '%' || $2 || '%'`, [tenant, recordId])).rows[0].n);
            // The owner's rate tables: zone Z1 on two sheets, and mileage.
            await freight('Z1', 'A', '0', '1.2');
            const edgeRow = await freight('Z1', 'A', '100', '0.9');
            await freight('Z1', 'A', '500', '0.7');
            await freight('Z1', 'B', '0', '1.1');
            await freight('Z1', 'B', '100', '0.8');
            await mileage('0', '2');
            await mileage('100', '1.5');
            // November: every record is earned inside the period.
            const s1 = await shipment('S1 edge', acme, 'Z1', 'A', '100', '2026-11-03');
            const s2 = await shipment('S2 sheet B', acme, 'Z1', 'B', '99.99', '2026-11-04');
            const s3 = await shipment('S3 half even', acme, 'Z1', 'A', '250.45', '2026-11-05');
            await shipment('S9 Beta', beta, 'Z1', 'A', '10', '2026-11-05');
            const t1 = await trip('T1 123.4 mi', '1000', '1123.4', '2026-11-06');
            const t2 = await trip('T2 edge 100 mi', '2000', '2100', '2026-11-07');
            // Friday 13 to Monday 16 November: 3 days spanning a weekend.
            const r1 = await rental('R1 weekend', '2026-11-13', '2026-11-16', '40', '50');
            // Tuesday 17 to Wednesday 18: 1 day, billed the 2-day minimum.
            const r2 = await rental('R2 minimum', '2026-11-17', '2026-11-18', '40', '50');
            let first = '';
            await t.test('R1: each line is exact: an edge weight takes the band starting there, sheet B prices its own rows, formulas give the quantity and price, half-even once; issue posts exactly the lines', async () => {
                first = await invoice(acme, '2026-11-01', '2026-11-30', 'November');
                strict_1.default.equal((await press(first)).drafted, 7);
                strict_1.default.deepEqual(await shown(first), [
                    // 100 x 0.90 (the band that starts at 100, not 1.20).
                    // The discount is Acme's 10%, read from the client record.
                    ['R1 weekend', '135.00'], // 3 days x (50 - 10%)
                    ['R2 minimum', '72.00'], // 2 days (minimum) x (40 - 10%)
                    ['S1 edge', '90.00'],
                    ['S2 sheet B', '109.99'], // 99.99 x 1.10 = 109.989
                    ['S3 half even', '225.40'], // 250.45 x 0.90 = 225.405
                    ['T1 123.4 mi', '185.10'], // 123.4 x 1.50
                    ['T2 edge 100 mi', '150.00'], // 100 x 1.50 (edge)
                ]);
                strict_1.default.equal(await issue(first, '967.49'), 'succeeded');
                strict_1.default.deepEqual(await journal(first), [
                    [role('receivable'), 'D', '96749'],
                    [role('revenue'), 'C', '96749'],
                ]);
            });
            await t.test('R2: a re-press and a second invoice for the same period bill nothing again', async () => {
                const again = await invoice(acme, '2026-11-01', '2026-11-30', 'Again');
                strict_1.default.match(await refusal(again), /Nothing new to collect for this customer and period\./u);
                strict_1.default.deepEqual(await lines(again), []);
                for (const id of [s1, s2, s3, t1, t2, r1, r2])
                    strict_1.default.equal(await live(id), 1, 'each record is billed once');
            });
            await t.test("R3: another company's rate rows are never read", async () => {
                const second = (0, node_crypto_1.randomUUID)();
                succeeded(await world.invoke('legal_entity_create', {
                    recordId: second,
                    values: {
                        [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'RATED-B',
                        [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                        [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                    },
                }));
                // The same sheet in the other company, cheaper, and a zone
                // only it prices.
                await freight('Z1', 'A', '0', '0.01', second);
                await freight('Z1', 'A', '100', '0.02', second);
                await freight('Z7', 'A', '0', '0.03', second);
                // A band only the other company starts, below 120 kg: read
                // here it would price S4 at 0.05 (6.00), not 0.90.
                await freight('Z1', 'A', '110', '0.05', second);
                const s4 = await shipment('S4 own company', acme, 'Z1', 'A', '120', '2026-10-10');
                const october = await invoice(acme, '2026-10-01', '2026-10-31', 'October');
                strict_1.default.equal((await press(october)).drafted, 1);
                strict_1.default.deepEqual(await shown(october), [['S4 own company', '108.00']], '120 x 0.90 from this company’s sheet, never 0.02');
                strict_1.default.equal(await live(s4), 1);
                await shipment('S7 other zone', beta, 'Z7', 'A', '5', '2026-10-11');
                const betaOctober = await invoice(beta, '2026-10-01', '2026-10-31', 'Beta October');
                strict_1.default.match(await refusal(betaOctober), /has no rate in the rate table for its value/u, "a zone priced only by another company's table is not priced here");
            });
            await t.test('R4: a value no band covers is refused by name and nothing is drafted', async () => {
                await shipment('S5 no zone', acme, 'Z5', 'A', '10', '2026-09-10');
                await shipment('S6 priced', acme, 'Z1', 'A', '10', '2026-09-11');
                const september = await invoice(acme, '2026-09-01', '2026-09-30', 'September');
                strict_1.default.match(await refusal(september), /S5 no zone \(shipment\) has no rate in the rate table for its value; add a band that covers it\./u);
                strict_1.default.deepEqual(await lines(september), [], 'nothing drafted');
            });
            await t.test('R5: a changed rate does not reprice the issued invoice; the next invoice reads the new rate', async () => {
                const before = await shown(first);
                succeeded(await world.invoke('custom_freight_rate_update', {
                    recordId: edgeRow,
                    expectedRevision: await revision(r.freightRate, edgeRow),
                    patch: { [f('freight_rate_per_kg')]: '5' },
                }));
                strict_1.default.deepEqual(await shown(first), before, 'the issued lines');
                strict_1.default.deepEqual(await journal(first), [
                    [role('receivable'), 'D', '96749'],
                    [role('revenue'), 'C', '96749'],
                ]);
                await shipment('S8 new rate', acme, 'Z1', 'A', '100', '2026-08-10');
                const august = await invoice(acme, '2026-08-01', '2026-08-31', 'August');
                strict_1.default.equal((await press(august)).drafted, 1);
                strict_1.default.deepEqual(await shown(august), [
                    ['S8 new rate', '500.00'],
                ]);
                strict_1.default.deepEqual(await shown(first), before, 'pressing another invoice leaves the issued lines as issued');
                strict_1.default.equal(await live(s1), 1, 'the issued record keeps its one live row');
            });
            const setRate = async (perKg) => succeeded(await world.invoke('custom_freight_rate_update', {
                recordId: edgeRow,
                expectedRevision: await revision(r.freightRate, edgeRow),
                patch: { [f('freight_rate_per_kg')]: perKg },
            }));
            await t.test('R6: a draft follows the rate table until it is issued; after issue a changed rate never reprices it', async () => {
                const s10 = await shipment('S10 July', acme, 'Z1', 'A', '100', '2026-07-10');
                const july = await invoice(acme, '2026-07-01', '2026-07-31', 'July');
                strict_1.default.equal((await press(july)).drafted, 1);
                strict_1.default.deepEqual(await shown(july), [['S10 July', '500.00']]);
                await setRate('6');
                const again = await press(july);
                strict_1.default.deepEqual([again.withdrawn, again.drafted], [1, 1], 'a re-press reprices the draft from the current table');
                strict_1.default.deepEqual(await shown(july), [['S10 July', '600.00']]);
                strict_1.default.equal(await issue(july, '600.00'), 'succeeded');
                await setRate('7');
                strict_1.default.match(await refusal(july), /only fills a draft invoice; this one is issued or void\./u);
                const later = await invoice(acme, '2026-07-01', '2026-07-31', 'July again');
                strict_1.default.match(await refusal(later), /Nothing new to collect for this customer and period\./u);
                strict_1.default.deepEqual(await shown(july), [['S10 July', '600.00']], 'an issued invoice never reprices');
                strict_1.default.deepEqual(await journal(july), [
                    [role('receivable'), 'D', '60000'],
                    [role('revenue'), 'C', '60000'],
                ]);
                strict_1.default.equal(await live(s10), 1);
            });
            await t.test('R7: two record types priced from one rate table read their own price column and keys in one press', async () => {
                // Sheet X of zone Z1: Per kg 1.00, Express per kg 3.00.
                await freight('Z1', 'X', '0', '1', agent_world_js_1.COMPANY, '3');
                await shipment('S11 standard', acme, 'Z1', 'X', '50', '2026-06-10');
                const express = await create('express_shipment', {
                    [f('express_shipment_name')]: 'E1 express',
                    [f('express_shipment_currency')]: 'CAD',
                    [f('express_shipment_zone')]: 'Z1',
                    [f('express_shipment_service')]: 'X',
                    [f('express_shipment_weight')]: '50',
                    [f('express_shipment_shipped_on')]: '2026-06-11',
                }, { [r.expressClient]: acme });
                await finish('express_shipment', express);
                const june = await invoice(acme, '2026-06-01', '2026-06-30', 'June');
                strict_1.default.equal((await press(june)).drafted, 2);
                strict_1.default.deepEqual(await shown(june), [
                    ['E1 express', '150.00'], // 50 x Express per kg 3.00
                    ['S11 standard', '50.00'], // 50 x Per kg 1.00
                ], 'each type is priced from its own column and keys of the one table');
            });
            await t.test("R8: another company's records and another company's linked price never reach this company's invoice", async () => {
                const second = (await pool.query(`SELECT record_id::text AS id FROM ${tableOf(`${agent_world_js_1.NS}:entity.legal_entity`)}
                    WHERE tenant_id=$1 AND ${col(`${agent_world_js_1.NS}:entity.legal_entity`, `${agent_world_js_1.NS}:field.legal_entity_code`)} = 'RATED-B'`, [tenant])).rows[0].id;
                const priceList = (name, price, company) => create('price_list', {
                    [f('price_list_name')]: name,
                    [f('price_list_visit_price')]: price,
                }, {}, company);
                const visit = async (name, list, company) => {
                    const id = await create('visit', {
                        [f('visit_name')]: name,
                        [f('visit_currency')]: 'CAD',
                        [f('visit_hours')]: '2',
                        [f('visit_visited_on')]: '2026-05-10',
                    }, { [r.visitClient]: acme, [r.visitPriceList]: list }, company);
                    await finish('visit', id);
                    return id;
                };
                const theirs = await priceList('Theirs', '99', second);
                const elsewhere = await visit('V1 other company', theirs, second);
                const may = await invoice(acme, '2026-05-01', '2026-05-31', 'May');
                strict_1.default.match(await refusal(may), /Nothing new to collect for this customer and period\./u, "another company's record is never collected here");
                strict_1.default.equal(await live(elsewhere), 0);
                // A record of this company can never link to the other
                // company's price list: the storage refuses the link itself
                // (a company-scoped foreign key), so the press's company join
                // on a linked price is a second guard that cannot be reached.
                const ours = await priceList('Ours', '40', agent_world_js_1.COMPANY);
                const v2 = await visit('V2 our company', ours, agent_world_js_1.COMPANY);
                await strict_1.default.rejects(pool.query(`UPDATE ${tableOf(r.visit)} SET ${rel(r.visitPriceList)} = $3 WHERE tenant_id=$1 AND record_id=$2`, [tenant, v2, theirs]), /violates foreign key constraint/u, "a link to another company's price list is refused by the storage");
                strict_1.default.equal((await press(may)).drafted, 1);
                strict_1.default.deepEqual(await shown(may), [['V2 our company', '80.00']], '2 h x 40.00 from this company’s price list');
            });
            await t.test("R9: the customer's discount is read from the customer at each press: a draft follows it until it is issued, and an issued invoice never reprices", async () => {
                const setDiscount = async (percent) => succeeded(await world.invoke('custom_client_update', {
                    recordId: acme,
                    expectedRevision: await revision(r.client, acme),
                    patch: { [f('client_discount_percent')]: percent },
                }));
                // Tuesday 7 to Thursday 9 April: 2 days at 40, Acme at 10%.
                const r9 = await rental('R9 April', '2026-04-07', '2026-04-09', '40', '50');
                const april = await invoice(acme, '2026-04-01', '2026-04-30', 'April');
                strict_1.default.equal((await press(april)).drafted, 1);
                strict_1.default.deepEqual(await shown(april), [['R9 April', '72.00']]);
                // Acme's discount changes; the rental is not touched.
                await setDiscount('15');
                const stored = (await pool.query(`SELECT ${col(r.rental, f('rental_customer_discount'))}::text AS copy
                     FROM ${tableOf(r.rental)} WHERE tenant_id=$1 AND record_id=$2`, [tenant, r9])).rows[0].copy;
                strict_1.default.equal(Number(stored), 10, 'the rental still stores the discount of its last save');
                const again = await press(april);
                strict_1.default.deepEqual([again.withdrawn, again.drafted], [1, 1], "a re-press reprices the draft from the customer's current discount");
                strict_1.default.deepEqual(await shown(april), [['R9 April', '68.00']], '2 days x (40 less 15%), not the 10% the rental stored');
                strict_1.default.equal(await issue(april, '68.00'), 'succeeded');
                await setDiscount('20');
                strict_1.default.match(await refusal(april), /only fills a draft invoice; this one is issued or void\./u);
                const later = await invoice(acme, '2026-04-01', '2026-04-30', 'April again');
                strict_1.default.match(await refusal(later), /Nothing new to collect for this customer and period\./u);
                strict_1.default.deepEqual(await shown(april), [['R9 April', '68.00']], 'the discount is frozen at issue');
                strict_1.default.deepEqual(await journal(april), [
                    [role('receivable'), 'D', '6800'],
                    [role('revenue'), 'C', '6800'],
                ]);
                await setDiscount('10');
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
