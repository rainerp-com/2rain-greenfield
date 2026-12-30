"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EVERY-LINKED-1, without a database: the arithmetic of a line billed in
 * shares against a plain model, the words, and the button as Customize, the
 * assistant and the approver know it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_share_js_1 = require("../../packages/canonical-model/src/bill-share.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const up = (percent) => (0, bill_share_js_1.percentUnits)(percent);
const line = (agreedMinor, upTo, depositMinor) => ({
    agreedMinor,
    upTo: up(upTo),
    depositMinor: depositMinor ?? null,
});
(0, node_test_1.default)('percent and cents: what is typed, half a cent up, and how it reads', () => {
    strict_1.default.equal(up('40'), 400000n);
    strict_1.default.equal(up('33.3333'), 333333n);
    for (const wrong of ['', '-1', '1,5', '33.33333', 'x', '1e2'])
        strict_1.default.equal((0, bill_share_js_1.percentUnits)(wrong), null, wrong);
    strict_1.default.ok('problem' in (0, bill_share_js_1.typedPercent)('0'));
    strict_1.default.equal((0, bill_share_js_1.percentText)(up('55.50')), '55.5');
    // 1.01 at 50 % is 0.505: 0.51.
    strict_1.default.equal((0, bill_share_js_1.shareCents)(101n, up('50')), 51n);
    strict_1.default.equal((0, bill_share_js_1.shareCents)(1000000n, up('40')), 400000n);
});
(0, node_test_1.default)('an amount below what is billed never gives a negative step', () => {
    const billed = { percent: up('40'), minor: 400000n, depositMinor: 0n };
    // Agreed 5,000.00 now, up to 60 %: 3,000.00 less 4,000.00.
    strict_1.default.deepEqual((0, bill_share_js_1.nextShare)(line(500000n, '60'), billed), {
        kind: 'refused',
        why: 'overbilled',
    });
    // Exactly what is billed: a step of 0.00 bills nothing, and that is said.
    strict_1.default.deepEqual((0, bill_share_js_1.nextShare)(line(800000n, '50'), billed), {
        kind: 'none',
        comesTo: up('50'),
    });
    strict_1.default.deepEqual((0, bill_share_js_1.nextShare)(line(1000000n, '40'), billed), { kind: 'none' });
    strict_1.default.match((0, bill_share_js_1.shareRefusal)('overbilled', billed, 'remove it from the draft bill'), /Correct the agreed amount, or remove it from the draft bill\.$/u);
    // Raised to 20,000.00: the next step takes the difference too.
    const next = (0, bill_share_js_1.nextShare)(line(2000000n, '40'), billed);
    strict_1.default.ok(next.kind === 'share');
    strict_1.default.deepEqual([next.percent, next.minor], [0n, 400000n]);
    const bill = {
        number: 'FN-1',
        currency: 'CAD',
        percent: up('40'),
        agreedMinor: 1000000n,
        minor: 400000n,
        depositMinor: 80000n,
        creditedMinor: 100000n,
        appliedMinor: 0n,
        creditsUsedMinor: 100000n,
    };
    const told = (change) => (0, bill_share_js_1.billedSoFar)({
        currency: 'CAD',
        agreedMinor: 2000000n,
        depositMinor: null,
        bills: [bill],
        whole: [],
        ...change,
    }).join(' ');
    strict_1.default.match(told({}), /Billed so far 40 %, CAD 4,000\.00 of CAD 20,000\.00\. At most 60 % more, CAD 16,000\.00, is still to bill\. CAD 1,000\.00 of it was credited\. A credit gives no share back/u);
    // CANCELLED-ASKS-1: a cancelled record asks for no more; what is billed stays.
    strict_1.default.match(told({ cancelled: true }), /Billed so far 40 %, CAD 4,000\.00 of CAD 20,000\.00\. This record is cancelled: no button bills the other CAD 16,000\.00\. Bill by hand what is still owed\. CAD 1,000\.00 of it was credited\./u);
    // A credit is never told as deposit money, and what is not told is said.
    strict_1.default.match(told({}), /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00, and credits of CAD 1,000\.00, which are no deposit\./u);
    strict_1.default.match(told({ bills: [{ ...bill, appliedMinor: undefined }] }), /the money applied to it is not shown to you/u);
    // The record changed its currency: no sum of two currencies is told.
    strict_1.default.match(told({ currency: 'USD' }), /^FN-1 bills 40 %, CAD 4,000\.00\. This record is in USD now\. The rest of this line is billed in CAD only: set the currency back, or take those bills back first\.$/u);
    strict_1.default.equal(told({ bills: [], whole: ['FN-2'] }), 'Billed whole, on FN-2. Nothing is left to bill.');
    for (const deposit of [-1n, 1000001n])
        strict_1.default.deepEqual((0, bill_share_js_1.nextShare)(line(1000000n, '10', deposit), bill_share_js_1.NOTHING_BILLED), { kind: 'refused', why: 'depositInvalid' });
});
(0, node_test_1.default)('any order of bills and voids: never above the agreed amount, exact at 100 %', () => {
    let seed = 20261223;
    const random = (below) => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return seed % below;
    };
    for (let history = 0; history < 4_000; history += 1) {
        const agreed = BigInt(1 + random(2_000_000));
        const deposit = BigInt(random(Number(agreed) + 1));
        let live = [];
        const sum = (of) => live.reduce((all, share) => all + of(share), 0n);
        for (let turn = 0; turn < 8; turn += 1) {
            if (live.length && random(3) === 0) {
                live.splice(random(live.length), 1);
                continue;
            }
            const upTo = turn === 7 ? 1000000n : BigInt(1 + random(1_000_000));
            const billed = {
                percent: sum((s) => s.percent),
                minor: sum((s) => s.minor),
                depositMinor: sum((s) => s.deposit?.minor ?? 0n),
            };
            const next = (0, bill_share_js_1.nextShare)({ agreedMinor: agreed, upTo, depositMinor: deposit }, billed);
            if (next.kind !== 'share')
                continue;
            strict_1.default.equal(next.from, billed.percent);
            live = [...live, next];
            strict_1.default.equal(sum((s) => s.minor), (0, bill_share_js_1.shareCents)(agreed, upTo), 'the bills are not that percent of the agreed amount');
            strict_1.default.equal(sum((s) => s.deposit?.minor ?? 0n), (0, bill_share_js_1.shareCents)(deposit, upTo));
        }
        if (sum((s) => s.percent) === 1000000n)
            strict_1.default.equal(sum((s) => s.minor), agreed);
        strict_1.default.ok(sum((s) => s.minor) <= agreed);
    }
});
(0, node_test_1.default)('the bill line keeps its figures whole and shortens a long name', () => {
    const share = (0, bill_share_js_1.nextShare)(line(99999999999999n, '33.3333', 99999999999999n), bill_share_js_1.NOTHING_BILLED);
    strict_1.default.ok(share.kind === 'share');
    const said = (0, bill_share_js_1.shareDescription)('N'.repeat(300), share, bill_share_js_1.SHARE_TEXT_LENGTH);
    strict_1.default.ok(said.length <= bill_share_js_1.SHARE_TEXT_LENGTH, String(said.length));
    strict_1.default.match(said, /33\.3333 % of 999,999,999,999\.99; deposit/u);
});
(0, node_test_1.default)('Customize lists it, the approver reads it, the binder refuses what it cannot keep', () => {
    const c = (0, billed_shares_fixture_js_1.sharesInCustomize)();
    strict_1.default.deepEqual(c.offers
        .filter((o) => o.share && o.amount.endsWith('_agreed'))
        .map((o) => o.description.slice(o.description.indexOf(' · in shares'))), [
        ' · in shares, up to a percent typed each time',
        ' · in shares, up to a percent typed each time, with Deposit as a deposit to take off in step',
    ]);
    const { target } = c.member;
    strict_1.default.ok(target.kind === 'bill' && target.lines.kind === 'relation');
    const text = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: c.definition(c.without),
        to: c.definition(c.authored),
        storage: [],
    }).text;
    for (const words of [
        'at each press a person types up to which percent of its “Agreed” is billed',
        'More than 100 % over all buttons and kinds of bill is refused.',
        'a credit note gives no share back',
        'nothing is taken off by itself: a person applies that much',
        'A “Phases” line on an issued invoice cannot be archived, or changed in what was billed, until that invoice is void.',
    ])
        strict_1.default.ok(text.includes(words), words);
    // One more button of these lines onto another kind of bill.
    const second = c.saving((0, billed_shares_fixture_js_1.shareButton)());
    strict_1.default.ok(second.status === 'applied', JSON.stringify(second));
    strict_1.default.match((0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: c.definition(c.authored),
        to: c.definition(second.authored),
        storage: [],
    }).text, /both bill shares, and together never more than 100 % of a line\./u);
    strict_1.default.match(JSON.stringify(c.saving((0, billed_shares_fixture_js_1.wholeButton)())), /onto another type of invoice, and a line is billed once/u, 'a line may be billed whole beside its shares');
    strict_1.default.match(c.refusals.depositIsAmount, /Choose another amount of Phases/u);
    strict_1.default.match(c.refusals.noText, /Choose a text field of/u);
    // An older runtime refuses the release instead of billing the line whole.
    strict_1.default.equal(c.compiled.status, 'compiled');
    const bytes = JSON.stringify(c.compiled, (_key, value) => value instanceof Uint8Array ? Buffer.from(value).toString() : value).replaceAll('\\"', '"');
    strict_1.default.ok(bytes.includes(`"minimumVersion":${String(document_generation_js_1.DOCGEN_SHARE_SURFACE_READER)}`), 'a runtime that knows no shares could serve this release');
});
(0, node_test_1.default)('the assistant chooses the same billing rule by its key', async () => {
    const c = (0, billed_shares_fixture_js_1.sharesInCustomize)();
    const targets = (0, index_js_1.customizationTargets)(c.definition(c.without));
    const offered = targets.shareBilling.find((t) => t.share?.deposit && t.amount.endsWith('_agreed'));
    const answers = [
        {
            name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareDocumentGeneration'] },
        },
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'declareDocumentGeneration',
                label: 'Bill phases',
                billMapping: (0, index_js_1.lineBillingKey)(offered),
            },
        },
    ];
    const drafted = await (0, index_js_1.draftPatchFromRequest)({
        modelId: 'bill-share-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Bill our phases in steps and take the deposit off in step', targets);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    strict_1.default.deepEqual(drafted.patch, c.member);
});
