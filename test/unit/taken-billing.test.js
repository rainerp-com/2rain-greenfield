"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-TAKEN-1: declaring "bill what was taken" (design BILL-SHIPPED-1, slice
 * 1): what Customize offers and applies, what the binder refuses, that a
 * saved design replays exactly, and the exact arithmetic the press uses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const docgen_taken_js_1 = require("../../packages/postgres-provider/src/docgen-taken.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const html_js_1 = require("../../apps/web/src/html.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const line_pricing_js_1 = require("../../packages/canonical-model/src/line-pricing.js");
const taken_billing_words_js_1 = require("../../packages/canonical-model/src/taken-billing-words.js");
const docgen_open_drafts_js_1 = require("../../packages/postgres-provider/src/docgen-open-drafts.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const field = (name) => `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_lines_${name}`;
function applied(change, base = customization_fixture_js_1.firstPartyAuthored) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [change], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const change = (0, taken_billing_fixture_js_1.takenOrderChange)();
const authored = applied(change);
const model = (0, index_js_1.normalizeApplicationPackage)(authored);
const [declaration] = (0, index_js_1.documentGenerationsOf)(model);
strict_1.default.ok(declaration?.target.kind === 'bill' &&
    declaration.target.lines.kind === 'taken');
const target = declaration.target;
const lines = declaration.target.lines;
/** The same button with other line choices, asked of the shared binder. */
const problem = (over, bill = {}, def = model) => (0, index_js_1.documentGenerationProblem)(def, {
    ...declaration,
    target: { ...target, ...bill, lines: { ...lines, ...over } },
});
(0, node_test_1.default)('an order priced per unit gets one button that bills what was taken', () => {
    strict_1.default.equal(declaration.label, 'Bill what was taken');
    strict_1.default.deepEqual(lines, {
        kind: 'taken',
        takeOperationId: (0, index_js_2.deriveLineStockIds)(`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`)
            .takeOperationId,
        relationId: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_lines_parent`,
        priceFieldId: field('quote'),
        totalFieldId: field('charge'),
        describeFieldId: `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_item`,
    });
    strict_1.default.deepEqual(target.earned, { kind: 'taken' });
    strict_1.default.equal(problem({}), null);
    strict_1.default.equal((0, index_js_1.documentGenerationsOf)(model).length, 1);
});
(0, node_test_1.default)('the saved design replays exactly, and a changed price does not', () => {
    const saved = (0, index_js_2.pinCompiledPostings)(change, model);
    strict_1.default.ok(saved?.kind === 'changeSet');
    strict_1.default.ok((0, index_js_2.matchesLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, saved));
    const swapped = {
        ...saved,
        patches: saved.patches.map((member) => member.kind === 'declareDocumentGeneration' &&
            member.target.kind === 'bill' &&
            member.target.lines.kind === 'taken'
            ? {
                ...member,
                target: {
                    ...member.target,
                    lines: { ...member.target.lines, price: field('batch_size') },
                },
            }
            : member),
    };
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, swapped), false, 'another price field was accepted');
    for (const invalid of [
        { priceLabel: 'Charge' },
        { priceLabel: 'Batch size' },
        { priceLabel: 'Missing' },
        { priceLabel: '' },
    ])
        strict_1.default.equal((0, taken_billing_fixture_js_1.draftTakenOrder)({ ...taken_billing_fixture_js_1.takenInvoice, ...invalid }), null);
});
(0, node_test_1.default)('the binder refuses what could bill a wrong amount', () => {
    strict_1.default.match(problem({ takeOperationId: `${taken_billing_fixture_js_1.NS}operation.item_create` }) ?? '', /does not take from stock/u);
    strict_1.default.match(problem({ priceFieldId: field('requested') }) ?? '', /Choose a price of .*: a stored amount in a currency\./u, 'a plain number has no currency to bill in');
    strict_1.default.match(problem({ totalFieldId: field('quote') }) ?? '', /two fields/u);
    strict_1.default.match(problem({}, { currency: { code: 'CAD' } }) ?? '', /keeps its currency in another field/u);
    strict_1.default.match(problem({}, { earned: { kind: 'pressDay' } }) ?? '', /earned on the day it was taken/u);
    strict_1.default.match(problem({ describeFieldId: `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_amount` }) ?? '', /Choose a text field/u);
    // Lines that can be entered in another unit: the price may be per box.
    const entered = {
        ...model,
        quantityEntries: [
            { entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`, fieldId: field('requested') },
        ],
    };
    strict_1.default.match(problem({}, {}, entered) ?? '', /can be entered in another unit/u);
});
(0, node_test_1.default)('a line table is billed one way, whichever button came first', () => {
    const relation = {
        ...declaration,
        operationId: `${taken_billing_fixture_js_1.NS}operation.custom_other_generate`,
        label: 'Bill lines',
        target: {
            ...target,
            lines: {
                kind: 'relation',
                relationId: lines.relationId,
                amountFieldId: field('charge'),
            },
            earned: { kind: 'pressDay' },
        },
    };
    strict_1.default.match((0, index_js_1.documentGenerationProblem)(model, relation) ?? '', /is billed by Bill what was taken already; bill it one way\./u);
    const older = {
        ...model,
        documentGenerations: [relation],
    };
    strict_1.default.match((0, index_js_1.documentGenerationProblem)(older, declaration) ?? '', /is billed by Bill lines already; bill it one way\./u);
});
(0, node_test_1.default)('Customize and the AI drafter offer the same choice for a stock order', () => {
    // The same order without a button yet.
    const plain = {
        ...change,
        patches: change.patches.filter((m) => m.kind !== 'declareDocumentGeneration'),
    };
    const base = applied(plain);
    const def = (0, index_js_1.normalizeApplicationPackage)(base);
    const offered = (0, index_js_2.takenBillingTargets)(def);
    strict_1.default.deepEqual(offered.map((t) => t.amount), [field('quote'), field('charge')]);
    strict_1.default.ok(offered.every((t) => t.description.includes('what was taken × ')));
    strict_1.default.ok((0, index_js_2.lineBillingTargets)(def).every((t) => t.taken === undefined));
    const targets = (0, index_js_2.customizationTargets)(def);
    const key = (0, index_js_2.lineBillingKey)(offered[0]);
    strict_1.default.ok(targets.lineBilling?.some((t) => (0, index_js_2.lineBillingKey)(t) === key));
    const member = (0, index_js_2.draftDocumentGenerationFromInput)(targets, {
        kind: 'declareDocumentGeneration',
        label: 'Bill what left',
        billMapping: key,
    });
    strict_1.default.ok(member.target.kind === 'bill' && member.target.lines.kind === 'taken');
    // The only other amount of the line is its total, chosen by itself.
    strict_1.default.equal(member.target.lines.total, field('charge'), 'the assistant’s button compares with no line total');
    const made = (0, index_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)(applied((0, index_js_2.preparePatchForRecording)(member), base)));
    strict_1.default.equal(made.length, 1);
    strict_1.default.ok(made[0].target.kind === 'bill' && made[0].target.lines.kind === 'taken');
    strict_1.default.equal(made[0].target.lines.priceFieldId, field('quote'));
    strict_1.default.equal(made[0].target.lines.totalFieldId, field('charge'));
});
(0, node_test_1.default)('a changed price field is another declaration; its reader has its own rung', () => {
    const digest = (0, index_js_1.billDeclarationDigest)(target);
    strict_1.default.notEqual(digest, (0, index_js_1.billDeclarationDigest)({
        ...target,
        lines: { ...lines, priceFieldId: field('charge') },
    }));
    strict_1.default.ok(document_generation_js_1.DOCGEN_TAKEN_SURFACE_READER > document_generation_js_1.DOCGEN_BILL_SURFACE_READER);
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.DOCGEN_TAKEN_SURFACE_READER, document_generation_js_1.DOCGEN_TAKEN_SURFACE_READER);
});
(0, node_test_1.default)('quantity times price is exact, rounded once half to even', () => {
    const unit = (out) => ({
        id: 'a',
        revision: '1',
        lineId: 'b',
        slipName: 'Order 1/1',
        unit: 'EA',
        out,
        earnedPeriodEnd: '2026-01-01T00:00:00.000001Z',
        itemId: null,
    });
    strict_1.default.equal((0, docgen_taken_js_1.takenCents)(unit('7'), '5.00'), 3500n);
    strict_1.default.equal((0, docgen_taken_js_1.takenCents)(unit('0.5'), '0.05'), 2n, '2.5 cents to even');
    strict_1.default.equal((0, docgen_taken_js_1.takenCents)(unit('0.7'), '0.05'), 4n, '3.5 cents to even');
    strict_1.default.equal((0, docgen_taken_js_1.takenCents)(unit('1'), null), 'noPrice');
    strict_1.default.equal((0, docgen_taken_js_1.takenCents)(unit('1'), 'x'), 'invalid');
    strict_1.default.equal((0, docgen_taken_js_1.compareDecimal)('7.000000000000000000', '7'), 0);
    strict_1.default.equal((0, docgen_taken_js_1.compareDecimal)('6.999999999', '7'), -1);
    strict_1.default.equal((0, docgen_taken_js_1.subtractDecimal)('7.000', '2.5'), '4.500');
    strict_1.default.equal((0, docgen_taken_js_1.subtractDecimal)('7', '7'), '0');
    strict_1.default.equal((0, docgen_taken_js_1.takenDescription)(unit('7.500'), 80), '7.5 EA · Order 1/1');
    strict_1.default.equal((0, docgen_taken_js_1.takenDescription)(unit('7'), 6), '7 EA ·');
});
(0, node_test_1.default)('a document that prices its own lines is refused, whatever is copied', () => {
    const amount = `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_amount`;
    const item = `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_item`;
    const priced = {
        ...model,
        derivedDecimals: [
            {
                entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}_lines`,
                fieldId: amount,
                expression: { terms: [[{ fieldId: item }]] },
                pricing: { percentOffFieldId: item },
            },
        ],
    };
    for (const copy of [[], [{ from: field('description'), to: item }]])
        strict_1.default.ok((problem({ copy, describeFieldId: undefined }, {}, priced) ?? '').endsWith(line_pricing_js_1.PRICED_LINES_NOT_SUPPLIED), 'what was taken was put onto a document that prices its lines');
});
(0, node_test_1.default)('the approver reads that a line without stock is not billed', () => {
    const { text } = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(customization_fixture_js_1.firstPartyAuthored),
        to: model,
        storage: [],
    });
    strict_1.default.match(text, /Bill what was taken/u);
    strict_1.default.match(text, /A line whose item is not kept in stock is not billed by this button; each press names it, with its amount\./u, 'the approved text hides the lines this button leaves out');
});
(0, node_test_1.default)('the words of a press name both amounts, and only when they differ', () => {
    const at = (amount) => ({
        name: 'A',
        ordered: '10.000',
        price: '5.00',
        totals: [{ label: 'Charge', amount }],
    });
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('45')), [
        "A: 10 at 5 is 50.00, not the line's Charge of 45.00; the price per unit is what is billed.",
    ]);
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('50.000')), []);
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at(null)), []);
    strict_1.default.equal((0, taken_billing_words_js_1.notFromStockSentence)(at('')), 'A, 50.00, does not come from stock and is not billed by this button.');
    strict_1.default.equal((0, taken_billing_words_js_1.notFromStockSentence)({ ...at(null), price: null }), 'A does not come from stock and is not billed by this button.');
});
(0, node_test_1.default)('the table of owed stock says when more is billed than is out', () => {
    const words = (billed) => (0, line_position_js_1.linePositionWords)({
        takeOperationId: 'take',
        noun: 'goods',
        status: 'ready',
        waiting: null,
        strays: false,
        lines: [
            {
                lineId: 'a',
                lineNumber: 1,
                item: 'Kit',
                unit: 'EA',
                ordered: '10',
                taken: '10',
                putBack: '7',
                owed: '7',
                next: '7',
                limit: null,
                billed,
            },
        ],
    }).notes;
    strict_1.default.deepEqual(words('10'), [
        'Line 1 · Kit: 10 EA billed by button, but only 3 EA still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one must be voided.',
    ]);
    strict_1.default.deepEqual(words('3'), []);
    strict_1.default.deepEqual(words(null), []);
});
(0, node_test_1.default)('bills typed by hand are named, a long list is counted, an unread rest is said', () => {
    const bill = (number, linked = false) => ({
        number,
        linked,
        cents: 5000n,
    });
    strict_1.default.deepEqual((0, taken_billing_words_js_1.handTypedSentences)('Order 1', { bills: [], complete: true }, true), []);
    const found = {
        bills: [
            bill('CB-9'),
            bill('CB-8', true),
            ...['CB-7', 'CB-6', 'CB-5'].map((n) => bill(n)),
        ],
        complete: false,
    };
    const [linked, others, rest] = (0, taken_billing_words_js_1.handTypedSentences)('Order 1', found, true);
    strict_1.default.match(linked, /^Check CB-8 \(50\.00 typed by hand\) for Order 1 /u);
    strict_1.default.match(others, /CB-9 .*CB-7 .*CB-6 .* and 1 more of the same customer/u);
    strict_1.default.match(rest, /older ones were not checked/u);
    const plain = (0, taken_billing_words_js_1.handTypedSentences)('Order 1', found, false).join(' ');
    strict_1.default.match(plain, /^Check CB-8 \(lines typed by hand\) for Order 1 /u);
    strict_1.default.doesNotMatch(plain, /50\.00/u, 'an amount of unread lines was told');
});
/** The order form's order without its button, with more columns or rules. */
function unbilled(columns = [], rules = [], charge = true) {
    const drafted = (0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, `${taken_billing_fixture_js_1.NS}entity.location`, 'Dispatch orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Product', target: `${taken_billing_fixture_js_1.NS}entity.item` },
        headerReference: { label: 'Customer', target: `${taken_billing_fixture_js_1.NS}entity.party` },
        columns: [
            { label: 'Quote', format: 'money' },
            ...(charge ? [{ label: 'Charge', format: 'money' }] : []),
            ...columns,
        ],
    });
    const invoice = {
        ...change,
        patches: change.patches.slice(change.patches.findIndex((m) => m.kind === 'addRecordType' && m.label === 'Customer bill'), change.patches.findIndex((m) => m.kind === 'declareDocumentGeneration')),
    };
    const patches = [
        (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(drafted)),
        invoice,
        ...rules.map((rule) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(rule))),
    ];
    const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, patches, undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
    return result.authored;
}
const draftOnto = (base, member, asDraft) => (0, index_js_2.applyCustomizationPatches)(base, [(0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member))], undefined, asDraft);
(0, node_test_1.default)('with several other amounts the line total is asked for, on every route', () => {
    const base = unbilled([{ label: 'Cost', format: 'money' }]);
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(base));
    const target = targets.lineBilling.find((t) => t.taken && t.amount === field('quote'));
    const key = (0, index_js_2.lineBillingKey)(target);
    strict_1.default.throws(() => (0, index_js_2.draftLineBilling)([target], key, 'Bill'), /Choose which amount of the line is its total: Charge, Cost\./u, 'a line total was guessed or left out');
    const assistant = (billTotal) => (0, index_js_2.draftDocumentGenerationFromInput)(targets, {
        kind: 'declareDocumentGeneration',
        label: 'Bill',
        billMapping: key,
        ...(billTotal && { billTotal }),
    });
    strict_1.default.throws(() => assistant(), /Choose which amount of the line/u);
    strict_1.default.throws(() => assistant(field('requested')), /Choose which amount of the line/u);
    const { member } = (0, index_js_2.draftLineBilling)([target], key, 'Bill', {}, field('charge'));
    strict_1.default.deepEqual(assistant(field('charge')), member);
    strict_1.default.equal(draftOnto(base, member, true).status, 'applied');
    // Any other way to hand the same change over is refused in words.
    const lines = { ...member.target.lines };
    delete lines.total;
    const silent = { ...member, target: { ...member.target, lines } };
    for (const [change, name] of [
        [silent, 'alone'],
        [
            {
                kind: 'changeSet',
                patches: [
                    silent,
                    {
                        kind: 'addField',
                        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
                        field: { label: 'Remark', type: 'text' },
                    },
                ],
            },
            'in a set',
        ],
    ]) {
        const refused = draftOnto(base, change, true);
        strict_1.default.ok(refused.status === 'refused', `a button without a line total was drafted ${name}`);
        strict_1.default.equal(refused.message, 'Bill bills a quantity times a price, but its lines also keep Charge and Cost. Choose which of them is the line total, so that a line agreed at another amount is named before it is billed.');
    }
    // One that is already published is replayed as it is, and says so.
    const old = draftOnto(base, silent, false);
    strict_1.default.ok(old.status === 'applied', 'a published button no longer replays');
    strict_1.default.match(approved(old.authored), /No line total was named to compare with/u);
});
(0, node_test_1.default)('a recorded button without a line total stands in nobody’s way, also where it is the last recorded change', () => {
    // As the service applies what was saved before, in front of another change:
    // with the checks of a last change, and the word that all of it is recorded.
    const base = unbilled([{ label: 'Cost', format: 'money' }]);
    const target = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(base)).lineBilling.find((t) => t.taken && t.amount === field('quote'));
    const { member } = (0, index_js_2.draftLineBilling)([target], (0, index_js_2.lineBillingKey)(target), 'Bill', {}, field('charge'));
    const lines = { ...member.target.lines };
    delete lines.total;
    const saved = [
        (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse({
            ...member,
            target: { ...member.target, lines },
        })),
    ];
    const again = (recorded) => (0, index_js_2.applyCustomizationPatches)(base, saved, undefined, true, undefined, undefined, undefined, recorded).status;
    strict_1.default.equal(again(false), 'refused');
    strict_1.default.equal(again(true), 'applied', 'a company can save no other change any more');
});
const approved = (authored) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: (0, index_js_1.normalizeApplicationPackage)(customization_fixture_js_1.firstPartyAuthored),
    to: (0, index_js_1.normalizeApplicationPackage)(authored),
    storage: [],
}).text;
(0, node_test_1.default)('“Bill lines on an invoice” asks which amount is the line total', async () => {
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(unbilled([{ label: 'Cost', format: 'money' }])));
    const target = targets.lineBilling.find((t) => t.taken && t.amount === field('quote'));
    const drafted = [];
    const service = {
        targets: () => Promise.resolve(targets),
        status: () => Promise.resolve({
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
            rollbackAvailable: false,
        }),
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                status: 'drafted',
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
            });
        },
    };
    const submit = (more = {}) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'declareDocumentGeneration',
        billMapping: (0, index_js_2.lineBillingKey)(target),
        label: 'Bill',
        ...more,
    });
    const asked = await submit();
    strict_1.default.equal(drafted.length, 0, 'the form drafted without a line total');
    strict_1.default.match(asked.html, /name="billTotal" required/u);
    for (const { id, label } of target.taken.totals)
        strict_1.default.ok(asked.html.includes(`value="${(0, html_js_1.escapeHtml)(id)}"`) &&
            asked.html.includes(label));
    const page = await submit({ billTotal: field('charge') });
    strict_1.default.equal(page.statusCode, 200, page.html.slice(-300));
    strict_1.default.ok(page.html.includes('The page and the press say when a line’s Charge is not its quantity times its price per unit.'));
    const [member] = drafted;
    strict_1.default.equal(member.target.lines.total, field('charge'));
});
(0, node_test_1.default)('the owner and the approver read the other amount and the discount', () => {
    const base = unbilled([], [(0, taken_billing_fixture_js_1.percentField)(taken_billing_fixture_js_1.ORDER), (0, taken_billing_fixture_js_1.chargeField)(taken_billing_fixture_js_1.ORDER), (0, taken_billing_fixture_js_1.chargeLessPercent)(taken_billing_fixture_js_1.ORDER)], false);
    const offered = (0, index_js_2.takenBillingTargets)(base);
    strict_1.default.deepEqual(offered.map((t) => t.amount), [field('quote')], 'an amount for the whole line was offered as the price of one unit');
    const words = 'The quantity taken times Quote is the amount that is billed. Charge on the same line is another amount and can differ; it is not billed. Percent off is not taken off by this button.';
    strict_1.default.ok(offered[0].description.endsWith(words), offered[0].description);
    const { member } = (0, index_js_2.draftLineBilling)(offered, (0, index_js_2.lineBillingKey)(offered[0]), 'B');
    const made = draftOnto(base, member, true);
    strict_1.default.ok(made.status === 'applied');
    const quoted = words.replace(/Quote|Charge|Percent off/gu, '“$&”');
    strict_1.default.ok(approved(made.authored).includes(quoted), 'the approved text hides the discount');
    const model = (0, index_js_1.normalizeApplicationPackage)(made.authored);
    const [button] = (0, index_js_1.documentGenerationsOf)(model);
    strict_1.default.ok(button?.target.kind === 'bill');
    strict_1.default.match((0, index_js_1.documentGenerationProblem)(model, {
        ...button,
        target: {
            ...button.target,
            lines: {
                ...button.target.lines,
                priceFieldId: field('charge'),
                totalFieldId: field('quote'),
            },
        },
    }) ?? '', /Charge is worked out from the line's quantity; choose the price of one unit\./u, 'ten would be billed at the amount of all ten, ten times');
});
(0, node_test_1.default)('a total that is always in one currency is listed, named and compared like any other', () => {
    const base = unbilled([], [(0, taken_billing_fixture_js_1.agreedField)(taken_billing_fixture_js_1.ORDER)], false);
    const [offered, ...rest] = (0, index_js_2.takenBillingTargets)(base);
    strict_1.default.equal(rest.length, 0);
    strict_1.default.deepEqual(offered.taken.totals, [{ id: field('agreed_total'), label: 'Agreed total', code: 'CAD' }], 'an amount that is always in CAD was left out in silence');
    const { member, total } = (0, index_js_2.draftLineBilling)([offered], (0, index_js_2.lineBillingKey)(offered), 'Bill');
    strict_1.default.match(total, /Agreed total is always in CAD/u);
    const made = draftOnto(base, member, true);
    strict_1.default.ok(made.status === 'applied', JSON.stringify(made).slice(0, 500));
    strict_1.default.match(approved(made.authored), /“Agreed total” is always in CAD/u);
    // Handed over without it, on any other way, it is refused.
    const lines = { ...member.target.lines };
    delete lines.total;
    const silent = { ...member, target: { ...member.target, lines } };
    const refused = draftOnto(base, silent, true);
    strict_1.default.ok(refused.status === 'refused', 'a silent button was drafted');
    strict_1.default.match(refused.message, /its lines also keep Agreed total\./u);
    // An older button without it compares it all the same, and says so.
    const button = { priceFieldId: field('quote') };
    const surface = {
        logicalFieldBindings: (0, index_js_1.deriveLogicalFieldBindings)((0, index_js_1.normalizeApplicationPackage)(base)),
    };
    strict_1.default.ok(surface.logicalFieldBindings.status === 'bound');
    const found = (0, taken_billing_words_js_1.comparedAmounts)({ logicalFieldBindings: surface.logicalFieldBindings.bindings }, 'Bill', button);
    strict_1.default.deepEqual(found.amounts, [
        {
            fieldId: field('agreed_total'),
            label: 'Agreed total',
            currency: { code: 'CAD' },
        },
    ]);
    strict_1.default.match(found.unnamed, /Agreed total on the same line is not billed/u);
    // Named as the total it is compared under the same rule.
    strict_1.default.deepEqual((0, taken_billing_words_js_1.comparedAmounts)({ logicalFieldBindings: surface.logicalFieldBindings.bindings }, 'Bill', { ...button, totalFieldId: field('agreed_total') }), { amounts: found.amounts, unnamed: null });
    const at = (currency, amount = '45') => ({
        name: 'A',
        ordered: '10',
        price: '5',
        currency: 'CAD',
        totals: [{ label: 'Agreed total', amount, currency }],
    });
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('CAD')), [
        "A: 10 at 5 is 50.00, not the line's Agreed total of 45.00; the price per unit is what is billed.",
    ]);
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('CAD', '50')), []);
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('USD')), [
        "A: the line's Agreed total of 45.00 is in USD and this record is in CAD, so it was not compared; the price per unit is what is billed.",
    ]);
    strict_1.default.deepEqual((0, taken_billing_words_js_1.lineTotalSentences)(at('USD', null)), []);
    strict_1.default.match((0, taken_billing_words_js_1.lineTotalSentences)(at(null))[0], /has no currency/u);
    // An amount in another currency is never said as the amount of the line.
    strict_1.default.match((0, taken_billing_words_js_1.notFromStockSentence)(at('USD')), /^A, 50\.00, does not come/u);
});
(0, node_test_1.default)('the approver of a later amount reads that a published button does not compare it', () => {
    const later = applied((0, taken_billing_fixture_js_1.agreedField)(taken_billing_fixture_js_1.ORDER), authored);
    const text = (from, to) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
        storage: [],
    }).text;
    strict_1.default.ok(text(authored, later).includes('“Bill what was taken” compares what it bills with “Charge” only. “Agreed total” on the same line is not compared and not billed: a total agreed there is not found by that button.'));
    strict_1.default.doesNotMatch(text(later, later), /is not compared and not billed/u);
});
(0, node_test_1.default)('an edited line counts drafts; a bill with a credit is voided after it', () => {
    const line = {
        name: 'Kit on Order 1',
        billed: { cents: 3500n, bills: ['CB-1'] },
        drafts: [],
        ordered: '12.000',
        left: '5.000',
        unit: 'EA',
        price: '5.00',
        takenLeft: '0',
    };
    strict_1.default.equal((0, taken_billing_words_js_1.changedLineSentence)(line), 'Kit on Order 1 changed after it was billed. 35.00 stays billed on CB-1; 5 EA of 12 EA is still to bill, at 5 each, once it is taken.');
    for (const [takenLeft, words] of [
        ['5.000', '5 EA of 12 EA is still to bill, at 5 each.'],
        // Only a part of what is left is taken: the rest waits.
        [
            '3',
            '5 EA of 12 EA is still to bill, at 5 each: 3 EA is taken already, the rest once it is taken.',
        ],
        // The order was lowered below what was taken: the next press bills it.
        ['7', '7 EA already taken is still to bill, at 5 each.'],
    ])
        strict_1.default.ok((0, taken_billing_words_js_1.changedLineSentence)({ ...line, takenLeft }).endsWith(`CB-1; ${words}`), (0, taken_billing_words_js_1.changedLineSentence)({ ...line, takenLeft }));
    strict_1.default.match((0, taken_billing_words_js_1.changedLineSentence)({ ...line, left: '-3', takenLeft: '3' }), /3 EA already taken is still to bill/u, 'what the next press bills is said not to be billed');
    for (const left of ['0', '0.000', '-2'])
        strict_1.default.equal((0, taken_billing_words_js_1.changedLineSentence)({
            ...line,
            left,
            drafts: [
                { cents: 2500n, name: 'the draft customer bill of CAD 25.00' },
            ],
        }), 'Kit on Order 1 changed after it was billed. 35.00 stays billed on CB-1; 25.00 is on the draft customer bill of CAD 25.00; nothing more of it is to bill.');
    // As they are stored: 18 places, which no press may stumble over.
    strict_1.default.ok((0, taken_billing_words_js_1.changedLineSentence)({
        ...line,
        left: '2.000000000000000000',
        takenLeft: '0.000000000000000000',
    }).endsWith('2 EA of 12 EA is still to bill, at 5 each, once it is taken.'));
    const none = {
        credited: false,
        amounts: [],
        creditable: true,
        offered: false,
    };
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', none), 'Void CB-1.');
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', { ...none, credited: true }), 'Void the credit first, then the bill.');
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', { ...none, offered: true }), 'Credit 2 of it by quantity, or void CB-1.');
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '1', { ...none, offered: true, credited: true }), 'Credit 1 more of it by quantity, or void the credit first, then the bill.');
});
(0, node_test_1.default)('a credit without a quantity is settled first; nobody is asked for more', () => {
    const one = {
        credited: true,
        amounts: [{ number: 'CN-1', cents: 1000n }],
        creditable: true,
        offered: true,
    };
    const said = 'CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.';
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', one), said, 'more credit is asked for beside one without a quantity');
    const page = { ...one, standing: [], back: '2', stillOut: '0' };
    strict_1.default.ok((0, taken_billing_words_js_1.billedMoreThanOutSentence)('Line 1', '7', '5', 'EA', page).endsWith(`an issued one is corrected like this: ${said}`));
    // Nothing of the line is left to credit: the second way is not offered.
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', {
        ...one,
        amounts: [{ number: 'CN-1', cents: 3500n }],
        creditable: false,
    }), 'CN-1 took back 35.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, do the same: nothing else of that line is left to credit.');
    // Without the right to read credit notes: no number, no amount, no hint.
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', {
        ...one,
        amounts: [{ number: null, cents: null }],
        creditable: false,
    }), said.replace('CN-1 took back 10.00', 'A credit note took back an amount'));
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', {
        ...one,
        amounts: [...one.amounts, { number: 'CN-2', cents: 50n }],
    }), 'CN-1 took back 10.00 and CN-2 took back 0.50 without saying how many. If they were for these goods, void them and give them again with the quantity 2. If they were only a price reduction, credit the 2 by quantity.');
    // Part of it lowered a credit already: the next one is lower by the rest.
    const partly = { ...one, amounts: [] };
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '1', {
        ...partly,
        partly: [{ number: 'CN-1', cents: 400n }],
    }), 'Credit 1 more of it by quantity, less the 4.00 that CN-1 still gave back before, or void the credit first, then the bill.', 'more credit is asked for beside an amount that is not used up');
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '1', {
        ...partly,
        partly: [{ number: null, cents: null }],
    }), 'Credit 1 more of it by quantity, less what another credit note gave back before, or void the credit first, then the bill.');
    // The bill has nothing left, or an open amount covers what came back: a
    // credit by quantity would be refused, so the credits to void are named.
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-2', '1', {
        ...partly,
        creditable: false,
        voids: ['CN-2', 'CN-1'],
    }), 'Nothing is left there to credit for the 1 that came back. Void CN-2 first, then CN-1, and then credit all that came back again by quantity.', 'a credit is advised that is then refused');
    strict_1.default.ok((0, taken_billing_words_js_1.billedMoreThanOutSentence)('Line 1', '1', '0', 'EA', {
        ...page,
        amounts: [],
        back: '1',
        voids: ['CN-2'],
    }).endsWith('an issued one is corrected like this: Nothing is left there to credit for the 1 that came back. Void CN-2 first, and then credit all that came back again by quantity.'));
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-2', '1', { ...partly, voids: ['CN-2', null] }), 'Nothing is left there to credit for the 1 that came back. Ask someone who may read credit notes which of them to void first, and then credit all that came back again by quantity.');
    // An open amount on another bill of the line may be for these goods.
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-2', '3', {
        ...partly,
        credited: false,
        elsewhere: [{ number: 'CN-1', cents: 1000n }],
    }), 'Credit 3 of it by quantity, or void CB-2. CN-1 took back 10.00 on another bill of this line without saying how many: if that was for these goods, void it first.');
    // No credit note here can name a quantity: only the void is left.
    strict_1.default.equal((0, taken_billing_words_js_1.billAdvice)('CB-1', '2', { ...one, offered: false }), 'CN-1 took back 10.00 without saying how many. Void the credit first, then the bill.');
});
(0, node_test_1.default)('a credit by quantity is advised only where the bill can still give one', () => {
    const row = (line_id, quantity, amount_minor, ...credits) => ({
        line_id,
        quantity,
        amount_minor,
        credits: credits.map(([credit, q, amountMinor]) => ({
            credit,
            quantity: q,
            amountMinor,
            at: credit,
        })),
    });
    const asked = (back, ...rows) => {
        const found = (0, docgen_open_drafts_js_1.openCredits)(rows[0], rows, (0, line_stock_js_1.decimalUnits)(back));
        return [
            found.voids.map((c) => c.credit),
            found.elsewhere.map((c) => c.credit),
        ];
    };
    // The review's case: 5.00 on CB-2 lowered 2 of CB-1; 1 of CB-2 is back.
    const first = row('CB-1', '7', '3500', ['2', '2', '500'], ['3', null, '500']);
    const second = row('CB-2', '1', '500', ['1', null, '500']);
    strict_1.default.deepEqual(asked('1', second, first), [['2', '1'], ['3']], 'a credit is advised that is then refused');
    // 20.00 of 30.00 is still open: more than the 2 at 5.00 were billed at.
    const open = (amount) => row('CB-1', '9', '4500', ['1', null, amount], ['2', '2', '0']);
    strict_1.default.deepEqual(asked('2', open('3000')), [['2', '1'], []]);
    // 5.00 is still open: 2 more are 5.00, less nothing that is not there.
    strict_1.default.deepEqual(asked('2', open('1500')), [[], []]);
    // Nobody lowered anything: the credits of the line took all of it.
    strict_1.default.deepEqual(asked('1', row('CB-1', '2', '1000', ['1', '1', '1000'])), [
        ['1'],
        [],
    ]);
    strict_1.default.deepEqual(asked('1', row('CB-1', '2', '1000', ['1', '1', '500'])), [
        [],
        [],
    ]);
});
(0, node_test_1.default)('the review of a credit asks how many came back, and counts the last cent', () => {
    const third = {
        line: 'a',
        taken: '1',
        amount: '3.33',
        claimed: '3',
        claimedMinor: '1000',
        earlier: '0',
        earlierMinor: '0',
    };
    const ask = 'How many came back? Leave it empty only for a price reduction.';
    strict_1.default.ok((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [third]).startsWith(`${ask} This`));
    strict_1.default.doesNotMatch((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [third]), /gives back/u);
    const last = { ...third, earlier: '2', earlierMinor: '666' };
    strict_1.default.match((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [last]), /1 of 3 is the last of it, with CAD 3\.34 left to credit, and this credit gives back CAD 3\.33\./u);
    strict_1.default.doesNotMatch((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [{ ...last, amount: '3.34' }]), /gives back/u);
    // 7 billed 35.00, 10.00 given back before as a price reduction: what is
    // left is not what they were billed at.
    const seven = { ...third, claimed: '7', claimedMinor: '3500', taken: '7' };
    strict_1.default.match((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [
        { ...seven, amount: '20', earlierMinor: '1000' },
    ]), /7 of 7 is the last of it, with CAD 25\.00 left to credit, and this credit gives back CAD 20\.00\./u, 'the review states a figure the goods were never billed at');
    strict_1.default.match((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [{ ...seven, amount: '20' }]), /7 of 7 was billed at CAD 35\.00, and this credit gives back CAD 20\.00\./u);
    // Two lines of one credit on one bill line are one part.
    strict_1.default.doesNotMatch((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [
        { ...third, earlier: '1', earlierMinor: '333' },
        { ...third, earlier: '1', earlierMinor: '333', amount: '3.34' },
    ]), /gives back/u);
    strict_1.default.ok((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [{ ...third, taken: null }]).startsWith(`${ask} This credit names no quantity. The credited lines stay billed`));
    strict_1.default.match((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', [third, { ...third, line: 'b', taken: null }]), /1 of the lines names no quantity\./u);
    strict_1.default.match((0, open_item_capability_executor_js_1.creditFreesSentence)('CAD', []), /^The credited lines stay/u);
});
