"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICED-SUPPLY-1, without PostgreSQL: Bill onto a document that prices its
 * own lines. What the binder accepts and refuses, the reader rung, the
 * catalog the Customize form and the AI drafter share, the preview, and the
 * one pricing of a billed line. Orders and invoices are test cases only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const press_notes_js_1 = require("../../apps/web/src/press-notes.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const docgen_bill_js_1 = require("../../packages/postgres-provider/src/docgen-bill.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const line_pricing_fixture_js_1 = require("../helpers/line-pricing-fixture.js");
const priced_supply_fixture_js_1 = require("../helpers/priced-supply-fixture.js");
const types = (0, priced_supply_fixture_js_1.supplyAuthored)([]);
const refusal = (member, on = types) => {
    const result = (0, priced_supply_fixture_js_1.applyTo)(on, [member]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 200));
    return 'message' in result ? String(result.message) : '';
};
const accepted = (member, on = types) => {
    const result = (0, priced_supply_fixture_js_1.applyTo)(on, [member]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const preview = (member) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: (0, index_js_1.normalizeApplicationPackage)(types),
    to: (0, index_js_1.normalizeApplicationPackage)(accepted(member)),
    storage: [],
}).text;
(0, node_test_1.default)('Bill accepts a priced document once it copies what the price is made of', () => {
    accepted((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice'));
    accepted((0, priced_supply_fixture_js_1.billOrder)('plain_order', 'priced_invoice'));
    // No value of the price is copied: the earlier refusal stands.
    strict_1.default.equal(refusal((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice', ['item'])), `Priced invoice: ${index_js_1.PRICED_LINES_NOT_SUPPLIED}`);
    strict_1.default.match(refusal((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice', ['quantity'])), /^Amount on Priced invoice is computed from Unit price; copy a field of .* into it\.$/u);
    // An amount is copied only as an amount.
    strict_1.default.match(refusal((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice', [], {
        copy: [
            {
                from: (0, line_pricing_fixture_js_1.field)('priced_order_lines_quantity'),
                to: (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_quantity'),
            },
            {
                from: (0, line_pricing_fixture_js_1.field)('priced_order_lines_percent_off'),
                to: (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_unit_price'),
            },
        ],
    })), /Percent off cannot be copied into Unit price: one is an amount in a currency and the other is not\./u);
    // The amount itself is still written by the press only.
    strict_1.default.match(refusal((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice', [
        'quantity',
        'unit_price',
        'amount',
    ])), /Amount is calculated on the invoice; it cannot be copied\./u);
});
(0, node_test_1.default)('an already discounted amount is never the price a discount is taken from', () => {
    const twice = (0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice', [], {
        copy: [
            ...['quantity', 'percent_off'].map((name) => ({
                from: (0, line_pricing_fixture_js_1.field)(`priced_order_lines_${name}`),
                to: (0, line_pricing_fixture_js_1.field)(`priced_invoice_lines_${name}`),
            })),
            {
                from: (0, line_pricing_fixture_js_1.field)('priced_order_lines_amount'),
                to: (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_unit_price'),
            },
        ],
    });
    strict_1.default.match(refusal(twice), /Amount already has its discount taken off; copy the amount before discount into Unit price, or do not copy the discount\./u);
});
(0, node_test_1.default)('a price after one discount may take another; only the same one is refused twice', () => {
    const at = (name) => (0, line_pricing_fixture_js_1.field)(`mixed_order_lines_${name}`);
    const bill = (from, to) => (0, priced_supply_fixture_js_1.billOrder)('mixed_order', 'priced_invoice', [], {
        copy: [
            ['quantity', 'quantity'],
            ['net', 'unit_price'],
            [from, to],
        ].map(([a, b]) => ({
            from: at(a),
            to: (0, line_pricing_fixture_js_1.field)(`priced_invoice_lines_${b}`),
        })),
    });
    accepted(bill('amount_off', 'amount_off'));
    strict_1.default.match(refusal(bill('rebate_percent', 'percent_off')), /Net already has its discount taken off;/u);
});
(0, node_test_1.default)('collect writes quantity x price itself, so it refuses a priced document', () => {
    const at = (local) => (0, line_pricing_fixture_js_1.field)(`priced_invoice_${local}`);
    strict_1.default.equal(refusal({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Collect',
        source: (0, line_pricing_fixture_js_1.entity)('priced_invoice'),
        target: {
            kind: 'collect',
            period: { from: at('document_date'), to: at('document_date') },
            sources: [
                {
                    entity: (0, line_pricing_fixture_js_1.entity)('plain_order'),
                    counterparty: at('account'),
                    currency: { code: 'CAD' },
                    states: [at('state')],
                    earned: at('document_date'),
                    quantity: { fieldId: at('total') },
                    price: { fieldId: at('total') },
                },
            ],
        },
    }), `Priced invoice: ${index_js_1.PRICED_LINES_NOT_SUPPLIED}`);
});
(0, node_test_1.default)('a priced bill takes its own reader rung; another bill keeps its rung', () => {
    strict_1.default.ok(index_js_1.DOCGEN_PRICED_SURFACE_READER > document_generation_js_1.DOCGEN_BILL_SURFACE_READER);
    const text = JSON.stringify((0, priced_supply_fixture_js_1.supplyApplication)([], false));
    strict_1.default.ok(text.includes(`"minimumVersion":${String(index_js_1.DOCGEN_PRICED_SURFACE_READER)}`), 'the compiled surface manifest declares the priced bill rung');
    // A compiled package cannot declare what Customize refuses.
    const bad = structuredClone(accepted((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice')));
    delete bad.documentGenerations[0].target.lines.copy;
    strict_1.default.equal((0, document_generation_js_1.documentGenerationProblems)((0, index_js_1.normalizeApplicationPackage)(bad))[0]
        ?.message, `Priced invoice: ${index_js_1.PRICED_LINES_NOT_SUPPLIED}`);
});
(0, node_test_1.default)('the form and the AI drafter list a priced mapping with its copies, and a stale key never drafts', () => {
    const targets = (0, document_generation_draft_js_1.lineBillingTargets)(types).filter((t) => t.document === (0, line_pricing_fixture_js_1.entity)('priced_invoice') &&
        /custom_(?:plain|priced)_order$/u.test(t.source));
    strict_1.default.deepEqual(targets.map((t) => t.source).sort(), [
        (0, line_pricing_fixture_js_1.entity)('plain_order'),
        (0, line_pricing_fixture_js_1.entity)('priced_order'),
    ]);
    const choice = targets.find((t) => t.source === (0, line_pricing_fixture_js_1.entity)('priced_order'));
    strict_1.default.match(choice.description, / · copying Quantity, Unit price · /u);
    const { member } = (0, document_generation_draft_js_1.draftLineBilling)(targets, (0, document_generation_draft_js_1.lineBillingKey)(choice), 'Bill lines');
    accepted(member);
    // One part of a line's price is never offered as the amount to bill.
    strict_1.default.match(refusal((0, priced_supply_fixture_js_1.billOrder)('plain_order', 'priced_invoice', priced_supply_fixture_js_1.ALL_COPIES, {
        amount: (0, line_pricing_fixture_js_1.field)('plain_order_lines_unit_price'),
    })), /Unit price is only part of a line's price; choose the line's amount to bill\./u);
    strict_1.default.throws(() => (0, document_generation_draft_js_1.draftLineBilling)(targets, (0, document_generation_draft_js_1.lineBillingKey)({ ...choice, copy: choice.copy.slice(1) }), 'Bill lines'));
});
/** One listed mapping onto the priced invoice. */
const listed = (order, amount = 'amount') => {
    const found = (0, document_generation_draft_js_1.lineBillingTargets)(types).filter((t) => t.source === (0, line_pricing_fixture_js_1.entity)(order) &&
        t.document === (0, line_pricing_fixture_js_1.entity)('priced_invoice') &&
        t.amount === (0, line_pricing_fixture_js_1.field)(`${order}_lines_${amount}`));
    strict_1.default.equal(found.length, 1, `${order}: one mapping bills ${amount}`);
    return found[0];
};
const into = (name) => (0, line_pricing_fixture_js_1.field)(`priced_invoice_lines_${name}`);
const candidates = (target, name) => {
    const choice = target.discounts.find((d) => d.into === into(name));
    return [choice.from.map((f) => f.label), choice.preselected];
};
const NONE = {
    [into('percent_off')]: null,
    [into('amount_off')]: null,
    [into('no_charge')]: null,
};
/** The two other fields answered, the percent still open. */
const OTHERS = {
    [into('amount_off')]: null,
    [into('no_charge')]: null,
};
const choose = (target, answers = {}) => (0, document_generation_draft_js_1.draftLineBilling)([target], (0, document_generation_draft_js_1.lineBillingKey)(target), 'Bill', answers);
const filled = (member) => member.target.lines.copy
    .filter((m) => m.to === into('percent_off'))
    .map((m) => m.from);
(0, node_test_1.default)('one discount of the same name is preselected and said; none is an answer', () => {
    const target = listed('plain_order');
    strict_1.default.deepEqual(candidates(target, 'percent_off'), [
        ['Percent off'],
        (0, line_pricing_fixture_js_1.field)('plain_order_lines_percent_off'),
    ]);
    strict_1.default.match(target.description, /Percent off is filled from Percent off, unless you choose none/u);
    const chosen = choose(target);
    accepted(chosen.member);
    strict_1.default.ok(chosen.discounts.includes('Percent off is filled from Percent off.'));
    strict_1.default.deepEqual(filled(choose(target, NONE).member), []);
});
(0, node_test_1.default)('a discount with another name, or one of two, is never filled in silently', () => {
    // The customer's own and our supplier's, off the same price (review b).
    const both = listed('both_order');
    strict_1.default.deepEqual(candidates(both, 'percent_off'), [['Percent off', 'Buying discount'], undefined], 'two candidates have no default');
    // Another name: the source's own rule (review a), a supplier's, or no rule.
    for (const [order, label, amount] of [
        ['mixed_order', 'Rebate percent', 'net'],
        ['cost_order', 'Buying discount', 'amount'],
        ['named_order', 'Rebate percent', 'amount'],
    ]) {
        const target = listed(order, amount);
        strict_1.default.deepEqual(candidates(target, 'percent_off'), [[label], undefined]);
        strict_1.default.match(target.description, new RegExp(`you choose what fills Percent off: ${label} or none`, 'u'));
        strict_1.default.throws(() => choose(target, OTHERS), new RegExp(`^Error: Choose what fills Percent off: ${label}, or none\\.$`, 'u'), 'an open question is never answered for the owner');
    }
    strict_1.default.throws(() => choose(both, { ...NONE, [into('percent_off')]: into('item') }), /Choose a listed value for Percent off/u);
    strict_1.default.throws(() => choose(both, { ...NONE, [into('item')]: null }), /listed field/u);
});
(0, node_test_1.default)('the owner’s pair is accepted either way, and named to author and approver', () => {
    for (const [order, amount, from, label] of [
        ['mixed_order', 'net', 'rebate_percent', 'Rebate percent'],
        ['mixed_order', 'amount', null, ''],
        ['both_order', 'amount', 'percent_off', 'Percent off'],
        ['both_order', 'amount', 'buying_discount', 'Buying discount'],
        ['cost_order', 'amount', null, ''],
    ]) {
        const id = from && (0, line_pricing_fixture_js_1.field)(`${order}_lines_${from}`);
        const { member, discounts } = choose(listed(order, amount), {
            ...NONE,
            [into('percent_off')]: id,
        });
        strict_1.default.deepEqual(filled(member), id ? [id] : []);
        strict_1.default.ok(discounts.includes(id
            ? `Percent off is filled from ${label}.`
            : 'Percent off stays blank: a discount on the line is not carried over.'));
        strict_1.default.match(preview(member), id
            ? new RegExp(`The discount .*Percent off.* is filled from .*${label}`, 'u')
            : /Nothing is copied into .*Percent off.*, so it stays blank: a discount on the source line is not carried over\./u);
    }
});
(0, node_test_1.default)('of an amount and the one worked out from it, both texts say which is billed', () => {
    for (const [amount, billed, other] of [
        ['net', 'Net', 'Amount'],
        ['amount', 'Amount', 'Net'],
    ]) {
        const target = listed('mixed_order', amount);
        strict_1.default.match(target.description, new RegExp(`${billed} is the amount that is billed\\. ${other} on the same line is another amount and can differ; it is not billed\\.`, 'u'));
        strict_1.default.match(preview(choose(target, NONE).member), new RegExp(`${billed}” is the amount that is billed\\. “${other}” on the same line`, 'u'));
    }
    strict_1.default.doesNotMatch(listed('plain_order').description, /is the amount that is billed/u);
});
(0, node_test_1.default)('the form says beside the billed amount when it is before a discount', () => {
    const counted = (0, priced_supply_fixture_js_1.supplyAuthored)((0, priced_supply_fixture_js_1.countedOrder)());
    const described = (on, order, amount = 'amount') => (0, document_generation_draft_js_1.lineBillingTargets)(on).find((t) => t.source === (0, line_pricing_fixture_js_1.entity)(order) &&
        t.document === (0, line_pricing_fixture_js_1.entity)('priced_invoice') &&
        t.amount === (0, line_pricing_fixture_js_1.field)(`${order}_lines_${amount}`)).description;
    // Calculated without its discounts, or the one a rule takes them off.
    strict_1.default.match(described(counted, 'counted_order'), /\/ Amount \(Amount is the amount before Amount off, No charge, Percent off: .* choose an amount after the discount, such as Net\.\) · /u);
    strict_1.default.match(described(types, 'mixed_order'), /\/ Amount \(Amount is the amount before Rebate percent: /u);
    // After its own discount, and still before the two it does not take off.
    strict_1.default.match(described(types, 'mixed_order', 'net'), /\/ Net \(Net is the amount before Amount off, No charge: .* an amount after the discount\.\) · /u);
    // After its discount, or typed: nothing is known to be wrong with it.
    for (const [order, amount] of [
        ['priced_order', 'amount'],
        ['plain_order', 'amount'],
        ['both_order', 'amount'],
        ['cost_order', 'amount'],
    ])
        strict_1.default.doesNotMatch(described(types, order, amount), /amount before/u);
});
(0, node_test_1.default)('the AI drafter answers the same question, and an open one is refused', () => {
    const target = listed('both_order');
    const draft = (more) => (0, document_generation_draft_js_1.draftDocumentGenerationFromInput)({ lineBilling: [target] }, {
        kind: 'declareDocumentGeneration',
        label: 'Bill',
        billMapping: (0, document_generation_draft_js_1.lineBillingKey)(target),
        ...more,
    });
    strict_1.default.throws(() => draft({
        billDiscounts: [
            { into: into('amount_off'), from: null },
            { into: into('no_charge'), from: null },
        ],
    }), /Choose what fills Percent off: Percent off, Buying discount, or none\./u);
    const answers = target.discounts.map((d) => ({
        into: d.into,
        from: d.into === into('percent_off')
            ? (0, line_pricing_fixture_js_1.field)('both_order_lines_percent_off')
            : null,
    }));
    const member = draft({ billDiscounts: answers });
    strict_1.default.match(preview(member), /The discount .*Percent off.* is filled from .*Percent off/u);
});
(0, node_test_1.default)('the form asks which discount goes on the invoice, and drafts the answer', async () => {
    const drafted = [];
    const targets = [listed('both_order'), listed('plain_order')];
    const service = {
        targets: () => Promise.resolve({ lineBilling: targets, lists: [] }),
        draft: (member) => {
            drafted.push(member);
            return Promise.resolve({
                status: 'drafted',
                patchId: 'p',
                renderedDiff: 'the change',
                reused: false,
            });
        },
    };
    const submit = async (target, more = {}) => (await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'declareDocumentGeneration',
        billMapping: (0, document_generation_draft_js_1.lineBillingKey)(target),
        label: 'Bill',
        ...more,
    })).html;
    const [both, plain] = targets;
    const asked = await submit(both);
    strict_1.default.equal(drafted.length, 0, 'nothing is drafted before the answer');
    strict_1.default.match(asked, /What fills Percent off on the invoice/u);
    const question = /<select name="billDiscount(\d)" required>(?:(?!<\/select>).)*Buying discount.*?<\/select>/su.exec(asked);
    strict_1.default.match(question[0], />Choose one</u);
    strict_1.default.match(question[0], />Percent off</u);
    strict_1.default.match(question[0], />None: leave it blank</u);
    strict_1.default.doesNotMatch(question[0], / selected/u);
    const answers = Object.fromEntries(both.discounts.map((_, i) => [`billDiscount${String(i)}`, 'none']));
    const done = await submit(both, {
        ...answers,
        [`billDiscount${question[1]}`]: (0, line_pricing_fixture_js_1.field)('both_order_lines_percent_off'),
    });
    strict_1.default.match(done, /Percent off is filled from Percent off\./u);
    strict_1.default.deepEqual(filled(drafted[0]), [(0, line_pricing_fixture_js_1.field)('both_order_lines_percent_off')]);
    // One of the same name comes filled in, and the page says so.
    const said = await submit(plain);
    strict_1.default.match(said, / selected>Percent off</u);
    strict_1.default.match(said, /Percent off is filled in, because it is the only value/u);
});
(0, node_test_1.default)('the page says what a press left out, and never "done" when it drafted nothing', () => {
    const said = (0, press_notes_js_1.pressNotes)({
        drafted: 0,
        withdrawn: 1,
        notes: ['A <b> was taken off.'],
    });
    strict_1.default.equal((0, press_notes_js_1.pressOutcomeWords)(said), 'nothing new was drafted');
    strict_1.default.equal((0, press_notes_js_1.pressNotesHtml)(said), '<ul data-task-notes><li>A &lt;b&gt; was taken off.</li></ul>');
    strict_1.default.equal((0, press_notes_js_1.pressOutcomeWords)((0, press_notes_js_1.pressNotes)({ drafted: 2, notes: ['x'] })), 'done, with notes');
    for (const plain of [undefined, null, 'x', { drafted: 1, notes: [] }]) {
        strict_1.default.equal((0, press_notes_js_1.pressOutcomeWords)((0, press_notes_js_1.pressNotes)(plain)), 'done');
        strict_1.default.equal((0, press_notes_js_1.pressNotesHtml)((0, press_notes_js_1.pressNotes)(plain)), '');
    }
});
(0, node_test_1.default)('the assistant is told what a press left out, as the page is', () => {
    strict_1.default.deepEqual((0, session_js_1.committedNotes)({ drafted: 0, notes: ['B stays.'] }), {
        notes: ['B stays.'],
    });
    for (const none of [undefined, null, [], { notes: [] }, { groupId: 'g' }])
        strict_1.default.deepEqual((0, session_js_1.committedNotes)(none), {});
});
(0, node_test_1.default)('many refusals of one press still fit the page, the last one always', () => {
    const lines = Array.from({ length: 40 }, (_, k) => `Line ${String(k)} on Order 1 has no tax code.`);
    const text = (0, docgen_bill_js_1.oneSentenceEach)([...lines, 'They stay on their open invoice.']);
    strict_1.default.ok(text.length <= 600);
    strict_1.default.match(text, /^Line 0 .* \d+ more like this\. They stay on their open invoice\.$/u);
    strict_1.default.equal((0, docgen_bill_js_1.oneSentenceEach)(lines.slice(0, 2)), lines.slice(0, 2).join(' '));
});
(0, node_test_1.default)('one line with very long names still says why it was not billed', () => {
    const line = `${'Replacement boom section '.repeat(3).slice(0, 59)}…`;
    const order = `${'Northern site maintenance order '.repeat(2).slice(0, 59)}…`;
    const on = `${line} on ${order}`;
    const refusals = [
        `${on} ${(0, index_js_1.billedAmountDiffers)(10000n, 9000n, [{ name: 'Percent off', value: '10' }], [], true)}`,
        `${on} stays on its open invoice as it was. That invoice cannot be issued until this is corrected and the button is pressed again.`,
    ];
    strict_1.default.ok(refusals.join(' ').length > 600, 'the names are not long enough');
    const text = (0, docgen_bill_js_1.oneSentenceEach)(refusals, [line, order]);
    strict_1.default.ok(text.length <= 600, String(text.length));
    strict_1.default.match(text, /^Replacement boom sectio… on Northern site maintenan… is /u);
    strict_1.default.match(text, /is 100\.00, but the pricing of the document it is billed on gives 90\.00 with “?Percent off”? 10 copied; it was not billed\./u);
    strict_1.default.match(text, /bill an amount after the discount, such as Net\./u);
    strict_1.default.match(text, /stays on its open invoice as it was\./u);
    strict_1.default.doesNotMatch(text, /more like this/u);
    // A second refused line is counted, and the first reason still stands.
    strict_1.default.match((0, docgen_bill_js_1.oneSentenceEach)([refusals[0], ...refusals], [line, order]), /it was not billed\. .*1 more like this\. .* stays on its open invoice/u);
});
(0, node_test_1.default)('the preview says the price is worked out once, what must agree, and what a taxed document refuses', () => {
    const both = preview((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'priced_invoice'));
    strict_1.default.match(both, /works out each line's amount with its own pricing from the copied values, once, rounded half to even/u);
    strict_1.default.match(both, /That must equal the line's own .*Amount.* to the cent; a line where it does not is not billed/u);
    strict_1.default.doesNotMatch(both, /is taxed/u);
    strict_1.default.match(preview((0, priced_supply_fixture_js_1.billOrder)('plain_order', 'priced_invoice')), /The discount .*Percent off.* is filled from .*Percent off/u);
    strict_1.default.match(preview((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'short_invoice', ['quantity', 'unit_price'])), /Nothing is copied into .*Percent off.*, so it stays blank/u);
    strict_1.default.match(preview((0, priced_supply_fixture_js_1.billOrder)('priced_order', 'taxed_invoice', ['item'], {
        taxCode: { code: 'TEST-GST' },
    })), /is taxed, and how tax applies to a discount is not decided yet, so a line with a discount is refused/u);
});
const bound = (0, index_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(types));
strict_1.default.ok(bound.status === 'bound');
const derived = bound.binding.derived.get((0, line_pricing_fixture_js_1.entity)('priced_invoice_lines'));
const cells = (values) => Object.fromEntries(priced_supply_fixture_js_1.ALL_COPIES.map((name) => [
    (0, line_pricing_fixture_js_1.field)(`priced_invoice_lines_${name}`),
    values[name] ?? null,
]));
const price = (values) => {
    const result = (0, index_js_1.priceSuppliedLine)(derived, (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_amount'), cells(values));
    return result.kind === 'priced' ? result.amount : result.reason;
};
(0, node_test_1.default)('a billed line is priced once, half to even', () => {
    const line = { quantity: '2', unit_price: '50.00', percent_off: '10' };
    strict_1.default.equal(price(line), '90');
    strict_1.default.equal(price({ quantity: '0.5', unit_price: '10.25' }), '5.12');
    strict_1.default.equal(price({ ...line, no_charge: 'true' }), '0');
    strict_1.default.equal(price({ ...line, no_charge: 'false' }), '90');
    strict_1.default.equal(price({ ...line, amount_off: '0.5' }), '89.5');
    strict_1.default.match(price({ unit_price: '5' }), /has no quantity or price/u);
    strict_1.default.match(price({ ...line, percent_off: '150' }), /cannot be priced: Percent off is a number from 0 to 100\./u);
    strict_1.default.match(price({ ...line, quantity: 'x' }), /not a number/u);
});
(0, node_test_1.default)('a result that is not the amount billed names both figures and the discount', () => {
    const off = [{ name: '“Percent off”', value: '5' }];
    strict_1.default.equal((0, index_js_1.billedAmountDiffers)(9500n, 9500n, off, [], false), null);
    strict_1.default.match((0, index_js_1.billedAmountDiffers)(9500n, 9501n, [], [], false), /^is 95\.00, but .* gives 95\.01 and no discount was copied; it was not billed\. Correct the line,/u);
    strict_1.default.match((0, index_js_1.billedAmountDiffers)(10000n, 9500n, off, [], false), /gives 95\.00 with “Percent off” 5 copied;.* bill an amount after the discount, such as Net\./u);
    strict_1.default.match((0, index_js_1.billedAmountDiffers)(5n, 10000n, [], off, false), /^is 0\.05, but .* gives 100\.00 without “Percent off” 5, which is not copied;/u);
    // Nobody can correct a calculated amount on the line.
    strict_1.default.match((0, index_js_1.billedAmountDiffers)(513n, 512n, [], [], true), /^is 5\.13, but .* gives 5\.12 .* Bill this line on a document that does not price its lines, or change its quantity or price\.$/u);
    for (const [copied, missing] of [
        [off, []],
        [[], off],
        [[], []],
    ])
        strict_1.default.doesNotMatch((0, index_js_1.billedAmountDiffers)(500n, 600n, copied, missing, true), /Correct the line/u);
});
(0, node_test_1.default)('a discount is recognised from the rules, also through a computed value', () => {
    const rule = (0, line_pricing_fixture_js_1.pricingChange)('priced_invoice').value.pricing;
    const read = (values) => (id) => values[id.slice(id.indexOf('lines_') + 6)] ?? null;
    strict_1.default.equal((0, index_js_1.takesDiscount)([rule], read({})), false);
    strict_1.default.equal((0, index_js_1.takesDiscount)([rule], read({ percent_off: '0.00', no_charge: 'false' })), false);
    for (const values of [
        { percent_off: '1' },
        { amount_off: '0.01' },
        { no_charge: 'true' },
    ])
        strict_1.default.equal((0, index_js_1.takesDiscount)([rule], read(values)), true);
    const chain = [
        {
            fieldId: 'a:net',
            expression: { kind: 'field', fieldId: 'a:list' },
            pricing: rule,
        },
        { fieldId: 'a:due', expression: { kind: 'field', fieldId: 'a:net' } },
    ];
    strict_1.default.deepEqual((0, index_js_1.pricingBehind)(chain, 'a:due'), [rule]);
    strict_1.default.deepEqual((0, index_js_1.pricingBehind)(chain, 'a:list'), []);
});
(0, node_test_1.default)('one reason alone is said once, however long its names are', () => {
    const name = 'Long name '.repeat(70);
    const text = (0, docgen_bill_js_1.oneSentenceEach)([`Line ${name} was refused.`], [name]);
    strict_1.default.ok(text.length <= 600, String(text.length));
    strict_1.default.equal(text.match(/Line /gu)?.length, 1);
    strict_1.default.match(text, /was refused\.$/u);
});
