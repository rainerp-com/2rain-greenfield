"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-327 (estimate 350 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 1, 11, 13, 15, 16, 29 to 33 and 37 to 39: work
 * agreed in sections, each billed up to a percent with its share of a deposit,
 * on PostgreSQL. Set up by the changes of Customize; every record and press
 * goes through the operation or the form its page sends, and every expected
 * figure is the scenario's own. "TODAY WRONG" states what the program does now
 * beside what the scenario expects, and turns red when the cure is in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const days = __importStar(require("../helpers/proof2-make-deal-days.js"));
const ready_lines_fixture_js_1 = require("../helpers/ready-lines-fixture.js");
const ready_list_js_1 = require("../helpers/ready-list.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
/** 29: the owner says that a section that is Done is ready to bill. */
const READY_STEPS = [
    ...proof2_make_contract_js_1.LIMITED_STEPS,
    (0, ready_lines_fixture_js_1.readyWhen)(proof2_make_contract_js_1.SECTION, 'Done'),
    ready_list_js_1.readyToBillList,
];
(0, node_test_1.default)('work agreed in sections', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('proof2-make-contract', READY_STEPS, async (w) => {
    await w.books();
    const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer A'));
    await t.test('1 a deposit used in step with each section, and back', () => days.depositInStep(o));
    await t.test('1 odd cents of a deposit: nothing is left', () => days.depositCents(o));
    await t.test('1 two people bill the same percent: one charge', () => days.twoAtOnce(o));
    await t.test('30 billing by percent loses no cent', async () => {
        await days.percentCents(o);
    });
    await t.test('30 the first charge is not taken back before the last', () => days.firstBeforeLast(o));
    await t.test('31 when a section can be billed', () => days.whenBilled(o));
    await t.test('31 a section whose only work order is cancelled is not billed again', async () => {
        strict_1.default.match(await days.billedWithoutWork(o), /Without North is not billed: every work orders record it was started for is cancelled/u);
    });
    await t.test('33 three sections billed in shares stand on one draft of 4,600.00', async () => {
        strict_1.default.deepEqual(await days.oneInvoice(o), {
            drafts: 1,
            total: '4600.00',
        });
    });
    await t.test('32 a deposit of 10,000.01 on a job of 10,000.00 and a second one are held where the owner sets no limit; with it 10,000.01 is refused, in money-asks-deposit', async () => {
        strict_1.default.deepEqual(await days.depositSize(o), {
            tooMuch: 'done',
            second: 'done',
        });
    });
    await t.test('37 a job closes when everything is billed or dropped', () => days.closedWhenBilled(o));
    await t.test('37 a section billed to 40 % is not called billed, nor the job closed, without a yes', async () => {
        const [billed, closed] = await days.closedTooEarly(o);
        strict_1.default.match(billed, /Not billed yet: CAD 1,200\.00 of Close South \(40 % is billed\)/u);
        strict_1.default.match(closed, /Close South is Done/u);
    });
    await t.test('38 and 39 a work order cancelled, a job a quote again', () => days.goingBack(o));
    await t.test('38 and 39 with 3,200.00 billed its work order is not cancelled and the job is no quote again', async () => {
        // The second work order is that of the section nobody billed.
        const [first, second, quote] = await days.goneBackBilled(o);
        strict_1.default.match(first, /the sections it was made for is billed, on issued bill B-/u);
        strict_1.default.equal(second, 'done');
        strict_1.default.match(quote, /Work orders By hand is New/u);
    });
    await t.test('35 a job over the limit of 12,000.00 is refused at 12,200.00, let through with a reason, and a deposit makes room for 2,300.00', async () => {
        const limited = await w.party('Customer L');
        await days.overTheLimit((0, proof2_make_deal_js_1.office)(w, limited), limited);
    });
    await t.test('11 each section makes its work order with its tasks', () => days.workBySection(o));
    await t.test('11 one press makes two work orders with 2 and 1 tasks, and none for the section without any', async () => {
        strict_1.default.deepEqual(await days.onePress(o), [
            ['Work North', 2],
            ['Work South', 1],
        ]);
    });
    await t.test('13 the next section follows, after a yes, and once', () => days.whatFollows(o));
    await t.test('15 and 16 an extra: declined, alone, joined, waiting', () => days.extras(o));
    let ready;
    await t.test('29 every task done, then the section', async () => {
        ready = await days.doneThenBilled(o);
    });
    await t.test('29 the section is on the list "Ready to bill" with 8,000.00, and off it when the work is open again', () => {
        strict_1.default.deepEqual([ready.ready, ready.again].map(({ offered, asked, page }) => ({
            offered,
            asked,
            listed: /Done North .*?([\d,.]+ CAD)/u.exec(page)?.[1],
        })), [
            { offered: true, asked: 200, listed: '8,000.00 CAD' },
            { offered: true, asked: 200, listed: undefined },
        ]);
    });
}));
/** What the compiler says to these steps and one more. */
const refusedWith = (more) => {
    try {
        (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)([...proof2_make_contract_js_1.CONTRACT_STEPS, more]));
    }
    catch (error) {
        return error.message;
    }
    return 'compiles';
};
const taxOn = (type) => ({
    name: `Tax on ${type}`,
    draft: () => ({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, proof_names_js_1.entity)(type),
    }),
});
(0, node_test_1.default)('CANNOT BE SET UP 22: hours of a work order whose tasks a button makes', () => {
    strict_1.default.match(refusedWith(proof2_make_contract_js_1.workHours), /A total cannot count records the server writes itself .*“Make work orders” makes Tasks itself\. Total records that people add themselves, or take that action off first\./u);
});
(0, node_test_1.default)('CANNOT BE SET UP 10: a paper that prints the worked-out total, or the sections of the job', () => {
    for (const [block, words] of [
        [
            proof2_make_contract_js_1.WORKED_OUT.total,
            /Each header binding must name a selected and admitted result field\./u,
        ],
        [
            proof2_make_contract_js_1.WORKED_OUT.sections,
            /A table needs selected result fields from a declared child list with the same record ownership\./u,
        ],
    ])
        strict_1.default.match(refusedWith({
            name: 'Another paper',
            draft: () => (0, proof2_make_contract_js_1.paper)('northstar.app:template.custom_full_paper', [block]),
        }), words);
});
(0, node_test_1.default)('34 sections are billed in shares onto a bill with tax', () => {
    const offers = (steps) => (0, index_js_1.shareBillingTargets)((0, three_in_one_setup_js_1.composeSteps)(steps).authored).length;
    const some = proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => ['Projects', 'Sections with their price and their tasks', 'Bills'].includes(name));
    strict_1.default.ok(offers(some) > 0);
    strict_1.default.equal(offers([...some, taxOn(proof2_make_contract_js_1.BILL)]), offers(some));
});
(0, node_test_1.default)('CANNOT BE SET UP 34: a deposit has no tax', () => {
    for (const type of [proof2_make_contract_js_1.PAYMENT, proof2_make_contract_js_1.HELD])
        strict_1.default.match(refusedWith(taxOn(type)), /is not an issued document with lines; tax is declared on one\./u);
});
