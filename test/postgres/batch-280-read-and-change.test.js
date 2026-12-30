"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-782 (estimate 480 s)
/**
 * BATCH-280: READ-LINK-90-1 with LINK-SET-LATER-S3. A link that is readable for
 * 90 days shows its paper as it was sent, also when a line is gone. When the
 * record goes to another customer it is dead at the next press, with its page
 * open, and stays dead when the first customer is put back. A quote that was
 * answered keeps its customer.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const read_link_world_js_1 = require("../helpers/read-link-world.js");
const links_again_js_1 = require("../helpers/links-again.js");
(0, node_test_1.default)('a link of 90 days and another customer', { timeout: 1_200_000 }, (t) => (0, customer_link_fixture_js_1.withCustomerLink)('batch-280-read-and-change', async (f) => {
    const w = await (0, read_link_world_js_1.readLinkWorld)(f);
    const targets = (await f.customize.service.targets()).customerLinkTargets;
    const links = [
        w.linkChoice('Approve quote', true, {
            maximumLifetimeDays: 14,
            readableDays: 90,
        }),
        w.linkChoice('Look at quote', false, { readableDays: 90 }),
    ].map((choice) => (0, customer_link_js_1.draftCustomerLink)(targets, choice));
    // An approved quote can be taken back here, and then changed again.
    await f.live({
        kind: 'changeSet',
        patches: [
            {
                kind: 'extendLifecycle',
                entity: (0, read_link_world_js_1.id)('entity.' + read_link_world_js_1.TYPE),
                states: [],
                transitions: [{ label: 'Reopen', from: 'Approved', to: 'Waiting' }],
            },
            ...links,
            (0, link_later_change_js_1.mayChange)(read_link_world_js_1.TYPE, ['approver']),
        ],
    });
    const [ASK, LOOK] = links.map((link) => link.definitionId);
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (_actor, body) => f.app.runtime.entry.run({}, body),
        gateway: f.app.runtime.linkChanges,
    });
    const giveTo = async (record, person) => {
        const at = pages.ask(read_link_world_js_1.TYPE, 'approver', record, person, customer_link_fixture_js_1.company);
        const seen = await pages.look(at);
        strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
    };
    const stays = await w.quote('Stays with Morgan'), gone = await w.quote('A line is gone'), answered = await w.quote('Answered');
    await f.staffAction('enroll-start', stays.record, null, null, customer_link_fixture_js_1.company, ASK);
    await f.enroll(stays.record, 'recover', customer_link_fixture_js_1.company, ASK);
    const kept = await w.send(stays.record, stays.version, LOOK), look = await w.send(gone.record, gone.version, LOOK), ask = await w.send(answered.record, answered.version, ASK);
    const open = (await w.open(look));
    const paper = await w.seen(open);
    strict_1.default.ok(paper);
    await t.test('a line removed still reads, as it was sent', async () => {
        await w.removeLine(gone);
        strict_1.default.equal(await w.seen(open), paper);
        strict_1.default.equal(await w.seen((await w.open(look))), paper);
    });
    const page = (await w.open(ask));
    const offered = await w.proofs(ask, page);
    await t.test('the record goes to another customer: dead at the next press, with its page open', async () => {
        strict_1.default.ok(await w.seen(page));
        await giveTo(gone.record, f.taylor);
        await giveTo(answered.record, f.taylor);
        strict_1.default.equal(await w.seen(open), null, 'an open page still reads');
        strict_1.default.equal(await w.open(look), null, 'the link still opens');
        strict_1.default.equal(await w.seen(page), null, 'an open page still reads');
        strict_1.default.equal(await w.decide(ask, page, 'approve', offered), false, 'the customer before gave an answer');
        strict_1.default.ok(await w.seen((await w.open(kept))), 'a link of another record ended with it');
    });
    await t.test('set back to the first customer it stays dead', async () => {
        await giveTo(gone.record, f.morgan);
        await giveTo(answered.record, f.morgan);
        for (const [sent, handle] of [
            [look, open],
            [ask, page],
        ]) {
            strict_1.default.equal(await w.seen(handle), null, 'an open page reads again');
            const again = await w.open(sent);
            strict_1.default.equal(again && (await w.seen(again)), null, 'it reads again');
        }
        // A paper made now is his, by a link of its own.
        const now = await w.send(gone.record, await w.print(gone.record), LOOK);
        strict_1.default.ok(await w.seen((await w.open(now))));
    });
    await t.test('a quote he answered stays his, and his link still reads', async () => {
        const q = await w.quote('Answered before');
        const sent = await w.send(q.record, q.version, ASK);
        const handle = (await w.open(sent));
        strict_1.default.ok(await w.answer(sent, handle));
        strict_1.default.ok(await w.seen(handle));
        // What he answered stands, so the quote stays his: while it is
        // approved, and also when the office has taken the answer back.
        const change = async () => (0, link_later_world_js_1.reasonOf)(await pages.look(pages.ask(read_link_world_js_1.TYPE, 'approver', q.record, f.taylor, customer_link_fixture_js_1.company)));
        strict_1.default.equal(await change(), 'stage');
        const reopened = await f.world.invoke(read_link_world_js_1.TYPE + '_action_reopen', {
            recordId: q.record,
            expectedRevision: await w.revisionOf(read_link_world_js_1.TYPE, q.record),
        });
        strict_1.default.equal(reopened.outcome, 'succeeded', JSON.stringify(reopened));
        strict_1.default.equal(await change(), 'signed');
        strict_1.default.ok(await w.seen(handle), 'his receipt is gone');
    });
    await t.test('“Links to send again” does not offer a paper of the customer before', async () => {
        await f.live({
            kind: 'addRecordType',
            label: 'Unrelated Note',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        });
        const again = (0, links_again_js_1.linksAgain)(f, customer_link_fixture_js_1.company);
        await again.make();
        const listed = await again.read();
        const offers = (record) => listed
            .filter((row) => row.recordId === record)
            .map((row) => row.versionId);
        strict_1.default.deepEqual(offers(stays.record), [stays.version]);
        strict_1.default.ok(!offers(gone.record).includes(gone.version));
        strict_1.default.ok(!offers(answered.record).includes(answered.version));
    });
}));
