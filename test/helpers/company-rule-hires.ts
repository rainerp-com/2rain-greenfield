/**
 * COMPANY-RULES-1: customer A's own application, in the changes an owner would
 * send. Nothing here stands up a database, so a unit test may take it; what
 * presses it in one is `company-rule-world.ts`.
 */
import assert from 'node:assert/strict';

import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import * as customization from '../../packages/customization/src/index.js';
import { BILLABLE, billableTypes } from './billable-fixture.js';
import {
  CHARGE,
  HIRE,
  HIRE_LOADER,
  hireBase,
  hireDesign,
  LOADER,
  NEEDS_SERVICE,
  type Row,
} from './company-rule-fixture.js';

const id = (local: string) => `northstar.app:${local}`;
const f = (local: string) => id(`field.custom_${local}`);
const rel = (local: string) => id(`relation.custom_${local}`);
export const RAISE_OP = id('operation.custom_hire_extra_charge_generate');
export const COLLECT_OP = id('operation.custom_invoice_collect_generate');
export const IN_SERVICE = id('state.custom_loader_in_service');

type Patch = customization.CustomizationPatch;
const links = (owner: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: owner,
  label,
  target,
});

/** `hireDesign`, with a client, a currency and a stage to bill from. */
function billedHires(): Patch[] {
  return hireDesign().flatMap((patch) => {
    const one = structuredClone(patch) as unknown as Row;
    if (
      one.kind === 'addRecordType' &&
      (one.label === 'Hire' || one.label === 'Extra charge')
    ) {
      (one.fields as Row[]).push({ label: 'Currency', type: 'currency' });
      const own = one.label === 'Hire' ? HIRE : CHARGE;
      // For `hoursFromTheMeter`: customers of one database share a table.
      if (own === HIRE)
        for (const label of ['Hours entered', 'Hours at the end'])
          (one.fields as Row[]).push({ label, type: 'decimal', scale: 1 });
      return [one, links(own, 'Client', BILLABLE.client)] as never[];
    }
    // A loader has a third stage in which it can be booked, and a second one in
    // which it cannot, with a way of its own from there into service.
    if (one.kind === 'declareLifecycle' && one.entity === LOADER) {
      (one.states as Row[]).push({ label: 'On hire' }, { label: 'In repair' });
      (one.transitions as Row[]).push(
        { from: 'Ready', to: 'On hire', label: 'Send out' },
        { from: 'Ready', to: 'In repair', label: 'Break down' },
        { from: 'In repair', to: 'In service', label: 'Parts arrived' },
      );
      return [one] as never[];
    }
    // A hire that has its loader by a step of its own, and one that is called
    // off: what it has it then lets go of, whatever a rule there answers.
    if (one.kind === 'declareLifecycle' && one.entity === HIRE) {
      (one.states as Row[]).push({ label: 'On site' }, { label: 'Called off' });
      (one.transitions as Row[]).push(
        { from: 'Out', to: 'On site', label: 'Take to site' },
        { from: 'On site', to: 'Called off', label: 'Call off', cancels: true },
        { from: 'On site', to: 'Returned', label: 'Bring back' },
      );
      return [one] as never[];
    }
    if (one.kind === 'declareDocumentGeneration') {
      const target = one.target as { header: Row[] };
      target.header.push(
        { from: f('hire_currency'), to: f('extra_charge_currency') },
        { from: rel('hire_client'), to: rel('extra_charge_client') },
      );
      return [
        {
          kind: 'declareLifecycle',
          entity: CHARGE,
          initial: 'To bill',
          states: [{ label: 'To bill' }, { label: 'Dropped' }],
          transitions: [{ from: 'To bill', to: 'Dropped', label: 'Drop' }],
        },
        one,
      ] as never[];
    }
    return [one] as never[];
  });
}

/** The stages in which nobody can book a loader, as an owner says it. */
function bookedLoaders(before: readonly Patch[]): Patch[] {
  const more: Patch[] = [];
  const now = () => {
    const applied = customization.applyCustomizationPatches(hireBase(), [
      ...before,
      ...more,
    ]);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied).slice(0, 900),
    );
    return (applied as { authored: Row }).authored as never;
  };
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: LOADER },
    },
  );
  const slot = customization.draftBookingSlot(
    customization.bookableResourceTargets(now()),
    customization.bookingOwnerTargets(now()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: HIRE,
        resourceEntityId: LOADER,
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );
  more.push(resource as Patch, slot as Patch);
  more.push(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: LOADER,
        fieldId: id('derived_state_field.machine.custom_loader'),
        values: [IN_SERVICE, id('state.custom_loader_in_repair')],
      },
    }) as Patch,
  );
  return more;
}

const collectCharges = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Collect billable',
  source: BILLABLE.invoice,
  target: {
    kind: 'collect',
    period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
    sources: [
      {
        entity: CHARGE,
        counterparty: rel('extra_charge_client'),
        currency: { fieldId: f('extra_charge_currency') },
        states: [id('state.custom_extra_charge_to_bill')],
        earned: f('extra_charge_charged_on'),
        quantity: { fieldId: f('extra_charge_quantity') },
        price: { fieldId: f('extra_charge_price') },
        roleId: 'northstar.ledger:role.revenue',
        copy: [{ from: f('extra_charge_name'), to: f('invoice_lines_item') }],
      },
    ],
  },
} as unknown as Patch;

const set = (patches: readonly Patch[]) =>
  ({ kind: 'changeSet', patches }) as unknown as Patch;

/** A's own application, in the changes an owner would send, without a rule. */
export function customerAChanges(): readonly Patch[] {
  const client = billableTypes()[0] as unknown as Patch;
  const hires = billedHires();
  const design = [client, set(hires.slice(0, 7)), set(hires.slice(7))];
  const toSite = {
    kind: 'addLinkedStep',
    entity: HIRE,
    action: 'Take to site',
    link: HIRE_LOADER,
    operation: NEEDS_SERVICE,
  } as unknown as Patch;
  return [...design, set([...bookedLoaders(design), toSite]), collectCharges];
}
