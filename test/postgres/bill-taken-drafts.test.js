"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-365 (estimate 323 s)
/**
 * BILL-TAKEN-1 beside HOURS-TO-BILL-1, on PostgreSQL, on one record whose
 * lines take stock and whose people clock time:
 *
 * - one job, one invoice: its goods and its time land on one draft, whichever
 *   button is pressed first;
 * - the owner moves the button that bills what was taken to another invoice
 *   type. Goods on a live draft of the first type are named with the way out;
 *   on a removed draft, or as a removed line, they are billable again, once;
 *   on an issued invoice they count until it is voided.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const taken_drafts_fixture_js_1 = require("../helpers/taken-drafts-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const STOCK = (0, index_js_1.deriveLineStockIds)(`${agent_world_js_1.NS}:entity.${taken_drafts_fixture_js_1.JOB}_lines`);
const SLIP = STOCK.slipEntityId.split(':entity.')[1];
const local = (operationId) => operationId.split(':operation.')[1];
(0, node_test_1.default)('what was taken shares one draft with time, and is never lost on a removed draft', async (t) => {
    const began = performance.now();
    const mark = (phase) => t.diagnostic(`${phase}: ${String(Math.round((performance.now() - began) / 1000))} s`);
    const { release: compile, taken } = (0, taken_drafts_fixture_js_1.takenDraftsApplication)();
    const release = compile();
    await (0, postgres_js_1.withEphemeralPostgres)('bill-taken-drafts', async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const tenantSlug = 'bill-taken-drafts';
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: release,
            databaseUrl,
            tenantSlug,
        });
        const s = await (0, time_billing_world_js_1.timeBillingWorld)(tenantSlug, release, Object.assign((0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, tenantSlug), {
            close: () => runtime.close(),
        }), false);
        const { w } = s;
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)({
            compiledApplication: release,
            databaseUrl,
            tenantSlug,
        });
        // The page reads what bills claim as the application's own login.
        const reader = new pg_1.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 1,
        });
        try {
            const publish = async (document) => {
                const drafted = await service.draft(taken(document), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const onto = (document) => `${taken_drafts_fixture_js_1.JOB}_${document.replace('custom_', '')}_generate`;
            const press = (job, operation) => s.press(taken_drafts_fixture_js_1.JOB, job, w.ana, operation);
            const refused = (job, document) => s.refusedPress(taken_drafts_fixture_js_1.JOB, job, w.ana, onto(document));
            const confirm = async (operationId, recordId) => {
                const { runtime: live } = w.world;
                const reviewed = await live.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => live.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
                const result = await live.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => live.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: reviewed.review.input,
                    confirmationGrant: reviewed.grant,
                    idempotencyKey: crypto.randomUUID(),
                }, live.operationMediation.issueInvocation(view, 'UI')));
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const location = await s.made('location', {
                code: 'STORE',
                name: 'Store',
                type: `${agent_world_js_1.NS}:option.warehouse`,
            });
            const product = await s.made('item', {
                sku: 'KIT-1',
                name: 'Kit',
                base_unit: 'EA',
            });
            {
                const opening = crypto.randomUUID();
                const at = new Date().toISOString();
                await w.world.create('inventory_transaction', {
                    actor_id: 'fixture',
                    effective_at: at,
                    recorded_at: at,
                    reason_code: 'SETUP',
                    reason_narrative: 'Opening balance',
                    source_id: opening,
                    source_type: 'inventoryTransaction',
                    state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
                    type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
                }, {}, opening);
                await w.world.create('inventory_transaction_line', {
                    item_id: product,
                    to_location_id: location,
                    line_number: '1',
                    quantity: '1000',
                    unit_id: 'EA',
                }, { transaction: opening });
                const post = 'inventory_transaction_post';
                if (await w.run('manager', async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, `${agent_world_js_1.NS}:operation.${post}`)))
                    await confirm(`${agent_world_js_1.NS}:operation.${post}`, opening);
                else
                    await s.invoke(post, { recordId: opening, expectedRevision: 1 });
            }
            let minute = 0;
            /** An open job for 10 at 5.00 that took them all. */
            const job = async (name) => {
                const recordId = await s.made(taken_drafts_fixture_js_1.JOB, { name, currency: 'CAD', rate: '90' }, { customer: s.customer, location });
                await s.made(`${taken_drafts_fixture_js_1.JOB}_lines`, {
                    line_number: '1',
                    description: 'Seal kit',
                    quantity: '10',
                    quote: '5',
                    charge: '50',
                }, { parent: recordId, product });
                await s.move(taken_drafts_fixture_js_1.JOB, recordId, 'open');
                await takeRest(recordId, `${name}/1`);
                return recordId;
            };
            const slipOf = async (slipName) => {
                const [slip] = await w.world.list(`${agent_world_js_1.NS}:query.${SLIP}_list`, {
                    fieldFilters: [
                        { fieldId: `${agent_world_js_1.NS}:field.${SLIP}_name`, value: slipName },
                    ],
                });
                return slip.recordId;
            };
            const takeRest = async (recordId, slipName) => {
                await s.invoke(local(STOCK.takeOperationId), { recordId });
                await confirm(STOCK.issueOperationId, await slipOf(slipName));
            };
            const removeLine = async (document, invoice) => {
                const [line] = await w.world.list(`${agent_world_js_1.NS}:query.${document}_lines_list`, {
                    parentScope: {
                        recordId: invoice,
                        relationId: `${agent_world_js_1.NS}:relation.${document}_lines_parent`,
                    },
                });
                await s.invoke(`${document}_lines_archive`, {
                    recordId: line.recordId,
                    expectedRevision: line.revision,
                });
            };
            mark('installed');
            await publish(taken_drafts_fixture_js_1.BILL);
            mark('the button bills onto the first type');
            // One job, one invoice, whichever button is first.
            const GOODS = onto(taken_drafts_fixture_js_1.BILL);
            for (const [name, order] of [
                ['Goods first', [GOODS, (0, time_billing_world_js_1.TIME)(taken_drafts_fixture_js_1.JOB)]],
                ['Time first', [(0, time_billing_world_js_1.TIME)(taken_drafts_fixture_js_1.JOB), GOODS]],
            ]) {
                const recordId = await job(name);
                await s.clocked(w.ben, taken_drafts_fixture_js_1.JOB, recordId, new Date(Date.UTC(2025, 1, 3, 8, minute)).toISOString(), 60);
                minute += 61;
                const drafts = [];
                for (const operation of order)
                    drafts.push((await press(recordId, operation)).documentId);
                strict_1.default.equal(new Set(drafts).size, 1, `${name}: one job got more than one invoice`);
                strict_1.default.deepEqual((await s.lines(drafts[0])).map(([, amount]) => amount).sort(), ['50.00', '90.00'], name);
            }
            mark('one draft for goods and time');
            // The world's own clock table is no part of any release, and a publish
            // that prepares storage refuses what it does not know.
            await w.admin.query(`CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE plpgsql VOLATILE
             SET search_path = pg_catalog, pg_temp AS $$ BEGIN RETURN clock_timestamp(); END $$;
           DROP TABLE public.time_test_clock`);
            const jobs = {};
            for (const name of [
                'Live',
                'Line gone',
                'Draft gone',
                'Issued',
                'Back',
            ]) {
                const id = await job(name);
                jobs[name] = { id, draft: (await press(id, GOODS)).documentId };
            }
            const [live, line, draft, issued, back] = Object.values(jobs);
            const sent = await s.issue(issued.draft, '50');
            strict_1.default.equal(sent.outcome, 'succeeded', JSON.stringify(sent));
            // Billed for 10, edited to 15, and the other 5 drafted on this type.
            const edited = await job('Edited');
            const first = (await press(edited, GOODS)).documentId;
            strict_1.default.equal((await s.issue(first, '50')).outcome, 'succeeded');
            const column = (field) => (0, storage_js_1.physicalNameFor)('column', `${agent_world_js_1.NS}:field.${taken_drafts_fixture_js_1.JOB}_lines_${field}`);
            const parent = (0, storage_js_1.physicalNameFor)('column', `${agent_world_js_1.NS}:relation.${taken_drafts_fixture_js_1.JOB}_lines_parent/target-record-id`);
            // The job closes its lines once it is open; an owner's own lifecycle
            // may not. The stored edit is made here directly.
            const changed = await w.admin.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', `${agent_world_js_1.NS}:entity.${taken_drafts_fixture_js_1.JOB}_lines`)}
              SET revision=revision+1, ${column('quantity')}=15, ${column('charge')}=75 WHERE ${parent}=$1`, [edited]);
            strict_1.default.equal(changed.rowCount, 1);
            await takeRest(edited, 'Edited/2');
            await press(edited, GOODS);
            strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            await publish(taken_drafts_fixture_js_1.SERVICE_INVOICE);
            mark('the button bills onto the second type');
            strict_1.default.equal(await refused(live.id, taken_drafts_fixture_js_1.SERVICE_INVOICE), 'Seal kit on Live: 10 EA taken on Live/1 is already on the draft customer bill of CAD 50.00 (it has no number yet) and is not billed here. Issue that draft, or remove the line there and press again. Nothing new to bill on Live.', 'the draft that holds the goods is not named');
            strict_1.default.match(await refused(edited, taken_drafts_fixture_js_1.SERVICE_INVOICE), /25\.00 is on the draft customer bill of CAD 25\.00 \(it has no number yet\); nothing more of it is to bill\. Nothing new to bill on Edited\.$/u, 'goods on a draft of another type are said to be still to bill');
            // The table of the page counts what a press would not bill again.
            const billed = async (recordId) => {
                const { runtime: now } = w.world;
                const [position] = await now.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(now.queryGateway, reader)(view, agent_world_js_1.COMPANY, {
                    entityId: `${agent_world_js_1.NS}:entity.${taken_drafts_fixture_js_1.JOB}`,
                    recordId,
                }));
                return position?.status === 'ready'
                    ? position.lines.map((l) => l.billed)
                    : position?.status;
            };
            strict_1.default.deepEqual(await billed(line.id), ['10']);
            for (const { draft: removed } of [line, draft, back])
                await removeLine(taken_drafts_fixture_js_1.BILL, removed);
            await s.invoke(`${taken_drafts_fixture_js_1.BILL}_archive`, {
                recordId: draft.draft,
                expectedRevision: await s.revisionOf(taken_drafts_fixture_js_1.BILL, draft.draft),
            });
            strict_1.default.deepEqual(await billed(line.id), ['0'], 'the page counts goods of a removed line as billed');
            for (const [name, { id }] of [
                ['Line gone', line],
                ['Draft gone', draft],
            ]) {
                const again = await press(id, onto(taken_drafts_fixture_js_1.SERVICE_INVOICE)).catch((error) => strict_1.default.fail(`goods were lost: ${String(error)}`));
                strict_1.default.deepEqual(again.notes, [
                    `Something taken for ${name} was on another draft bill that was removed, so it is free to bill again.`,
                ]);
                strict_1.default.deepEqual(await s.lines(again.documentId, taken_drafts_fixture_js_1.SERVICE_INVOICE), [
                    [`10 EA · ${name}/1`, '50.00'],
                ]);
                strict_1.default.equal(await refused(id, taken_drafts_fixture_js_1.SERVICE_INVOICE), `Nothing new to bill on ${name}.`, 'goods of a removed draft were billed twice');
            }
            const returned = await s.invoke(local(STOCK.putBackOperationId), {
                recordId: await slipOf('Back/1'),
            });
            await confirm(STOCK.returnOperationId, returned.readBack.recordId);
            strict_1.default.deepEqual((await press(back.id, onto(taken_drafts_fixture_js_1.SERVICE_INVOICE))).notes, [
                'Something taken for Back was on another draft bill that was removed.',
            ], 'goods that came back were called free to bill');
            strict_1.default.equal(await refused(issued.id, taken_drafts_fixture_js_1.SERVICE_INVOICE), 'Nothing new to bill on Issued.');
            await s.invoke(`${taken_drafts_fixture_js_1.BILL}_action_void`, {
                recordId: issued.draft,
                expectedRevision: await s.revisionOf(taken_drafts_fixture_js_1.BILL, issued.draft),
                arguments: {},
            });
            const freed = await press(issued.id, onto(taken_drafts_fixture_js_1.SERVICE_INVOICE));
            strict_1.default.deepEqual(await s.lines(freed.documentId, taken_drafts_fixture_js_1.SERVICE_INVOICE), [
                ['10 EA · Issued/1', '50.00'],
            ]);
            const size = await pool.query('SELECT round((pg_database_size(current_database())+(SELECT sum(size) FROM pg_ls_waldir()))/1048576.0)::text AS mb');
            t.diagnostic(`database and log: ${size.rows[0].mb} MB`);
            mark('done');
        }
        catch (error) {
            // Closing the runtime may hide it.
            t.diagnostic(String(error));
            throw error;
        }
        finally {
            await reader.end();
            await close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
