/**
 * MONEY-ASKS-1: the design of `money-asks-world.ts`, drafted by Customize's own
 * forms. It starts nothing, so a unit test can read it. Jobs and extras are
 * words of these tests only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { entity, field } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const JOB = 'custom_jobs';
export const EXTRA = 'custom_extras';
export const BILL = 'custom_bill';
export const PAYMENT = 'custom_payments';
export const HELD = 'custom_deposits_held';

const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const work = (type: string) => ({
  kind: 'addLineTable',
  entity: entity(type),
  label: 'Work',
  fields: [
    { label: 'Work', type: 'text', required: true },
    {
      label: 'Agreed',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
});
const billed = (type: string, label: string): Step => ({
  name: `${type} is billed line by line`,
  draft: (authored) => {
    const offers = lineBillingTargets(authored).filter(
      (one) =>
        one.source === entity(type) &&
        one.document === entity(BILL) &&
        one.amount === field(`${type}_lines_agreed`),
    );
    assert.ok(offers.length, `${type} can be billed`);
    return draftLineBilling(offers, lineBillingKey(offers[0]!), label).member;
  },
});
export const held = (label: string, prefix: string, heldFor: string): Step => ({
  name: label,
  draft: (authored) => {
    const made = draftCustomerCreditRefund(authored, label, {
      credit: entity(PAYMENT),
      applicationLabel: `${label} uses`,
      prefix,
      heldFor: entity(heldFor),
    });
    assert.equal(made.status, 'drafted', JSON.stringify(made));
    return (made as { change: unknown }).change;
  },
});

export const MONEY_STEPS: readonly Step[] = [
  {
    name: 'Jobs, and the extras of a job',
    draft: () =>
      set([
        recordType('Jobs', [named, currency]),
        link(entity(JOB), 'Customer', entity('party')),
        work(JOB),
        recordType('Extras', [named, currency]),
        link(entity(EXTRA), 'Job', entity(JOB)),
        link(entity(EXTRA), 'Customer', entity('party')),
        work(EXTRA),
      ]),
  },
  {
    name: 'Bills',
    draft: () =>
      set(
        openDocument(
          entity(BILL),
          'Bill',
          entity('party'),
          'B',
        ) as unknown as unknown[],
      ),
  },
  billed(JOB, 'Bill the job'),
  billed(EXTRA, 'Bill the extra'),
  {
    name: 'Payments',
    draft: (authored) =>
      draftSettlement(authored, 'Payments', {
        target: entity(BILL),
        applicationLabel: 'Payment uses',
        prefix: 'P',
      }),
  },
  held('Deposits held', 'D', JOB),
];

/** The same, and the company says that a deposit is a part of the price. */
export const PRICE_STEPS: readonly Step[] = [
  ...MONEY_STEPS,
  {
    name: 'A deposit is a part of the price',
    draft: () => ({
      kind: 'declareHeldMoney',
      entity: entity(HELD),
      partOfPrice: true,
    }),
  },
];

/** The first, where a job also hands over a unit that comes back. */
export const HIRE_STEPS: readonly Step[] = [
  ...MONEY_STEPS,
  {
    name: 'Tents that a job books',
    draft: () => recordType('Tents', [named]),
  },
  {
    name: 'A job books a tent, hands it over and takes it back',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const resource = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: {
          action: 'declare',
          entityId: entity('custom_tents'),
        },
      });
      return set([
        resource,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(JOB),
              resourceEntityId: entity('custom_tents'),
              role: 'unit',
              roleLabel: 'Tent',
              fulfilment: 'tracked',
              maxBackdateDays: 31,
            },
          },
          [resource],
        ),
      ]);
    },
  },
];
