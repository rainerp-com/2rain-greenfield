/**
 * STEP-REQUIRED-1: two trades whose action does a step on a record that must
 * be named. A hirer's delivery and collection hand a machine over and take it
 * back; a repair shop's visit finishes the job, writes a report about it, or
 * bills it. Drafts only, by the functions of Customize's own forms; the words
 * are of the tests only.
 */
import assert from 'node:assert/strict';

import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookedRecord,
  draftBookingSlot,
  draftLinkedStep,
  linkedStepTargets,
} from '../../packages/customization/src/index.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillTypes,
} from './docgen-fixture.js';
import {
  HIRE as RULED,
  cleaningRule,
  hireDesign,
  serviceStep,
} from './company-rule-fixture.js';
import { entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const HIRE = 'custom_hires';
export const YARD = 'custom_yards';
export const DELIVERY = 'custom_deliveries';
export const COLLECTION = 'custom_collections';
export const LATER = 'custom_late_deliveries';
export const LOAN = 'custom_loans';
export const VISIT = 'custom_repair_visits';
export const REPORT = 'custom_job_reports';
export const JOB = 'custom_work_order';

const NAME = { label: 'Name', type: 'text', required: true };
const stages = (type: string, actions: readonly string[]) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: 'To do',
  states: [{ label: 'To do' }, { label: 'Done' }],
  transitions: actions.map((label) => ({ label, from: 'To do', to: 'Done' })),
});
/** A step as the form lists it: by its words and the link it follows. */
const does = (
  type: string,
  action: string,
  linkLabel: string,
  words: string,
): Step => ({
  name: `${action} on ${type}`,
  draft: (authored: Json) => {
    const targets = linkedStepTargets(authored);
    const offered = targets.find((one) => one.entityId === entity(type))?.steps;
    const step = offered?.find(
      (one) => one.linkLabel === linkLabel && one.operationLabel === words,
    );
    assert.ok(
      step,
      `${words} is not offered: ${JSON.stringify(offered?.map((one) => [one.linkLabel, one.operationLabel]))}`,
    );
    return draftLinkedStep(targets, {
      kind: 'addLinkedStep',
      entity: entity(type),
      action,
      operation: step.operation,
      ...(step.link ? { link: step.link } : {}),
    });
  },
});
/** A type whose link has to be filled, and its action. */
const run = (
  label: string,
  type: string,
  action: string,
  linkLabel = 'Hire',
  target = entity(HIRE),
): Step => ({
  name: label,
  draft: () =>
    set([
      recordType(label, [NAME]),
      link(entity(type), linkLabel, target),
      stages(type, [action]),
    ]),
});

/** Every type is new. A hire needs a customer and a yard, the yard a figure
 * and a number of its own. */
export const HIRER: readonly Step[] = [
  {
    name: 'Yards',
    draft: () =>
      recordType('Yards', [
        NAME,
        { label: 'Places', type: 'decimal', scale: 0, required: true },
      ]),
  },
  {
    name: 'Yards are numbered',
    draft: () => ({
      kind: 'declareNumbering',
      entity: entity(YARD),
      label: 'Yard number',
      prefix: 'Y',
      start: '001',
    }),
  },
  {
    name: 'Hires',
    draft: (authored) => {
      const made = draftBookedRecord(
        authored,
        {
          label: 'Hires',
          customer: { target: entity('party'), label: 'Customer' },
          booked: { newLabel: 'Machines' },
          stages: false,
        } as never,
        1,
      ) as unknown as { readonly patches: readonly unknown[] };
      // A hire leaves from a yard: asked in the change that makes the type.
      return set([...made.patches, link(entity(HIRE), 'Yard', entity(YARD))]);
    },
  },
  run('Deliveries', DELIVERY, 'Delivered'),
  run('Collections', COLLECTION, 'Collected'),
  does(DELIVERY, 'Delivered', 'Hire', 'Hand over Machines'),
  does(COLLECTION, 'Collected', 'Hire', 'Return Machines'),
];

export const REPAIRER: readonly Step[] = [
  { name: 'Jobs and invoices', draft: () => docgenBillTypes() },
  {
    name: 'Repair visits',
    draft: () =>
      set([
        recordType('Repair visits', [NAME]),
        link(entity(VISIT), 'Job', DOCGEN_BILL.order),
        stages(VISIT, ['Finish visit', 'Write up', 'Bill']),
        recordType('Job reports', [NAME]),
        link(entity(REPORT), 'Job', DOCGEN_BILL.order),
      ]),
  },
  {
    name: 'A report about a job',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make report',
      source: DOCGEN_BILL.order,
      target: {
        kind: 'create',
        entity: entity(REPORT),
        backLink: relation(`${REPORT}_job`),
        header: [{ from: field(`${JOB}_name`), to: field(`${REPORT}_name`) }],
        repeat: 'eachPress',
      },
    }),
  },
  {
    name: 'Jobs are billed',
    draft: () => {
      const bill = billWorkOrder();
      const target = bill.target as Json;
      const { role, taxCode, ...lines } = target.lines as Json;
      void role;
      void taxCode;
      return { ...bill, target: { ...target, lines } };
    },
  },
  does(VISIT, 'Finish visit', 'Job', 'Finish'),
  does(VISIT, 'Write up', 'Job', 'Make report'),
  does(VISIT, 'Bill', 'Job', 'Bill work order'),
];

/** A company rule moves a loader its record must name: the check asks no rule. */
export const RULED_HIRES: Step = {
  name: 'Hires of a loader',
  draft: () =>
    set(
      hireDesign().map((patch) =>
        patch.kind === 'addLink' && patch.entity === RULED
          ? { ...patch, required: true }
          : patch,
      ),
    ),
};
export const LOADER_RULE: Step = {
  name: 'A loader with many hours goes to service',
  draft: () => cleaningRule({ steps: [serviceStep()] }),
};

/** A second change: hires are live by now, and may be read. */
export const LATER_STEPS: readonly Step[] = [
  run('Late deliveries', LATER, 'Delivered late'),
  does(LATER, 'Delivered late', 'Hire', 'Hand over Machines'),
  // Jobs are live too, and lend a machine from now on: the right to hand it
  // over is new, the right to read jobs is not.
  {
    name: 'A job lends a machine',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: DOCGEN_BILL.order,
            resourceEntityId: entity('custom_machines'),
            role: 'loan',
            roleLabel: 'Lent machine',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
          },
        },
        [],
      ),
  },
  run('Loans', LOAN, 'Lent', 'Job', DOCGEN_BILL.order),
  does(LOAN, 'Lent', 'Job', 'Hand over Lent machine'),
];
