"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.END = exports.START = exports.FINISH = exports.DONE = exports.PARTS_USED = exports.VISIT = exports.FOLLOW = exports.REPAIR = void 0;
exports.stepActionsWorld = stepActionsWorld;
/**
 * STEPS-1 (c): one company whose Repair orders take parts from stock, make a
 * Follow up and are clocked on, whose Work orders are billed onto an invoice,
 * and whose Visits start and stop the clock of the person on the Repair order
 * they link to. Repair orders and Work orders show the hours clocked on them,
 * so every engine action below reads such a record back inside the action's
 * write (BATCH-263). Built with the change kinds an owner uses, drafted by the
 * functions the Customize form and the assistant share; the words are of the
 * tests only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
exports.REPAIR = (0, line_stock_fixture_js_1.ent)('repair_order');
exports.FOLLOW = (0, line_stock_fixture_js_1.ent)('follow_up');
exports.VISIT = (0, line_stock_fixture_js_1.ent)('visit');
exports.PARTS_USED = (0, line_stock_fixture_js_1.op)('repair_order_action_parts_used');
exports.DONE = (0, line_stock_fixture_js_1.op)('repair_order_action_done');
exports.FINISH = (0, line_stock_fixture_js_1.op)('work_order_action_finish');
exports.START = (0, line_stock_fixture_js_1.op)('visit_action_start');
exports.END = (0, line_stock_fixture_js_1.op)('visit_action_end');
async function stepActionsWorld(connection, pool, slug) {
    const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, slug);
    // The clock's two members, drafted as Customize drafts them.
    const drawn = (0, index_js_1.applyCustomizationPatches)((0, line_stock_fixture_js_1.base)(), [(0, line_stock_fixture_js_1.hostChange)()]);
    strict_1.default.equal(drawn.status, 'applied');
    const clock = (0, index_js_1.draftTimeEntries)(drawn.authored, { entityId: exports.REPAIR });
    const first = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Follow up',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            { kind: 'addLink', entity: exports.FOLLOW, label: 'Job', target: exports.REPAIR },
            {
                kind: 'addRecordType',
                label: 'Visit',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            { kind: 'addLink', entity: exports.VISIT, label: 'Job', target: exports.REPAIR },
            {
                kind: 'declareLifecycle',
                entity: exports.VISIT,
                initial: 'Planned',
                states: [
                    { label: 'Planned' },
                    { label: 'Started' },
                    { label: 'Ended', role: 'success' },
                ],
                transitions: [
                    { from: 'Planned', to: 'Started', label: 'Start' },
                    { from: 'Started', to: 'Ended', label: 'End' },
                ],
            },
            ...clock,
            ...(0, docgen_fixture_js_1.docgenBillTypes)().patches,
        ],
    };
    await w.ship(first);
    // The owner accepts the hours of both: a clock on Work orders too, and each
    // record shows what was clocked on it.
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), first];
    const shown = (0, index_js_1.applyCustomizationPatches)((0, line_stock_fixture_js_1.base)(), chain);
    strict_1.default.equal(shown.status, 'applied');
    await w.ship({
        kind: 'changeSet',
        patches: [
            ...(0, index_js_1.draftTimeEntries)(shown.authored, { entityId: docgen_fixture_js_1.DOCGEN_BILL.order }, chain),
            ...[exports.REPAIR, docgen_fixture_js_1.DOCGEN_BILL.order].map((entity) => ({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity,
                value: {
                    kind: 'total',
                    label: 'Own hours',
                    showOn: ['page'],
                    source: { kind: 'timeEntries' },
                },
            })),
        ],
    });
    const makeFollowUp = {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make follow up',
        source: exports.REPAIR,
        target: {
            kind: 'create',
            entity: exports.FOLLOW,
            backLink: (0, line_stock_fixture_js_1.rel)('follow_up_job'),
            header: [{ from: (0, line_stock_fixture_js_1.fld)('repair_order_name'), to: (0, line_stock_fixture_js_1.fld)('follow_up_name') }],
            repeat: 'eachPress',
        },
    };
    const bill = (0, docgen_fixture_js_1.billWorkOrder)();
    const target = bill.target;
    const { role, taxCode, ...lines } = target.lines;
    void role;
    void taxCode;
    await w.ship({
        kind: 'changeSet',
        patches: [makeFollowUp, { ...bill, target: { ...target, lines } }],
    });
    // Every step is one the form and the assistant offer from the catalogue.
    const offered = (await w.opened.service.targets()).linkedSteps ?? [];
    const choose = (entity, action, step, linkLabel = '') => {
        const target = offered.find((one) => one.entityId === entity);
        const choice = target?.steps.find((one) => one.operationLabel === step && one.linkLabel === linkLabel);
        strict_1.default.ok(choice, `${step} is not offered: ${JSON.stringify(target?.steps.map((s) => [s.operationLabel, s.linkLabel]))}`);
        return (0, index_js_1.draftLinkedStep)(offered, {
            kind: 'addLinkedStep',
            entity,
            action,
            operation: choice.operation,
            ...(choice.link ? { link: choice.link } : {}),
        });
    };
    const labels = (kind) => {
        const found = offered
            .flatMap(({ steps }) => steps)
            .find((one) => one.acts === kind);
        strict_1.default.ok(found, `${kind} is not offered`);
        return found.operationLabel;
    };
    await w.ship({
        kind: 'changeSet',
        patches: [
            choose(exports.REPAIR, 'Parts used', 'Make follow up'),
            choose(exports.REPAIR, 'Parts used', labels('makeSlip')),
            choose(exports.REPAIR, 'Done', 'Make follow up'),
            choose(docgen_fixture_js_1.DOCGEN_BILL.order, 'Finish', 'Bill work order'),
            choose(exports.VISIT, 'Start', labels('clockIn'), 'Job'),
            choose(exports.VISIT, 'End', labels('clockOut'), 'Job'),
        ],
    });
    await w.reloadPlan();
    const { runtime } = w.app;
    const [tenantId, environmentId, principalId] = await runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => [view.tenantId, view.environmentId, view.principalId]);
    // The person who clocks has a staff account linked to a worker.
    await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES ($1,$2,$3,$4,'Ana','ana@example.test','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
    const worker = (0, node_crypto_1.randomUUID)();
    await w.world.invoke('party_create', {
        recordId: worker,
        values: {
            'northstar.app:field.party_name': 'Ana, worker',
            'northstar.app:field.party_number': `W-${worker.slice(0, 8)}`,
        },
        relations: {},
    });
    await w.world.invoke('party_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            'northstar.app:field.party_role_kind': 'northstar.app:option.worker',
            'northstar.app:field.party_role_status': 'northstar.app:option.active',
        },
        relations: { 'northstar.app:relation.party_role_party': worker },
    });
    await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
     VALUES($1,$2,$3,'northstar.app:entity.party',$4,$3)`, [tenantId, environmentId, principalId, worker]);
    const review = (operationId, recordId) => runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY));
    const confirm = async (operationId, prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => {
        try {
            const result = await runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: prepared.input ?? null,
                idempotencyKey,
                confirmationGrant: prepared.grant ?? null,
            }, runtime.operationMediation.issueInvocation(view, 'UI')));
            return { outcome: 'done', result };
        }
        catch (error) {
            const { code, details, cause } = error;
            return {
                outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
                why: cause?.message ?? error.message,
            };
        }
    };
    const live = async (entityId, where, value) => (await pool.query(`SELECT record_id::text AS id FROM ${w.table(entityId)} WHERE ${where}=$1 AND archived_at IS NULL`, [value])).rows.map(({ id }) => id);
    const followUps = (job) => live(exports.FOLLOW, w.relation((0, line_stock_fixture_js_1.rel)('follow_up_job')), job);
    const openClocks = async () => (await pool.query(`SELECT record_id::text AS record FROM platform.time_entry_heads WHERE tenant_id=$1 AND state='open'`, [tenantId])).rows.map(({ record }) => record);
    const stateOf = async (local, recordId) => String((await w.world.read(local, recordId)).values[`northstar.app:derived_state_field.machine.${local}`]).slice(`northstar.app:state.${local}_`.length);
    const b = docgen_fixture_js_1.DOCGEN_BILL;
    const client = (await w.world.invoke('custom_client_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: {},
        values: { [b.field('client_name')]: 'Acme' },
    })).readBack.recordId;
    /** A work order with one line for each amount. */
    const workOrder = async (name, amounts) => {
        const { recordId } = (await w.world.invoke('custom_work_order_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [b.field('work_order_name')]: name,
                [b.field('work_order_currency')]: 'CAD',
                [b.field('work_order_po_number')]: 'PO-1',
            },
            relations: { [b.orderClient]: client },
        })).readBack;
        for (const [index, amount] of amounts.entries())
            await w.world.invoke('custom_work_order_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [b.field('work_order_lines_line_number')]: String(index + 1),
                    [b.field('work_order_lines_part')]: `${name} ${String(index + 1)}`,
                    [b.field('work_order_lines_amount')]: amount,
                    [b.field('work_order_lines_done_on')]: new Date()
                        .toISOString()
                        .slice(0, 10),
                },
                relations: { [b.orderLinesParent]: recordId },
            });
        return recordId;
    };
    /** The invoice lines of one work order, and their invoice's stage. */
    const billed = async (name) => (await pool.query(`SELECT trim_scale(l.${w.column(b.invoiceLines, b.field('invoice_lines_amount'))})::text AS amount,
                l.${w.column(b.invoiceLines, b.field('invoice_lines_item'))} AS part,
                i.${w.column(b.invoice, 'northstar.app:derived_state_field.machine.custom_invoice')} AS state
           FROM ${w.table(b.invoiceLines)} l JOIN ${w.table(b.invoice)} i
             ON i.record_id=l.${w.relation(b.invoiceLinesParent)}
          WHERE l.archived_at IS NULL
            AND l.${w.column(b.invoiceLines, b.field('invoice_lines_item'))} LIKE $1 ORDER BY 1`, [`${name} %`])).rows;
    /** The confirmation page a person gets when they press an action. */
    const page = async (local, operationId, recordId) => {
        const url = `/?surface=${encodeURIComponent(`northstar.app:surface.${local}_detail`)}&record=${recordId}&${encodeURIComponent(`northstar.app:parameter.${local}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
        const { queryGateway, operationGateway, operationMediation } = runtime;
        const gateways = { queryGateway, operationGateway, operationMediation };
        const press = (fields) => runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, gateways));
        const { revision } = await w.world.read(local, recordId);
        const shown = await press({
            operationId,
            recordId,
            expectedRevision: String(revision),
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        });
        return {
            ...shown,
            confirm: () => press(Object.fromEntries(Array.from(shown.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]))),
            record: () => runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways)),
        };
    };
    return {
        w,
        tenantId,
        review,
        confirm,
        followUps,
        openClocks,
        stateOf,
        workOrder,
        billed,
        page,
    };
}
