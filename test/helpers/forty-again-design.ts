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
  THEO,
  ROLE_STEPS as BOOK_ROLES,
} from './tasks-books-company.js';
import {
  DESK as HIRE_DESK,
  FEE,
  HIRE,
  RENT,
  RENTAL_STEPS,
} from './tasks-rental-design.js';
import { role, type Step } from './three-in-one-setup.js';

const HIRES = new Set([
  'Machines and hires',
  RENT,
  FEE,
  // The deposit: money of a customer held against a hire.
  'Deposits held',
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
  permissions: [...new Set([...THEO.permissions, ...HIRE_WORK])],
} as const;
export { HIRE, ILSE, OMAR, PRIYA };

export const TEN_STEPS = (): readonly Step[] => [
  ...readyMade(),
  ...OFFICE_STEPS,
  ...RENTAL_STEPS.filter(({ name }) => HIRES.has(name)),
  ...BOOK_ROLES.filter(({ name }) => !name.includes(THEO.name)),
  role(DESK),
];
