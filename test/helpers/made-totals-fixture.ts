import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftMadeTotal,
  madeTotalOffers,
} from '../../packages/customization/src/index.js';
import { DOCGEN_BILL } from './docgen-fixture.js';
import {
  bill,
  designed,
  HOURS,
  manyMakersDesign,
  raiseRequest,
  REQUEST,
} from './many-makers-fixture.js';

/**
 * MADE-PLAN-1, part 3: a work order whose hours and costs are billed by two
 * buttons, with its amount, what was billed so far, what is left, and how many
 * requests it raised. Names are test cases only.
 */
const { order, invoice, field } = DOCGEN_BILL;
export const WHOLE_AMOUNT = field('work_order_whole_amount');
export const BILLED = field('work_order_billed_so_far');
export const LEFT = field('work_order_left_to_bill');
export const RAISED = field('work_order_requests_made');

const sumOf = (
  label: string,
  relationId: string,
  aggregandFieldId: string,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: order,
  value: {
    kind: 'total',
    label,
    relationId,
    aggregandFieldId,
    showOn: ['page'],
  },
});
/** Everything the totals stand on. */
export const beforeMadeTotals = (): Record<string, unknown>[] => [
  ...manyMakersDesign().slice(0, 3),
  bill('Bill hours', 'hours', 'work'),
  bill('Bill costs', 'costs', 'what'),
  raiseRequest('Request help', 'hours', 'work'),
  sumOf('Whole amount', HOURS.parent, field('work_order_hours_amount')),
];
export const offersOn = (members = beforeMadeTotals()) =>
  madeTotalOffers(normalizeApplicationPackage(designed(members)));
/** The form's own choices: billed so far, and what is left. */
export const billedChange = () =>
  draftMadeTotal(offersOn(), {
    entityId: order,
    madeEntityId: invoice,
    measure: 'amount',
    label: 'Billed so far',
    leftOf: 'Whole amount',
    leftLabel: 'Left to bill',
  }) as Record<string, unknown>;
export const raisedChange = () =>
  draftMadeTotal(offersOn(), {
    entityId: order,
    madeEntityId: REQUEST.entity,
    measure: 'count',
    label: 'Requests made',
  }) as Record<string, unknown>;
export const madeTotalsDesign = (): Record<string, unknown>[] => [
  ...beforeMadeTotals(),
  billedChange(),
  raisedChange(),
];
