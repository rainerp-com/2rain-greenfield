/**
 * HOURS-TO-BILL-1: the two repair journeys (parts at cost; time billed and
 * paid) start alike, each in its own copy of the configured company: a job and
 * a technician invited to their own computer.
 */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';
import type { OwnerClicks } from './owner-clicks.js';
import { clockedEntries } from './owner-clicks-repair.js';
import {
  invitePerson,
  newItem,
  newJob,
  newParty,
  task,
  type Shop,
} from './three-in-one.js';
import { TECHNICIAN_ROLE } from './three-in-one-setup.js';

/** The people and the one part; the technician's own contact record. */
export async function repairPeople(o: OwnerClicks, supplier: boolean) {
  await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
  if (supplier) await newParty(o, 'S-01', 'Supplier A');
  await newParty(o, 'C-01', 'Customer A');
  await newParty(o, 'W-01', 'Terry Tech');
  await o.sidebar('Customers and suppliers');
  await o.open('Terry Tech');
  const contact = o.record();
  await o.taskWindow('Add role', { Role: 'Worker' });
  return contact;
}

/** The job, open, and the technician at their own computer, on its page. */
export async function jobWithTechnician(
  shop: Shop,
  { company, contact }: { readonly company: string; readonly contact: string },
) {
  const job = await newJob(shop.o, {
    name: 'Job 1',
    customer: 'Customer A',
    parts: '3',
    charge: '45',
  });
  let technicianPage!: Page;
  const technician = await invitePerson(shop, {
    name: 'Terry Tech',
    role: TECHNICIAN_ROLE.name,
    company,
    contact,
    onPage: (page) => (technicianPage = page),
  });
  await technician.home();
  await technician.sidebar('Jobs');
  await technician.open('Job 1');
  return { job, technician, technicianPage };
}

/** The technician clocks a few seconds on the job on screen. */
export async function clockTime(
  { f }: Shop,
  technician: OwnerClicks,
  job: string,
) {
  await task(technician, 'Clock in as Terry Tech');
  await new Promise((resolve) => setTimeout(resolve, 2000));
  await task(technician, 'Clock out as Terry Tech', {
    Note: 'Fitted three new seals.',
  });
  const entries = await clockedEntries(f);
  assert.equal(entries.length, 1);
  const entry = entries[0]!.entry as Record<string, unknown>;
  assert.deepEqual(
    [entries[0]!.person, entry.record_id, entry.state],
    ['Terry Tech', job, 'closed'],
  );
  const seconds = Number(entry.seconds);
  assert.ok(seconds >= 2, 'the clock did not run');
  return seconds;
}
