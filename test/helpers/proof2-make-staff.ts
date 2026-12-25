/**
 * PROOF-2, SCENARIOS-MAKE.md 40: the company of `proof2-make-contract.ts` with
 * the two roles its office and its workshop would be given, by the permissions
 * the role screen offers.
 */
import { CONTRACT_STEPS } from './proof2-make-contract.js';
import { N } from './proof-names.js';
import { role, type Step } from './three-in-one-setup.js';

const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);
const EVERYBODY = ['legal_entity_read', 'party_read', 'location_read'].map(
  (one) => `${N}permission.${one}`,
);
export const OFFICE = {
  name: 'Office',
  permissions: [
    ...EVERYBODY,
    ...may(
      'custom_projects',
      'read',
      'create',
      'update',
      'action_agree',
      'action_back_to_quote',
      'work_orders_generate',
    ),
    ...[
      'custom_sections',
      'custom_sections_lines',
      'custom_sections_tasks',
    ].flatMap((type) => may(type, 'read', 'create', 'update')),
    ...may(
      'custom_sections',
      'action_include',
      'action_start_work',
      'work_orders_generate',
    ),
    ...may('custom_work_orders', 'read', 'create', 'update'),
    ...may('custom_work_orders_lines', 'read', 'create', 'update'),
  ],
} as const;
export const WORKSHOP = {
  name: 'Workshop',
  permissions: [
    ...EVERYBODY,
    ...may('custom_work_orders', 'read'),
    ...may('custom_work_orders_lines', 'read', 'clock', 'time_entries'),
  ],
} as const;
export const STAFF_STEPS: readonly Step[] = [
  ...CONTRACT_STEPS,
  role(OFFICE),
  role(WORKSHOP),
];
