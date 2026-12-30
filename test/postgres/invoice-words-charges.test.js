"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-234 (estimate 75 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, Generate charges: a person writes what a
 * drafted charge is for; Generate pressed again keeps it, Issue accepts it,
 * and an amount changed by hand is still refused, in words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
(0, node_test_1.default)('Generate charges keeps the words typed on a drafted charge, and Issue accepts only words', { timeout: 900_000 }, () => (0, billing_drafts_world_js_1.withBillingDraftsWorld)('invoice-words-charges', {}, { daily: '30' }, async (w) => {
    const hire = await w.service('Alder');
    strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
    const [drafted] = await hire.lines();
    strict_1.default.ok(drafted);
    const lines = w.physical(open_item_fixture_js_1.NOTE_LINES);
    const edit = async (lineId, patch) => {
        const { revision } = (await w.pool.query(`SELECT revision::int AS revision FROM ${lines.table} WHERE tenant_id=$1 AND record_id=$2`, [w.tenant, lineId])).rows[0];
        const result = await w.world.invoke('custom_fee_note_lines_update', {
            recordId: lineId,
            expectedRevision: revision,
            patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [(0, open_item_fixture_js_1.line)(k), v])),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    /** What each live line says (its Item) and its amount. */
    const said = async () => (await hire.lines()).map((l) => [l.role, l.amount]);
    await edit(drafted.lineId, { item: 'First week' });
    strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
    strict_1.default.deepEqual(await said(), [['First week', drafted.amount]]);
    strict_1.default.equal((await hire.lines())[0].lineId, drafted.lineId);
    await edit(drafted.lineId, { amount: '1' });
    strict_1.default.match(await w.issue(drafted.note, '1'), /openItem\.lineSourceChanged/u, 'an amount changed by hand was issued');
    strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
    const [fresh] = await hire.lines();
    strict_1.default.equal(fresh.amount, drafted.amount);
    await edit(fresh.lineId, { item: 'First week' });
    // A rule with one price says nothing itself: once the record says
    // another thing, the typed words are quoted, not kept.
    await w.updateAgreement(hire.hire.recordId, {
        'northstar.app:field.custom_agreement_name': 'Hire of another machine',
    });
    const again = await w.world.invoke('custom_agreement_billing_generate', {
        recordId: hire.hire.recordId,
        expectedRevision: (await w.world.read('custom_agreement', hire.hire.recordId)).revision,
    });
    strict_1.default.deepEqual(again.capabilityResult?.notes, [
        'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “First week”. Read the new words, and type yours again if they still fit.',
    ]);
    strict_1.default.deepEqual(await said(), [[null, drafted.amount]]);
    const [last] = await hire.lines();
    await edit(last.lineId, { item: 'First week' });
    strict_1.default.equal(await w.issue(last.note, String(Number(fresh.amount))), 'succeeded');
    strict_1.default.deepEqual(await said(), [['First week', drafted.amount]]);
    // The next one: the record saved as it was, then named otherwise.
    const other = await w.service('Birch');
    const { recordId } = other.hire;
    const now = async () => {
        const [only, ...rest] = await other.lines();
        strict_1.default.deepEqual(rest, []);
        return only;
    };
    const name = async () => String((await w.world.read('custom_agreement', recordId)).values[(0, role_binding_fixture_js_1.field)('agreement_name')]);
    const press = async () => {
        const { revision } = await w.world.read('custom_agreement', recordId);
        const result = await w.world.invoke('custom_agreement_billing_generate', { recordId, expectedRevision: revision });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        // Only a press that has something to say carries a result.
        return result.capabilityResult?.notes;
    };
    strict_1.default.equal(await press(), undefined);
    const first = await now();
    await edit(first.lineId, { item: 'Loader 7, first week' });
    await w.updateAgreement(recordId, {
        [(0, role_binding_fixture_js_1.field)('agreement_name')]: await name(),
    });
    strict_1.default.equal(await press(), undefined);
    const same = await now();
    strict_1.default.notEqual(same.lineId, first.lineId, 'it is drafted again');
    strict_1.default.equal(same.role, 'Loader 7, first week');
    await w.updateAgreement(recordId, {
        [(0, role_binding_fixture_js_1.field)('agreement_name')]: 'Loader 8',
    });
    strict_1.default.deepEqual(await press(), [
        'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Loader 7, first week”. Read the new words, and type yours again if they still fit.',
    ]);
    const renamed = await now();
    strict_1.default.deepEqual([renamed.role, renamed.amount], [null, first.amount]);
}));
