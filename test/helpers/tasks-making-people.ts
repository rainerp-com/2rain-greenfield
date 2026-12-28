/**
 * TASKS-MAKING: the roles of the shop floor (Omar) and of the office (Priya),
 * by the rights the role screen offers. Each has what its tasks need; neither
 * may approve a request, set up accounts or change what a phase is billed.
 */
import {
  BILL,
  CREDIT,
  FINISHED,
  INVOICE,
  LIST,
  ORDER,
  OTHER,
  OTHER_PAYMENT,
  PART,
  PAYMENT,
  QUOTE,
  RECEIPT,
  REQUEST,
  SALE,
  SENT_BACK,
  TAKEN_BACK,
  UNDONE,
  WORK,
} from './tasks-making-shop.js';
import { N } from './proof-names.js';
import { role, type Step } from './three-in-one-setup.js';

const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);
const read = (...types: readonly string[]) =>
  types.flatMap((one) => may(one, 'read'));
/** A record with lines that this person writes, and its actions. */
const write = (type: string, ...actions: readonly string[]) => [
  ...may(type, 'read', 'create', 'update', ...actions),
  ...may(`${type}_lines`, 'read', 'create', 'update'),
];
/** Lines that take stock: the slips, what comes back, and the two yeses. */
const takes = (type: string) => [
  ...may(`${type}_lines`, 'stock_draft', 'stock_slip_take'),
  ...may(`${type}_lines`, 'stock_return_put_back'),
  ...read(
    `${type}_lines_stock_slip`,
    `${type}_lines_stock_slip_lines`,
    `${type}_lines_stock_return`,
    `${type}_lines_stock_return_lines`,
  ),
];
const SHARED = read(
  'legal_entity',
  'party',
  'item',
  'location',
  'inventory_movement',
  'posted_stock_balance',
  'reservation',
  'reservation_balance',
);
const posted = ['action_issue', 'action_void'];
/** What goods cost is shown to who may read what brought them in. */
const COSTS = read(
  'goods_receipt',
  'goods_receipt_line',
  'purchase_order',
  'purchase_order_line',
  'vendor_bill',
  'vendor_bill_line',
  ORDER,
  `${ORDER}_lines`,
  RECEIPT,
  `${RECEIPT}_lines`,
  BILL,
  `${BILL}_lines`,
  OTHER,
  `${OTHER}_lines`,
);
const all = (...rights: readonly (readonly string[])[]) => [
  ...new Set(rights.flat()),
];
export const FLOOR = {
  name: 'Shop floor',
  /** What is still owed on an order asks whether the item is kept in stock. */
  ticks: ['items'] as const,
  permissions: all(
    SHARED,
    COSTS,
    write(QUOTE, 'sales_orders_generate'),
    write(
      SALE,
      'action_open',
      'action_cancel',
      'customer_invoices_generate',
      'credit_notes_generate',
    ),
    takes(SALE),
    write(INVOICE, ...posted),
    write(CREDIT, ...posted),
    write(LIST),
    write(
      WORK,
      'action_open',
      'action_change',
      'action_cancel',
      'finished_goods_generate',
      'lines_archive',
    ),
    takes(WORK),
    write(REQUEST, 'action_agree', 'action_change'),
    write(ORDER, 'action_open', 'action_close', 'action_cancel'),
    write(RECEIPT, 'action_mark_ready', 'action_receive_stock'),
    write(SENT_BACK, 'action_mark_ready', 'action_move_goods'),
    read(TAKEN_BACK, `${TAKEN_BACK}_lines`),
    write(OTHER, ...posted, 'stock_cost_add', 'stock_cost_undo'),
    write(FINISHED, 'action_mark_ready', 'action_receive_stock'),
    write(UNDONE, 'action_mark_ready', 'action_move_goods'),
  ),
};
export const OFFICE = {
  name: 'Office',
  permissions: all(
    SHARED,
    COSTS,
    write(BILL, ...posted),
    write(OTHER, ...posted, 'stock_cost_add', 'stock_cost_undo'),
    ...[PAYMENT, OTHER_PAYMENT].map((type) => [
      ...may(type, 'read', 'create', 'update', ...posted),
      ...may(type.replace(/s$/u, '_uses'), 'read', 'create', 'archive'),
    ]),
  ),
};
export const ROLES = [FLOOR, OFFICE];
export const ROLE_STEPS: readonly Step[] = ROLES.map(role);
void PART;
