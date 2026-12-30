"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-209 (estimate 420 s)
/**
 * BOOKING-EDGES-1, round 6 (B1): the customer's answer on a link moves a
 * record by its own door (`platform.contact_decide`), and that record may have
 * a unit. It goes on having it, or lets go when the answer cancels it. A job
 * takes a machine in, the customer answers the estimate on the phone; then a
 * press by hand and a second job that finishes must not free the machine.
 * The customer reads and gets nothing of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const NS = 'northstar.app';
const UNIT = 'custom_machines';
const JOB = 'custom_jobs';
const HIRE = 'custom_hires';
const entity = (type) => `${NS}:entity.${type}`;
const named = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const lifecycle = (type, edges) => ({
    kind: 'declareLifecycle',
    entity: entity(type),
    initial: edges[0][1],
    states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map((label) => ({ label, role: 'inProgress' })),
    transitions: edges.map(([label, from, to, cancels]) => ({
        label,
        from,
        to,
        ...(cancels ? { cancels: true } : {}),
    })),
});
const refusal = (run) => run.then(() => null, (error) => error);
(0, node_test_1.default)('a job whose customer answers still has its unit, and lets go of it when the answer cancels the job', { timeout: 900_000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('booking-edges-customer', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        /** The company with these changes, to draft the next one from. */
        const patches = [];
        const design = () => {
            const read = customization.applyCustomizationPatches(base, patches);
            strict_1.default.ok(read.status === 'applied', JSON.stringify(read));
            return read.authored;
        };
        const sheet = {
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: `${NS}:template.custom_job_estimate`,
            revisionId: `${NS}:revision.custom_job_estimate_1`,
            previousRevisionId: null,
            entityId: entity(JOB),
            label: 'Estimate',
            documentKind: 'quote',
            headerQueryId: `${NS}:query.${JOB}_get`,
            identityFieldId: `${NS}:field.${JOB}_name`,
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
                { kind: 'field', label: 'Job', fieldId: `${NS}:field.${JOB}_name` },
            ],
            pageNumbers: true,
        };
        patches.push(named('Machines'), named('Jobs'), named('Hires'), lifecycle(UNIT, [
            ['Send to repair', 'Available', 'In repair'],
            ['Back in service', 'In repair', 'Available'],
        ]), lifecycle(JOB, [
            ['Take unit in', 'New', 'Estimate sent'],
            ['Accept', 'Estimate sent', 'Accepted'],
            ['Turn down', 'Estimate sent', 'Turned down', 'cancels'],
            ['Finish', 'Accepted', 'Done'],
        ]), {
            kind: 'addLink',
            entity: entity(JOB),
            label: 'Machine',
            target: entity(UNIT),
            required: false,
        }, {
            kind: 'addLink',
            entity: entity(JOB),
            target: entity('party'),
            label: 'Approver',
            recipientScope: 'tenantShared',
            required: false,
        }, sheet);
        const now = design();
        const resources = customization.bookableResourceTargets(now);
        const resource = customization.draftBookableResource(resources, {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: entity(UNIT) },
        });
        patches.push(resource, customization.draftBookingSlot(resources, customization.bookingOwnerTargets(now), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: entity(HIRE),
                resourceEntityId: entity(UNIT),
                role: 'machine',
                roleLabel: 'Machine',
            },
        }, [resource]));
        const booked = design();
        const link = {
            kind: 'declareCustomerLink',
            schemaVersion: 'northstar.customer-link/v1',
            label: 'Answer estimate',
            definitionId: `${NS}:link.${JOB}_answer_estimate`,
            entityId: entity(JOB),
            contactRelationId: `${NS}:relation.${JOB}_approver`,
            maximumLifetimeHours: 2,
            purpose: {
                kind: 'decide',
                templateId: sheet.templateId,
                revisionId: sheet.revisionId,
                disclosedFieldIds: [`${NS}:field.${JOB}_name`],
                includeCompanyName: true,
                approveOperationId: (0, booking_edges_world_js_1.op)(`${JOB}_action_accept`),
                declineOperationId: (0, booking_edges_world_js_1.op)(`${JOB}_action_turn_down`),
            },
        };
        const machine = booked.stateMachines.find((m) => m.entity.targetId === entity(UNIT));
        const step = (action, move) => ({
            kind: 'addLinkedStep',
            entity: entity(JOB),
            action,
            link: `${NS}:relation.${JOB}_machine`,
            operation: (0, booking_edges_world_js_1.op)(`${UNIT}_action_${move}`),
        });
        patches.push(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(booked), {
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: entity(UNIT),
                fieldId: (0, booking_rules_js_1.lifecycleStateField)(machine.machineId),
                values: [`${NS}:state.${UNIT}_in_repair`],
            },
        }), step('Take unit in', 'send_to_repair'), step('Finish', 'back_in_service'), link);
        await f.live({ kind: 'changeSet', patches });
        const disclosed = `${NS}:field.${JOB}_name`;
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
         WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [
            tenantId,
            environmentId,
            f.principalId,
            disclosed.replace(':field.', ':permission.customer_disclose_'),
            disclosed,
        ]);
        const w = (0, booking_edges_world_js_1.edgesOver)(f.world);
        const job = async (name, unit) => (await f.world.create(JOB, { name }, { machine: unit, approver: f.morgan })).recordId;
        const press = async (id, action, outcome) => {
            const reviewed = await w.review(JOB, id, action);
            const line = reviewed.review.moveLines?.[0];
            strict_1.default.equal(line?.outcome, outcome, `${action}: ${JSON.stringify(line)}`);
            await w.confirm(JOB, action, reviewed);
        };
        /** The customer opens the issued estimate and answers on the phone. */
        const answer = async (id, choice) => {
            const { versionId } = await f.publish(id, JOB, sheet.templateId);
            const issued = await f.staffAction('issue', id, versionId, null, customer_link_fixture_js_1.company, link.definitionId);
            strict_1.default.ok(issued.contactInvitation);
            const token = new URLSearchParams(new URL(issued.contactInvitation).hash.slice(1)).get('invite');
            const claims = f.identity.invitations.read(token, f.realm.origin);
            const handle = await f.redeem({ url: issued.contactInvitation, claims }, await f.account(f.morgan));
            strict_1.default.ok(handle, 'the named contact redeems the invitation');
            const { rows } = await f.pool.query('SELECT digest FROM platform.contact_grants WHERE grant_id=$1', [claims.grant]);
            const [yes, no] = [1, 2].map(() => (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(32).toString('base64url')));
            const session = [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(handle),
                f.realm.generation,
                claims.grant,
            ];
            await f.reader.query('SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)', [...session, yes, no]);
            const decided = await f.reader.query('SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
                ...session,
                (0, node_crypto_1.randomUUID)(),
                choice,
                rows[0].digest,
                choice === 'approve' ? yes : no,
            ]);
            strict_1.default.equal(decided.rows.length, 1, 'the customer could not answer');
            // What the customer gets back is what it was before holds.
            strict_1.default.deepEqual(Object.keys(decided.rows[0]).sort(), [
                'decided_at',
                'decision',
                'digest',
                'outcome',
                'to_state',
                'version',
            ]);
        };
        const open = async (unit) => (await f.pool.query(`SELECT holder_id::text AS holder FROM platform.record_holds
              WHERE held_id=$1 AND let_go_at IS NULL ORDER BY taken_at`, [unit])).rows.map((row) => row.holder);
        const freed = async (unit) => (await refusal(w.move(UNIT, unit, 'back_in_service')))?.code ?? 'freed';
        const unit = (await f.world.create(UNIT, { name: 'Loader 1' }, {}))
            .recordId;
        const first = await job('Job A', unit);
        await press(first, 'take_unit_in', 'move');
        await answer(first, 'approve');
        strict_1.default.equal(await w.state(JOB, first), 'accepted');
        strict_1.default.equal(await w.state(UNIT, unit), 'in_repair');
        strict_1.default.equal(await freed(unit), 'MODULE_RECORD_STILL_HELD', 'a unit in repair was freed by hand after its customer answered');
        // A second job on the machine finishes: it stays, the first has it.
        const second = await job('Job B', unit);
        await press(second, 'take_unit_in', 'alreadyMoved');
        await answer(second, 'approve');
        await press(second, 'finish', 'stillHeld');
        strict_1.default.equal(await w.state(UNIT, unit), 'in_repair');
        strict_1.default.deepEqual(await open(unit), [first]);
        await press(first, 'finish', 'move');
        strict_1.default.equal(await w.state(UNIT, unit), 'available');
        // An answer that cancels the job lets go; the machine stays where it is.
        const third = await job('Job C', unit);
        await press(third, 'take_unit_in', 'move');
        strict_1.default.deepEqual(await open(unit), [third]);
        await answer(third, 'decline');
        strict_1.default.equal(await w.state(JOB, third), 'turned_down');
        strict_1.default.equal(await w.state(UNIT, unit), 'in_repair');
        strict_1.default.deepEqual(await open(unit), [], 'a job the customer cancelled still has its unit');
        strict_1.default.equal(await freed(unit), 'freed');
        // The customer's login may neither read nor write who has a unit.
        for (const statement of [
            'SELECT 1 FROM platform.record_holds',
            `SELECT north_star_internal.record_hold_answered('${tenantId}','${environmentId}','{}','{}','x','${first}','x')`,
            `SELECT north_star_internal.record_hold_own_move('${tenantId}','${environmentId}','{}','x','${first}','x',true)`,
            `SELECT platform.record_hold_write('${first}','moved','x','${first}',null,'x')`,
        ])
            strict_1.default.equal((await refusal(f.reader.query(statement)))?.code, '42501', statement);
    });
});
