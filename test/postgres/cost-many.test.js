"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-374 (estimate 318 s)
/**
 * COST-MANY-1: more than one record type collects cost in one company.
 *
 * Requests collect cost first and take parts at cost. A later design adds
 * Visits, which collect cost and are invoiced, and lets Units collect cost.
 * Both types link to a unit; a request links to it twice.
 *
 * - The later design moves nothing: the request keeps its cost and lines.
 * - Each cost line names exactly one record, and what the records hold adds
 *   up to the cost of sales account.
 * - The unit's page shows both types by name, each once, beside its own
 *   figures, and looking posts nothing.
 * - Somebody who may not read a type, or its invoices, is told so: no 0.00.
 * - A put back that waits to post is said, and once a linked type does not
 *   collect cost it is named and the last line is no plain "Together".
 *
 * Every name is an example; no runtime code knows them.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const builder_fulfillment_js_1 = require("../helpers/builder-fulfillment.js");
const builder_stock_books_js_1 = require("../helpers/builder-stock-books.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const planner_map_fixture_js_1 = require("../helpers/planner-map-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const REQUEST = 'custom_outgoing_requests';
const VISIT = 'custom_visits';
const UNIT = 'custom_units';
const BILL = 'custom_customer_bill';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const document = (authored, label, over = {}) => {
    const change = (0, index_js_2.draftLinkedDocument)(authored, NS + 'entity.location', label, 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: NS + 'entity.party' },
        reference: { label: 'Product', target: NS + 'entity.item' },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
        ...over,
    });
    strict_1.default.ok(change, label + ' was not drafted');
    return change;
};
const link = (from, label) => ({
    kind: 'addLink',
    entity: NS + 'entity.' + from,
    label,
    target: NS + 'entity.' + UNIT,
    required: false,
});
/** The first design: units, and requests that alone collect cost. */
function first() {
    const change = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Units',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name', required: true }],
            },
            ...document(customization_fixture_js_1.firstPartyAuthored, 'Outgoing requests').patches,
            link(REQUEST, 'Unit'),
            link(REQUEST, 'Checked against'),
        ],
    };
    const applied = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(change))], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return (0, builder_stock_books_js_1.withReceiptBooks)(applied.authored);
}
/** The later design: a second type with its own costs and invoice. */
const second = (authored) => ({
    kind: 'changeSet',
    patches: [
        ...document(authored, 'Visits', {
            invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
        }).patches,
        link(VISIT, 'Unit'),
        { kind: 'declareJournalCostObject', entityId: NS + 'entity.' + UNIT },
    ],
});
(0, node_test_1.default)('COST-MANY-1: two record types collect cost, each once, and a linked record shows both', { timeout: 900_000 }, async (t) => {
    const authored = first();
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    await (0, postgres_js_1.withEphemeralPostgres)('cost-many', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'cost-many';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication,
            databaseUrl,
            tenantSlug,
            port: 0,
        });
        try {
            const { runtime } = app;
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const invoke = async (local, input) => {
                const result = await world.invoke(local, input);
                strict_1.default.equal(result.outcome, 'succeeded', local + JSON.stringify(result));
                return result;
            };
            const scope = await runtime.entry.run(manager, (view) => Promise.resolve([view.tenantId, view.environmentId, agent_world_js_1.COMPANY]));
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
                    [NS + 'field.party_number']: 'C-01',
                    [NS + 'field.party_name']: 'Account A',
                    [NS + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            const product = (0, node_crypto_1.randomUUID)();
            await invoke('item_create', {
                recordId: product,
                relations: {},
                values: {
                    [NS + 'field.item_sku']: 'UNIT-1',
                    [NS + 'field.item_name']: 'Sample',
                    [NS + 'field.item_base_unit']: 'EA',
                },
            });
            const { recordId: unit } = await world.create(UNIT, {
                name: 'Unit 1',
            });
            const work = async (type, name, requested, charge, links) => {
                const { recordId } = await world.create(type, { name, currency: 'CAD' }, { customer, location, ...links });
                const line = await world.create(type + '_lines', { line_number: '1', description: 'Part', requested, charge }, { parent: recordId, product });
                await invoke(type + '_action_open', {
                    recordId,
                    expectedRevision: 1,
                });
                return { recordId, line: line.recordId };
            };
            const request = await work(REQUEST, 'Request 1', '6', '33.06', {
                unit,
                checked_against: unit,
            });
            const books = await (0, builder_stock_books_js_1.enrolBuilderBooks)(pool, scope, false);
            await (0, builder_fulfillment_js_1.fulfillRequest)(world, pool, scope, REQUEST, request.recordId, request.line, product, location, true, books, {
                product: 'Sample (UNIT-1)',
                location: 'Main (MAIN)',
                record: 'Request 1',
            });
            /** Every cost line of the company and the records it names. */
            const costLines = async () => (await pool.query(`SELECT l.amount::text AS amount,s.members
                   FROM platform.ledger_lines l
                   LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                   JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.entry_id)
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
                    AND l.role_id='northstar.ledger:role.cost_of_sales'
                  ORDER BY x.entry_number,l.line_number`, scope)).rows;
            const named = (local, recordId) => [
                {
                    dimensionId: 'costObject',
                    entityId: NS + 'entity.' + local,
                    recordId,
                },
            ];
            const pl = async (local, recordId) => (await world.read(local, recordId)).costObjectProfitAndLoss;
            const before = await pl(REQUEST, request.recordId);
            strict_1.default.deepEqual((before?.totals).map((total) => total.cost), ['15.00']);
            strict_1.default.equal(await pl(UNIT, unit), undefined);
            // The later design, with the first type's cost already posted.
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                compiledApplication,
                databaseUrl,
                tenantSlug,
            });
            try {
                await (0, planner_map_fixture_js_1.activateMapFixtureChange)(opened.service, second(authored));
            }
            finally {
                await opened.close();
            }
            strict_1.default.deepEqual(await pl(REQUEST, request.recordId), before, 'a later design moved a cost that was already posted');
            strict_1.default.deepEqual(await costLines(), [
                { amount: '1500', members: named(REQUEST, request.recordId) },
            ]);
            // The second type takes one part and is invoiced.
            const visit = await work(VISIT, 'Visit 1', '1', '70', { unit });
            const stock = (0, index_js_2.deriveLineStockIds)(NS + 'entity.' + VISIT + '_lines');
            const local = (id) => id.slice((NS + 'operation.').length);
            await invoke(local(stock.takeOperationId), {
                recordId: visit.recordId,
            });
            const [slip] = await world.list(stock.slipEntityId.replace(':entity.', ':query.') + '_list');
            strict_1.default.ok(slip);
            await books.enable(stock.issueOperationId);
            const confirm = async (operationId, recordId, before) => {
                const reviewed = await runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
                await before?.();
                const done = await runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: reviewed.review.input,
                    confirmationGrant: reviewed.grant,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                }, runtime.operationMediation.issueInvocation(view, 'UI')));
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await confirm(stock.issueOperationId, slip.recordId);
            const invoice = (await invoke(VISIT + '_customer_bill_generate', {
                recordId: visit.recordId,
                expectedRevision: 2,
            })).capabilityResult.documentId;
            const { rows: today } = await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
            const dated = await invoke(BILL + '_update', {
                recordId: invoice,
                expectedRevision: (await world.read(BILL, invoice)).revision,
                patch: { [`${NS}field.${BILL}_document_date`]: today[0].day },
            });
            const lines = await world.list(`${NS}query.${BILL}_lines_list`, {
                parentScope: {
                    recordId: invoice,
                    relationId: `${NS}relation.${BILL}_lines_parent`,
                },
            });
            const issue = BILL + '_action_issue';
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, invoice);
            await invoke(issue, {
                recordId: invoice,
                expectedRevision: dated.readBack.revision,
                arguments: {
                    total: '70',
                    postingDigest,
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lines.map(({ recordId, revision }) => ({ recordId, revision }))),
                },
            });
            // One record per cost line, and nothing beside the account.
            const posted = await costLines();
            strict_1.default.deepEqual(posted, [
                { amount: '1500', members: named(REQUEST, request.recordId) },
                { amount: '250', members: named(VISIT, visit.recordId) },
            ], 'a cost line does not name exactly its own record');
            const cost = async (type, recordId) => ((await pl(type, recordId))?.totals).map((x) => x.cost);
            strict_1.default.deepEqual([
                await cost(REQUEST, request.recordId),
                await cost(VISIT, visit.recordId),
                await cost(UNIT, unit),
            ], [['15.00'], ['2.50'], []]);
            const books_ = async () => (await pool.query(`SELECT (SELECT count(*) FROM platform.ledger_entries)::int AS entries,
                        (SELECT count(*) FROM platform.ledger_lines)::int AS lines,
                        (SELECT count(*) FROM platform.inventory_movement_facts)::int AS moves,
                        (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='DENIED')::int AS denied`)).rows[0];
            /** The linked table of a page: its rows, then its words. */
            const linkedOf = async (type, recordId) => {
                const response = await fetch(`${app.baseUrl}/?surface=${NS}surface.${type}_detail&record=${recordId}&${NS}parameter.${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`, manager);
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html);
                const source = 'northstar.costing:source.with_linked_records';
                const part = (0, record_part_pages_js_1.knownHtml)(html, source);
                if (part === null)
                    return null;
                return {
                    rows: (0, record_part_pages_js_1.knownRows)(html, source),
                    words: part.replace(/<table[\s\S]*<\/table>/u, ''),
                };
            };
            const quiet = await books_();
            const shown = await linkedOf(UNIT, unit);
            t.diagnostic(JSON.stringify(shown));
            strict_1.default.deepEqual(shown?.rows, [
                ['This record', 'CAD', '0.00', '0.00', '0.00'],
                ['Outgoing requests (1)', 'CAD', '0.00', '15.00', '-15.00'],
                ['Visits (1)', 'CAD', '70.00', '2.50', '67.50'],
                ['Together', 'CAD', '70.00', '17.50', '52.50'],
            ], 'the unit does not show each linked record once');
            strict_1.default.match(shown.words, /stays on that record/u);
            // Nothing belongs here and is left out, and the page says the rule.
            strict_1.default.match(shown.words, /Outgoing requests: counts only records whose Checked against or Unit names this record\./u);
            strict_1.default.doesNotMatch(shown.words, /Left out:/u);
            // Nothing links to a request or a visit, so their pages say nothing.
            strict_1.default.equal(await linkedOf(REQUEST, request.recordId), null);
            strict_1.default.deepEqual(await books_(), quiet, 'looking wrote something');
            /** Runs with one permission taken from every role, then restored. */
            const without = async (permission, run) => {
                const id = `${NS}permission.${permission}`;
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text', [scope[0], scope[1], id]);
                strict_1.default.ok(revoked.rowCount, 'nobody held ' + id);
                try {
                    await run();
                }
                finally {
                    await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [scope[0], scope[1], id, revoked.rows.map((r) => r.role_id)]);
                }
            };
            await without(BILL + '_read', async () => {
                const hidden = await linkedOf(UNIT, unit);
                strict_1.default.deepEqual(hidden?.rows.slice(2), [
                    ['Visits (1)', 'CAD', 'Not shown', '2.50', 'Not shown'],
                    ['Together', 'CAD', 'Not shown', '17.50', 'Not shown'],
                ], 'an invoiced amount nobody may read is shown as a number');
                strict_1.default.match(hidden.words, /are not shown to you/u);
            });
            await without(REQUEST + '_read', async () => {
                const denied = (await books_()).denied;
                const hidden = await linkedOf(UNIT, unit);
                strict_1.default.deepEqual(hidden?.rows, [
                    ['This record', 'CAD', '0.00', '0.00', '0.00'],
                    ['Visits (1)', 'CAD', '70.00', '2.50', '67.50'],
                    ['Together', 'CAD', 'Not shown', 'Not shown', 'Not shown'],
                ], 'a sum leaves out records nobody may read without saying so');
                strict_1.default.match(hidden.words, /are not shown to you/u);
                strict_1.default.equal((await books_()).denied, denied, 'looking records a denied read');
            });
            strict_1.default.deepEqual(await linkedOf(UNIT, unit), shown);
            // A put back whose posting waits: the cost still holds the take.
            const back = await invoke(local(stock.putBackOperationId), {
                recordId: slip.recordId,
            });
            await books.enable(stock.returnOperationId);
            // Its cost account is closed once it was reviewed: the journal waits.
            await confirm(stock.returnOperationId, back.readBack.recordId, () => pool.query("UPDATE platform.ledger_accounts SET active=false WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND kind_role_id='northstar.ledger:role.cost_of_sales'", scope));
            const waiting = await linkedOf(UNIT, unit);
            strict_1.default.deepEqual(waiting?.rows, shown.rows);
            strict_1.default.match(waiting.words, /1 put back of stock taken for linked records is waiting to be posted\./u, 'a cost a waiting put back will lower is shown without saying so');
            // A last design: inspections name a unit and do not collect cost.
            const last = await (0, composition_root_js_1.openCustomizeService)({
                compiledApplication,
                databaseUrl,
                tenantSlug,
            });
            try {
                await (0, planner_map_fixture_js_1.activateMapFixtureChange)(last.service, {
                    kind: 'changeSet',
                    patches: [
                        {
                            kind: 'addRecordType',
                            label: 'Inspections',
                            companyOwnership: 'entityOwned',
                            fields: [{ type: 'text', label: 'Name', required: true }],
                        },
                        link('custom_inspections', 'Unit'),
                    ],
                });
            }
            finally {
                await last.close();
            }
            const partly = await linkedOf(UNIT, unit);
            strict_1.default.deepEqual(partly?.rows.at(-1), [
                'Together, of the records counted here',
                ...shown.rows.at(-1).slice(1),
            ], 'a total that leaves a linked type out reads as complete');
            strict_1.default.match(partly.words, /Left out: Inspections \(they link to this record but do not collect cost\)\./u);
            // MERGE-RECORDS-1: a unit merged away keeps what its finished
            // records cost, under its own name; the one that stayed gains none.
            for (const [type, recordId] of [
                [REQUEST, request.recordId],
                [VISIT, visit.recordId],
            ])
                await invoke(type + '_action_close', {
                    recordId,
                    expectedRevision: (await world.read(type, recordId)).revision,
                });
            const stays = (await world.create(UNIT, { name: 'Unit that stays' }))
                .recordId;
            const pair = {
                entityId: NS + 'entity.' + UNIT,
                duplicateId: unit,
                keepId: stays,
            };
            const costed = await costLines();
            const finished = [
                await world.read(REQUEST, request.recordId),
                await world.read(VISIT, visit.recordId),
            ];
            const merges = runtime.recordMerges;
            const seen = await runtime.entry.run(manager, (view) => merges.preview(view, pair));
            strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
            const merged = await runtime.entry.run(manager, (view) => merges.confirm(view, {
                ...pair,
                ...seen.confirmation,
                requestKey: (0, node_crypto_1.randomUUID)(),
            }));
            strict_1.default.equal(merged.kind, 'merged', JSON.stringify(merged));
            strict_1.default.deepEqual(await costLines(), costed, 'a merge moved a cost that was already posted');
            // Both records still say what they cost, and are as they were.
            strict_1.default.deepEqual([
                await cost(REQUEST, request.recordId),
                await cost(VISIT, visit.recordId),
            ], [['15.00'], ['2.50']]);
            strict_1.default.deepEqual([
                await world.read(REQUEST, request.recordId),
                await world.read(VISIT, visit.recordId),
            ], finished, 'a merge changed a finished record');
            const gained = (await linkedOf(UNIT, stays))?.rows ?? [];
            strict_1.default.ok(gained.every((row) => !/15\.00|2\.50/u.test(row.join(' '))), 'the unit that stayed counts what the other one cost');
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
