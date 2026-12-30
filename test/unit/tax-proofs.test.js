"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const tax_settings_js_1 = require("../../apps/web/src/tax-settings.js");
const tax_proofs_js_1 = require("../../packages/postgres-provider/src/tax-proofs.js");
const tax_words_js_1 = require("../../packages/postgres-provider/src/tax-words.js");
// SALES-TAX-T5: every number, name and tax here is invented.
const COMPANY = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';
const PROOF = '33333333-3333-4333-8333-333333333333';
const customer = {
    entityId: 'example.app:entity.customer',
    recordId: CUSTOMER,
    name: 'Harbour Works',
};
const settings = {
    companyId: COMPANY,
    places: [{ placeId: 'place-1', label: 'Place 1' }],
    taxes: [
        { componentId: 'tax-a', label: 'Tax A', placeId: 'place-1' },
        { componentId: 'tax-b', label: 'Tax B', placeId: 'place-1' },
    ],
    codes: [],
    numbers: [],
    rules: [],
    history: [],
    accounts: null,
};
const held = (over = {}) => ({
    proofId: PROOF,
    customerEntityId: customer.entityId,
    customerId: CUSTOMER,
    componentId: 'tax-b',
    proof: 'Paper 4471',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    enteredAt: '2026-01-01T00:00:00Z',
    enteredBy: COMPANY,
    ...over,
});
const typed = (over = {}) => ({
    tax: 'tax-b',
    proof: ' Paper 9 ',
    from: '2026-02-01',
    last: '2026-12-31',
    ...over,
});
/** The sentence a person reads for what cannot be entered. */
const said = (work) => {
    try {
        work();
    }
    catch (error) {
        return (0, tax_settings_js_1.taxRefusal)(error) ?? strict_1.default.fail(String(error));
    }
    return strict_1.default.fail('it was taken');
};
(0, node_test_1.default)('a proof is entered with the first day that no longer counts', () => {
    strict_1.default.deepEqual((0, tax_settings_js_1.proofProposal)(settings, [], customer, typed()), {
        action: 'putProof',
        body: {
            companyId: COMPANY,
            customerEntityId: customer.entityId,
            customerId: CUSTOMER,
            componentId: 'tax-b',
            proof: 'Paper 9',
            effectiveFrom: '2026-02-01',
            effectiveTo: '2027-01-01',
        },
    });
    strict_1.default.ok(!('effectiveTo' in
        (0, tax_settings_js_1.proofProposal)(settings, [], customer, typed({ last: '' })).body));
});
(0, node_test_1.default)('what is missing or wrong in a proof is said in words', () => {
    const refused = (over) => said(() => (0, tax_settings_js_1.proofProposal)(settings, [], customer, typed(over)));
    strict_1.default.match(refused({ tax: '' }), /Choose the tax/u);
    strict_1.default.match(refused({ proof: ' ' }), /Enter the number or paper/u);
    strict_1.default.match(refused({ proof: 'x'.repeat(201) }), /200 signs at most/u);
    strict_1.default.match(refused({ from: '' }), /the first day of this proof/u);
    strict_1.default.match(refused({ last: '2026-02-30' }), /the last day of this proof/u);
    strict_1.default.match(refused({ last: '2026-01-31' }), /last day cannot be before the first one, 2026-02-01/u);
});
(0, node_test_1.default)('a sign the paper cannot print is refused when the proof is entered', () => {
    const typedAs = (proof) => (0, tax_settings_js_1.proofProposal)(settings, [], customer, typed({ proof }));
    for (const [proof, sign] of [
        ['№ 4471', '№'],
        ['Paper 4471\u2011B', '\u2011'],
        ['Zakład 7', 'ł'],
    ])
        strict_1.default.equal(said(() => typedAs(proof)), `The printed invoice cannot show the character “${sign}”. Write it another way.`);
    strict_1.default.equal(typedAs('Nº 4471, “é”').body.proof, 'Nº 4471, “é”');
});
(0, node_test_1.default)('two proofs for one tax never share a day; the next one starts the day after', () => {
    const beside = (over, values = {}) => (0, tax_settings_js_1.proofProposal)(settings, [held(over)], customer, typed(values));
    strict_1.default.match(said(() => beside({})), /Harbour Works already has the proof “Paper 4471” for Tax B \(Place 1\), from 2026-01-01\. Enter its last day first/u);
    // Its last day is 31 January, or 1 February.
    strict_1.default.ok(beside({ effectiveTo: '2026-02-01' }));
    strict_1.default.match(said(() => beside({ effectiveTo: '2026-02-02' })), /up to and including 2026-02-01/u);
    // One that starts after it, on its last day, and one taken back altogether.
    strict_1.default.ok(beside({ effectiveFrom: '2027-01-01' }));
    strict_1.default.ok(said(() => beside({ effectiveFrom: '2026-12-31' })));
    strict_1.default.ok(beside({ effectiveFrom: '2026-03-01', effectiveTo: '2026-03-01' }));
    strict_1.default.ok(beside({ componentId: 'tax-a' }));
});
(0, node_test_1.default)('a proof gets a last day, an earlier one, or none of its days', () => {
    const end = (values, over = {}) => (0, tax_settings_js_1.proofEnding)(settings, held(over), values);
    strict_1.default.deepEqual(end({ how: 'last', last: '2026-03-31' }).body, {
        companyId: COMPANY,
        proofId: PROOF,
        effectiveTo: '2026-04-01',
    });
    strict_1.default.equal(end({ how: 'never' }).body.effectiveTo, '2026-01-01');
    strict_1.default.match(said(() => end({ last: '2026-03-31' })), /Choose whether/u);
    strict_1.default.match(said(() => end({ how: 'last', last: '2025-12-31' })), /cannot be before the first one/u);
    strict_1.default.match(said(() => end({ how: 'last', last: '2026-03-31' }, { effectiveTo: '2026-04-01' })), /already ends on 2026-03-31/u);
});
(0, node_test_1.default)('before the yes: the customer, the tax, the words and the days', () => {
    const shown = (proof, effectiveTo, named = true) => (0, tax_settings_js_1.reviewShown)(settings, {
        reviewId: PROOF,
        digest: '',
        action: 'endProof',
        proposal: { companyId: COMPANY, proofId: PROOF, effectiveTo },
    }, {
        customerTypes: [],
        count: 1,
        proofs: [proof],
        search: '',
        more: false,
        names: new Map(named ? [[CUSTOMER, 'Harbour Works']] : []),
    });
    strict_1.default.deepEqual(shown(held(), '2026-04-01').rows, [
        [
            '“Paper 4471”, Harbour Works, Tax B (Place 1)',
            'from 2026-01-01',
            'from 2026-01-01 up to and including 2026-03-31',
        ],
    ]);
    strict_1.default.match(shown(held(), '2026-04-01').notes.join(' '), /dated after 2026-03-31 bears this tax again\. Bills that are already issued stay/u);
    const never = shown(held(), '2026-01-01', false);
    strict_1.default.equal(never.heading, 'Take back a proof');
    strict_1.default.match(never.rows[0][0], /a customer you may not open/u);
    strict_1.default.equal(never.rows[0][2], 'on no day: taken back');
    strict_1.default.equal((0, tax_settings_js_1.proofDays)('2026-01-01', null), 'from 2026-01-01');
});
(0, node_test_1.default)('before a bill is issued: what is not charged, and which proof had ended', () => {
    const one = (over = {}) => ({
        componentId: 'tax-b',
        taxName: 'Tax B',
        proof: 'Paper 4471',
        effectiveFrom: '2026-01-01',
        effectiveTo: null,
        counts: true,
        codes: ['BOTH'],
        ...over,
    });
    strict_1.default.equal((0, tax_proofs_js_1.proofWords)([]), '');
    strict_1.default.equal((0, tax_proofs_js_1.proofWords)([
        one({ taxName: 'Tax A', effectiveTo: '2026-03-01', counts: false }),
        one(),
    ]), 'Tax A is charged: the proof “Paper 4471” ended on 2026-02-28. Tax B is not charged: “Paper 4471”. The lines keep their tax code BOTH: a proof takes its tax away by itself.');
});
(0, node_test_1.default)('a credit that names no invoice: the person is told of the proof and decides', () => {
    const held = [
        {
            componentId: 'tax-b',
            taxName: 'Tax B',
            proof: 'Paper 9',
            effectiveFrom: '2026-01-01',
            effectiveTo: null,
            counts: true,
            codes: ['BOTH'],
        },
    ];
    strict_1.default.equal((0, tax_proofs_js_1.proofWords)(held, true), 'This customer has a proof for Tax B from 2026-01-01: “Paper 9”. This credit names no invoice, so it gives back the taxes of the codes on its lines. If the invoice was issued without Tax B, type a code without it.');
    // It had ended by the tax date typed: the invoice may still have followed it.
    strict_1.default.match((0, tax_proofs_js_1.proofWords)([{ ...held[0], effectiveTo: '2026-02-01', counts: false }], true), /^This customer has a proof for Tax B from 2026-01-01 until 2026-01-31: “Paper 9”\. This credit names no invoice, .*type a code without it\.$/u);
    strict_1.default.equal((0, tax_proofs_js_1.proofWords)([], true), '');
});
(0, node_test_1.default)('every refusal of a proof has its own sentence', () => {
    const none = (0, tax_words_js_1.taxRefusalSentence)('tax.noSuchReason');
    for (const reason of [
        'tax.proofOverlap',
        'tax.proofNotOpen',
        'tax.customerUnavailable',
        'tax.taxUnknown',
        'tax.invalidProof',
    ])
        strict_1.default.notEqual((0, tax_words_js_1.taxRefusalSentence)(reason), none, reason);
});
