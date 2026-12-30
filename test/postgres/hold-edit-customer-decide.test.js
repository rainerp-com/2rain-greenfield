"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-199 (estimate 429 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const NS = 'northstar.app';
const state = (local) => `${NS}:state.custom_repair_order_${local}`;
/**
 * HOLD-EDIT-1, orchestrator ruling 3b. A take-step edit strands a waiting
 * slip on a record, and the customer then decides on a link. The record
 * stands at Open, a take step, with a parts slip Ready; the customer's
 * Approve is the Parts used move (Open to Parts used, between two take
 * steps). The owner moves Take to Done only: Approve now leaves the take
 * steps but starts outside them, so the link stays (the narrowed rule), and
 * the customer decision door's own slip check (platform.contact_decide,
 * migration 0203) refuses it while the slip waits: nothing moves, staff read
 * why on the record, and once staff discard the slip the customer decides.
 *
 * Claim with an expected-red control (hold-edit-decide-slip-waits): the
 * door's one call to contact_decision_slip_waits refuses the decision.
 */
(0, node_test_1.default)('HOLD-EDIT-1 ruling 3b: after a take-step edit strands a waiting slip, the customer decision is refused, nothing moves, staff read why, and it works once the slip is discarded', { timeout: 1_500_000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('hold-edit-decide', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const ORDER = (0, line_stock_fixture_js_1.ent)('repair_order');
        const LINES = (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent');
        const field = (local) => `${NS}:field.custom_${local}`;
        // The repair order, a customer to approve it, a Revised step, and
        // "Lines take stock" with Take at Open, Parts used and Revised.
        // Created in one change set, as Customize does for a new record type.
        const host = (0, line_stock_fixture_js_1.hostChange)();
        const lifecycle = host.patches.find((p) => p.kind === 'declareLifecycle');
        lifecycle.states.push({ label: 'Revised', role: 'inProgress' });
        lifecycle.transitions.push({
            label: 'Revise',
            from: 'Open',
            to: 'Revised',
        });
        host.patches.push({
            kind: 'addLink',
            entity: ORDER,
            target: `${NS}:entity.party`,
            label: 'Approver',
            recipientScope: 'tenantShared',
            required: false,
        });
        await f.live(host);
        await f.live((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: {
                when: 'button',
                inStates: [state('open'), state('parts_used'), state('revised')],
            },
        }));
        const sheet = {
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: `${NS}:template.custom_repair_estimate`,
            revisionId: `${NS}:revision.custom_repair_estimate_1`,
            previousRevisionId: null,
            entityId: ORDER,
            label: 'Repair estimate',
            documentKind: 'quote',
            headerQueryId: `${NS}:query.custom_repair_order_get`,
            identityFieldId: field('repair_order_name'),
            currencyFieldId: null,
            format: {
                locale: 'en-CA',
                timeZone: 'America/Edmonton',
                currency: 'CAD',
                dateStyle: 'medium',
                numberGrouping: true,
                pageSize: 'LETTER',
            },
            layout: [
                { kind: 'heading', text: 'Estimate' },
                {
                    kind: 'field',
                    label: 'Repair',
                    fieldId: field('repair_order_name'),
                },
            ],
            pageNumbers: true,
        };
        await f.live(sheet);
        const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
        const offered = targets.find((x) => x.revisionId === sheet.revisionId);
        const moveOf = (label) => offered.moves.find((m) => m.label === label).operationId;
        const link = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: sheet.revisionId,
            label: 'Approve repair',
            contactRelationId: `${NS}:relation.custom_repair_order_approver`,
            maximumLifetimeHours: 2,
            approveOperationId: moveOf('Parts used'),
            declineOperationId: moveOf('Revise'),
        });
        await f.live(link);
        const disclosed = field('repair_order_name');
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
         WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [
            tenantId,
            environmentId,
            f.principalId,
            disclosed.replace(':field.', ':permission.customer_disclose_'),
            disclosed,
        ]);
        // Stock at the van: the demo seed's item and location, ten on hand.
        const seed = (0, seed_js_1.composedApplicationSeed)('distributor');
        const seeded = (kind) => seed.find((r) => r.operationId === `${NS}:operation.${kind}_create`)
            .recordId;
        const item = seeded('item'), van = seeded('location');
        const baseUnit = String((await f.world.read('item', item)).values[`${NS}:field.item_base_unit`]);
        const opening = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await f.world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'Opening balance',
            source_id: opening,
            source_type: 'inventoryTransaction',
            state: `${NS}:option.inventory_transaction_state_draft`,
            type: `${NS}:option.inventory_transaction_type_adjustment`,
        }, {}, opening);
        await f.world.create('inventory_transaction_line', {
            item_id: item,
            to_location_id: van,
            line_number: '1',
            quantity: '10',
            unit_id: baseUnit,
        }, { transaction: opening });
        {
            const post = `${NS}:operation.inventory_transaction_post`;
            const runtime = f.app.runtime;
            const needsReview = await runtime.entry.run(line_stock_world_js_1.MANAGER, async (v) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(v, post));
            const result = needsReview
                ? await runtime.entry.run(line_stock_world_js_1.MANAGER, async (v) => {
                    const reviewed = await runtime.operationGateway.prepareIssueConfirmation(v, post, opening, customer_link_fixture_js_1.company);
                    return runtime.operationGateway.invoke(v, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: post,
                        input: reviewed.review.input,
                        confirmationGrant: reviewed.grant,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    }, runtime.operationMediation.issueInvocation(v, 'UI'));
                })
                : await f.world.invoke('inventory_transaction_post', {
                    recordId: opening,
                    expectedRevision: 1,
                });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        }
        // A repair order at Open with one stocked line, and a slip waiting.
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await f.world.invoke('custom_repair_order_create', {
            recordId,
            legalEntityId: customer_link_fixture_js_1.company,
            values: { [field('repair_order_name')]: 'RO-STRANDED' },
            relations: {
                [(0, line_stock_fixture_js_1.rel)('repair_order_take_from')]: van,
                [(0, line_stock_fixture_js_1.rel)('repair_order_approver')]: f.morgan,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const line = await f.world.invoke('custom_repair_order_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: customer_link_fixture_js_1.company,
            values: {
                [field('repair_order_lines_line_number')]: '1',
                [field('repair_order_lines_description')]: 'Hose',
                [field('repair_order_lines_qty')]: '1',
            },
            relations: {
                [LINES]: recordId,
                [(0, line_stock_fixture_js_1.rel)('repair_order_lines_item')]: item,
            },
        });
        strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
        const taken = await f.world.invoke('custom_repair_order_lines_stock_draft_take', { recordId });
        strict_1.default.equal(taken.outcome, 'succeeded', JSON.stringify(taken));
        // Physical names from the released plan, for reads only.
        const physical = async (entityId, machine) => (await f.pool.query(`SELECT ent->>'physicalTableName' AS tab,
               (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                 WHERE c->>'canonicalFieldId'=$4) AS state
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
             WHERE ent->>'entityId'=$3`, [
            tenantId,
            environmentId,
            entityId,
            `${NS}:derived_state_field.machine.custom_${machine}`,
        ])).rows[0];
        const header = await physical(ORDER, 'repair_order');
        const slipTable = await physical((0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip'), 'repair_order_lines_stock_slip');
        const stateOf = async () => (await f.pool.query(`SELECT "${header.state}" AS state FROM north_star_module."${header.tab}" WHERE record_id=$1`, [recordId])).rows[0].state;
        const slipOf = (await f.pool.query(`SELECT (SELECT r #>> '{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
                    WHERE r->>'relationId'=$3) AS relation,
                  (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                    WHERE c->>'canonicalFieldId'=$4) AS name
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$5`, [
            tenantId,
            environmentId,
            (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order'),
            field('repair_order_lines_stock_slip_name'),
            (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip'),
        ])).rows[0];
        // This record's slips only.
        const slip = async () => (await f.pool.query(`SELECT record_id::text AS id, "${slipOf.name}" AS name, "${slipTable.state}" AS state
               FROM north_star_module."${slipTable.tab}" WHERE "${slipOf.relation}"=$1 ORDER BY 2`, [recordId])).rows;
        const readied = await slip();
        strict_1.default.deepEqual(readied.map((r) => r.state), [`${NS}:state.custom_repair_order_lines_stock_slip_ready`], 'Take readied one slip');
        // The owner moves Take to Done only. Approve (Open to Parts used)
        // now leaves the take steps from outside them: the change applies.
        await f.live({
            kind: 'extendLifecycle',
            entity: ORDER,
            states: [],
            transitions: [],
            stock: { lines: LINES, takeIn: ['Done'] },
        });
        const waiting = (await slip())[0];
        strict_1.default.deepEqual(waiting, readied[0], 'publishing the take-step edit left the slip as it was');
        // Staff issue the estimate to the customer, who opens it.
        const versionId = (await f.publish(recordId, 'custom_repair_order', sheet.templateId)).versionId;
        const issued = await f.staffAction('issue', recordId, versionId, null, customer_link_fixture_js_1.company, link.definitionId);
        strict_1.default.ok(issued.contactInvitation);
        const token = new URLSearchParams(new URL(issued.contactInvitation).hash.slice(1)).get('invite');
        const claims = f.identity.invitations.read(token, f.realm.origin);
        const handle = await f.redeem({ url: issued.contactInvitation, claims }, await f.account(f.morgan));
        strict_1.default.ok(handle, 'the named contact redeems the invitation');
        const grantDigest = (await f.pool.query('SELECT digest FROM platform.contact_grants WHERE grant_id=$1', [claims.grant])).rows[0].digest;
        const approve = async () => {
            const proof = (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(32).toString('base64url'));
            const opened = await f.reader.query('SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened', [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(handle),
                f.realm.generation,
                claims.grant,
                proof,
                (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(32).toString('base64url')),
            ]);
            strict_1.default.equal(opened.rows[0]?.opened, true);
            return (await f.reader.query('SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(handle),
                f.realm.generation,
                claims.grant,
                (0, node_crypto_1.randomUUID)(),
                'approve',
                grantDigest,
                proof,
            ])).rows;
        };
        // Refused while the stranded slip waits: nothing moved.
        strict_1.default.deepEqual(await approve(), [], 'a customer decision moved a record out of the take steps while its slip waits');
        strict_1.default.equal(await stateOf(), state('open'));
        strict_1.default.equal((await slip())[0]?.state, `${NS}:state.custom_repair_order_lines_stock_slip_ready`);
        // Staff read why on the record, in plain words.
        const access = await f.app.runtime.entry.run({}, (v) => f.app.runtime.documents.contactAccess(v, {
            surfaceId: `${NS}:surface.custom_repair_order_detail`,
            recordId,
            companyId: customer_link_fixture_js_1.company,
        }));
        strict_1.default.ok(access.events.some((e) => e.event === 'refuse'));
        const slipName = waiting.name;
        // Both moves of the link now leave the take steps from Open.
        strict_1.default.deepEqual(access.notices, [
            (0, line_stock_guard_js_1.customerDecisionHeldBySlip)('Approve repair', 'approve', 'parts', slipName),
            (0, line_stock_guard_js_1.customerDecisionHeldBySlip)('Approve repair', 'decline', 'parts', slipName),
        ]);
        // Staff discard the slip; the customer's decision now goes through.
        const discarded = await f.world.invoke('custom_repair_order_lines_stock_slip_action_discard', {
            recordId: waiting.id,
            expectedRevision: (await f.world.read('custom_repair_order_lines_stock_slip', waiting.id)).revision,
        });
        strict_1.default.equal(discarded.outcome, 'succeeded', JSON.stringify(discarded));
        const decided = await approve();
        strict_1.default.equal(decided.length, 1, 'the customer decides once nothing waits');
        strict_1.default.equal(decided[0].to_state, state('parts_used'));
        strict_1.default.equal(await stateOf(), state('parts_used'));
        const after = await f.app.runtime.entry.run({}, (v) => f.app.runtime.documents.contactAccess(v, {
            surfaceId: `${NS}:surface.custom_repair_order_detail`,
            recordId,
            companyId: customer_link_fixture_js_1.company,
        }));
        strict_1.default.equal(after.notices, undefined);
        // BATCH-249A (review M1): a record the customer has already decided
        // on reads no notice, even with a slip Ready: the decision cannot be
        // made from Parts used. The slip is put back to Ready directly (Take
        // works only at Done now), so a slip really waits on this record.
        await f.pool.query(`UPDATE north_star_module."${slipTable.tab}" SET "${slipTable.state}"=$2 WHERE record_id=$1`, [waiting.id, `${NS}:state.custom_repair_order_lines_stock_slip_ready`]);
        strict_1.default.deepEqual((await slip()).map((r) => r.state), [`${NS}:state.custom_repair_order_lines_stock_slip_ready`]);
        const decidedAccess = await f.app.runtime.entry.run({}, (v) => f.app.runtime.documents.contactAccess(v, {
            surfaceId: `${NS}:surface.custom_repair_order_detail`,
            recordId,
            companyId: customer_link_fixture_js_1.company,
        }));
        strict_1.default.equal(decidedAccess.notices, undefined, 'a record the customer already decided on read a customer-decision notice');
    });
});
