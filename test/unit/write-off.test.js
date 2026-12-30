"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-GAPS-1: a credit note that writes off is a cost, that alone, and never
 * carries sales tax: by every door that sets one up, and where one is issued or
 * used, also in a design no door of today would let through.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const write_off_js_1 = require("../../packages/canonical-model/src/write-off.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_tax_draft_js_1 = require("../../packages/customization/src/document-tax-draft.js");
const books_refused_js_1 = require("../../packages/postgres-provider/src/books-refused.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const write_off_step_js_1 = require("../../packages/postgres-provider/src/write-off-step.js");
const read_right_fixture_js_1 = require("../helpers/read-right-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const type = (local) => `${monthly_books_designs_js_1.NS}:entity.${local}`;
const role = (name) => `northstar.ledger:role.${name}`;
const plain = [(0, write_off_designs_js_1.mooringInvoice)()];
const chain = [...plain, (0, write_off_designs_js_1.neverPaid)(plain)];
const own = (0, monthly_books_designs_js_1.booksAuthored)(chain);
const apply = (authored, patch) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return (0, index_js_1.applyCustomizationPatches)(authored, [parsed.patch]);
};
const tax = (local, more = {}) => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: type(local),
    ...more,
});
/** A customer credit with lines that says of no account yet where it goes. */
const unposted = (from) => ({
    ...from,
    openItemPostings: from.openItemPostings.filter((rule) => rule.openItemEntityId !== type(write_off_designs_js_1.LOST)),
});
const posting = (allowed, more = {}) => ({
    kind: 'declareOpenItemPosting',
    entity: type(write_off_designs_js_1.LOST),
    defaultRoleId: role(allowed[0]),
    allowedRoleIds: allowed.map(role),
    ...more,
});
(0, node_test_1.default)('it goes to a cost alone: beside an income account it is refused', () => {
    strict_1.default.ok((0, write_off_js_1.writesOffIn)(own, type(write_off_designs_js_1.LOST)));
    const alone = apply(unposted(own), posting(['other_expense']));
    strict_1.default.equal(alone.status, 'applied', JSON.stringify(alone).slice(0, 400));
    for (const mixed of [
        posting(['revenue', 'other_expense'], { lineChoosesAccount: true }),
        posting(['other_expense', 'revenue'], { lineChoosesAccount: true }),
        posting(['expense', 'revenue'], { lineChoosesAccount: true }),
        posting(['prepaid_expense']),
        posting(['fixed_asset']),
    ]) {
        const outcome = apply(unposted(own), mixed);
        strict_1.default.equal(outcome.status, 'refused', JSON.stringify(mixed));
        strict_1.default.match(JSON.stringify(outcome), /A counter role is unavailable/u);
    }
    // Had one come through all the same, the stricter rules would hold for it.
    strict_1.default.ok((0, write_off_js_1.isWriteOff)({
        direction: 'receivable',
        side: 'credit',
        posting: {
            counterRole: {
                allowedRoleIds: [role('revenue'), role('other_expense')],
            },
        },
    }));
});
(0, node_test_1.default)('MADE-COST-1: it may go to any cost account the company names, and stays a write-off', () => {
    const either = (0, write_off_designs_js_1.neverPaid)(plain, 'northstar.openitem:credit.written_off_any_cost');
    const both = (0, monthly_books_designs_js_1.booksAuthored)([...plain, either]);
    strict_1.default.ok((0, write_off_js_1.writesOffIn)(both, type(write_off_designs_js_1.LOST)));
    const rule = both.openItemPostings.find((one) => one.openItemEntityId === type(write_off_designs_js_1.LOST)).counterRole;
    strict_1.default.deepEqual(rule.allowedRoleIds, [
        role('expense'),
        role('other_expense'),
    ]);
    strict_1.default.ok(rule.lineAccountFieldId, 'each credit names its account');
    for (const wide of [
        posting(['other_expense', 'expense'], { lineChoosesAccount: true }),
        posting(['expense']),
    ]) {
        const outcome = apply(unposted(own), wide);
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome).slice(0, 400));
        strict_1.default.ok((0, write_off_js_1.writesOffIn)(outcome.authored, type(write_off_designs_js_1.LOST)), 'a credit on Expense is no write-off');
        // So no door puts sales tax on it either.
        strict_1.default.equal(apply(outcome.authored, tax(write_off_designs_js_1.LOST, { taxPoint: true })).status, 'refused');
    }
});
(0, node_test_1.default)('sales tax and writing off are never set on one type, whichever comes first', () => {
    const words = /carries no sales tax/u;
    const after = apply(own, tax(write_off_designs_js_1.LOST, { taxPoint: true }));
    strict_1.default.equal(after.status, 'refused');
    strict_1.default.match(JSON.stringify(after), words);
    const taxed = apply(unposted(own), tax(write_off_designs_js_1.LOST, { taxPoint: true }));
    strict_1.default.ok(taxed.status === 'applied', JSON.stringify(taxed).slice(0, 400));
    const before = apply(taxed.authored, posting(['other_expense']));
    strict_1.default.equal(before.status, 'refused');
    strict_1.default.match(JSON.stringify(before), words);
});
(0, node_test_1.default)('the form “Sales tax on …” and the assistant do not offer it', () => {
    const offered = (from) => ({
        ticks: (0, document_tax_draft_js_1.salesTaxTargets)(from)
            .find(({ invoice }) => invoice === type(write_off_designs_js_1.MOORING))
            .otherCredits.map(({ entity }) => entity),
        listed: (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(structuredClone(from))).documentTaxTargets?.map(({ entityId }) => entityId),
    });
    const now = offered(own);
    strict_1.default.deepEqual(now.ticks, []);
    strict_1.default.ok(now.listed?.includes(type(write_off_designs_js_1.MOORING)));
    strict_1.default.ok(!now.listed?.includes(type(write_off_designs_js_1.LOST)));
    strict_1.default.deepEqual(offered(unposted(own)).ticks, [type(write_off_designs_js_1.LOST)], 'another credit is offered as before');
});
(0, node_test_1.default)('issued or used, one whose type has sales tax is refused, whatever the invoice', async () => {
    const taxed = apply(unposted(own), tax(write_off_designs_js_1.LOST, { taxPoint: true }));
    strict_1.default.ok(taxed.status === 'applied');
    const authored = structuredClone(taxed.authored);
    // As no door lets it be made: the rule put back beside the tax.
    authored.openItemPostings.push(own.openItemPostings.find((rule) => rule.openItemEntityId === type(write_off_designs_js_1.LOST)));
    const asked = [];
    const answers = (why) => ({
        query: (_sql, values) => {
            asked.push(values);
            return Promise.resolve({ rows: [{ why }] });
        },
    });
    const view = (from) => (0, read_right_fixture_js_1.pinnedViewOf)({
        applications: [
            (0, line_totals_fixture_js_1.rentalApplication)(from, (0, apply_js_1.customPermissionBindings)(from))
                .application,
        ],
    });
    const used = { entityId: type(write_off_designs_js_1.MOORING), recordIds: ['one'] };
    for (const at of [undefined, used])
        await strict_1.default.rejects((0, open_item_capability_executor_js_1.refuseWriteOff)(answers(null), view(authored), 'company', type(write_off_designs_js_1.LOST), at), { message: open_item_capability_executor_js_1.WRITE_OFF_REFUSALS.carries });
    await (0, open_item_capability_executor_js_1.refuseWriteOff)(answers(null), view(own), 'company', type(write_off_designs_js_1.LOST), used);
    await strict_1.default.rejects((0, open_item_capability_executor_js_1.refuseWriteOff)(answers('right'), view(own), 'company', type(write_off_designs_js_1.LOST)), { message: open_item_capability_executor_js_1.WRITE_OFF_REFUSALS.right });
    // The database is told what the design says of the invoice's type.
    const invoiced = apply(own, tax(write_off_designs_js_1.MOORING));
    strict_1.default.ok(invoiced.status === 'applied');
    await (0, open_item_capability_executor_js_1.refuseWriteOff)(answers(null), view(invoiced.authored), 'company', type(write_off_designs_js_1.LOST), used);
    strict_1.default.deepEqual(asked.map((values) => values[3]), [null, false, false, null, true]);
});
(0, node_test_1.default)('what is left is told with the decimals of its currency', () => {
    strict_1.default.equal((0, write_off_step_js_1.leftOf)({ balance: '60', currency: 'CAD' }, 2), '60.00');
    strict_1.default.equal((0, write_off_step_js_1.leftOf)({ balance: '60.5', currency: 'CAD' }, 2), '60.50');
    strict_1.default.equal((0, write_off_step_js_1.leftOf)({ balance: '5000', currency: 'JPY' }, 2), '5000');
});
(0, node_test_1.default)('a refusal of the books nobody listed is told with its reason; an error is not', () => {
    strict_1.default.equal((0, books_refused_js_1.booksRefused)(new Error('ledger.assetInService: 1500')), 'The books refused it, and gave this reason: asset in service. Nothing was posted.');
    strict_1.default.equal((0, books_refused_js_1.booksRefused)(new Error('the operation failed', {
        cause: new Error('openItemPost.costObjectMissing'),
    })), 'The books refused it, and gave this reason: cost object missing. Nothing was posted.');
    strict_1.default.equal((0, books_refused_js_1.booksRefused)(new Error('socket hang up')), null);
});
