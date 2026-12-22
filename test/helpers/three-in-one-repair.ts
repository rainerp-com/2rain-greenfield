/**
 * HOURS-TO-BILL-1: the two repair journeys (parts and cost; time billed and
 * paid) start alike, each in its own copy of the configured company: a job, a
 * technician with a pay rate, invited to their own computer and clocked on it.
 */
import assert from 'node:assert/strict';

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

/** The job, open, with a pay rate; the technician clocks a few seconds on it. */
export async function clockedJob(
  shop: Shop,
  { company, contact }: { readonly company: string; readonly contact: string },
) {
  const { f, o } = shop;
  const job = await newJob(o, {
    name: 'Job 1',
    customer: 'Customer A',
    parts: '3',
    charge: '45',
  });
  // CAD 36.00 an hour is one cent a second, so the cost can be checked.
  await task(o, 'Add a pay rate', {
    Person: 'Terry Tech',
    'From date (YYYY-MM-DD)': '2026-01-01',
    'Rate per hour': '36',
    'Currency (for example CAD)': 'CAD',
  });
  const technician = await invitePerson(shop, {
    name: 'Terry Tech',
    role: TECHNICIAN_ROLE.name,
    company,
    contact,
  });
  // The technician finds the job and clocks time.
  await technician.home();
  await technician.sidebar('Jobs');
  await technician.open('Job 1');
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
    ['Terry Tech', job.record, 'closed'],
  );
  const seconds = Number(entry.seconds);
  assert.ok(seconds >= 2, 'the clock did not run');
  return { job, technician, seconds };
}
