/**
 * FORTY-AGAIN-1: the company of the first ten of the forty everyday tasks: the
 * ready-made company, the office's bills and its customers from a file, hires
 * with their prices and a contract to sign, repair jobs, and the roles of four
 * people. Every part is the draft of a form of Customize, none is written by
 * hand. Names and amounts are test cases only (rule 17).
 */
import {
  ILSE,
  OFFICE_STEPS,
  OMAR,
  PRIYA,
  readyMade,
  RECEIPT,
  THEO,
  ROLE_STEPS as BOOK_ROLES,
} from './tasks-books-company.js';
import {
  billedBy,
  DESK as HIRE_DESK,
  FEE,
  HIRE,
  RENT,
  RENTAL_STEPS,
} from './tasks-rental-design.js';
import * as making from './tasks-making-people.js';
import { shopSteps } from './tasks-making-shop.js';
import * as repair from './tasks-repair-steps.js';
import { role, type Step } from './three-in-one-setup.js';

const HIRES = new Set([
  'Machines and hires',
  RENT,
  FEE,
  // The deposit: money of a customer held against a hire.
  'Deposits held',
  // Task 37: what each machine earned.
  'An invoice says which machine it is for',
]);
/** What the hire desk may do for tasks 9 and 10, beside its work on bills. */
const HIRE_WORK = HIRE_DESK.permissions.filter((one) =>
  /permission\.custom_(?:hires|machines|hire_invoice|deposits_held|deposit_uses)/u.test(
    one,
  ),
);
export const DESK = {
  ...THEO,
  ticks: ['customers', 'items', 'makePapers', 'sendPapers'],
  permissions: [
    ...new Set([
      ...THEO.permissions,
      ...HIRE_WORK,
      // The undo of a deposit: the receipt is voided.
      `northstar.app:permission.${RECEIPT}_action_void`,
    ]),
  ],
} as const;
/** The office books the month's due costs too (task 8), by its box. */
export const OFFICE = {
  ...PRIYA,
  ticks: [...PRIYA.ticks, 'prepareMonth'],
} as const;
export { HIRE, ILSE, OMAR };

/** Task 37 on invoices typed by hand: by the machine the desk wrote on them. */
export const EARNED = 'Hire income by machine';
export const TEN_STEPS = (): readonly Step[] => [
  ...readyMade(),
  ...OFFICE_STEPS,
  ...RENTAL_STEPS.filter(({ name }) => HIRES.has(name)),
  billedBy(EARNED, 'Machine'),
  ...BOOK_ROLES.filter(
    ({ name }) => !name.includes(THEO.name) && !name.includes(PRIYA.name),
  ),
  role(DESK),
  role(OFFICE),
];

/** The repair shop of tasks 15 and 17. Its office also reads what went back to
 * the supplier and the machines: without the first the page of a job says "not
 * shown to you" where it says what is still to order, and offers no order. */
const read = (...types: readonly string[]) =>
  types.map((type) => `northstar.app:permission.${type}_read`);
export const REPAIR_OFFICE = {
  ...repair.OFFICE,
  permissions: [
    ...repair.OFFICE.permissions,
    ...read(
      'custom_return_taken_back',
      'custom_return_taken_back_lines',
      repair.MACHINE,
    ),
  ],
};
export const REPAIR_STEPS = (): readonly Step[] => [
  ...repair.READY_MADE,
  ...repair.SHOP_STEPS,
  role(repair.TECHNICIAN),
  role(REPAIR_OFFICE),
];

/** The fabrication shop of tasks 12, 16, 33 and 34. Omar's role has the boxes
 * for places and suppliers beside the one for items: without them the forms of
 * a work order, an order and an arrival offer him no place and no supplier. */
export const SHOP_FLOOR = {
  ...making.FLOOR,
  ticks: ['items', 'locations', 'customers'] as const,
  permissions: [
    ...making.FLOOR.permissions,
    // The button "Send goods back" on an arrival.
    'northstar.app:permission.custom_goods_receipts_returned_to_supplier_generate',
    // An arrival typed at a wrong moment is put right only once reopened.
    'northstar.app:permission.custom_goods_receipts_action_reopen',
  ],
};
export const MAKING_STEPS = (): readonly Step[] => [
  ...shopSteps(),
  role(SHOP_FLOOR),
];
