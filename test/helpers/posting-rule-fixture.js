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
exports.endedTotalRule = exports.endedTotalPatches = exports.JOB_TICKET_LINES_PARENT = exports.jobTicketLine = exports.jobTicket = exports.JOB_TICKET_LINES = exports.JOB_TICKET = exports.mirrorGuardPatches = exports.assetSale = exports.ASSET_SALE = exports.assetBuy = exports.ASSET_BUY = exports.cashSale = exports.CASH_SALE = exports.handoffStep = exports.handoffPatches = exports.depositAction = exports.HANDOFF_DEPOSIT = exports.HANDOFF = exports.transferMember = exports.orderMember = exports.progressPatches = exports.usageLine = exports.USAGE_LINES_ORDER_LINE = exports.USAGE_LINES_PARENT = exports.ORDER_LINES_PARENT = exports.orderLine = exports.orderField = exports.ORDER_LINES = exports.ORDER = exports.forfeitMember = exports.basePatches = exports.TRANSFER_LINES_PARENT = exports.transferLine = exports.transfer = exports.TRANSFER_LINES = exports.TRANSFER = exports.DEPOSIT_CLIENT = exports.deposit = exports.DEPOSIT = exports.CUSTOMER = exports.role = exports.step = exports.state = exports.NS = void 0;
exports.postingRuleCustomized = postingRuleCustomized;
/**
 * POSTING-RULES-1: two owner-built document shapes no posting engine covers,
 * built only with Customize patches over the composed application.
 *
 * - A deposit that can be forfeited: its "Forfeit" step posts Dr other
 *   current liability (deposits held) / Cr other income for the kept amount;
 *   its "Restore" step posts the exact mirror.
 * - An internal cost transfer with lines: its "Approve" step moves each line's
 *   amount to expense and credits their sum out of prepaid expense; its
 *   "Cancel" step posts the exact mirror.
 *
 * Deposits and cost transfers are a test case only: nothing here is code
 * under packages/.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
exports.NS = 'northstar.app';
const entity = (local) => `${exports.NS}:entity.custom_${local}`;
const field = (local) => `${exports.NS}:field.custom_${local}`;
const relation = (local) => `${exports.NS}:relation.custom_${local}`;
const state = (local) => `${exports.NS}:state.custom_${local}`;
exports.state = state;
const step = (local) => `${exports.NS}:transition.custom_${local}`;
exports.step = step;
const role = (name) => `northstar.ledger:role.${name}`;
exports.role = role;
exports.CUSTOMER = entity('client');
exports.DEPOSIT = entity('deposit');
const deposit = (local) => field(`deposit_${local}`);
exports.deposit = deposit;
exports.DEPOSIT_CLIENT = relation('deposit_client');
exports.TRANSFER = entity('cost_transfer');
exports.TRANSFER_LINES = entity('cost_transfer_lines');
const transfer = (local) => field(`cost_transfer_${local}`);
exports.transfer = transfer;
const transferLine = (local) => field(`cost_transfer_lines_${local}`);
exports.transferLine = transferLine;
exports.TRANSFER_LINES_PARENT = relation('cost_transfer_lines_parent');
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
exports.basePatches = [
    {
        kind: 'addRecordType',
        label: 'Client',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Deposit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Received on', type: 'date', required: true },
            { label: 'Amount', ...money, required: true },
            { label: 'Kept', ...money, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.DEPOSIT,
        initial: 'Held',
        states: [{ label: 'Held' }, { label: 'Forfeited' }, { label: 'Returned' }],
        transitions: [
            { label: 'Forfeit', from: 'Held', to: 'Forfeited' },
            { label: 'Return', from: 'Held', to: 'Returned' },
            { label: 'Restore', from: 'Forfeited', to: 'Held' },
            // A step back that is not the rule's reverse step: taking "Forfeit"
            // again replays (same content) or refuses (changed content).
            { label: 'Recheck', from: 'Forfeited', to: 'Held' },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.DEPOSIT,
        label: 'Client',
        target: exports.CUSTOMER,
        required: true,
    },
    {
        kind: 'addRecordType',
        label: 'Cost transfer',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Transfer date', type: 'date', required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.TRANSFER,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Approve', from: 'Draft', to: 'Approved' },
            { label: 'Cancel', from: 'Approved', to: 'Cancelled' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.TRANSFER,
        label: 'Lines',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'Amount', ...money, required: true },
        ],
    },
];
function postingRuleCustomized(extra = []) {
    const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    const result = customization.applyCustomizationPatches(base, [...exports.basePatches, ...extra].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return {
        authored: result.authored,
        bindings: result.permissionBindings,
    };
}
/** The forfeiture rule as the owner (or the drafter) states it in Customize. */
exports.forfeitMember = {
    kind: 'addPostingRule',
    schemaVersion: 'v6',
    entity: exports.DEPOSIT,
    postStep: (0, exports.step)('deposit_forfeit'),
    reverseStep: (0, exports.step)('deposit_restore'),
    dateField: (0, exports.deposit)('received_on'),
    currencyField: (0, exports.deposit)('currency'),
    legs: [
        {
            legId: 'kept_from_deposit',
            side: 'debit',
            roleId: (0, exports.role)('other_current_liability'),
            scope: 'header',
            amount: { kind: 'field', fieldId: (0, exports.deposit)('kept') },
        },
        {
            legId: 'forfeit_income',
            side: 'credit',
            roleId: (0, exports.role)('other_income'),
            scope: 'header',
            amount: { kind: 'field', fieldId: (0, exports.deposit)('kept') },
        },
    ],
};
/**
 * Third review R1 (a): a ruled type whose lines carry a progress measure. An
 * Order's lines are counted by a Usage's lines (Issue / Void), so every edit
 * and archive of an Order line, and the archive of an Order, is a progress
 * source write the press defers until after the receipt. The Order's rule
 * posts each line to expense and their sum out of prepaid on Approve.
 */
exports.ORDER = entity('order');
exports.ORDER_LINES = entity('order_lines');
const orderField = (local) => field(`order_${local}`);
exports.orderField = orderField;
const orderLine = (local) => field(`order_lines_${local}`);
exports.orderLine = orderLine;
exports.ORDER_LINES_PARENT = relation('order_lines_parent');
exports.USAGE_LINES_PARENT = relation('usage_lines_parent');
exports.USAGE_LINES_ORDER_LINE = relation('usage_lines_order_line');
const usageLine = (local) => field(`usage_lines_${local}`);
exports.usageLine = usageLine;
exports.progressPatches = [
    {
        kind: 'addRecordType',
        label: 'Order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Order date', type: 'date', required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.ORDER,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Closed' }],
        transitions: [
            { label: 'Approve', from: 'Draft', to: 'Approved' },
            { label: 'Close', from: 'Approved', to: 'Closed' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.ORDER,
        label: 'Lines',
        fields: [
            { label: 'Amount', ...money, required: true },
            {
                label: 'Ordered',
                type: 'exactDecimal',
                precision: 29,
                scale: 9,
                required: true,
            },
            { label: 'Unit', type: 'text', required: true },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Usage',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLineTable',
        entity: entity('usage'),
        label: 'Lines',
        fields: [
            {
                label: 'Used',
                type: 'exactDecimal',
                precision: 29,
                scale: 9,
                required: true,
            },
            { label: 'Unit', type: 'text', required: true },
        ],
    },
    {
        kind: 'addLink',
        entity: entity('usage_lines'),
        label: 'Order line',
        target: exports.ORDER_LINES,
        required: true,
    },
    {
        kind: 'declareLifecycle',
        entity: entity('usage'),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Issued' }],
        transitions: [
            { label: 'Issue', from: 'Draft', to: 'Issued' },
            { label: 'Void', from: 'Issued', to: 'Draft' },
        ],
        progress: {
            sourceLink: exports.USAGE_LINES_ORDER_LINE,
            quantity: (0, exports.usageLine)('used'),
            unit: (0, exports.usageLine)('unit'),
            apply: 'Issue',
            undo: 'Void',
            cap: {
                kind: 'stored',
                quantity: (0, exports.orderLine)('ordered'),
                unit: (0, exports.orderLine)('unit'),
            },
        },
    },
];
exports.orderMember = {
    kind: 'addPostingRule',
    schemaVersion: 'v6',
    entity: exports.ORDER,
    lineRelation: exports.ORDER_LINES_PARENT,
    postStep: (0, exports.step)('order_approve'),
    reverseStep: (0, exports.step)('order_close'),
    dateField: (0, exports.orderField)('order_date'),
    currencyField: (0, exports.orderField)('currency'),
    legs: [
        {
            legId: 'to_expense',
            side: 'debit',
            roleId: (0, exports.role)('expense'),
            scope: 'line',
            amount: { kind: 'field', fieldId: (0, exports.orderLine)('amount') },
        },
        {
            legId: 'out_of_prepaid',
            side: 'credit',
            roleId: (0, exports.role)('prepaid_expense'),
            scope: 'header',
            amount: { kind: 'lineSum', fieldId: (0, exports.orderLine)('amount') },
        },
    ],
};
/** The cost transfer: each line to expense, their sum out of prepaid expense. */
exports.transferMember = {
    kind: 'addPostingRule',
    schemaVersion: 'v6',
    entity: exports.TRANSFER,
    lineRelation: exports.TRANSFER_LINES_PARENT,
    postStep: (0, exports.step)('cost_transfer_approve'),
    reverseStep: (0, exports.step)('cost_transfer_cancel'),
    dateField: (0, exports.transfer)('transfer_date'),
    currencyField: (0, exports.transfer)('currency'),
    legs: [
        {
            legId: 'to_expense',
            side: 'debit',
            roleId: (0, exports.role)('expense'),
            scope: 'line',
            amount: { kind: 'field', fieldId: (0, exports.transferLine)('amount') },
        },
        {
            legId: 'out_of_prepaid',
            side: 'credit',
            roleId: (0, exports.role)('prepaid_expense'),
            scope: 'header',
            amount: { kind: 'lineSum', fieldId: (0, exports.transferLine)('amount') },
        },
    ],
};
/**
 * POSTING-RULES-2 (batch-246 review H1): a company-owned Handoff linked to
 * its Deposit; completing a Handoff also does one move on that Deposit (a
 * linked move step). The step on Forfeit, Restore or Recheck would move a
 * ruled Deposit without the posting kernel and is refused at compile; on
 * Return (Held to Returned) it never touches the posted state and is admitted.
 */
exports.HANDOFF = entity('handoff');
exports.HANDOFF_DEPOSIT = relation('handoff_deposit');
const depositAction = (local) => `${exports.NS}:operation.custom_deposit_action_${local}`;
exports.depositAction = depositAction;
exports.handoffPatches = [
    {
        kind: 'addRecordType',
        label: 'Handoff',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: exports.HANDOFF,
        label: 'Deposit',
        target: exports.DEPOSIT,
        // Optional: the release verifier's witness presses the move on a fresh
        // record whose link is empty (LINKED-STEP-MOVE §8).
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: exports.HANDOFF,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Complete', from: 'Open', to: 'Done' }],
    },
];
/** The linked step: completing a Handoff also does `move` on its Deposit. */
const handoffStep = (move) => ({
    kind: 'addLinkedStep',
    entity: exports.HANDOFF,
    action: 'Complete',
    link: exports.HANDOFF_DEPOSIT,
    operation: (0, exports.depositAction)(move),
});
exports.handoffStep = handoffStep;
/**
 * POSTING-RULES-2 (batch-246 review H2): two more owner-built types whose
 * rules post the roles the bank-deposit and fixed-asset guards judge.
 *
 * - A cash sale: "Post" debits undeposited funds and credits revenue for its
 *   amount; "Cancel" posts the exact mirror.
 * - An asset purchase: "Approve" debits a fixed asset and credits an accrued
 *   liability for its cost; "Cancel" posts the exact mirror.
 * - An asset sale (BATCH-249C, POSTING-RULES-2 review L-2): "Approve"
 *   CREDITS a fixed asset (its first line) and debits an accrued liability;
 *   "Cancel" posts the exact mirror, whose first line DEBITS the fixed asset.
 */
exports.CASH_SALE = entity('cash_sale');
const cashSale = (local) => field(`cash_sale_${local}`);
exports.cashSale = cashSale;
exports.ASSET_BUY = entity('asset_purchase');
const assetBuy = (local) => field(`asset_purchase_${local}`);
exports.assetBuy = assetBuy;
exports.ASSET_SALE = entity('asset_sale');
const assetSale = (local) => field(`asset_sale_${local}`);
exports.assetSale = assetSale;
exports.mirrorGuardPatches = [
    {
        kind: 'addRecordType',
        label: 'Cash sale',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Sold on', type: 'date', required: true },
            { label: 'Amount', ...money, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.CASH_SALE,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Posted' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Post', from: 'Draft', to: 'Posted' },
            { label: 'Cancel', from: 'Posted', to: 'Cancelled' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Asset purchase',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Bought on', type: 'date', required: true },
            { label: 'Cost', ...money, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.ASSET_BUY,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Approve', from: 'Draft', to: 'Approved' },
            { label: 'Cancel', from: 'Approved', to: 'Cancelled' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Asset sale',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Sold on', type: 'date', required: true },
            { label: 'Cost', ...money, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.ASSET_SALE,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Approve', from: 'Draft', to: 'Approved' },
            { label: 'Cancel', from: 'Approved', to: 'Cancelled' },
        ],
    },
    {
        kind: 'addPostingRule',
        schemaVersion: 'v6',
        entity: exports.CASH_SALE,
        postStep: (0, exports.step)('cash_sale_post'),
        reverseStep: (0, exports.step)('cash_sale_cancel'),
        dateField: (0, exports.cashSale)('sold_on'),
        currencyField: (0, exports.cashSale)('currency'),
        legs: [
            {
                legId: 'received',
                side: 'debit',
                roleId: (0, exports.role)('undeposited_funds'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.cashSale)('amount') },
            },
            {
                legId: 'sold',
                side: 'credit',
                roleId: (0, exports.role)('revenue'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.cashSale)('amount') },
            },
        ],
    },
    {
        kind: 'addPostingRule',
        schemaVersion: 'v6',
        entity: exports.ASSET_BUY,
        postStep: (0, exports.step)('asset_purchase_approve'),
        reverseStep: (0, exports.step)('asset_purchase_cancel'),
        dateField: (0, exports.assetBuy)('bought_on'),
        currencyField: (0, exports.assetBuy)('currency'),
        legs: [
            {
                legId: 'capitalized',
                side: 'debit',
                roleId: (0, exports.role)('fixed_asset'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.assetBuy)('cost') },
            },
            {
                legId: 'owed',
                side: 'credit',
                roleId: (0, exports.role)('accrued_liability'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.assetBuy)('cost') },
            },
        ],
    },
    {
        kind: 'addPostingRule',
        schemaVersion: 'v6',
        entity: exports.ASSET_SALE,
        postStep: (0, exports.step)('asset_sale_approve'),
        reverseStep: (0, exports.step)('asset_sale_cancel'),
        dateField: (0, exports.assetSale)('sold_on'),
        currencyField: (0, exports.assetSale)('currency'),
        legs: [
            {
                legId: 'disposed',
                side: 'credit',
                roleId: (0, exports.role)('fixed_asset'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.assetSale)('cost') },
            },
            {
                legId: 'settled',
                side: 'debit',
                roleId: (0, exports.role)('accrued_liability'),
                scope: 'header',
                amount: { kind: 'field', fieldId: (0, exports.assetSale)('cost') },
            },
        ],
    },
];
/**
 * POSTING-RULES-2 (batch-246 review M1): a Job ticket whose "Total" is a
 * stored total of its lines' amounts, posted by a rule (Dr expense / Cr
 * accrued liability, the Total, on "Post") that the owner has ENDED. A
 * ticket that takes "Post" posts nothing and is not held (BATCH-249C: an
 * ended rule holds only a record it really posted), so a line edit
 * rewrites the Total.
 */
exports.JOB_TICKET = entity('job_ticket');
exports.JOB_TICKET_LINES = entity('job_ticket_lines');
const jobTicket = (local) => field(`job_ticket_${local}`);
exports.jobTicket = jobTicket;
const jobTicketLine = (local) => field(`job_ticket_lines_${local}`);
exports.jobTicketLine = jobTicketLine;
exports.JOB_TICKET_LINES_PARENT = relation('job_ticket_lines_parent');
exports.endedTotalPatches = [
    {
        kind: 'addRecordType',
        label: 'Job ticket',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Ticket date', type: 'date', required: true },
            { label: 'Total', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.JOB_TICKET,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Posted' }],
        transitions: [
            { label: 'Post', from: 'Draft', to: 'Posted' },
            { label: 'Undo', from: 'Posted', to: 'Draft' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.JOB_TICKET,
        label: 'Lines',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'Amount', type: 'decimal', scale: 2, required: true },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.JOB_TICKET,
        value: {
            kind: 'total',
            label: 'Sum of Amount (Lines)',
            relationId: exports.JOB_TICKET_LINES_PARENT,
            operator: 'sum',
            aggregandFieldId: (0, exports.jobTicketLine)('amount'),
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.JOB_TICKET,
        value: {
            kind: 'derived',
            fieldId: (0, exports.jobTicket)('total'),
            expression: { kind: 'value', label: 'Sum of Amount (Lines)' },
        },
    },
    // The ticket's lines get their own stage: "Adjust" carries the line Amount
    // as a move argument (declared by an approval that is then taken off), so
    // a line amount can change while the ticket stands Posted (its header has
    // an action there), the route a stored total meets after the post step.
    {
        kind: 'declareLifecycle',
        entity: exports.JOB_TICKET_LINES,
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Adjusted' }],
        transitions: [{ label: 'Adjust', from: 'Planned', to: 'Adjusted' }],
    },
    {
        kind: 'requireApproval',
        entity: exports.JOB_TICKET_LINES,
        action: 'Adjust',
        argumentFields: [(0, exports.jobTicketLine)('amount')],
    },
    {
        kind: 'requireApproval',
        entity: exports.JOB_TICKET_LINES,
        action: 'Adjust',
        required: false,
    },
];
/** The rule on the stored Total, then its end (both through Customize). */
const endedTotalRule = (totalFieldId = (0, exports.jobTicket)('total')) => [
    {
        kind: 'addPostingRule',
        schemaVersion: 'v6',
        entity: exports.JOB_TICKET,
        postStep: (0, exports.step)('job_ticket_post'),
        reverseStep: (0, exports.step)('job_ticket_undo'),
        dateField: (0, exports.jobTicket)('ticket_date'),
        currencyField: (0, exports.jobTicket)('currency'),
        legs: [
            {
                legId: 'cost',
                side: 'debit',
                roleId: (0, exports.role)('expense'),
                scope: 'header',
                amount: { kind: 'field', fieldId: totalFieldId },
            },
            {
                legId: 'owed',
                side: 'credit',
                roleId: (0, exports.role)('accrued_liability'),
                scope: 'header',
                amount: { kind: 'field', fieldId: totalFieldId },
            },
        ],
    },
    { kind: 'endPostingRule', schemaVersion: 'v6', entity: exports.JOB_TICKET },
];
exports.endedTotalRule = endedTotalRule;
