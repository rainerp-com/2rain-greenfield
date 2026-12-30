"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishInflowDesign = publishInflowDesign;
exports.staffFreshInflow = staffFreshInflow;
const strict_1 = __importDefault(require("node:assert/strict"));
const design_in_use_js_1 = require("./design-in-use.js");
const visible_text_js_1 = require("./visible-text.js");
const node_crypto_1 = require("node:crypto");
const posted_delivery_js_1 = require("../../packages/canonical-model/src/posted-delivery.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const builder_incoming_match_js_1 = require("./builder-incoming-match.js");
const actual_receipt_books_js_1 = require("./actual-receipt-books.js");
const match_evaluation_js_1 = require("./match-evaluation.js");
const match_posted_source_js_1 = require("./match-posted-source.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_charge_design_js_1 = require("./staff-charge-design.js");
const staff_save_charge_js_1 = require("./staff-save-charge.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const ns = 'northstar.app:';
const source = 'custom_source_requests';
const receipt = 'custom_arrivals';
const line = receipt + '_lines';
const action = receipt + '_action_receive_stock';
async function publishInflowDesign(f, session, supply, firstRoute, 
// FROM-BLANK-JOURNEYS-1: false skips the refusal probes the staff inflow
// tests own (altered stock actions, ungranted sources). The grants and
// the publication itself are unchanged.
probes = true) {
    const againstLines = Boolean(supply);
    const booked = supply === 'booked';
    const priced = booked || supply === 'priced';
    const mode = priced
        ? 'receiveAgainstSupplyWithCost'
        : againstLines
            ? 'receiveAgainstSupply'
            : 'receive';
    const { active, visit, builder, handle, actor, review, pool, tenantId, environmentId, } = session;
    const proposal = async (label, quantity) => new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
        previewLabel: label,
        previewLines: 'Entries',
        previewValue: quantity,
        previewType: 'exactDecimal',
        previewLink: ns + 'entity.item',
        previewLinkLabel: 'Product',
    });
    const publish = async (form) => {
        const before = await active();
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200, 'no preview for ' + form.get('previewLabel'));
        const switched = async () => {
            if (!probes || form.get('previewStock') !== mode)
                return;
            for (const alternative of againstLines
                ? [
                    ...(priced ? ['receiveAgainstSupply'] : []),
                    'receiveAgainstLines',
                    'receive',
                ]
                : [null]) {
                const plain = new URLSearchParams(form);
                if (alternative)
                    plain.set('previewStock', alternative);
                else
                    plain.delete('previewStock');
                strict_1.default.equal((await visit(builder, plain)).status, booked && alternative === 'receiveAgainstLines' ? 403 : 409, 'signed proposal lost its stock action');
            }
        };
        form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        await switched();
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'the owner could not save the proposed document');
        form.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.set('previewReview', token);
        await switched();
        const sent = await visit(builder, form);
        strict_1.default.equal(sent.status, 200, 'the owner could not submit the document');
        strict_1.default.match(sent.html, /Sent for review/u);
        // OWNER-JOURNEYS-4: the Builder form above was assembled by the test.
        session.debts?.record('designsPostedNotClicked');
        strict_1.default.equal((await active()).release, before.release, 'submission published a document without approval');
        const patch = token.split('.')[0];
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        const decision = await review.approve(terms.preparation, actor.principalId);
        strict_1.default.notEqual(decision.approver, actor.principalId);
        if (!decision.live)
            strict_1.default.equal((await review.activate(patch)).status, 'activated');
        const model = await active();
        strict_1.default.equal(model.release, terms.candidate);
        strict_1.default.notEqual(model.release, before.release);
        if (form.get('previewStock') === 'supply') {
            const flow = model.flows.find((flow) => flow.quantityFieldId === ns + 'field.' + source + '_lines_requested');
            strict_1.default.ok(flow && flow.direction === 'supply');
            strict_1.default.deepEqual(flow.states, [ns + 'state.' + source + '_open']);
            strict_1.default.equal(flow.settledStockOperationId, undefined);
            strict_1.default.deepEqual(model.flows, [...before.flows, flow]);
        }
        else if (againstLines) {
            strict_1.default.deepEqual(model.flows, before.flows.map((flow) => flow.quantityFieldId === ns + 'field.' + source + '_lines_requested'
                ? { ...flow, settledStockOperationId: ns + 'operation.' + action }
                : flow), 'the receipt did not update the original supply plan in place');
        }
        else {
            strict_1.default.deepEqual(model.flows, before.flows, 'a receipt added a stock plan');
        }
        return (0, staff_planning_session_js_1.planGrant)(f, model.permissions);
    };
    const requests = await proposal('Source requests', 'Requested');
    if (againstLines) {
        requests.set('previewStock', 'supply');
        requests.set('previewColumn1', 'Unit');
        requests.set('previewFormat1', 'shortCode');
        if (booked) {
            requests.set('previewHeaderLink', ns + 'entity.party');
            requests.set('previewHeaderLinkLabel', 'Supplier');
            requests.set('previewColumn2', 'Unit rate');
            requests.set('previewFormat2', 'exactDecimal');
            requests.set('previewColumn3', 'Amount');
            requests.set('previewFormat3', 'money');
        }
    }
    const authorize = await publish(requests);
    // OWNER-SEAT-1: the verified design's reads are on the owner seat; unseat
    // the source reads so their absence can be observed (disclosed state).
    // OWNER-JOURNEYS-2: only for the probes; without them nothing is revoked
    // and restored behind the owner.
    if (probes)
        await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, ns + 'permission.' + source + '_read');
    if (probes && againstLines)
        await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, ns + 'permission.' + source + '_lines_read');
    const arrival = await proposal('Arrivals', 'Arrived');
    arrival.set('previewHeaderLink', ns + 'entity.' + source);
    arrival.set('previewHeaderLinkLabel', 'Source');
    if (probes)
        strict_1.default.equal((await visit(builder, arrival)).status, 422, 'an unreadable source was available for receipt design');
    await authorize(ns + 'permission.' + source + '_read');
    // The read grant changes the policy generation in the preview digest.
    arrival.set('previewBase', (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'));
    const matching = againstLines
        ? [
            ...(booked ? [] : ['receiveAgainstLines']),
            'receiveAgainstSupply',
            ...(priced ? [mode] : []),
        ]
        : [];
    if (probes) {
        const available = await visit(builder, arrival);
        strict_1.default.equal(available.status, 200, 'a readable company record was unavailable');
        strict_1.default.ok(available.html.includes('value="receive"'), 'signed-in owner could not choose to receive stock');
        for (const choice of matching) {
            strict_1.default.ok(!available.html.includes('value="' + choice + '"'), 'owner could bind a receipt without the source line grant');
            const forced = new URLSearchParams(arrival);
            forced.set('previewStock', choice);
            strict_1.default.equal((await visit(builder, forced)).status, 422, 'owner bypassed the source line grant on submit');
        }
    }
    if (againstLines) {
        await authorize(ns + 'permission.' + source + '_lines_read');
        arrival.set('previewBase', (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'));
        if (probes) {
            const readable = await visit(builder, arrival);
            if (booked)
                strict_1.default.ok(!readable.html.includes('value="receiveAgainstLines"'), 'an ordinary receipt guessed a quantity among several decimals');
            for (const choice of matching)
                strict_1.default.ok(readable.html.includes('value="' + choice + '"'), 'the line grant did not enable ' + choice);
        }
    }
    arrival.set('previewStock', mode);
    const setupBooks = () => (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, { t: tenantId, e: environmentId });
    // The company has only the supply plan. An ordinary plan cannot by
    // itself make the company eligible for inventory accounting.
    if (booked && firstRoute)
        await strict_1.default.rejects(setupBooks, /stockAccounting\.unavailable/u, 'an unpriced plan enabled inventory accounting');
    const grant = await publish(arrival);
    return { grant, setupBooks };
}
// Both documents come from the signed-in builder. The first supplies an
// owner-defined company record for the second document's cost object.
async function staffFreshInflow(f, supply = false) {
    const session = await (0, staff_planning_session_js_1.planningSession)(f);
    const { pool, handle, visit, tenantId, environmentId, active } = session;
    const againstLines = Boolean(supply);
    const booked = supply === 'booked';
    const priced = booked || supply === 'priced';
    const { grant, setupBooks } = await publishInflowDesign(f, session, supply, true);
    const books = booked ? await setupBooks() : undefined;
    for (const permission of [
        source + '_create',
        ...(againstLines
            ? [
                source + '_lines_create',
                source + '_action_open',
                receipt + '_action_reopen',
            ]
            : []),
        receipt + '_create',
        receipt + '_read',
        receipt + '_action_mark_ready',
        line + '_create',
        ...(!booked ? [line + '_read'] : []),
        line + '_update',
    ])
        await grant(ns + 'permission.' + permission);
    if (booked)
        await (0, staff_charge_design_js_1.authorizeChargeSource)(f, session);
    const item = await (0, staff_preview_client_js_1.createMaterial)(f, handle);
    const { create, invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const supplier = booked
        ? await create('party', { number: 'S-02', name: 'Supplier B' })
        : undefined;
    const origin = await create(source, { name: 'Request 1', ...(booked && { currency: 'CAD' }) }, { location: f.locationId, ...(supplier && { supplier }) });
    const sourceLine = againstLines
        ? await create(source + '_lines', {
            description: 'First request line',
            line_number: '1',
            requested: '5',
            ...(booked && { unit_rate: '7', amount: '35' }),
            unit: 'EA',
        }, { parent: origin, product: item })
        : undefined;
    const stockList = () => visit('/?' +
        new URLSearchParams({
            surface: ns + 'surface.item_stock_list',
            [ns + 'parameter.item_stock_list_legal_entity_scope']: f.company,
        }));
    // Read the same item and company on the signed-in stock list. Distinguish
    // a reservation from an actual receipt while the source remains Open.
    const checkStock = async (stage, onOrder, onHand) => {
        const page = await stockList();
        strict_1.default.equal(page.status, 200, 'stock list unavailable at ' + stage);
        const row = [
            ...page.html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu),
        ].find((m) => m[1] === item);
        strict_1.default.ok(row, 'stock list omitted the item at ' + stage);
        const cells = Object.fromEntries([
            ...row[2].matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map((m) => [m[1], (0, visible_text_js_1.visibleText)(m[2]).trim()]));
        for (const [label, value] of Object.entries({
            'On order': onOrder,
            'On hand': onHand,
            Projected: onOrder + onHand,
        })) {
            const cell = cells[label];
            strict_1.default.ok(cell && /^\d+(?:\.\d+)?$/u.test(cell), 'missing stock figure ' + label + ' at ' + stage);
            strict_1.default.equal(Number(cell), value, 'wrong ' + label + ' at ' + stage);
        }
    };
    if (sourceLine) {
        await checkStock('draft source', 0, 0);
        await invoke(source + '_action_open', {
            recordId: origin,
            expectedRevision: 1,
        });
        await checkStock('open source', 5, 0);
    }
    // Prior UTC day at noon stays inside the posting window and avoids
    // any gap or fold in the company's Edmonton business calendar.
    const day = new Date();
    day.setUTCDate(day.getUTCDate() - 1);
    const draft = async (parent, product, quantity) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(receipt + '_create', {
            recordId,
            legalEntityId: f.company,
            values: {
                [ns + 'field.' + receipt + '_name']: 'First delivery',
                ...(priced && { [ns + 'field.' + receipt + '_currency']: 'CAD' }),
                [ns + 'field.' + receipt + '_received_at']: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: day.toISOString().slice(0, 10) + 'T12:00',
                },
            },
            relations: {
                [ns + 'relation.' + receipt + '_location']: f.locationId,
                [ns + 'relation.' + receipt + '_source']: parent,
            },
        });
        const lineId = await create(line, {
            description: 'First batch',
            line_number: '1',
            arrived: quantity,
            ...(priced && { unit_cost: '4' }),
            unit: 'EA',
        }, {
            parent: recordId,
            product,
            stock_location: f.locationId,
            ...(sourceLine && { origin: sourceLine }),
        });
        return { recordId, lineId };
    };
    const ready = (recordId, expectedRevision = 1) => invoke(receipt + '_action_mark_ready', { recordId, expectedRevision });
    const allocated = async () => (await pool.query(`SELECT source_parent_id,source_line_id,target_header_id,target_line_id,
        trim_scale(quantity)::text AS quantity, unit_id
       FROM platform.progress_allocations
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND measure_id=$4
       ORDER BY header_revision`, [tenantId, environmentId, f.company, ns + 'measure.' + receipt])).rows;
    let differentHeader;
    const anotherItem = (0, node_crypto_1.randomUUID)();
    if (sourceLine) {
        const other = await create(source, { name: 'Request 2', ...(booked && { currency: 'CAD' }) }, { location: f.locationId, ...(supplier && { supplier }) });
        await invoke('item_create', {
            recordId: anotherItem,
            values: {
                [ns + 'field.item_sku']: 'PART-AX20',
                [ns + 'field.item_name']: 'Second kit',
                [ns + 'field.item_base_unit']: 'EA',
                [ns + 'field.item_inventory_policy']: ns + 'option.item_inventory_policy_stocked',
            },
            relations: {},
        });
        // Each draft differs on only one reference. The linked line is valid
        // in this company, has the same unit and still has room for five.
        const conflict = await draft(other, item, '1');
        differentHeader = conflict.lineId;
        await strict_1.default.rejects(ready(conflict.recordId), { code: 'PROGRESS_ENDPOINT_UNAVAILABLE' }, 'a receipt counted against another source header');
        await strict_1.default.rejects(ready((await draft(origin, anotherItem, '1')).recordId), { code: 'PROGRESS_ENDPOINT_UNAVAILABLE' }, 'a receipt counted another item against the source line');
        await strict_1.default.rejects(ready((await draft(origin, item, '6')).recordId), { code: 'PROGRESS_QUANTITY_EXCEEDED' }, 'a receipt exceeded the source quantity');
        strict_1.default.deepEqual(await allocated(), [], 'a refused receipt left a quantity allocation');
    }
    const { recordId, lineId } = await draft(origin, item, '4');
    const allocation = (quantity) => ({
        source_parent_id: origin,
        source_line_id: sourceLine,
        target_header_id: recordId,
        target_line_id: lineId,
        quantity,
        unit_id: 'EA',
    });
    const edit = (expectedRevision, quantity) => invoke(line + '_update', {
        recordId: lineId,
        expectedRevision,
        patch: { [ns + 'field.' + line + '_arrived']: quantity },
    });
    await strict_1.default.rejects(edit(1, '0'), { code: 'MODULE_VALIDATION_REFUSED' }, 'a receipt accepted a zero quantity');
    await strict_1.default.rejects(invoke(line + '_update', {
        recordId: lineId,
        expectedRevision: 1,
        patch: { [ns + 'field.' + line + '_unit']: 'BOX' },
    }), { code: 'MODULE_VALIDATION_REFUSED' }, 'a receipt accepted another unit');
    // Use the same editor with a current revision after posting.
    await edit(1, '5');
    if (sourceLine)
        await checkStock('draft receipt', 5, 0);
    await ready(recordId);
    const reopen = (expectedRevision) => invoke(receipt + '_action_reopen', { recordId, expectedRevision });
    const holds = [allocation('5'), allocation('-5'), allocation('5')];
    if (sourceLine) {
        strict_1.default.deepEqual(await allocated(), holds.slice(0, 1), 'ready did not reserve the source line');
        await strict_1.default.rejects(ready((await draft(origin, item, '1')).recordId), { code: 'PROGRESS_QUANTITY_EXCEEDED' }, 'two ready receipts could spend the same quantity');
        await checkStock('held receipt', 5, 0);
        await reopen(2);
        await checkStock('reopened receipt', 5, 0);
        strict_1.default.deepEqual(await allocated(), holds.slice(0, 2), 'reopening did not release the reserved quantity');
        await ready(recordId, 3);
        strict_1.default.deepEqual(await allocated(), holds, 'marking ready again lost the source line');
    }
    const { entry, operationGateway, operationMediation, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const operationId = ns + 'operation.' + action;
    const prepare = () => entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, recordId, f.company));
    // OWNER-SEAT-1: a verified design now seats its permissions on the owner;
    // unseat the post permission so the denial without it is still observed.
    await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, ns + 'permission.' + action);
    await strict_1.default.rejects(prepare, { code: 'SEMANTIC_OPERATION_POLICY_DENIED' }, 'publishing granted permission to post');
    await grant(ns + 'permission.' + action);
    if (books) {
        await strict_1.default.rejects(prepare, { code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED' }, 'publication enabled receipt accounting without designation');
        await books.enable(operationId);
    }
    const revoke = async (permission, block) => {
        const changed = await pool.query(`UPDATE platform.current_policy_permission_grants g
            SET revoked_at=CASE WHEN $4::boolean THEN now() ELSE NULL END
            FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.permission_id=$3`, [tenantId, environmentId, permission, block]);
        strict_1.default.equal(changed.rowCount, 1);
    };
    // What goods cost is told to who may read the retired receipts where the design
    // has them, and the company's own arrivals where it has not.
    const retired = (0, design_in_use_js_1.composedApplicationDefinition)().entities.some(({ entityId }) => entityId === ns + 'entity.goods_receipt');
    if (priced) {
        const permission = ns +
            'permission.' +
            (retired ? 'goods_receipt_line_read' : receipt + '_lines_read');
        await revoke(permission, true);
        try {
            await strict_1.default.rejects(prepare, { code: 'INVENTORY_DOCUMENT_UNAVAILABLE' }, 'a staff member without cost access could review actual cost');
        }
        finally {
            await revoke(permission, false);
        }
    }
    const decision = await prepare();
    if (books)
        strict_1.default.match(decision.review.summary, /Debit inventory and credit the accrued liability for goods received but not yet billed\. This creates no supplier bill\./u, 'staff review omitted the inventory and clearing entries');
    strict_1.default.match(decision.review.summary, priced
        ? /^Receive stock at actual cost effective /u
        : /^Receive stock without a cost effective /u);
    strict_1.default.deepEqual(decision.review.rows, [
        [
            // UI-GAPS-1: the review names its records, never their ids.
            'Seal kit (PART-AX19)',
            'North depot (NORTH)',
            '5',
            'EA',
            'Request 1',
            ...(priced ? ['CAD 4', 'complete', 'CAD 20.00', '0/1'] : []),
        ],
    ], 'the review lost the source, item, location or quantity');
    if (priced)
        strict_1.default.deepEqual(decision.review.columns.slice(-4), [
            'Unit cost',
            'Coverage',
            'Frozen value',
            'Uncovered quantity',
        ]);
    const checkCost = async (posted) => {
        const frozen = await pool.query(`SELECT m.source_line_id, m.basis_digest=g.reviewed->>'costDigest' AS confirmed,
              g.reviewed#>>'{lines,0,unitCost}' AS reviewed_cost,
              g.reviewed#>>'{lines,0,currency}' AS reviewed_currency,
              c.currency,c.minor_scale,c.minor_delta::text,c.unit_cost,c.covered_quantity_delta,c.value_delta
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_document_grants g USING(tenant_id,environment_id,company_id,transaction_id)
         LEFT JOIN platform.inventory_cost_components c USING(tenant_id,environment_id,company_id,movement_id)
         WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_record_id)=($1,$2,$3,$4)`, [tenantId, environmentId, f.company, recordId]);
        strict_1.default.deepEqual(frozen.rows, posted
            ? [
                {
                    source_line_id: lineId,
                    confirmed: true,
                    reviewed_cost: '4',
                    reviewed_currency: 'CAD',
                    currency: 'CAD',
                    minor_scale: 2,
                    minor_delta: '2000',
                    unit_cost: { n: '4', d: '1' },
                    covered_quantity_delta: { n: '5', d: '1' },
                    value_delta: { n: '20', d: '1' },
                },
            ]
            : [], 'the receipt must freeze exactly the confirmed CAD 20 once');
    };
    const key = (0, node_crypto_1.randomUUID)();
    const post = (confirmationGrant) => entry.run({}, (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: decision.review.input,
        confirmationGrant,
        idempotencyKey: key,
    }, operationMediation.issueInvocation(view, 'UI')));
    await strict_1.default.rejects(post(null), /confirmation grant/i);
    const onHand = async (expected) => {
        const horizon = new Date().toISOString();
        const total = await entry.run({}, (view) => queryGateway.invokeAggregate(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: ns + 'query.inventory_movement_on_hand',
            arguments: {
                [ns + 'parameter.on_hand_at_time']: horizon,
                [ns + 'parameter.on_hand_recorded_at_horizon']: horizon,
                [ns + 'parameter.on_hand_legal_entity_id']: f.company,
                [ns + 'parameter.on_hand_item_id']: item,
                [ns + 'parameter.on_hand_location_id']: f.locationId,
            },
        }));
        strict_1.default.equal(Number(total.value.value), expected, 'on hand did not follow the confirmed receipt');
    };
    await onHand(0);
    if (priced)
        await checkCost(false);
    if (sourceLine)
        await checkStock('awaiting confirmation', 5, 0);
    const first = await post(decision.grant);
    strict_1.default.equal(first.outcome, 'succeeded', 'the signed-in receipt failed to post');
    strict_1.default.ok(first.trust?.invocationId);
    if (priced)
        await checkCost(true);
    const checkJournal = () => books?.check({ id: recordId, line: lineId }, item, ns + 'entity.' + receipt);
    if (books)
        await checkJournal();
    if (sourceLine)
        await checkStock('confirmed receipt', 0, 5);
    strict_1.default.equal(first.readBack?.values[ns + 'derived_state_field.machine.' + receipt], ns + 'state.' + receipt + '_received');
    strict_1.default.deepEqual((await post(decision.grant)).trust, first.trust, 'retry created another stock transaction');
    if (books) {
        await checkJournal();
        strict_1.default.ok(sourceLine);
        const { definition, generation } = await active();
        const path = (0, posted_delivery_js_1.postedDeliveryPath)(definition, ns + 'entity.' + line);
        strict_1.default.ok(path, 'the published receipt lost its order path');
        strict_1.default.equal(path.operationId, operationId);
        const preview = (0, builder_incoming_match_js_1.proposeReceiptCharge)(definition, path);
        const read = async (local, id, parent) => {
            const result = await entry.run({}, (view) => queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ns + 'query.' + local + '_get',
                arguments: {
                    recordId: id,
                    [ns + 'parameter.' + local + '_get_legal_entity_scope']: f.company,
                    ...(parent && { relationTargets: [parent] }),
                },
            }));
            const saved = result.records[0];
            strict_1.default.ok(saved && saved.recordId === id, 'missing published ' + local);
            return {
                entityId: ns + 'entity.' + local,
                recordId: id,
                values: {
                    ...saved.values,
                    ...(parent && { [parent]: saved.relationLabels?.[parent]?.recordId }),
                },
            };
        };
        const order = await read(source, origin);
        const orderLine = await read(source + '_lines', sourceLine, path.orderParentRelationId);
        strict_1.default.equal(orderLine.values[path.orderParentRelationId], origin, 'lost stored order parent');
        strict_1.default.equal(Number(orderLine.values[preview.rule.order.unitPriceFieldId]), 7, 'lost stored order rate');
        strict_1.default.equal(Number(orderLine.values[path.orderQuantityFieldId]), 5, 'lost stored order quantity');
        const ids = {
            tenant: tenantId,
            environment: environmentId,
            company: f.company,
            order: origin,
            orderLine: sourceLine,
            delivery: recordId,
            deliveryLine: lineId,
            item,
        };
        const proposal = { preview, order, orderLine };
        await (0, match_posted_source_js_1.checkPostedSource)(pool, path, ids, proposal);
        await (0, match_evaluation_js_1.checkMatchEvaluation)(pool, ids, proposal, session.actor.principalId, generation);
    }
    await strict_1.default.rejects(edit(2, '6'), { code: 'MODULE_POSTED_VALUE_FROZEN' }, 'a received line remained editable');
    if (priced) {
        await strict_1.default.rejects(invoke(line + '_update', {
            recordId: lineId,
            expectedRevision: 2,
            patch: { [ns + 'field.' + line + '_unit_cost']: '7' },
        }), { code: 'MODULE_POSTED_VALUE_FROZEN' }, 'a received line could be repriced');
        await checkCost(true);
    }
    if (sourceLine) {
        await checkStock('retried receipt', 0, 5);
        // A zero balance from silently closing the request would also project
        // five. Verify that the original plan still participates in the list.
        const request = await entry.run({}, (view) => queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: ns + 'query.' + source + '_get',
            arguments: {
                recordId: origin,
                [ns + 'parameter.' + source + '_get_legal_entity_scope']: f.company,
            },
        }));
        strict_1.default.equal(request.records[0]?.recordId, origin);
        strict_1.default.equal(request.records[0]?.values[ns + 'derived_state_field.machine.' + source], ns + 'state.' + source + '_open', 'the receipt closed the source to remove it from On order');
        // Removing either read must withhold the entire figure, even if the
        // source and the physical inventory are otherwise visible.
        for (const dependency of [receipt, line]) {
            const permission = ns + 'permission.' + dependency + '_read';
            await revoke(permission, true);
            try {
                const denied = await stockList();
                strict_1.default.match(denied.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u, 'supply planning without ' + permission);
                strict_1.default.ok(!denied.html.includes('data-record-id="' + item + '"'), 'denied stock list exposed the item');
                strict_1.default.doesNotMatch(denied.html, /data-column-label="(?:On order|Projected)"/u);
            }
            finally {
                await revoke(permission, false);
            }
        }
        await checkStock('restored receipt access', 0, 5);
        strict_1.default.ok(first.readBack);
        await strict_1.default.rejects(reopen(first.readBack.revision), { code: 'MODULE_OPERATION_PRECONDITION_REFUSED' }, 'received stock released its source allocation');
        await strict_1.default.rejects(ready((await draft(origin, item, '1')).recordId), { code: 'PROGRESS_QUANTITY_EXCEEDED' }, 'a posted receipt could spend the same source twice');
        strict_1.default.deepEqual(await allocated(), holds, 'posting or retrying changed the quantity already held');
    }
    await onHand(5);
    const readValue = () => entry.run({}, (view) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, ns + 'query.inventory_value_get');
        return queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: item,
                includeArchived: false,
                [query.legalEntityScope.operand.parameterId]: f.company,
            },
        });
    });
    const values = await readValue();
    const figures = values.records[0].values;
    strict_1.default.equal(figures[ns + 'metric.on_hand'], '5');
    if (!priced) {
        strict_1.default.equal(figures[ns + 'metric.unvalued_quantity'], retired ? '5' : 'Unstated: no record brings goods in at a cost yet', 'fresh stock acquired a value without a price');
        strict_1.default.equal(figures[ns + 'metric.average_cost'], null);
    }
    else {
        // OWNER-DISTRIBUTION-1: the page shows the cost frozen when this receipt
        // posted, only to a person who may read every input of that cost.
        const shown = (row) => ['inventory_value', 'average_cost', 'unvalued_quantity'].map((metric) => row[ns + 'metric.' + metric]);
        strict_1.default.deepEqual(shown(figures), ['CAD 20.00', 'CAD 4', '0'], 'inventory value lost the cost of the posted receipt');
        const read = 'permission.' + receipt + '_read';
        await revoke(ns + read, true);
        try {
            if (retired)
                strict_1.default.deepEqual(shown((await readValue()).records[0].values), ['0.00', null, '5'], 'inventory value showed a cost its reader may not read');
            // The company's own receipt is a part of the question: all is refused.
            else
                await strict_1.default.rejects(readValue(), { code: 'SEMANTIC_QUERY_POLICY_DENIED' }, 'inventory value showed a cost its reader may not read');
        }
        finally {
            await revoke(ns + read, false);
        }
    }
    const facts = await pool.query(`SELECT operation_id, source_entity_id, source_record_id, source_line_id,
      cost_object_entity_id, cost_object_record_id, effect, disposition, trim_scale(quantity_delta)::text AS quantity,
      reversal_of_movement_id
     FROM platform.inventory_movement_facts
     WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4 AND location_id=$5`, [tenantId, environmentId, f.company, item, f.locationId]);
    strict_1.default.deepEqual(facts.rows, [
        {
            operation_id: operationId,
            source_entity_id: ns + 'entity.' + receipt,
            source_record_id: recordId,
            source_line_id: lineId,
            cost_object_entity_id: ns + 'entity.' + source,
            cost_object_record_id: origin,
            effect: 'receive',
            disposition: priced ? 'complete' : 'quantityOnly',
            quantity: '5',
            reversal_of_movement_id: null,
        },
    ], 'expected exactly one physical receipt linked to the chosen source');
    if (booked) {
        strict_1.default.ok(sourceLine);
        strict_1.default.ok(supplier && differentHeader);
        await (0, staff_save_charge_js_1.saveLinkedCharge)(f, session, revoke, {
            item,
            anotherItem,
            differentHeader,
            account: supplier,
            orderLine: sourceLine,
            deliveryLine: lineId,
        });
    }
}
