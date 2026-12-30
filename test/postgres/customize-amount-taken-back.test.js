"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-632 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 slice 4 on PostgreSQL, through the Customize service: an
 * amount typed in CAD never comes back in USD after OTHER changes went live in
 * between (a rolled back change used to refuse those, so nobody could get
 * there): a field, a field of a line table and a whole record type. In CAD
 * the field comes back as it was typed. Nor does a choice come back under
 * another name.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
const money = (label, code) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code },
});
const deposit = (code) => ({
    kind: 'addField',
    entity: taken_back_world_js_1.ZORBLE,
    field: money('Deposit', code),
});
const parts = (code) => ({
    kind: 'addLineTable',
    entity: taken_back_world_js_1.ZORBLE,
    label: 'Piece',
    fields: [{ label: 'Piece', type: 'text' }, money('Price', code)],
});
const bond = (code) => ({
    kind: 'addRecordType',
    label: 'Quandle',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, money('Fee', code)],
});
const refused = (label) => `"${label}" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.`;
(0, node_test_1.default)('an amount never comes back in another currency, whatever went live since', { timeout: 1_200_000 }, () => (0, taken_back_world_js_1.twoCompanies)('amount-taken-back', async (a, b) => {
    await a.makeZorbles();
    const kept = await (async () => {
        await a.ship(deposit('CAD'), 'the amount');
        const record = await a.add({ name: 'One', deposit: '500' });
        await a.takeBack();
        return record;
    })();
    await a.ship(parts('CAD'), 'an amount taken back refused the next change');
    await a.takeBack();
    await a.ship(bond('CAD'), 'lines taken back refused the next change');
    await a.add({ name: 'Q', fee: '70' }, 'quandle');
    await a.takeBack();
    await b.makeZorbles();
    await a.ship((0, taken_back_world_js_1.field)('Memo'), 'a record type taken back refused the next');
    for (const [change, label] of [
        [deposit('USD'), 'Deposit'],
        [parts('USD'), 'Price'],
        [bond('USD'), 'Fee'],
    ])
        strict_1.default.equal(await a.draft(change), refused(label), 'an old amount returns in another currency');
    // The same currency is the same field: the amount is there again.
    // Whoever reviews it reads that old values return; it is stored with the
    // change, so the review says what the draft said.
    const again = await a.service.draft(deposit('CAD'), 'visualBuilder');
    strict_1.default.ok(again.status === 'drafted', JSON.stringify(again));
    strict_1.default.match(again.renderedDiff, /\n\nWhat was typed before comes back, because this was here and was taken away: “Deposit” on Zorble\.$/u);
    const review = await a.service.reviewChange(again.patchId);
    strict_1.default.equal(review.renderedDiff, again.renderedDiff);
    const whole = await a.service.draft(bond('CAD'), 'visualBuilder');
    strict_1.default.ok(whole.status === 'drafted', JSON.stringify(whole));
    strict_1.default.match(whole.renderedDiff, /was taken away: “Quandle”\.$/u);
    // Another company never had it, and reads nothing of this one's.
    const theirs = await b.service.draft(deposit('USD'), 'visualBuilder');
    strict_1.default.ok(theirs.status === 'drafted', JSON.stringify(theirs));
    strict_1.default.doesNotMatch(theirs.renderedDiff, /comes back/u);
    await a.publish(again.patchId, 'the same amount does not come back');
    strict_1.default.equal(Number((await a.read(kept)).values[(0, record_follows_fixture_js_1.id)('field', 'zorble_deposit')]), 500);
}));
