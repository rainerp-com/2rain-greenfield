"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STORED_RELEASE_CASES = void 0;
/**
 * The tests of `stored-release-reads` (the frozen design) and
 * `stored-release-reads-shipped` (the application as it ships), by name. Each
 * of the two files calls `test()` for them itself: a test counts for the file
 * that calls it, and a helper is no test file. The stored answers of each
 * design are its own.
 *
 * READ-RIGHT-1, review round 1: a live application keeps opening. A release is
 * compared with what this code would compile each time it is loaded, so the
 * query an engine asks to read a record must stay the one that was stored,
 * also where the record type has a second single-record query.
 *
 * `test/fixtures/stored-reads/designs.json` holds what the compiler BEFORE
 * READ-RIGHT-1 stored on the frozen design, and `shipped-designs.json` what the
 * compiler of BUILT-IN-OUT-1 stored on the shipped one: the reads of
 * every engine, which hold for ever, and the whole release's root, which holds while the shipped application it rests on
 * is the same one. When a change of the compiler, or of the shipped
 * application, moves a root on purpose, run both files with
 * UPDATE_STORED_READS=1 on the NEW commit, in that same change, and accept
 * only `shipped`, `releaseRoot` and `chain` lines. A line of `reads` that
 * moves means that a live release would refuse to open: it may move only
 * behind a reader rung.
 *
 * `recorded-approver.json` and `shipped-recorded-approver.json` hold, the same
 * way, seven recorded changes that every save, review, approval and platform upgrade compiles again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const combined_business_js_1 = require("./combined-business.js");
const read_right_fixture_js_1 = require("./read-right-fixture.js");
const recorded_approver_chain_js_1 = require("./recorded-approver-chain.js");
const stored_read_designs_js_1 = require("./stored-read-designs.js");
const stored_release_opens_js_1 = require("./stored-release-opens.js");
const onFrozen = globalThis[Symbol.for('north-star.test.orders-design')];
const own = (name) => `test/fixtures/stored-reads/${onFrozen ? '' : 'shipped-'}${name}.json`;
const PATH = own('designs');
const APPROVER_PATH = own('recorded-approver');
if (process.env.UPDATE_STORED_READS === '1') {
    const designs = {};
    const store = (name, file, chain) => {
        const release = (0, stored_read_designs_js_1.openRelease)(file);
        designs[name] = {
            releaseRoot: release.releaseRoot,
            reads: (0, stored_read_designs_js_1.storedReads)(release),
            ...(chain && { chain }),
        };
    };
    for (const [name, build] of Object.entries(stored_read_designs_js_1.BOOKED_VISITS))
        store(name, build());
    for (const [name, compose] of Object.entries(stored_read_designs_js_1.COMPOSED_CHAINS)) {
        const chain = compose();
        store(name, (0, stored_read_designs_js_1.compiledChain)(chain), chain);
    }
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(PATH), { recursive: true });
    (0, node_fs_1.writeFileSync)(PATH, JSON.stringify({ shipped: (0, stored_read_designs_js_1.shippedDigest)(), designs }));
    const recorded = (0, recorded_approver_chain_js_1.recordedApproverChanges)(stored_read_designs_js_1.settled);
    const compiled = (0, recorded_approver_chain_js_1.replayed)(recorded);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    (0, node_fs_1.writeFileSync)(APPROVER_PATH, JSON.stringify({
        shipped: (0, stored_read_designs_js_1.shippedDigest)(),
        changes: recorded.map((change, index) => ({
            change,
            releaseRoot: compiled.steps[index].release.releaseRoot,
        })),
    }));
}
const stored = JSON.parse((0, node_fs_1.readFileSync)(PATH, 'utf8'));
/** Every case: its name, and what it proves. */
exports.STORED_RELEASE_CASES = [];
const proves = (name, run) => {
    exports.STORED_RELEASE_CASES.push([name, run]);
};
const ENGINES = [
    'ledgerCostObjects',
    'ledgerDimensions',
    'lineFills',
    'rules',
    'stock',
];
const names = Object.keys(stored.designs);
proves('the stored designs ask every engine for the read of a type that has two', () => {
    strict_1.default.deepEqual(names, [
        ...Object.keys(stored_read_designs_js_1.BOOKED_VISITS),
        ...Object.keys(stored_read_designs_js_1.COMPOSED_CHAINS),
    ]);
    const visits = names
        .slice(0, 2)
        .map((name) => JSON.stringify(stored.designs[name].reads));
    for (const [index, engines] of [
        ['ledgerCostObjects', 'lineFills', 'rules'],
        ['ledgerDimensions', 'lineFills', 'rules'],
    ].entries())
        for (const engine of engines)
            strict_1.default.match(JSON.stringify(stored.designs[names[index]].reads[engine]), /custom_visit_booking_detail/u, `${engine} does not meet the second query, so this proves nothing`);
    strict_1.default.ok(visits.every((reads) => reads.includes('party_credit_get')));
    for (const name of names.slice(2))
        strict_1.default.ok(stored.designs[name].reads.stock.length > 0);
});
for (const [name, { releaseRoot, reads, chain }] of Object.entries(stored.designs))
    proves(`a live release still opens, and compiles to the same bytes: ${name}`, async (t) => {
        const file = chain
            ? (0, stored_read_designs_js_1.compiledChain)(chain)
            : stored_read_designs_js_1.BOOKED_VISITS[name]();
        const release = (0, stored_read_designs_js_1.openRelease)(file);
        strict_1.default.equal(await (0, stored_read_designs_js_1.refusedAtLoad)(file, reads), null, 'an application that is live would refuse to open');
        const now = (0, stored_read_designs_js_1.storedReads)(release);
        for (const engine of ENGINES)
            strict_1.default.deepEqual(now[engine], reads[engine], `${engine}: another query is asked than the one that is stored`);
        if (stored.shipped === (0, stored_read_designs_js_1.shippedDigest)())
            strict_1.default.equal(release.releaseRoot, releaseRoot, 'the same design compiles to other bytes than before');
        else
            t.diagnostic('the shipped application changed: the whole root is not compared, the engine reads are');
    });
proves(`every release ${onFrozen ? 'of the frozen design' : 'the shipped application was published as'} still opens`, async () => {
    const releases = (0, stored_read_designs_js_1.shippedReleases)();
    strict_1.default.ok(releases.length > 0);
    for (const release of releases)
        strict_1.default.equal(await (0, stored_read_designs_js_1.refusedAtLoad)(release), null, release.releaseRoot);
});
proves('the loader itself is asked: a release with another read in a catalog is refused', async () => {
    const file = stored_read_designs_js_1.BOOKED_VISITS['booked visit, a cost object']();
    const { reads } = stored.designs['booked visit, a cost object'];
    const { operations, queries, rules } = (0, stored_read_designs_js_1.withStoredReads)((0, stored_read_designs_js_1.openRelease)(file), reads);
    const catalogs = {
        'operation-catalog': operations,
        'query-catalog': queries,
        'formula-rule': rules,
    };
    strict_1.default.equal((0, stored_release_opens_js_1.withCatalogs)(file, catalogs).releaseRoot, file.releaseRoot, 'the release was not put together as it was');
    const other = JSON.parse(JSON.stringify(reads).replaceAll('custom_visit_booking_detail', 'custom_visit_get'));
    for (const engine of ['ledgerCostObjects', 'lineFills', 'rules'])
        strict_1.default.notEqual(await (0, stored_read_designs_js_1.refusedAtLoad)(file, { ...reads, [engine]: other[engine] }), null, `${engine}: another stored read was not refused`);
});
const recorded = (0, recorded_approver_chain_js_1.recordedApprover)(APPROVER_PATH);
const recordedChanges = recorded.changes.map(({ change }) => change);
proves('a company that once named an approver who may not read: every recorded change is made again', (t) => {
    const answer = (0, recorded_approver_chain_js_1.replayed)(recordedChanges);
    strict_1.default.ok(answer.status === 'compiled', 'the company can never save a change again: ' + JSON.stringify(answer));
    if (recorded.shipped === (0, stored_read_designs_js_1.shippedDigest)())
        strict_1.default.deepEqual(answer.steps.map(({ release }) => release.releaseRoot), recorded.changes.map(({ releaseRoot }) => releaseRoot), 'a recorded change compiles to other bytes than before');
    else
        t.diagnostic('the shipped application changed: roots not compared');
});
proves('on that live design a change is held to what it brings in itself', () => {
    const at = (changes) => (0, index_js_1.normalizeApplicationPackage)((0, index_js_2.applyCustomizationPatches)(combined_business_js_1.base, changes).authored);
    const [four, five] = [4, 5].map((n) => recordedChanges.slice(0, n));
    const live = at(five);
    const saving = (...more) => (0, move_approvals_js_1.newNamedApproverProblem)(live, at([...five, ...more]))?.rule ?? null;
    // The naming itself, the first time.
    strict_1.default.match((0, move_approvals_js_1.newNamedApproverProblem)(at(four), live)?.rule ?? '', /“Dispatcher” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve/u);
    // The read for that role, and anything else.
    strict_1.default.equal(saving(recordedChanges[5]), null);
    strict_1.default.equal(saving(recordedChanges[6]), null);
    // Another role that may not read, and the read taken away again.
    strict_1.default.match(saving((0, recorded_approver_chain_js_1.approverRole)('porter', 'Porter'), (0, read_right_fixture_js_1.approveLineChanges)('porter')) ??
        '', /“Porter” is named as the approver of “Visit”/u);
    const able = at([...five, recordedChanges[5]]);
    strict_1.default.notEqual((0, move_approvals_js_1.newNamedApproverProblem)(able, at([...five, recordedChanges[5], recordedChanges[3]])), null);
    // It is still said on the form while it is live.
    strict_1.default.equal((0, move_approvals_js_1.approversWithoutRead)(live).length, 1);
    strict_1.default.deepEqual((0, move_approvals_js_1.approversWithoutRead)(able), []);
});
