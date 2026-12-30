"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishProgressChain = publishProgressChain;
exports.checkProgressChain = checkProgressChain;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const ns = 'northstar.app:';
const intake = 'custom_intake';
const returned = 'custom_send_back';
const counted = 'custom_bill_quantity';
// Author two new counted records against the previously published Intake.
// Both choices are real: selecting Dispatch instead must invalidate the review.
async function publishProgressChain(f, session) {
    const { active, pool, handle, builder, visit, tenantId, environmentId, actor, review, } = session;
    const before = await active();
    const grant = (0, staff_planning_session_js_1.planGrant)(f, before.permissions);
    const target = ns + 'entity.' + intake;
    const other = ns + 'entity.custom_dispatch';
    for (const local of [
        'custom_incoming_requests',
        'custom_outgoing_requests',
        intake,
        'custom_dispatch',
    ]) {
        await grant(ns + 'permission.' + local + '_read');
        if (local !== intake)
            await grant(ns + 'permission.' + local + '_lines_read');
    }
    // OWNER-SEAT-1: the seat holds the intake line read from the verified
    // design; unseat it so the Builder can be observed without it.
    await (0, staff_books_start_js_1.unseatOwner)(pool, { tenantId, environmentId }, ns + 'permission.' + intake + '_lines_read');
    const formFor = (html) => new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)(html, 'previewBase'),
        previewLabel: 'Send back',
        previewChainTarget: target,
        previewChainNext: 'Bill quantity',
    });
    const choices = (html) => html.match(/<select name="previewChainTarget"[^>]*>([\s\S]*?)<\/select>/u)?.[1] ?? '';
    const hidden = await visit(builder);
    strict_1.default.ok(choices(hidden.html).includes(other), 'the alternative progress chain is not available');
    strict_1.default.equal(choices(hidden.html).includes(target), false, 'a progress chain was offered without its entry read grant');
    strict_1.default.equal((await visit(builder, formFor(hidden.html))).status, 422, 'missing progress entry access allowed a proposal');
    await grant(ns + 'permission.' + intake + '_lines_read');
    const opened = await visit(builder);
    strict_1.default.ok(choices(opened.html).includes(target), 'readable intake was missing from the progress choices');
    const form = formFor(opened.html);
    const substitute = new URLSearchParams(form);
    substitute.set('previewChainTarget', other);
    strict_1.default.equal((await visit(builder, substitute)).status, 200, 'the alternate progress proposal must be valid');
    const preview = await visit(builder, form);
    strict_1.default.equal(preview.status, 200, 'no preview of linked deductions and counts');
    form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
    const saved = await visit(builder, form);
    strict_1.default.equal(saved.status, 200, 'could not save the progress chain');
    const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
    form.delete('previewSave');
    form.set('previewReview', token);
    substitute.set('previewReview', token);
    strict_1.default.equal((await visit(builder, substitute)).status, 409, 'review accepted a different progress source');
    const sent = await visit(builder, form);
    strict_1.default.equal(sent.status, 200, 'could not submit the progress chain');
    strict_1.default.match(sent.html, /Sent for review/u);
    strict_1.default.equal((await active()).release, before.release, 'submission published progress before approval');
    const patchId = token.split('.')[0];
    const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId]);
    strict_1.default.equal(pending.rowCount, 1);
    const terms = pending.rows[0].terms;
    strict_1.default.equal(terms.patches.length, 1);
    const parts = terms.patches[0].change.patches;
    strict_1.default.deepEqual(parts[3].progress.cap, { kind: 'net', from: target }, 'review lost the maximum quantity that can be given back');
    strict_1.default.deepEqual(parts[7].progress.cap, { kind: 'net', from: target, minus: ns + 'entity.' + returned }, 'review lost the deduction from the next count');
    const decision = await review.approve(terms.preparation, actor.principalId);
    strict_1.default.notEqual(decision.approver, actor.principalId);
    strict_1.default.equal((await review.activate(patchId)).status, 'activated');
    const live = await active();
    strict_1.default.equal(live.release, terms.candidate);
    strict_1.default.deepEqual(live.flows, before.flows, 'adding counts changed stock planning');
    return live;
}
// Quantity accounting only. These transitions neither receive physical stock
// nor create a payable. Compare the authorized remaining read with stored facts.
async function checkProgressChain(f, gateway, invoke, source) {
    const { entry, queryGateway } = gateway;
    const { tenantId, environmentId } = f.realm;
    const draft = async (local, quantity) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const line = local + '_lines';
        await invoke(local + '_create', {
            recordId,
            legalEntityId: f.company,
            values: {
                [ns + 'field.' + local + '_name']: local + ' ' + quantity,
                ...(local === intake && {
                    [ns + 'field.' + intake + '_currency']: 'CAD',
                }),
            },
            relations: {},
        });
        await invoke(line + '_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: f.company,
            values: {
                [ns + 'field.' + line + '_quantity']: quantity,
                [ns + 'field.' + line + '_line_number']: '1',
                [ns + 'field.' + line + '_unit']: 'EA',
                ...(local === intake && {
                    [ns + 'field.' + line + '_received_rate']: '3.25',
                }),
            },
            relations: {
                [ns + 'relation.' + line + '_parent']: recordId,
                [ns + 'relation.' + line + '_origin']: source,
            },
        });
        return {
            confirm: () => invoke(local + '_action_confirm', { recordId, expectedRevision: 1 }),
            reopen: () => invoke(local + '_action_reopen', { recordId, expectedRevision: 2 }),
        };
    };
    const remaining = async (cap, consumed, available) => {
        const key = counted + '_remaining';
        const result = await entry.run({}, (view) => queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: ns + 'query.' + key,
            arguments: {
                recordId: source,
                [ns + 'parameter.' + key + '_legal_entity_scope']: f.company,
            },
        }));
        strict_1.default.equal(result.outcome, 'exact', 'the owner could not read the quantity remaining');
        const value = result.records[0].values[ns + 'field.' + key];
        strict_1.default.deepEqual([value.cap, value.consumed, value.remaining], [cap, consumed, available], 'remaining quantity did not follow confirmed progress less returns');
    };
    const received = await draft(intake, '10');
    await received.confirm();
    await (await draft(returned, '2')).confirm();
    await (await draft(counted, '5')).confirm();
    await remaining('8', '5', '3');
    await strict_1.default.rejects((await draft(counted, '4')).confirm(), { code: 'PROGRESS_QUANTITY_EXCEEDED' }, 'four passed against a remaining quantity of three');
    await remaining('8', '5', '3');
    await (await draft(counted, '3')).confirm();
    await remaining('8', '8', '0');
    await strict_1.default.rejects(received.reopen(), { code: 'PROGRESS_FLOOR_BELOW_CONSUMED' }, 'reopening erased the source of a confirmed count');
    // A real late return remains reportable. The negative balance prevents
    // further consumption until corrected, without changing the prior count.
    const late = await draft(returned, '1');
    await late.confirm();
    await remaining('7', '8', '-1');
    await strict_1.default.rejects((await draft(counted, '1')).confirm(), {
        code: 'PROGRESS_QUANTITY_EXCEEDED',
    });
    await late.reopen();
    await remaining('8', '8', '0');
    const stored = await f.pool.query(`SELECT measure_id, trim_scale(sum(quantity))::text AS net
       FROM platform.progress_allocations WHERE tenant_id=$1 AND environment_id=$2
         AND company_id=$3 AND source_line_id=$4 GROUP BY measure_id ORDER BY measure_id`, [tenantId, environmentId, f.company, source]);
    strict_1.default.deepEqual(stored.rows, [
        { measure_id: ns + 'measure.' + counted, net: '8' },
        { measure_id: ns + 'measure.' + intake, net: '10' },
        { measure_id: ns + 'measure.' + returned, net: '2' },
    ], 'stored progress allocations changed after a refusal or reversal');
}
