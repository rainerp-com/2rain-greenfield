"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-606 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (review of e0a5cf328): the numbers an action
 * gives know every one that was ever given. The letters change, a record is
 * agreed in between and its number is written over; then the letters go back,
 * by a new change or by the release before. The number that no record shows any
 * more is on somebody's paper, and nobody else gets it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const move_number_fixture_js_1 = require("../helpers/move-number-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const CONTRACT = (0, proof_names_js_1.field)(`${move_number_fixture_js_1.HIRE}_contract_number`);
const APPROVAL = (0, proof_names_js_1.field)(`${move_number_fixture_js_1.JOB}_approval_number`);
(0, node_test_1.default)('letters that change and go back', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('move-number-letters', async ({ connection: c }) => {
    const made = (0, three_in_one_setup_js_1.composeSteps)([
        move_number_fixture_js_1.TYPES,
        move_number_fixture_js_1.STEP,
        move_number_fixture_js_1.CONTRACT_NUMBER,
        move_number_fixture_js_1.APPROVAL_NUMBER,
    ]);
    const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'move-number-letters',
        compiledApplication: (0, combined_business_js_1.installableRelease)(made.changes.map(({ patch }) => patch)),
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const over = (company) => {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), '', options.tenantSlug, company);
            const press = async (operation, input) => {
                const done = await world.invoke(operation, input);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            return {
                create: async (type, links = {}, more = {}) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    await press(`${type}_create`, {
                        recordId,
                        ...(type !== 'legal_entity' && { legalEntityId: company }),
                        values: { [(0, proof_names_js_1.field)(`${type}_name`)]: 'Test', ...more },
                        relations: links,
                    });
                    return recordId;
                },
                press: async (type, recordId, action, more = {}) => press(`${type}_${action}`, {
                    recordId,
                    expectedRevision: (await world.read(type, recordId)).revision,
                    ...more,
                }),
                read: async (type, id, of) => (await world.read(type, id)).values[of] ?? null,
            };
        };
        const w = over(agent_world_js_1.COMPANY);
        const agreed = async (on = w) => {
            const id = await on.create(move_number_fixture_js_1.HIRE);
            await on.press(move_number_fixture_js_1.HIRE, id, 'action_agree');
            return id;
        };
        const contract = (id, on = w) => on.read(move_number_fixture_js_1.HIRE, id, CONTRACT);
        const approval = (id) => w.read(move_number_fixture_js_1.JOB, id, APPROVAL);
        const numbered = (type, numberField, prefix, start, ...actions) => ({
            kind: 'declareNumbering',
            entity: (0, proof_names_js_1.entity)(type),
            numberField,
            prefix,
            start,
            onMoves: actions.map((label) => (0, move_number_fixture_js_1.moveId)(made.authored, type, label)),
        });
        const draft = (...patches) => service.draft((patches.length === 1
            ? patches[0]
            : {
                kind: 'changeSet',
                patches,
            }), 'visualBuilder');
        const publish = async (...patches) => {
            const change = await draft(...patches);
            strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
            await service.approve(change.patchId);
            const { status } = await service.activate(change.patchId);
            strict_1.default.equal(status, 'activated');
        };
        const [first, second] = [await agreed(), await agreed()];
        strict_1.default.deepEqual([await contract(first), await contract(second)], ['C-1', 'C-2']);
        const job = await w.create(move_number_fixture_js_1.JOB);
        await w.press(move_number_fixture_js_1.JOB, job, 'action_approve');
        strict_1.default.equal(await approval(job), 'A-0101');
        await publish(numbered(move_number_fixture_js_1.HIRE, CONTRACT, 'D', '1', 'Agree'), numbered(move_number_fixture_js_1.JOB, APPROVAL, 'E', '1', 'Approve', 'Approve by phone'));
        await w.press(move_number_fixture_js_1.HIRE, second, 'action_back_to_quote');
        await w.press(move_number_fixture_js_1.HIRE, second, 'action_agree');
        strict_1.default.equal(await contract(second), 'D-1');
        // The other one is written over by the action of a visit.
        await w.press(move_number_fixture_js_1.JOB, job, 'action_take_back');
        const visit = await w.create(move_number_fixture_js_1.VISIT, {
            [(0, proof_names_js_1.relation)(`${move_number_fixture_js_1.VISIT}_job`)]: job,
        });
        await (0, move_number_fixture_js_1.finishVisit)(app.runtime, agent_world_js_1.COMPANY, visit);
        strict_1.default.equal(await approval(job), 'E-1');
        await t.test('a change back is told which number comes next', async () => {
            const low = await draft(numbered(move_number_fixture_js_1.HIRE, CONTRACT, 'C', '2', 'Agree'));
            strict_1.default.match(low.message ?? low.status, /C-2 was given in “Contract number” before, and no number is given a second time, so the numbers cannot start at C-2\. Start at 3 or higher, or choose other letters\./u);
            const right = await draft(numbered(move_number_fixture_js_1.HIRE, CONTRACT, 'C', '3', 'Agree'));
            strict_1.default.equal(right.status, 'drafted', JSON.stringify(right));
        });
        await t.test('the release before goes on after the highest', async () => {
            await service.rollback();
            strict_1.default.equal(await contract(await agreed()), 'C-3');
            // The one that gave its number away gets a new one as well.
            await w.press(move_number_fixture_js_1.HIRE, second, 'action_back_to_quote');
            await w.press(move_number_fixture_js_1.HIRE, second, 'action_agree');
            strict_1.default.equal(await contract(second), 'C-4');
            const next = await w.create(move_number_fixture_js_1.JOB);
            await w.press(move_number_fixture_js_1.JOB, next, 'action_approve');
            strict_1.default.equal(await approval(next), 'A-0102');
        });
        await t.test('another company counts its own only', async () => {
            const other = over(await w.create('legal_entity', {}, {
                [(0, proof_names_js_1.field)('legal_entity_code')]: 'SF',
                [(0, proof_names_js_1.field)('legal_entity_is_default')]: false,
                [(0, proof_names_js_1.field)('legal_entity_status')]: `${proof_names_js_1.N}option.legal_entity_status_active`,
            }));
            strict_1.default.equal(await contract(await agreed(other), other), 'C-1');
        });
        await t.test('a mistake somebody typed is no given number', async () => {
            await publish({
                kind: 'declareNumbering',
                entity: (0, proof_names_js_1.entity)(move_number_fixture_js_1.HIRE),
                remove: 'yes',
            });
            const id = await w.create(move_number_fixture_js_1.HIRE);
            for (const typed of ['C-900', 'D-900', 'none'])
                await w.press(move_number_fixture_js_1.HIRE, id, 'update', {
                    patch: { [CONTRACT]: typed },
                });
            const again = await draft(numbered(move_number_fixture_js_1.HIRE, CONTRACT, 'C', '5', 'Agree'));
            strict_1.default.equal(again.status, 'drafted', JSON.stringify(again));
        });
    }
    finally {
        await close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
