/**
 * PROOF-1: the hiring company with the two roles its clerk and its technician
 * would be given, by the words the role screen shows. Each has what the work
 * needs and nothing of the books, the prices or the set-up.
 */
import { CHECK_STEPS } from './proof-hire-stock.js';
import { role, STEPS, type Step } from './three-in-one-setup.js';

const shared = [
  'legal_entity read',
  'party read',
  'item read',
  'location read',
  'inventory_movement read',
  'Pumps read',
  'See Pumps availability',
];
export const HIRE_CLERK = {
  name: 'Hire clerk',
  permissions: [
    ...shared,
    'party create',
    'northstar.app:permission.custom_hires_read',
    'Hires create',
    'northstar.app:permission.custom_hires_update',
    'northstar.app:permission.custom_hires_action_agree',
    'northstar.app:permission.custom_hires_action_close',
    'See Hires bookings',
    'Move Pumps stock with Pump',
    'Exchange Pump on a Hires',
    'Checks read',
    'Checks create',
    'Start check',
    'Take to check',
    'northstar.app:permission.custom_hires_hire_rate_billing_quote',
    'northstar.app:permission.custom_hires_billing_generate',
    'Hire invoice read',
    'northstar.app:permission.custom_hire_invoice_create',
    'Hire invoice update',
    'northstar.app:permission.custom_hire_invoice_lines_read',
    'northstar.app:permission.custom_hire_invoice_lines_create',
    'northstar.app:permission.custom_hire_invoice_lines_update',
    'northstar.app:permission.custom_hire_invoice_action_issue',
  ],
} as const;
export const PUMP_TECHNICIAN = {
  name: 'Pump technician',
  permissions: [
    ...shared,
    'northstar.app:permission.custom_hires_read',
    'Checks read',
    'Checks update',
    'northstar.app:permission.custom_checks_lines_read',
    'northstar.app:permission.custom_checks_lines_update',
    'northstar.app:permission.custom_checks_lines_create',
    'Good',
    'Failed',
    'Findings read',
    'Findings create',
    'In order',
    'Damaged',
    'Repairs read',
    'Repairs create',
    'Take the pump in',
    'Take from check',
    'northstar.app:permission.custom_repairs_action_finish',
    'northstar.app:permission.custom_pumps_action_release',
    'Send to repair',
    'northstar.app:permission.custom_pumps_action_back_in_service',
  ],
} as const;

/** Bought at cost by the starter's order and receipt, then hired out. */
export const STAFF_STEPS: readonly Step[] = [
  ...STEPS.slice(0, 2),
  ...CHECK_STEPS,
  role(HIRE_CLERK),
  role(PUMP_TECHNICIAN),
];
