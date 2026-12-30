"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resultByShop = exports.JOURNAL_LINE_SHOP = exports.JOURNAL_SHOP = exports.CREDITED_LINE = exports.CREDITED = exports.CREDIT_SHOP = exports.LINE_SHOP = exports.BILL_SHOP = exports.BILL_DEPARTMENT = exports.DEPARTMENT = exports.POST_JOURNAL = exports.JOURNAL = exports.SHOP = exports.NS = void 0;
exports.markedDesign = markedDesign;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const ledger_cost_object_fixture_js_1 = require("./ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
/**
 * SHOP-RESULT-1A: the papers of job-months-world, with a list of shops and the
 * owner's “Result by...” over them. A shop is only an example: the same kind
 * serves a department of an office or the depot of a hire firm. No database: a
 * unit test may use it (`result-marks-world.ts` starts one).
 */
exports.NS = 'northstar.app:';
exports.SHOP = `${exports.NS}entity.custom_shop`;
exports.JOURNAL = `${exports.NS}entity.bookkeeping_draft`;
exports.POST_JOURNAL = `${exports.NS}operation.bookkeeping_draft_post`;
const link = (name) => `${exports.NS}relation.custom_${name}`;
exports.DEPARTMENT = `${exports.NS}entity.custom_department`;
exports.BILL_DEPARTMENT = link('fee_note_department');
/** The links a paper gives its shop by. */
exports.BILL_SHOP = link('fee_note_shop');
exports.LINE_SHOP = link('fee_note_lines_shop');
exports.CREDIT_SHOP = link('credit_note_shop');
exports.CREDITED = link('credit_note_invoice');
exports.CREDITED_LINE = link('credit_note_lines_invoice_line');
exports.JOURNAL_SHOP = link('bookkeeping_draft_shop');
exports.JOURNAL_LINE_SHOP = link('bookkeeping_draft_line_shop');
/** “Result by: Shop”, as its form drafts it. */
const resultByShop = (papers) => ({
    kind: 'declareResultMark',
    entity: exports.SHOP,
    name: 'Shop',
    sources: [
        exports.BILL_SHOP,
        exports.LINE_SHOP,
        // A credit of invoice lines follows its invoice and has no link.
        ...(papers === 'lines' ? [] : [exports.CREDIT_SHOP]),
        exports.JOURNAL,
    ],
});
exports.resultByShop = resultByShop;
function markedDesign(papers, plain = false, 
/** ONE-SHOP-ROLE-1: whom the papers are made out to, when no account. */
counterparty) {
    const made = (0, open_item_fixture_js_1.openItemAuthored)({
        ...(counterparty !== undefined && { counterparty }),
        posting: true,
        ...(papers === 'bill'
            ? { payable: true, spreadCosts: 'prepaid_expense' }
            : papers === 'months'
                ? { recognition: 'periods' }
                : {}),
        extraPatches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                scope: 'line',
                relationId: ledger_cost_object_fixture_js_1.UNIT_LINK,
                operationId: exports.POST_JOURNAL,
            },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE_LINES, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
            {
                kind: 'addRecordType',
                label: 'Shop',
                companyOwnership: 'entityOwned',
                fields: [
                    { type: 'text', label: 'Name' },
                    { type: 'text', label: 'Address' },
                ],
            },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE, label: 'Shop', target: exports.SHOP },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE_LINES, label: 'Shop', target: exports.SHOP },
            { kind: 'addLink', entity: open_item_fixture_js_1.CREDIT, label: 'Shop', target: exports.SHOP },
            // A list every company shares, for a second kind on the bills.
            ...(papers === 'bill'
                ? [
                    {
                        kind: 'addRecordType',
                        label: 'Department',
                        companyOwnership: 'tenantShared',
                        fields: [{ type: 'text', label: 'Name' }],
                    },
                    {
                        kind: 'addLink',
                        entity: open_item_fixture_js_1.NOTE,
                        label: 'Department',
                        target: exports.DEPARTMENT,
                    },
                ]
                : []),
            ...(papers === 'lines'
                ? [
                    {
                        kind: 'addLink',
                        entity: open_item_fixture_js_1.CREDIT,
                        label: 'Invoice',
                        target: open_item_fixture_js_1.NOTE,
                        required: true,
                    },
                    {
                        kind: 'addLink',
                        entity: open_item_fixture_js_1.CREDIT_LINES,
                        label: 'Invoice line',
                        target: open_item_fixture_js_1.NOTE_LINES,
                        required: true,
                    },
                ]
                : []),
        ],
    });
    const { authored } = made;
    for (const rule of authored.openItemPostings) {
        if (rule.openItemEntityId !== open_item_fixture_js_1.NOTE)
            continue;
        if (papers === 'lines')
            // A credit takes back lines of the one account they went to.
            Object.assign(rule, {
                counterRole: {
                    defaultRoleId: 'northstar.ledger:role.revenue',
                    allowedRoleIds: ['northstar.ledger:role.revenue'],
                },
            });
        else
            rule.counterRole.costObjectLink = link('fee_note_lines_unit');
        if (papers === 'bill')
            rule.counterRole.allowedRoleIds = [
                ...rule.counterRole.allowedRoleIds,
                'northstar.ledger:role.fixed_asset',
            ];
    }
    if (papers === 'lines')
        authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.CREDIT)['credits'] = {
            invoiceRelationId: exports.CREDITED,
            lineRelationId: exports.CREDITED_LINE,
        };
    if (plain)
        return made;
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        index_js_1.CustomizationPatchSchema.parse((0, exports.resultByShop)(papers)),
        ...(papers === 'bill'
            ? [
                index_js_1.CustomizationPatchSchema.parse({
                    kind: 'declareResultMark',
                    entity: exports.DEPARTMENT,
                    name: 'Department',
                    sources: [exports.BILL_DEPARTMENT],
                }),
            ]
            : []),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return { authored: applied.authored, bindings: made.bindings };
}
