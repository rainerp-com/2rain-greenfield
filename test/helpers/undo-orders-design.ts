/**
 * BATCH-276, START-UNDO-1 beside ORDERED-PARTS-1: one press on a job orders its
 * parts, and what is ordered counts from that press on, before the order is
 * sent. One yes takes the order back. No database here.
 */
import {
  draftPressUndo,
  pressUndoTargets,
} from '../../packages/customization/src/press-undo-draft.js';
import {
  changed,
  countsForJobs,
  entity,
  field,
  FOR_JOB,
  JOB,
  ORDER,
  relation,
  stage,
  type Json,
} from './ordered-cost-designs.js';
import { withBills, withCreditAndInvoice } from './part-for-record-bills.js';
import {
  ns,
  orderingChange,
  withoutOrderingFor,
} from './part-for-record-designs.js';

export const PRESS = `${ns}operation.${JOB}_orders_generate`;
export const UNDO = `${ns}operation.${JOB}_undo_jobs_orders_generate_generate`;
const same = (names: readonly (readonly [from: string, to: string])[]) =>
  names.map(([from, to]) => ({
    from: field(`${JOB}_lines_${from}`),
    to: field(`${ORDER}_lines_${to}`),
  }));
const press = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Order the parts',
  source: entity(JOB),
  target: {
    kind: 'create',
    entity: entity(ORDER),
    backLink: relation(`${ORDER}_job`),
    header: [
      { from: field(`${JOB}_name`), to: field(`${ORDER}_name`) },
      { from: field(`${JOB}_currency`), to: field(`${ORDER}_currency`) },
      { from: relation(`${JOB}_shop`), to: relation(`${ORDER}_supplier`) },
      { from: relation(`${JOB}_location`), to: relation(`${ORDER}_location`) },
    ],
    lines: {
      from: relation(`${JOB}_lines_parent`),
      to: relation(`${ORDER}_lines_parent`),
      backLink: relation(FOR_JOB),
      map: [
        ...same([
          ['description', 'description'],
          ['needed', 'requested'],
          ['unit', 'unit'],
          ['rate', 'unit_rate'],
          ['amount', 'amount'],
        ]),
        {
          from: relation(`${JOB}_lines_product`),
          to: relation(`${ORDER}_lines_product`),
        },
      ],
    },
    repeat: 'once',
  },
};
/** Everything but the way the orders count and the undo. */
export function undoOrdersBase(): Json {
  // The parts of a job say in which unit, and at what price, they are ordered.
  const jobs = withoutOrderingFor(false, undefined, {
    columns: [
      { label: 'Unit', format: 'shortCode' },
      { label: 'Rate', format: 'exactDecimal' },
      { label: 'Amount', format: 'money' },
    ],
  });
  const ordered = changed(jobs, orderingChange(jobs));
  const typed = changed(withCreditAndInvoice(withBills(ordered)), {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addLink',
        entity: entity(JOB),
        label: 'Shop',
        target: entity('party'),
      },
      {
        kind: 'addLink',
        entity: entity(ORDER),
        label: 'Job',
        target: entity(JOB),
      },
      {
        kind: 'extendLifecycle',
        entity: entity(ORDER),
        states: [],
        transitions: [
          { label: 'Discard', from: 'Draft', to: 'Cancelled', cancels: true },
        ],
      },
    ],
  });
  return changed(typed, press);
}
/** Ordered from the press on, and the button that takes it back. */
export function undoOrdersChange(base: Json) {
  return {
    kind: 'changeSet',
    patches: [
      { ...countsForJobs, stages: [stage('draft'), stage('open')] },
      draftPressUndo(pressUndoTargets(base), 'Undo the order', {
        press: PRESS,
      }),
    ],
  };
}
