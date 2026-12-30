"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-707 (estimate 330 s)
/**
 * LINK-START-1 on PostgreSQL, through the Customize service: the rule is set,
 * taken off, set again and rolled back. Saved values stay; what says where a
 * value came from stays true while the rule is off, and nobody writes it.
 *
 * Contracts and sites are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const link_start_fixture_js_1 = require("../helpers/link-start-fixture.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const step = (name, change) => ({
    name,
    draft: () => change,
});
const NOTE = (0, link_start_fixture_js_1.fromSite)('access_note');
const off = (fieldId) => ({
    kind: 'declareStartingValue',
    entity: NOTE.entity,
    fieldId,
    remove: 'yes',
});
(0, node_test_1.default)('a rule set, taken off, set again and rolled back', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('link-start-off', [step('A field of the customers', link_start_fixture_js_1.CUSTOMER_FIELD)], async (w) => {
    // Customers take a link once a field of their own is live.
    await w.ship([
        step('Contracts and sites', link_start_fixture_js_1.LINK_START_TYPES),
        step('Stages', {
            kind: 'declareLifecycle',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Agreed' }],
            transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
        }),
        step('An edit of an agreed contract is approved', {
            kind: 'requireApproval',
            entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
            changes: true,
            whileIn: ['Agreed'],
            requesterMayDecide: true,
        }),
    ]);
    const site = await w.create(link_start_fixture_js_1.SITES, {
        name: 'Mill',
        access_note: 'Blue gate',
    });
    const contract = (name) => w.create(link_start_fixture_js_1.CONTRACTS, { name }, { site });
    const shown = async (id) => {
        const { values } = await w.world.read(link_start_fixture_js_1.CONTRACTS, id);
        return ['access_note', 'access_note_comes_from'].map((local) => values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_${local}`)] ?? null);
    };
    const before = await contract('Before');
    await w.ship([
        step('The note starts as the one of the site', NOTE),
        step('And the salesperson', link_start_fixture_js_1.salesRule),
    ]);
    const looked = await contract('Looked up');
    strict_1.default.deepEqual(await shown(looked), [
        'Blue gate',
        'Access note of Site',
    ]);
    strict_1.default.equal((await w.world.read(link_start_fixture_js_1.CONTRACTS, before)).values[(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)] ?? null, null);
    await w.ship([
        step('Off', off(NOTE.fieldId)),
        step('And off', off(link_start_fixture_js_1.SALESPERSON)),
    ]);
    // The value stays, and a typed one is told as typed.
    await w.edit(link_start_fixture_js_1.CONTRACTS, looked, { name: 'Still' });
    strict_1.default.deepEqual(await shown(looked), [
        'Blue gate',
        'Access note of Site',
    ]);
    await w.edit(link_start_fixture_js_1.CONTRACTS, looked, {
        access_note: 'Mine',
        access_note_comes_from: 'The boss said so',
    });
    strict_1.default.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
    const plain = await contract('While off');
    strict_1.default.deepEqual(await shown(plain), [null, null]);
    await w.ship([step('On again', NOTE)]);
    await w.edit(link_start_fixture_js_1.CONTRACTS, looked, { name: 'On again' });
    strict_1.default.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
    await w.edit(link_start_fixture_js_1.CONTRACTS, plain, { name: 'Not touched' });
    strict_1.default.deepEqual(await shown(plain), [null, null]);
    strict_1.default.equal((await shown(await contract('New')))[0], 'Blue gate');
    // A text emptied by a change that was approved stays empty, also when
    // the rule could fill it again; nothing else is added to that change.
    const agreed = await contract('Agreed');
    strict_1.default.equal((await shown(agreed))[0], 'Blue gate');
    await w.move(link_start_fixture_js_1.CONTRACTS, agreed, 'agree');
    const change = {
        ...(await w.onRecord(link_start_fixture_js_1.CONTRACTS, agreed)),
        patch: { [NOTE.fieldId]: null },
    };
    const asManager = (body) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, body);
    const approvals = w.app.runtime.recordApprovals;
    const asked = await asManager((view) => approvals.submit(view, `northstar.app:operation.${link_start_fixture_js_1.CONTRACTS}_update`, change, agent_world_js_1.COMPANY));
    strict_1.default.equal(await asManager((view) => approvals.decide(view, asked, 'APPROVED', 'As we said')), 'decided');
    strict_1.default.deepEqual(await shown(agreed), [null, 'Left empty by a person']);
    await w.service.rollback();
    strict_1.default.deepEqual(await shown(await contract('Rolled back')), [
        null,
        null,
    ]);
    strict_1.default.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
}));
