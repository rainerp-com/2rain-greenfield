"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-249 (estimate 397 s)
/**
 * COST-OBJECT-SOURCES-1: a part taken from stock counts on the record it was
 * taken for. An owner-built record type, marked as a cost object, takes its
 * lines from stock with cost and declares `costObjectLink: 'record'`. The
 * take's cost-of-sales line stores the record (at the cost the inventory
 * engine froze), a put back reverses it on the same record, and the record's
 * own panel shows it once, as parts. Without stock accounting nothing posts
 * and the panel counts the part as not included.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const planner_map_fixture_js_1 = require("../helpers/planner-map-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
const builder_fulfillment_js_1 = require("../helpers/builder-fulfillment.js");
const builder_stock_books_js_1 = require("../helpers/builder-stock-books.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const POSTED = 'northstar.costing:source.posted';
/** The posted part of the margin panel, as the page draws it. */
const drawn = (report) => (0, record_part_pages_js_1.drawnByDefault)((0, costing_js_1.costAnswers)({
    record: { values: {}, costObjectProfitAndLoss: report },
    typeLabel: () => undefined,
    linkLabel: () => undefined,
    ownLabel: 'Job',
}));
const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const party = ns + 'entity.party';
/** The Builder's "lines take stock with cost" record type, marked as a cost
 * object, whose take records its cost on the record. */
function application(enrolled) {
    const drafted = index_js_1.CustomizationPatchSchema.parse((0, index_js_1.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, ns + 'entity.location', 'Outgoing requests', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: party },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
    }));
    strict_1.default.equal(drafted.kind, 'changeSet');
    const members = drafted.patches;
    const at = members.findIndex((m) => m.kind === 'declareLineStock');
    strict_1.default.ok(at > 0, 'the Builder drafted no line stock');
    strict_1.default.equal(members[at].costing, 'withCost');
    const change = index_js_1.CustomizationPatchSchema.parse({
        ...drafted,
        patches: [
            ...members.slice(0, at),
            {
                kind: 'declareJournalCostObject',
                entityId: entity,
                scope: 'line',
                relationId: ns + 'relation.custom_journal_outgoing_request',
                operationId: ns + 'operation.bookkeeping_draft_post',
            },
            { ...members[at], costObjectLink: 'record' },
            ...members.slice(at + 1),
        ],
    });
    const configured = (0, index_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, index_js_1.preparePatchForRecording)(change)], undefined, true);
    strict_1.default.ok(configured.status === 'applied', JSON.stringify(configured.status === 'applied' ? null : configured));
    const issue = configured.authored.operations.find((o) => o.documentPosting?.effect === 'issue' &&
        String(o.operationId).includes(source))?.documentPosting;
    strict_1.default.ok(issue?.costObjectLink, 'the issue does not name its record');
    strict_1.default.equal(issue.costObjectLink, issue.roles.costObject);
    return (0, line_totals_fixture_js_1.rentalApplication)(enrolled ? (0, builder_stock_books_js_1.withReceiptBooks)(configured.authored) : configured.authored, (0, index_js_1.customPermissionBindings)(configured.authored));
}
async function journey(enrolled, run, 
// COST-OBJECT-SOURCES-2: retire the cost of sales account just before the
// take is confirmed, so its journal is held (missingMap).
hold = false) {
    const compiledApplication = application(enrolled);
    await (0, postgres_js_1.withEphemeralPostgres)('stock-issue-cost-object', async ({ pool, connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const tenantSlug = 'stock-issue-cost-object';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const scope = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (v) => [v.tenantId, v.environmentId, agent_world_js_1.COMPANY]);
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            const invoke = async (...args) => {
                const r = await world.invoke(...args);
                strict_1.default.equal(r.outcome, 'succeeded', args[0] + JSON.stringify(r));
                return r;
            };
            const location = (0, node_crypto_1.randomUUID)();
            await invoke('location_create', {
                recordId: location,
                relations: {},
                values: {
                    [ns + 'field.location_code']: 'MAIN',
                    [ns + 'field.location_name']: 'Main',
                    [ns + 'field.location_type']: ns + 'option.warehouse',
                },
            });
            const customer = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId: customer,
                values: {
                    [ns + 'field.party_number']: 'C-01',
                    [ns + 'field.party_name']: 'Account A',
                    [ns + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            const product = (0, node_crypto_1.randomUUID)();
            await invoke('item_create', {
                recordId: product,
                relations: {},
                values: {
                    [ns + 'field.item_sku']: 'UNIT-1',
                    [ns + 'field.item_name']: 'Sample',
                    [ns + 'field.item_base_unit']: 'EA',
                },
            });
            const { recordId } = await world.create(source, { name: 'Job 1', currency: 'CAD' }, { customer, location });
            const { recordId: requestLine } = await world.create(source + '_lines', {
                line_number: '1',
                description: 'Part',
                requested: '6',
                charge: '33.06',
            }, { parent: recordId, product });
            await invoke(source + '_action_open', {
                recordId,
                expectedRevision: 1,
            });
            const books = enrolled
                ? await (0, builder_stock_books_js_1.enrolBuilderBooks)(pool, scope, false)
                : undefined;
            const principal = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (v) => v.principalId);
            const scoped = async (fn, as = principal) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [scope[0], scope[1], as]);
                    const result = await fn(db);
                    await db.query('COMMIT');
                    return result;
                }
                catch (error) {
                    await db.query('ROLLBACK');
                    throw error;
                }
                finally {
                    db.release();
                }
            };
            const costAccount = (active) => scoped(async (db) => {
                await db.query(`SELECT north_star_internal.ledger_put_account($1,cost_account,'5000','northstar.ledger:role.cost_of_sales','5000',$2)
                 FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=($3,$4,$1)`, [agent_world_js_1.COMPANY, active, scope[0], scope[1]]);
            });
            const { returnStock } = await (0, builder_fulfillment_js_1.fulfillRequest)(world, pool, scope, source, recordId, requestLine, product, location, true, books, {
                product: 'Sample (UNIT-1)',
                location: 'Main (MAIN)',
                record: 'Job 1',
            }, hold ? { beforeIssue: () => costAccount(false), held: true } : {});
            if (hold)
                await costAccount(true);
            const panel = async () => (await world.read(source, recordId)).costObjectProfitAndLoss;
            const archiveRefused = async () => {
                await strict_1.default.rejects(world.invoke(source + '_archive', {
                    recordId,
                    expectedRevision: (await world.read(source, recordId)).revision,
                }), /record has active dependent records/u, 'a record with taken stock was archived');
                strict_1.default.equal((await world.read(source, recordId)).archived, false);
            };
            const republish = async () => {
                const before = await activeRelease(pool, scope);
                const opened = await (0, composition_root_js_1.openCustomizeService)({
                    compiledApplication,
                    databaseUrl,
                    tenantSlug,
                });
                try {
                    await (0, planner_map_fixture_js_1.activateMapFixtureChange)(opened.service, {
                        kind: 'addRecordType',
                        companyOwnership: 'entityOwned',
                        label: 'Shelf note',
                        fields: [{ type: 'text', label: 'Name', required: true }],
                    });
                }
                finally {
                    await opened.close();
                }
                strict_1.default.notEqual(await activeRelease(pool, scope), before, 'no new release was published');
            };
            await run({
                pool,
                scope,
                recordId,
                panel,
                returnStock,
                world,
                scoped,
                archiveRefused,
                republish,
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
const activeRelease = async (pool, scope) => (await pool.query('SELECT release_id::text AS release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', scope.slice(0, 2))).rows[0].release;
/** Every stock journal line of the company, with the record it names. */
const stockLines = async (pool, scope) => (await pool.query(`SELECT x.reason_code AS reason,l.role_id AS role,l.side,l.amount::text AS amount,s.members AS member
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
         LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
           (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3) AND x.reason_code IN ('stock.shipment','stock.shipmentMirror','stock.release')
        ORDER BY x.entry_number,l.line_number`, scope)).rows;
(0, node_test_1.default)('a take with stock accounting records its cost on its record, once, and a put back reverses it there', { timeout: 900_000 }, async (t) => {
    await journey(true, async ({ pool, scope, recordId, panel, returnStock, archiveRefused, republish, scoped, }) => {
        const member = [
            { dimensionId: 'costObject', entityId: entity, recordId },
        ];
        const asset = 'northstar.ledger:role.inventory_asset';
        const cost = 'northstar.ledger:role.cost_of_sales';
        await t.test('the take stores its record on the cost line', async () => {
            strict_1.default.deepEqual(await stockLines(pool, scope), [
                {
                    reason: 'stock.shipment',
                    role: cost,
                    side: 'D',
                    amount: '1500',
                    member,
                },
                {
                    reason: 'stock.shipment',
                    role: asset,
                    side: 'C',
                    amount: '1500',
                    member: null,
                },
            ], 'the cost line lost its record');
        });
        await t.test('the panel counts the part once, as parts', async () => {
            const pl = await panel();
            strict_1.default.equal(pl.status, 'available', JSON.stringify(pl));
            strict_1.default.deepEqual([pl.totals, pl.partsNotIncluded, pl.sources], [
                [
                    {
                        currency: 'CAD',
                        revenue: '0.00',
                        parts: '15.00',
                        otherCost: '0.00',
                        cost: '15.00',
                        margin: '-15.00',
                    },
                ],
                0,
                ['stock'],
            ], 'the panel counted a part twice or left it out');
            const html = drawn(pl);
            strict_1.default.match(html, /the cost of parts taken from stock for it/u);
            strict_1.default.deepEqual((0, record_part_pages_js_1.knownRows)(html, POSTED), [
                ['CAD', '0.00', '15.00', '0.00', '15.00', '-15.00'],
            ]);
            strict_1.default.match(html, />Stock taken<\/td>/u);
        });
        await t.test('FREIGHT-COST-1: a later cost of the goods taken counts on the record they were taken for', async () => {
            const { rows } = await pool.query(`SELECT b.asset_account AS asset,s.cost_account AS cost,m.movement_id AS movement,m.quantity_delta::text AS quantity,
                  (SELECT -sum(o.quantity_delta) FROM platform.inventory_movement_facts o WHERE o.item_id=m.item_id AND o.effect='issue')::text AS out
                 FROM platform.stock_accounting_companies b JOIN platform.stock_cost_of_sales_accounts s USING (tenant_id,environment_id,company_id)
                 JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id) WHERE m.effect='receipt'`);
            strict_1.default.equal(rows.length, 1);
            const costs = await (0, stock_cost_world_js_1.stockCosts)({ pool, scope: { t: scope[0], e: scope[1] } }, {
                scoped,
                accounts: {
                    asset: rows[0].asset,
                    cost: rows[0].cost,
                    clearing: (0, node_crypto_1.randomUUID)(),
                },
                account: (db, id, code, role, active = true) => db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)', [
                    agent_world_js_1.COMPANY,
                    id,
                    code,
                    'northstar.ledger:role.' + role,
                    active,
                ]),
            });
            const bill = await costs.bill(1000);
            // The part of 10.00 that went with the goods taken, in cents.
            const gone = Math.round((1000 * Number(rows[0].out)) / Number(rows[0].quantity));
            strict_1.default.ok(gone > 0 && gone < 1000, JSON.stringify(rows));
            const added = await costs.add(bill, {
                amount: '10',
                split: 'value',
                receipts: rows[0].movement,
            });
            const parts = async () => (await panel()).totals.map((x) => x.parts);
            // Read, then undone: the tests after this one find no later cost.
            const reached = await parts();
            await costs.undo(bill, added.id);
            strict_1.default.deepEqual([added.plan.gone, reached], [
                [{ entity, record: recordId, amount: String(gone) }],
                [((1500 + gone) / 100).toFixed(2)],
            ], 'the later cost did not reach the record');
            strict_1.default.deepEqual(await parts(), ['15.00']);
        });
        await t.test('a put back reverses the cost on the same record', async () => {
            // COST-OBJECT-SOURCES-2 (review M2): another design is published
            // between the take and the put back; the put back mirrors the
            // original entry, record included. The record itself cannot be
            // archived while its taken stock stays on it (the slips are its
            // dependents and nobody archives a slip by hand), so a put back
            // never meets an archived record.
            await archiveRefused();
            await republish();
            await returnStock();
            strict_1.default.deepEqual((await stockLines(pool, scope)).slice(2), [
                {
                    reason: 'stock.shipmentMirror',
                    role: cost,
                    side: 'C',
                    amount: '1500',
                    member,
                },
                {
                    reason: 'stock.shipmentMirror',
                    role: asset,
                    side: 'D',
                    amount: '1500',
                    member: null,
                },
            ], 'the return credited another record');
            const pl = await panel();
            strict_1.default.deepEqual([
                pl.totals.map((x) => [x.parts, x.cost]),
                pl.postings.map((p) => [
                    p.source,
                    p.side,
                    p.amount,
                ]),
                pl.partsNotIncluded,
            ], [
                [['0.00', '0.00']],
                [
                    ['stock', 'debit', '15.00'],
                    ['stock', 'debit', '6.00'],
                    ['stock', 'credit', '6.00'],
                    ['stock', 'credit', '15.00'],
                ],
                0,
            ], 'the put back did not net the part on its record');
        });
    });
});
(0, node_test_1.default)('without stock accounting a take posts nothing and the panel says its part cost is not included', { timeout: 900_000 }, async () => {
    await journey(false, async ({ pool, scope, panel, returnStock }) => {
        strict_1.default.deepEqual(await stockLines(pool, scope), [], 'a take posted');
        const pl = await panel();
        strict_1.default.equal(pl.status, 'available', JSON.stringify(pl));
        strict_1.default.deepEqual([pl.totals, pl.partsNotIncluded], [[], 1], 'the panel did not count the part as not included');
        strict_1.default.match(drawn(pl), /1 part line taken from stock for this record has no cost here/u);
        // COST-OBJECT-SOURCES-2 (review L1): a put back is not a part taken,
        // and the take it reverses is no longer out on the record.
        await returnStock();
        const back = await panel();
        strict_1.default.deepEqual([back.totals, back.partsNotIncluded, back.putBacksWaiting], [[], 0, 0], 'a put back counted as a part taken');
        strict_1.default.doesNotMatch(drawn(back), /costing:source\.posted"/u);
    });
});
(0, node_test_1.default)('a held take posts on its record only for a releaser who may read it, beside the record’s other cost', { timeout: 900_000 }, async (t) => {
    await journey(true, async ({ pool, scope, recordId, panel, scoped, archiveRefused }) => {
        const member = [
            { dimensionId: 'costObject', entityId: entity, recordId },
        ];
        const held = async () => (await pool.query(`SELECT o.transaction_id AS tx,o.hold_reason AS reason,
                 (SELECT max(m.effective_at) FROM platform.inventory_movement_facts m
                   WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(o.tenant_id,o.environment_id,o.company_id,o.transaction_id))::text AS at
                 FROM platform.stock_accounting_outcomes o
                WHERE (o.tenant_id,o.environment_id,o.company_id)=($1,$2,$3) AND o.disposition='held'
                  AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
                    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(o.tenant_id,o.environment_id,o.company_id,o.transaction_id))`, scope)).rows;
        const release = (tx, at, as) => scoped((db) => db.query('SELECT north_star_internal.stock_release_hold($1,$2,$3::timestamptz) AS entry', [agent_world_js_1.COMPANY, tx, at]), as);
        await t.test('the take waits without a journal', async () => {
            const [hold] = await held();
            strict_1.default.equal(hold?.reason, 'missingMap', JSON.stringify(hold));
            strict_1.default.deepEqual(await stockLines(pool, scope), []);
            const pl = await panel();
            strict_1.default.deepEqual([pl.totals, pl.partsNotIncluded], [[], 1], 'a held take was counted, or not said');
        });
        await t.test('released by a person who may not read its record, it is refused in plain words and nothing posts', async () => {
            // The review's archived job: a record with taken stock cannot be
            // archived, so the reachable case is a releaser without read on
            // the record (or a type no longer marked a cost object).
            await archiveRefused();
            const [hold] = await held();
            strict_1.default.ok(hold, 'the take was no longer held');
            const refusal = await release(hold.tx, hold.at, (0, node_crypto_1.randomUUID)()).then(() => undefined, (error) => error);
            strict_1.default.match(String(refusal?.message), /^ledger\.costObjectUnavailable$/u, 'the held take posted without its record');
            const said = (0, inventory_posting_service_js_1.translateInventoryPostingError)(refusal);
            strict_1.default.match(said.message, /archived.*Restore the record or ask for access to it, then try again/u);
            strict_1.default.deepEqual(await stockLines(pool, scope), []);
            strict_1.default.equal((await held()).length, 1, 'the hold was lost');
        });
        await t.test('released by a person who may read it, the cost posts on the record', async () => {
            const [hold] = await held();
            strict_1.default.ok(hold, 'the take was no longer held');
            await release(hold.tx, hold.at);
            strict_1.default.deepEqual(await stockLines(pool, scope), [
                {
                    reason: 'stock.release',
                    role: 'northstar.ledger:role.cost_of_sales',
                    side: 'D',
                    amount: '1500',
                    member,
                },
                {
                    reason: 'stock.release',
                    role: 'northstar.ledger:role.inventory_asset',
                    side: 'C',
                    amount: '1500',
                    member: null,
                },
            ], 'the released take lost its record');
            strict_1.default.deepEqual(await held(), []);
        });
        await t.test('parts and other cost on one record add up to its cost', async () => {
            // A manual journal names the same record: an expense of 7.00.
            await scoped(async (db) => {
                const account = {};
                for (const [code, kind] of [
                    ['1000', 'cash'],
                    ['6000', 'expense'],
                ]) {
                    account[code] = (0, node_crypto_1.randomUUID)();
                    await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [
                        agent_world_js_1.COMPANY,
                        account[code],
                        code,
                        'northstar.ledger:role.' + kind,
                    ]);
                }
                await db.query(`SELECT north_star_internal.ledger_write_entry(p.release_id,$1,'manual',jsonb_build_object('civil',current_date::text),'CAD',$2,$3,NULL)
                   FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($4,$5)`, [
                    agent_world_js_1.COMPANY,
                    JSON.stringify([
                        {
                            accountId: account['6000'],
                            side: 'D',
                            amount: 700,
                            costObject: member[0],
                        },
                        { accountId: account['1000'], side: 'C', amount: 700 },
                    ]),
                    { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
                    scope[0],
                    scope[1],
                ]);
            });
            const pl = await panel();
            strict_1.default.equal(pl.status, 'available', JSON.stringify(pl));
            strict_1.default.deepEqual([pl.totals, pl.partsNotIncluded, pl.putBacksWaiting, pl.sources], [
                [
                    {
                        currency: 'CAD',
                        revenue: '0.00',
                        parts: '15.00',
                        otherCost: '7.00',
                        cost: '22.00',
                        margin: '-22.00',
                    },
                ],
                0,
                0,
                ['journal', 'stock'],
            ], 'parts and other cost did not partition the record’s cost');
            strict_1.default.deepEqual((0, record_part_pages_js_1.knownRows)(drawn(pl), POSTED), [
                ['CAD', '0.00', '15.00', '7.00', '22.00', '-22.00'],
            ]);
        });
    }, true);
});
