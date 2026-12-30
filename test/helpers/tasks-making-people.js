"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_STEPS = exports.ROLES = exports.OFFICE = exports.FLOOR = void 0;
/**
 * TASKS-MAKING: the roles of the shop floor (Omar) and of the office (Priya),
 * by the rights the role screen offers. Each has what its tasks need; neither
 * may approve a request, set up accounts or change what a phase is billed.
 */
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const may = (type, ...what) => what.map((one) => `${proof_names_js_1.N}permission.${type}_${one}`);
const read = (...types) => types.flatMap((one) => may(one, 'read'));
/** A record with lines that this person writes, and its actions. */
const write = (type, ...actions) => [
    ...may(type, 'read', 'create', 'update', ...actions),
    ...may(`${type}_lines`, 'read', 'create', 'update'),
];
/** Lines that take stock: the slips, what comes back, and the two yeses. */
const takes = (type) => [
    ...may(`${type}_lines`, 'stock_draft', 'stock_slip_take'),
    ...may(`${type}_lines`, 'stock_return_put_back'),
    ...read(`${type}_lines_stock_slip`, `${type}_lines_stock_slip_lines`, `${type}_lines_stock_return`, `${type}_lines_stock_return_lines`),
];
const SHARED = read('legal_entity', 'party', 'item', 'location', 'inventory_movement', 'posted_stock_balance', 'reservation', 'reservation_balance');
const posted = ['action_issue', 'action_void'];
/** What goods cost is shown to who may read what brought them in. */
const COSTS = read('goods_receipt', 'goods_receipt_line', 'purchase_order', 'purchase_order_line', 'vendor_bill', 'vendor_bill_line', tasks_making_shop_js_1.ORDER, `${tasks_making_shop_js_1.ORDER}_lines`, tasks_making_shop_js_1.RECEIPT, `${tasks_making_shop_js_1.RECEIPT}_lines`, tasks_making_shop_js_1.BILL, `${tasks_making_shop_js_1.BILL}_lines`, tasks_making_shop_js_1.OTHER, `${tasks_making_shop_js_1.OTHER}_lines`);
const all = (...rights) => [
    ...new Set(rights.flat()),
];
exports.FLOOR = {
    name: 'Shop floor',
    /** What is still owed on an order asks whether the item is kept in stock. */
    ticks: ['items'],
    permissions: all(SHARED, COSTS, write(tasks_making_shop_js_1.QUOTE, 'sales_orders_generate'), write(tasks_making_shop_js_1.SALE, 'action_open', 'action_cancel', 'customer_invoices_generate', 'credit_notes_generate'), takes(tasks_making_shop_js_1.SALE), write(tasks_making_shop_js_1.INVOICE, ...posted), write(tasks_making_shop_js_1.CREDIT, ...posted), write(tasks_making_shop_js_1.LIST), write(tasks_making_shop_js_1.WORK, 'action_open', 'action_change', 'action_cancel', 'finished_goods_generate', 'lines_archive'), takes(tasks_making_shop_js_1.WORK), write(tasks_making_shop_js_1.REQUEST, 'action_agree', 'action_change'), write(tasks_making_shop_js_1.ORDER, 'action_open', 'action_close', 'action_cancel'), write(tasks_making_shop_js_1.RECEIPT, 'action_mark_ready', 'action_receive_stock'), write(tasks_making_shop_js_1.SENT_BACK, 'action_mark_ready', 'action_move_goods'), read(tasks_making_shop_js_1.TAKEN_BACK, `${tasks_making_shop_js_1.TAKEN_BACK}_lines`), write(tasks_making_shop_js_1.OTHER, ...posted, 'stock_cost_add', 'stock_cost_undo'), write(tasks_making_shop_js_1.FINISHED, 'action_mark_ready', 'action_receive_stock'), write(tasks_making_shop_js_1.UNDONE, 'action_mark_ready', 'action_move_goods')),
};
exports.OFFICE = {
    name: 'Office',
    permissions: all(SHARED, COSTS, write(tasks_making_shop_js_1.BILL, ...posted), write(tasks_making_shop_js_1.OTHER, ...posted, 'stock_cost_add', 'stock_cost_undo'), ...[tasks_making_shop_js_1.PAYMENT, tasks_making_shop_js_1.OTHER_PAYMENT].map((type) => [
        ...may(type, 'read', 'create', 'update', ...posted),
        ...may(type.replace(/s$/u, '_uses'), 'read', 'create', 'archive'),
    ])),
};
exports.ROLES = [exports.FLOOR, exports.OFFICE];
exports.ROLE_STEPS = exports.ROLES.map(three_in_one_setup_js_1.role);
void tasks_making_shop_js_1.PART;
