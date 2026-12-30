"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-605 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (REPAIR S5 and S7, HIRE S43): two links of one
 * record lead to the same customer, asked at every save or only at a move, and
 * the customer behind a link is still active when the work is agreed. In a
 * workshop and in a hire firm.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const links_agree_fixture_js_1 = require("../helpers/links-agree-fixture.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const NOT_SAVED = /The Customer of the linked Machine is not the Customer of this record\. Nothing was saved\. Choose the two that belong together\./u;
(0, node_test_1.default)('two links agree, and the linked record is there', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('links-agree', [links_agree_fixture_js_1.WORKSHOP, links_agree_fixture_js_1.MAKE_JOB, links_agree_fixture_js_1.HIRE, links_agree_fixture_js_1.THEIRS, links_agree_fixture_js_1.CONTRACT_THEIRS, ...links_agree_fixture_js_1.STILL_THERE], async (w) => {
    const agree = async (type, id) => w.tried(`${type}_action_agree`, await w.onRecord(type, id));
    const role = (party, kind) => w.create('party_role', { kind: `${proof_names_js_1.N}option.${kind}`, status: `${proof_names_js_1.N}option.active` }, { party });
    const count = async (type) => (await w.all(type)).length;
    const [birch, oak] = [await w.party('Birch'), await w.party('Oak')];
    for (const one of [birch, oak])
        await role(one, 'customer');
    const mower = await w.create(links_agree_fixture_js_1.MACHINE, { name: 'Mower' }, { customer: birch });
    const ours = await w.create(links_agree_fixture_js_1.MACHINE, { name: 'Our loader' });
    await t.test('a job names the customer of its machine', async () => {
        const job = (links) => w.create(links_agree_fixture_js_1.JOB, { name: 'Service' }, links);
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(job({ customer: oak, machine: mower })), NOT_SAVED);
        strict_1.default.equal(await count(links_agree_fixture_js_1.JOB), 0);
        const id = await job({ customer: birch, machine: mower });
        strict_1.default.equal(await agree(links_agree_fixture_js_1.JOB, id), 'succeeded');
    });
    await t.test('work for ourselves, and a job without a machine', async () => {
        for (const links of [
            { machine: ours },
            { machine: mower },
            { customer: oak },
        ]) {
            const id = await w.create(links_agree_fixture_js_1.JOB, { name: 'Free of it' }, links);
            strict_1.default.equal(await agree(links_agree_fixture_js_1.JOB, id), 'succeeded');
        }
        // A machine that is nobody's is not the customer's machine.
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.create(links_agree_fixture_js_1.JOB, { name: 'Not theirs' }, { customer: oak, machine: ours })), NOT_SAVED);
    });
    await t.test('the button of another record is refused too', async () => {
        const before = await count(links_agree_fixture_js_1.JOB);
        const make = async (customer) => {
            const id = await w.create(links_agree_fixture_js_1.ESTIMATE, { name: 'Estimate' }, { customer, machine: mower });
            const button = w.authored.documentGenerations.find(({ label }) => label === 'Make job');
            return w.tried(button.operationId.split(':operation.')[1], await w.onRecord(links_agree_fixture_js_1.ESTIMATE, id));
        };
        strict_1.default.match(await make(oak), NOT_SAVED);
        strict_1.default.equal(await count(links_agree_fixture_js_1.JOB), before);
        strict_1.default.equal(await make(birch), 'succeeded');
        strict_1.default.equal(await count(links_agree_fixture_js_1.JOB), before + 1);
    });
    await t.test('a hire firm asks only when it agrees', async () => {
        const contract = await w.create(links_agree_fixture_js_1.CONTRACT, { name: 'C-17' }, { customer: birch });
        const rental = await w.create(links_agree_fixture_js_1.RENTAL, { name: 'Pump' }, { customer: oak, contract });
        strict_1.default.match(await agree(links_agree_fixture_js_1.RENTAL, rental), /Agree is not possible now\. Contract C-17 names Birch as Customer, and this record names Oak as Customer\. Nothing was changed\./u);
        strict_1.default.equal(await w.state(links_agree_fixture_js_1.RENTAL, rental), 'quote');
        const right = await w.create(links_agree_fixture_js_1.RENTAL, { name: 'Pump' }, { customer: birch, contract });
        strict_1.default.equal(await agree(links_agree_fixture_js_1.RENTAL, right), 'succeeded');
    });
    await t.test('a contract that was archived, and brought back', async () => {
        const contract = await w.create(links_agree_fixture_js_1.CONTRACT, { name: 'C-18' }, { customer: birch });
        const rental = await w.create(links_agree_fixture_js_1.RENTAL, { name: 'Saw' }, { customer: birch, contract });
        const { revision } = await w.world.read(links_agree_fixture_js_1.CONTRACT, contract);
        strict_1.default.equal(await w.archive(links_agree_fixture_js_1.CONTRACT, contract), 'succeeded');
        strict_1.default.match(await agree(links_agree_fixture_js_1.RENTAL, rental), /Agree is not possible now\. Contract C-18 is no longer active: it was archived or merged into another one\. Nothing was changed\./u);
        strict_1.default.equal(await w.state(links_agree_fixture_js_1.RENTAL, rental), 'quote');
        strict_1.default.equal(await w.restore(links_agree_fixture_js_1.CONTRACT, contract, revision + 1), 'succeeded');
        strict_1.default.equal(await agree(links_agree_fixture_js_1.RENTAL, rental), 'succeeded');
    });
    await t.test('a customer whose role is no longer active', async () => {
        const dale = await w.party('Dale');
        const job = await w.create(links_agree_fixture_js_1.JOB, { name: 'Pump' }, { customer: dale });
        const NONE = /Customer Dale has no Party role where Party role is Customer and Role status is Active\./u;
        strict_1.default.match(await agree(links_agree_fixture_js_1.JOB, job), NONE);
        // A supplier who is active is no active customer.
        await role(dale, 'supplier');
        strict_1.default.match(await agree(links_agree_fixture_js_1.JOB, job), NONE);
        const customer = await role(dale, 'customer');
        strict_1.default.equal(await agree(links_agree_fixture_js_1.JOB, job), 'succeeded');
        await w.move(links_agree_fixture_js_1.JOB, job, 'back_to_draft');
        await w.press('party_role_update', {
            ...(await w.onRecord('party_role', customer)),
            patch: { [(0, proof_names_js_1.field)('party_role_status')]: `${proof_names_js_1.N}option.inactive` },
        });
        strict_1.default.match(await agree(links_agree_fixture_js_1.JOB, job), NONE);
        strict_1.default.equal(await w.state(links_agree_fixture_js_1.JOB, job), 'draft');
    });
    await t.test('a role that ends at the same moment', async () => {
        const elm = await w.party('Elm');
        const customer = await role(elm, 'customer');
        const job = await w.create(links_agree_fixture_js_1.JOB, { name: 'Pump' }, { customer: elm });
        const other = await w.pool.connect();
        try {
            await other.query('BEGIN');
            await other.query(`UPDATE north_star_module.${(0, index_js_1.physicalNameFor)('table', (0, proof_names_js_1.entity)('party_role'))}
                  SET ${(0, index_js_1.physicalNameFor)('column', (0, proof_names_js_1.field)('party_role_status'))} = $1
                WHERE record_id = $2`, [`${proof_names_js_1.N}option.inactive`, customer]);
            let over = false;
            const answer = agree(links_agree_fixture_js_1.JOB, job).finally(() => {
                over = true;
            });
            const waits = async () => (await w.pool.query(`SELECT 1 FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'`)).rows.length > 0;
            while (!over && !(await waits()))
                await new Promise((resolve) => setTimeout(resolve, 25));
            await other.query('COMMIT');
            strict_1.default.match(await answer, /Customer Elm has no Party role where/u);
        }
        finally {
            other.release(true);
        }
        strict_1.default.equal(await w.state(links_agree_fixture_js_1.JOB, job), 'draft');
    });
    await t.test('customers that are merged are one customer', async () => {
        const twice = await w.party('Birch twice');
        const mine = await w.create(links_agree_fixture_js_1.MACHINE, { name: 'Old mower' }, { customer: twice });
        const job = () => w.create(links_agree_fixture_js_1.JOB, { name: 'Repair' }, { customer: birch, machine: mine });
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(job()), NOT_SAVED);
        const pair = {
            entityId: (0, proof_names_js_1.entity)('party'),
            duplicateId: twice,
            keepId: birch,
        };
        const at = (run) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
        // While something open names the duplicate, they are not merged.
        const early = await at((view) => w.app.runtime.recordMerges.preview(view, pair));
        strict_1.default.ok(early.kind === 'preview' && early.confirmation === null);
        strict_1.default.deepEqual(early.blockers.flatMap(({ shown }) => shown.map((x) => x.recordId)), [mine]);
        await w.move(links_agree_fixture_js_1.MACHINE, mine, 'scrap');
        const seen = await at((view) => w.app.runtime.recordMerges.preview(view, pair));
        strict_1.default.ok(seen.kind === 'preview' && seen.confirmation);
        const done = await at((view) => w.app.runtime.recordMerges.confirm(view, {
            ...pair,
            ...seen.confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.equal(done.kind, 'merged', JSON.stringify(done));
        // The finished machine keeps the name that was merged away.
        strict_1.default.equal(await agree(links_agree_fixture_js_1.JOB, await job()), 'succeeded');
    });
    await t.test('a machine sold after its job was written', async () => {
        const id = await w.create(links_agree_fixture_js_1.JOB, { name: 'Before the sale' }, { customer: birch, machine: mower });
        await w.pool.query(`UPDATE north_star_module.${(0, index_js_1.physicalNameFor)('table', (0, proof_names_js_1.entity)(links_agree_fixture_js_1.MACHINE))}
                SET ${(0, index_js_1.physicalNameFor)('column', `${(0, proof_names_js_1.relation)(`${links_agree_fixture_js_1.MACHINE}_customer`)}/target-record-id`)} = $1
              WHERE record_id = $2`, [oak, mower]);
        // It differs already, and no save brought that: it can be corrected.
        await w.edit(links_agree_fixture_js_1.JOB, id, { notes: 'Ask who pays' });
        strict_1.default.equal(await w.value(links_agree_fixture_js_1.JOB, id, 'notes'), 'Ask who pays');
        strict_1.default.match(await agree(links_agree_fixture_js_1.JOB, id), /Machine Mower names Oak as Customer, and this record names Birch as Customer/u);
        strict_1.default.equal(await w.state(links_agree_fixture_js_1.JOB, id), 'draft');
    });
}));
