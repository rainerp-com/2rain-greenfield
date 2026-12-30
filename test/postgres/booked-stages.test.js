"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-519 (estimate 221 s)
/**
 * BOOKED-STAGES-1 on PostgreSQL: one design made through Customize (a record
 * with a customer, a period, amounts, stages with an approval, and a booking
 * that moves stock), then one record through its whole life. A Quote cannot
 * be held or contracted; Approve waits for somebody else's decision; the unit
 * is held, handed over and taken back only while Contracted, its stock moves
 * with it; the fields stay as they were approved; and the record is not closed or cancelled while a booking is live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const VISIT = 'custom_visit';
const APPROVE = `${agent_world_js_1.NS}:operation.${VISIT}_action_approve`;
const outcome = async (run) => {
    try {
        const r = (await run());
        return r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r);
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)} ${JSON.stringify(e.details ?? null)}`;
    }
};
(0, node_test_1.test)('a booked record with stages is booked only once contracted, moves its stock, and is not closed while booked', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('booked-stages', async (worlds) => {
        const world = await worlds.fresh('booked-stages');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        });
        try {
            const { service } = opened;
            const design = await service.draft((0, index_js_2.draftBookedRecord)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), {
                label: 'Visit',
                customer: { target: `${agent_world_js_1.NS}:entity.party`, label: 'Customer' },
                booked: { newLabel: 'Equipment' },
                stock: {
                    itemLink: 'Stock item',
                    homeLink: 'Available at',
                    outLink: 'Out at',
                },
                stages: true,
                amounts: ['Agreed price', 'Deposit'],
            }), 'visualBuilder');
            strict_1.default.ok(design.status === 'drafted', JSON.stringify(design));
            await service.approve(design.patchId);
            await service.activate(design.patchId);
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
                role: 'equipment',
                values: {},
            });
            const s = await u.stockedUnit();
            const wall = (hours) => ({
                schemaVersion: index_js_1.DATE_TIME_VALUE_VERSION,
                civil: u.local(hours),
            });
            const { recordId: visit } = await world.create(VISIT, {
                name: 'V-1',
                currency: 'CAD',
                starts_at: wall(0),
                ends_at: wall(6),
                agreed_price: '45',
                deposit: '300',
            }, { customer: (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge) });
            const revision = async () => (await world.read(VISIT, visit)).revision;
            const move = async (action) => outcome(async () => world.invoke(`${VISIT}_action_${action}`, {
                recordId: visit,
                expectedRevision: await revision(),
            }));
            const press = async (verb, args) => {
                const reviewed = verb === 'start' || verb === 'return'
                    ? await u.review(visit, verb, String(args.bookingId))
                    : null;
                return world.invoke(`${VISIT}_equipment_${verb}`, {
                    recordId: visit,
                    expectedRevision: await revision(),
                    arguments: { ...args, ...reviewed?.arguments },
                });
            };
            const hold = () => press('hold', {
                resourceId: s.unit,
                quantity: '1',
                interval: { kind: 'now', end: u.local(6) },
            });
            const booked = async (run) => (await run).capabilityResult;
            await t.test('Hold on a Quote is refused', async () => {
                strict_1.default.match(await outcome(hold), /booking\.ownerStateNotAllowed/u);
                strict_1.default.notEqual(await move('contract'), 'succeeded');
            });
            await t.test('Approve waits for the decision of another person', async () => {
                strict_1.default.match(await move('approve'), /MODULE_MOVE_APPROVAL_REQUIRED/u);
                const login = new URL(world.databaseUrl);
                login.username = 'north_star_runtime';
                const pool = new pg_1.default.Pool({ connectionString: login.href });
                try {
                    await approveByAnother(world, admin, pool, visit, await revision());
                }
                finally {
                    await pool.end();
                }
                strict_1.default.equal(await move('approve'), 'succeeded');
                strict_1.default.match(await outcome(hold), /booking\.ownerStateNotAllowed/u, 'an approved record is not contracted yet');
                strict_1.default.equal(await move('contract'), 'succeeded');
            });
            await t.test('without a contract to sign too, a contracted record cannot be edited', async () => {
                strict_1.default.match(await outcome(async () => world.invoke(`${VISIT}_update`, {
                    recordId: visit,
                    expectedRevision: await revision(),
                    patch: { [`${agent_world_js_1.NS}:field.${VISIT}_deposit`]: '250' },
                })), /MODULE_OPERATION_PRECONDITION_REFUSED/u);
            });
            await t.test('contracted: held, handed over with its stock, and not closed or cancelled until it is back', async () => {
                const held = await booked(hold());
                const waits = /MODULE_MOVE_BOOKINGS_OPEN/u;
                strict_1.default.match(await move('close'), waits);
                const confirmed = await booked(press('confirm', {
                    bookingId: held.bookingId,
                    bookingRevision: held.revision,
                }));
                strict_1.default.match(await move('cancel_contract'), waits);
                const out = await booked(press('start', {
                    bookingId: held.bookingId,
                    bookingRevision: confirmed.revision,
                    reason: null,
                }));
                strict_1.default.deepEqual(await u.sides(s), [0, 1]);
                strict_1.default.match(await move('close'), waits);
                await press('return', {
                    bookingId: held.bookingId,
                    bookingRevision: out.revision,
                    reason: null,
                });
                strict_1.default.deepEqual(await u.sides(s), [1, 0]);
                strict_1.default.equal(await move('close'), 'succeeded');
            });
        }
        finally {
            await opened.close();
            await admin.end();
            await world.close();
        }
    });
});
/** Somebody else, who holds the approval's own right, approves it. */
async function approveByAnother(world, admin, pool, recordId, expectedRevision) {
    const view = (run) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
    const [tenantId, environmentId, managerId] = await view(async (v) => [
        v.tenantId,
        v.environmentId,
        v.principalId,
    ]);
    const [principalId, roleId] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    await admin.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)', [tenantId, environmentId, roleId, `bs-${roleId.slice(0, 8)}`]);
    await admin.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)', [
        tenantId,
        environmentId,
        roleId,
        `${agent_world_js_1.NS}:permission.${VISIT}_approve_approve`,
        `${agent_world_js_1.NS}:entity.${VISIT}`,
    ]);
    await admin.query('INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)', [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), principalId, roleId, agent_world_js_1.COMPANY]);
    const contextFor = (id) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId: tenantId,
        environmentId: environmentId,
        principalId: id,
    })).enter({});
    const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(pool);
    const at = { operationId: APPROVE, recordId };
    const approvalId = await view(async (v) => approvals.request(v, await contextFor(managerId), {
        ...at,
        expectedRevision,
    }));
    strict_1.default.equal(await view(async (v) => approvals.decide(v, await contextFor(managerId), {
        ...at,
        approvalId,
        decision: 'APPROVED',
    })), 'selfRefused', 'the person who asked approved their own request');
    strict_1.default.equal(await view(async (v) => approvals.decide(v, await contextFor(principalId), {
        ...at,
        approvalId,
        decision: 'APPROVED',
    })), 'decided');
}
