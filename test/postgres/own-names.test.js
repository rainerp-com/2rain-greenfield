"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-708 (estimate 240 s)
/**
 * OWN-NAMES-1 on PostgreSQL: no sentence names a record to somebody who sees
 * only their own. Ana sees every job, Ben only the ones that name him; both are
 * stopped by the same rules, and only who may open the other job is told which
 * one it is. "Who has it" and "already opened" cannot tell Ben anything: a type
 * with such a step cannot be kept to a role's own records.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const own_names_fixture_js_1 = require("../helpers/own-names-fixture.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
(0, node_test_1.default)('OWN-NAMES-1: a step that takes a record, or opens one, and "only their own" are refused together', () => {
    for (const part of [own_names_fixture_js_1.HAS_IT, own_names_fixture_js_1.OPENS]) {
        strict_1.default.equal((0, role_reads_fixture_js_1.shop)(...part).said, null, 'the part alone is fine');
        for (const both of [
            [...part, role_reads_fixture_js_1.ownJobs],
            [role_reads_fixture_js_1.ownJobs, ...part],
        ])
            strict_1.default.match(String((0, role_reads_fixture_js_1.shop)(...both).said), /cannot be kept to its own records of Jobs/u);
    }
});
(0, node_test_1.default)('OWN-NAMES-1: linked records are named only to who may open them', async (t) => {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('own-names', ...own_names_fixture_js_1.LINKED_JOBS, role_reads_fixture_js_1.ownJobs);
    let made = 0;
    const job = (name, worker, main, customer) => w.made(role_reads_fixture_js_1.JOB, { name, value: String(4000 + (made += 1)) }, {
        ...(worker && { technician: worker }),
        ...(main && { [own_names_fixture_js_1.MAIN]: main }),
        ...(customer && { customer }),
    });
    const press = async (who, verb, id) => strict_1.default.equal((await w.act(who, role_reads_fixture_js_1.JOB, `action_${verb}`, id)).outcome, 'succeeded');
    /** All that a refused press tells, as text; the job stays as it was. */
    const refused = async (who, verb, id) => {
        const before = await w.get(w.ana, role_reads_fixture_js_1.JOB, id);
        let told = '';
        await strict_1.default.rejects(w.act(who, role_reads_fixture_js_1.JOB, verb, id), (error) => {
            told = JSON.stringify([error.message, error]);
            return true;
        });
        strict_1.default.deepEqual(await w.get(w.ana, role_reads_fixture_js_1.JOB, id), before);
        return told;
    };
    const tellsNothing = (told, ...hers) => {
        for (const one of hers)
            strict_1.default.ok(!told.includes(one), `another person's job was told: ${told}`);
    };
    await t.test('the jobs that belong to this one', async () => {
        const mine = await job('Alpha', w.ben.worker);
        const hers = await job('Secret part', w.ana.worker, mine);
        const nobodys = await job('Hidden part', undefined, mine);
        const told = await refused(w.ben, 'action_finish', mine);
        strict_1.default.match(told, /Alpha waits for something you cannot see\./u);
        tellsNothing(told, 'Secret part', 'Hidden part', hers, nobodys, 'is Open');
        const all = await refused(w.ana, 'action_finish', mine);
        strict_1.default.match(all, /Jobs Secret part is Open/u);
        strict_1.default.match(all, /Jobs Hidden part is Open/u);
        // One of them is his: that one is named, and that there is more, uncounted.
        await job('Own part', w.ben.worker, mine);
        const some = await refused(w.ben, 'action_finish', mine);
        strict_1.default.match(some, /Jobs Own part is Open, and there is more that you cannot see\./u);
        tellsNothing(some, 'Secret part', 'Hidden part', hers, nobodys);
    });
    await t.test('the job this one belongs to: its stage', async () => {
        const hers = await job('Secret main', w.ana.worker);
        const own = await job('Own main', w.ben.worker);
        const mine = await job('Beta', w.ben.worker, hers);
        const told = await refused(w.ben, 'action_start', mine);
        strict_1.default.match(told, /Beta cannot start yet/u);
        tellsNothing(told, 'Secret main', hers, 'is Open');
        strict_1.default.match(await refused(w.ana, 'action_start', mine), /Jobs Secret main is Open, not Done/u);
        strict_1.default.match(await refused(w.ben, 'action_start', await job('Gamma', w.ben.worker, own)), /Jobs Own main is Open, not Done/u);
    });
    await t.test('the job this one belongs to: for whom it is', async () => {
        const under = async (name, worker) => {
            const main = await job(name, worker, undefined, w.ana.worker);
            return {
                main,
                mine: await job('Epsilon', w.ben.worker, main, w.ben.worker),
            };
        };
        const hers = await under('Secret client', w.ana.worker);
        const told = await refused(w.ben, 'action_pause', hers.mine);
        strict_1.default.match(told, /Pause is not possible now/u);
        tellsNothing(told, 'Secret client', hers.main);
        strict_1.default.match(await refused(w.ana, 'action_pause', hers.mine), /Secret client/u);
        const own = await under('Own client', w.ben.worker);
        strict_1.default.match(await refused(w.ben, 'action_pause', own.mine), /Own client/u);
    });
    await t.test('what was agreed stays: where the other one stands', async () => {
        const under = async (worker) => {
            const main = await job('Main in work', worker);
            const mine = await job('Delta', w.ben.worker, main);
            await press(w.ana, 'finish', mine);
            await press(w.ana, 'pause', main);
            return mine;
        };
        const mine = await under(w.ana.worker);
        strict_1.default.match(await refused(w.ben, 'action_reopen', mine), /Ask somebody who may open the /u);
        const seen = /No action of the |first use /u;
        strict_1.default.match(await refused(w.ana, 'action_reopen', mine), seen);
        strict_1.default.match(await refused(w.ben, 'action_reopen', await under(w.ben.worker)), seen);
    });
});
(0, node_test_1.default)('BATCH-287: a record of a type all companies share is named only to who may open its page', async () => {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('own-names-shared', (0, own_names_fixture_js_1.sharedJobsRelease)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package));
    // In this company Ben sees every job, in every other only his own.
    await w.alsoHolds(w.ben, 'office', role_reads_world_js_1.COMPANY);
    const job = async (name, links) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await w.invokeAs(w.ana, `${role_reads_fixture_js_1.JOB}_create`, {
            recordId,
            values: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: name },
            relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_${k}`), v])),
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return recordId;
    };
    const opens = async (who, recordId) => (await w.ask(who, `${role_reads_fixture_js_1.JOB}_get`, { recordId })).records.length === 1;
    const warned = async (who, recordId) => (await w.run(who.actor, (view) => w.world.runtime.operationGateway.previewMoveWarnings(view, `northstar.app:operation.${role_reads_fixture_js_1.JOB}_action_pause`, recordId, role_reads_world_js_1.COMPANY))).join(' ');
    const under = async (name, worker) => {
        const main = await job(name, {
            technician: worker,
            customer: w.ana.worker,
        });
        const mine = await job('Zeta', {
            technician: w.ben.worker,
            customer: w.ben.worker,
            [own_names_fixture_js_1.MAIN]: main,
        });
        return { main, mine };
    };
    const hers = await under('Secret client', w.ana.worker);
    const own = await under('Own client', w.ben.worker);
    strict_1.default.equal(await opens(w.ben, hers.main), false);
    strict_1.default.equal(await opens(w.ben, own.main), true);
    strict_1.default.match(await warned(w.ana, hers.mine), /Secret client/u);
    const told = await warned(w.ben, hers.mine);
    strict_1.default.notEqual(told, '');
    strict_1.default.ok(!told.includes('Secret client'), `another person's job was named: ${told}`);
    strict_1.default.match(await warned(w.ben, own.mine), /Own client/u);
});
