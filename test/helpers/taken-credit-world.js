"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueCredit = exports.SLIP = exports.CREDIT = void 0;
exports.withCreditedBills = withCreditedBills;
/**
 * BILL-TAKEN-1: an order billed by what was taken, with a credit note of its
 * bills that names a quantity, for the two credit test files.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const part_return_design_js_1 = require("./part-return-design.js");
const taken_billing_fixture_js_1 = require("./taken-billing-fixture.js");
const taken_billing_world_js_1 = require("./taken-billing-world.js");
exports.CREDIT = 'custom_bill_credit';
exports.SLIP = (0, index_js_1.deriveLineStockIds)(`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`).slipEntityId.slice(`${taken_billing_fixture_js_1.NS}entity.`.length);
exports.issueCredit = `${taken_billing_fixture_js_1.NS}operation.${exports.CREDIT}_action_issue`;
async function withCreditedBills(name, run, 
/** Rules the owner adds afterwards, or how one is drafted. */
rules = [], 
/** PRICES-HOME-1: the same company on another application, and more. */
on) {
    const { authored: billed } = (0, taken_billing_fixture_js_1.recorded)([], (0, taken_billing_fixture_js_1.takenOrderChange)());
    let at = (0, taken_billing_fixture_js_1.recorded)([(0, taken_billing_fixture_js_1.takenOrderChange)()], (0, index_js_1.draftSettlement)(billed, 'Bill credit', {
        target: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`,
        applicationLabel: 'Use bill credit',
        prefix: 'CN',
        creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
    }));
    for (const rule of rules)
        at = (0, taken_billing_fixture_js_1.recorded)(at.patches, typeof rule === 'function'
            ? rule(at.authored)
            : rule);
    if (on) {
        const moved = (0, index_js_1.applyCustomizationPatches)(on.authored, [...at.patches, ...on.more], undefined, true);
        strict_1.default.ok(moved.status === 'applied', JSON.stringify(moved).slice(0, 900));
        at = { ...at, authored: moved.authored };
    }
    const design = (0, part_return_design_js_1.withPartReturns)(at.authored, `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`, 9);
    await (0, taken_billing_world_js_1.withTakenBilling)(name, design, (company) => run(credited(company)));
}
function credited(company) {
    const { runtime, scope, world, customer, today, revision, invoke, order, ship, press, editLine, billLines, issue, revenue, } = company;
    const net = async () => Number(await revenue()) / 100;
    const ten = { quantity: '10', price: '5', total: '50', perSlip: '7' };
    /** A draft credit note of one bill line; no quantity where none is given. */
    const credit = async (bill, line, amount, quantity) => {
        const { recordId } = await world.create(exports.CREDIT, { name: 'Goods back', currency: 'CAD', document_date: today }, { customer, invoice: bill });
        await world.create(`${exports.CREDIT}_lines`, { line_number: '1', amount, ...(quantity && { quantity }) }, { parent: recordId, invoice_line: line });
        return recordId;
    };
    const review = async (id) => (await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.prepareIssueConfirmation(view, exports.issueCredit, id, scope[2]))).review;
    const voided = async (type, recordId) => invoke(`${type}_action_void`, {
        recordId,
        expectedRevision: await revision(type, recordId),
        arguments: {},
    });
    /** An order of 10 at 5.00 with 7 taken, billed 35.00 and issued. */
    const billedSeven = async (name) => {
        const sold = await order(name, [ten]);
        const slip = await ship(sold.id);
        const { documentId } = await press(sold.id);
        const [line] = await billLines(documentId);
        await issue(documentId, '35');
        return { ...sold, slip, bill: documentId, billLine: line.id };
    };
    const take = async (sold, q) => {
        await editLine(sold.lines[0], { batch_size: q });
        return ship(sold.id);
    };
    return { ...company, net, credit, review, voided, billedSeven, take };
}
