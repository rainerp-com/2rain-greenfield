"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MONEY-ASKS-1: which releases say what a record is worth, and what a void may
 * say. The figures themselves are proved on PostgreSQL (`money-asks`).
 */
const voids_js_1 = require("../../apps/web/src/engine-answers/voids.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const void_asks_js_1 = require("../../apps/web/src/void-asks.js");
const charge_balance_js_1 = require("../../packages/canonical-model/src/charge-balance.js");
const let_go_js_1 = require("../../packages/canonical-model/src/let-go.js");
const open_item_void_js_1 = require("../../packages/canonical-model/src/open-item-void.js");
const document_tax_js_1 = require("../../packages/canonical-model/src/document-tax.js");
const held_worth_js_1 = require("../../packages/postgres-provider/src/held-worth.js");
const bill_again_operations_js_1 = require("../../packages/runtime/src/bill-again-operations.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const released = (steps) => {
    const file = (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)(steps)).compiled;
    const application = file.applications?.at(-1) ?? file.application;
    const decode = (hash) => JSON.parse(Buffer.from(application.artifacts.find((one) => one.contentHash === hash)
        .canonicalBytesBase64, 'base64').toString('utf8'));
    const payload = (family) => {
        const { artifactRoot } = application.releaseManifest.projections.find((one) => one.familyId.endsWith(`.${family}`));
        const { chunks } = decode(artifactRoot);
        return decode(chunks[0].contentHash);
    };
    return {
        payloads: {
            operation: payload('operation-catalog'),
            query: payload('query-catalog'),
            surface: payload('surface-manifest'),
        },
        storage: payload('storage-target'),
    };
};
const { payloads, storage } = released(money_asks_design_js_1.MONEY_STEPS);
/** The release's view, with one part of it told otherwise. */
const view = (change = () => undefined, of = payloads) => {
    const all = structuredClone(of);
    change(all);
    return {
        projections: Object.fromEntries(Object.entries(all).map(([key, value]) => [key, { payload: value }])),
    };
};
const generations = (all) => all.surface.documentGenerations;
(0, node_test_1.default)('the worth is what is billed at an agreed amount, of the record and of what is linked to it', () => {
    const plan = (0, held_worth_js_1.heldWorthPlan)(view(), storage, (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD));
    strict_1.default.equal(plan.unknown, null);
    strict_1.default.equal(plan.heldForEntityId, (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB));
    strict_1.default.deepEqual(plan.priced.map((one) => [
        one.sourceEntityId,
        one.linkRelationId,
        one.amountFieldId,
    ]), [
        [(0, proof_names_js_1.entity)(money_asks_design_js_1.JOB), null, (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_lines_agreed`)],
        [(0, proof_names_js_1.entity)(money_asks_design_js_1.EXTRA), (0, proof_names_js_1.relation)(`${money_asks_design_js_1.EXTRA}_job`), (0, proof_names_js_1.field)(`${money_asks_design_js_1.EXTRA}_lines_agreed`)],
    ]);
    strict_1.default.deepEqual(plan.holds.map((one) => one.entityId), [(0, proof_names_js_1.entity)(money_asks_design_js_1.HELD)]);
    for (const read of [money_asks_design_js_1.JOB, `${money_asks_design_js_1.JOB}_lines`, money_asks_design_js_1.EXTRA, `${money_asks_design_js_1.EXTRA}_lines`, money_asks_design_js_1.HELD])
        strict_1.default.ok(plan.reads.includes((0, proof_names_js_1.entity)(read)), read);
});
(0, node_test_1.default)('without an agreed amount, or with work whose sum is open or taxed, nothing is compared', () => {
    const unknown = (change) => (0, held_worth_js_1.heldWorthPlan)(view(change), storage, (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD)).unknown;
    strict_1.default.equal(unknown((all) => delete all.surface.documentGenerations), 'noAmount');
    // One button bills time beside the agreed lines: the sum is not known yet.
    strict_1.default.equal(unknown((all) => {
        const one = generations(all).find((g) => g.sourceEntityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.EXTRA));
        Object.assign(one.target, {
            lines: {
                kind: 'time',
                rate: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${money_asks_design_js_1.EXTRA}_name`) },
                rounding: 'exact',
                detail: 'total',
                describeFieldId: (0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_lines_item`),
            },
        });
    }), 'open');
    strict_1.default.equal(unknown((all) => {
        for (const { openItem } of all.operation.operations)
            if (openItem?.bindingVersion === 'openItem.issue/v2' &&
                openItem.item.entityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL))
                openItem.tax = {
                    bindingVersion: document_tax_js_1.DOCUMENT_TAX_BINDING_VERSION,
                    direction: 'output',
                    effect: 'charge',
                    documentDateFieldId: (0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_document_date`),
                    taxTotalFieldId: (0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_tax_total`),
                };
    }), 'tax');
});
(0, node_test_1.default)('held money is a part of the price only where the company says so', () => {
    const of = (steps) => {
        const one = released(steps);
        return (0, held_worth_js_1.heldWorthPlan)(view(undefined, one.payloads), one.storage, (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD));
    };
    // Never worked out from what else the design has: a unit that comes back.
    const hire = of(money_asks_design_js_1.HIRE_STEPS);
    strict_1.default.deepEqual([hire.unknown, hire.partOfPrice], [null, false]);
    strict_1.default.equal((0, held_worth_js_1.heldWorthPlan)(view(), storage, (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD)).partOfPrice, false);
    strict_1.default.equal(of(money_asks_design_js_1.PRICE_STEPS).partOfPrice, true);
});
(0, node_test_1.default)('“Bill it again” is derived for a customer invoice alone, under the right of its Void', () => {
    const operations = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view().projections.operation.payload);
    const bill = (0, bill_again_operations_js_1.voidOf)(operations, (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL));
    strict_1.default.ok(bill.again);
    strict_1.default.equal(bill.again.permissionId, bill.operation.permissionId, 'another right may take a void back');
    strict_1.default.equal(bill.again.operationId, `${bill.operation.operationId}.bill_again`);
    for (const type of [money_asks_design_js_1.PAYMENT, money_asks_design_js_1.HELD])
        strict_1.default.equal((0, bill_again_operations_js_1.voidOf)(operations, (0, proof_names_js_1.entity)(type)).again, null, type);
    strict_1.default.deepEqual((0, bill_again_operations_js_1.billAgainOperations)(operations.map((one) => ({ ...one, lifecycle: 'retired' }))), []);
});
(0, node_test_1.default)('the words of a void: nothing, or a reason in one visible line', () => {
    strict_1.default.ok(open_item_void_js_1.VoidArguments.safeParse({}).success);
    strict_1.default.ok(open_item_void_js_1.VoidArguments.safeParse({ reason: 'Twice' }).success);
    for (const wrong of [
        { reason: ' ' },
        { reason: 'a\nb' },
        { reason: 'a\u202eb' },
        { reason: 'x'.repeat(501) },
        { again: 'bill' },
        { reason: 'x', again: 'later' },
    ]) {
        strict_1.default.ok(!open_item_void_js_1.VoidArguments.safeParse(wrong).success, JSON.stringify(wrong));
    }
    strict_1.default.ok(!open_item_void_js_1.BillAgainArguments.safeParse({}).success);
});
(0, node_test_1.default)('the page: each line, their sum, and whoever may not read them is told so', () => {
    const due = {
        status: 'ready',
        currency: 'CAD',
        byHand: 1,
        lines: [
            { lineId: '1', words: '<b>Pump</b>', amount: '1182.00' },
            { lineId: '2', words: null, amount: '-0.05' },
        ],
    };
    const text = (0, visible_text_js_1.visibleText)((0, component_registry_js_1.voidDueHtml)(due));
    strict_1.default.match(text, /<b>Pump<\/b>\s*CAD 1,182\.00/u);
    strict_1.default.match(text, /Line 2\s*CAD -0\.05/u);
    strict_1.default.match(text, /Together\s*CAD 1,181\.95/u);
    strict_1.default.match(text, /One line was typed by hand/u);
    strict_1.default.match((0, visible_text_js_1.visibleText)((0, component_registry_js_1.voidDueHtml)({ status: 'notShown' })), /cannot be shown to you/u);
    strict_1.default.doesNotMatch((0, component_registry_js_1.voidQuestionHtml)({
        due: { status: 'none' },
        reason: '"',
        again: null,
        problem: null,
    }), /radio|value="""/u);
    strict_1.default.match((0, void_asks_js_1.voidAnswerWords)(due, 'Twice', 'notBilled'), /CAD 1,181\.95 is not billed again/u);
    const said = {
        reason: 'A favour',
        again: 'notBilled',
        by: 'Anna',
        on: '2026-03-03',
        undone: null,
    };
    strict_1.default.ok((0, open_item_void_js_1.isLetGo)(said));
    const undone = { reason: 'They pay', by: null, on: '2026-03-04' };
    strict_1.default.ok(!(0, open_item_void_js_1.isLetGo)({ ...said, undone }));
    const panel = (input) => (0, component_registry_js_1.voidSaidPanel)({
        said,
        mayBillAgain: true,
        path: '/',
        revision: 3,
        ...input,
    });
    strict_1.default.match(panel({}), /name="voidAction"/u);
    strict_1.default.doesNotMatch(panel({ mayBillAgain: false }), /<form/u);
    strict_1.default.doesNotMatch(panel({ said: { ...said, undone } }), /<form/u);
    const one = {
        entityId: (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL),
        recordId: 'r',
        number: 'B-1',
        currency: 'CAD',
        amount: '182.00',
        said,
    };
    strict_1.default.match((0, visible_text_js_1.visibleText)((0, record_part_pages_js_1.drawnByDefault)([(0, voids_js_1.notBilledAnswer)([one])])), /CAD 182\.00 on B-1\s*\. Voided by Anna on 2026-03-03: A favour/u);
    strict_1.default.equal((0, voids_js_1.notBilledAnswer)([]), null);
    strict_1.default.match((0, visible_text_js_1.visibleText)((0, record_part_pages_js_1.drawnByDefault)([(0, voids_js_1.notBilledAnswer)(null)])), /cannot be shown to you/u);
});
(0, node_test_1.default)('a line that was let go counts for what its own days cost now, and never for more', () => {
    const day = (n) => new Date(Date.UTC(2026, 4, 4) + n * 86_400_000).toISOString();
    const line = (lineId, from, to, cents, waived = false) => ({
        lineId,
        componentId: 'time',
        occurrence: '["time","b"]',
        periodStart: day(from),
        periodEnd: day(to),
        cents: String(cents),
        waived,
    });
    /** 30.00 a day, but for the days that are down. */
    const owed = (...down) => (_, __, through) => {
        let sum = 0n;
        for (let n = 0; Date.parse(day(n)) < through; n += 1)
            if (!down.includes(n))
                sum += 3000n;
        return sum;
    };
    const through = Date.parse(day(14));
    const counts = (lines, cost, goesOn = false, until = through, ahead) => Object.fromEntries((0, let_go_js_1.waivedCounts)(lines, cost, until, goesOn, ahead));
    const week1 = line('w', 0, 7, 21_000, true);
    const week2 = line('l', 7, 14, 21_000);
    strict_1.default.deepEqual(counts([week1, week2], owed()), { w: 21000n });
    strict_1.default.deepEqual(counts([week1, week2], owed(2, 3)), { w: 15000n });
    // A dearer day is not the waived line's to pay for.
    strict_1.default.deepEqual(counts([line('w', 0, 7, 9_000, true)], owed()), {
        w: 9000n,
    });
    // The hire ended before it began, or runs on ahead of what was billed.
    const ends = Date.parse(day(5));
    strict_1.default.deepEqual(counts([line('w', 7, 14, 21_000, true)], owed(), false, ends), { w: 0n });
    const month = line('w', 0, 28, 84_000, true);
    strict_1.default.deepEqual(counts([month], owed(2), true, ends, new Set(['time'])), { w: 84000n }, 'time that is billed ahead still runs');
    // Billed early because its price was reached: what it costs so far, or the
    // page would say that the next bills are smaller by the difference.
    strict_1.default.deepEqual(counts([month], owed(2), true, ends), { w: 12000n });
    // A bill that also corrects earlier ones is stored for every day since the
    // start, but it is printed for its own week.
    strict_1.default.deepEqual(counts([week1, { ...line('l', 7, 14, 18_000), covers: [[day(0), day(14)]] }], owed(2, 3)), { w: 15000n }, 'a wide bill hides what the waived days cost');
    // A meter reading is for no days: it stays what was billed.
    strict_1.default.deepEqual(counts([{ ...week1, occurrence: '["meter","m",1]' }], () => 0n), { w: 21000n });
    // Another line for some of the same days takes its part first.
    strict_1.default.deepEqual(counts([week1, line('l', 2, 4, 1_000)], owed(2, 3)), {
        w: 14000n,
    });
    // One that bills other days too, or a price that is gone: nobody can tell.
    strict_1.default.deepEqual(counts([week1, line('l', 0, 14, 1_000)], owed()), {
        w: null,
    });
    strict_1.default.deepEqual(counts([week1], () => null), { w: null });
    strict_1.default.equal((0, let_go_js_1.nothingToCredit)([
        { on: '2026-05-04', by: 'Ana' },
        { on: '2026-05-04', by: 'Ana' },
    ]), 'let go on 2026-05-04 by Ana: nothing to credit');
});
(0, node_test_1.default)('two months of 600.00, the first let go: nothing more is owed, and nothing by hand', () => {
    const balance = {
        currency: 'CAD',
        cost: '120000',
        issued: '60000',
        byHand: '0',
        credits: [],
        invoices: [{ number: 'B-2', cents: '60000' }],
        loose: [],
        next: '0',
        goesOn: false,
        mark: 'ABCD1234',
    };
    strict_1.default.match((0, charge_balance_js_1.balanceWords)(balance).words, /bill CAD 600\.00 by hand/u);
    const { kind, words } = (0, charge_balance_js_1.balanceWords)({
        ...balance,
        letGo: { cents: '60000', lines: [{ on: '2026-05-04', by: 'Ana' }] },
    });
    strict_1.default.equal(kind, 'even');
    strict_1.default.match(words, /CAD 600\.00 of the cost is not to be billed: its invoice was voided and let go on 2026-05-04 by Ana: nothing to credit\. Nothing more is owed\./u);
});
