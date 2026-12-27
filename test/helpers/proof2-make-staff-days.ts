/**
 * PROOF-2, SCENARIOS-MAKE.md 40: what the owner, the office and the workshop
 * do on the signed-in pages of the company of `proof2-make-staff.ts`.
 */
import assert from 'node:assert/strict';

import { OFFICE, WORKSHOP } from './proof2-make-staff.js';
import { takeRole } from './owner-clicks-repair.js';
import type { OwnerClicks } from './owner-clicks.js';
import {
  invitePerson,
  move,
  newParty,
  task,
  type Shop,
} from './three-in-one.js';

/** Fields a person searches a record for. */
const LINKS = ['Customer', 'Project', 'Section'];
const BEYOND = 'a person reached what no role of theirs gives them';
/** The last is for whose only role was taken away: no company is theirs. */
const DENIED =
  /Access denied|You may not open [^.]+\. Ask who gives out roles here|Company access required/u;

/** A step that shows this person nothing: a refusal page, or a page that says
 * that access is denied. */
async function denied(who: OwnerClicks, step: () => Promise<unknown>) {
  await who
    .refused(async () => {
      await step();
    })
    .catch((error: Error) => {
      if (!/the step was not refused/u.test(error.message)) throw error;
    });
  assert.match(await who.text(), DENIED, BEYOND);
}

export async function rolesDay(shop: Shop) {
  const { o, page, f } = shop;
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const company = o.record();
  await newParty(o, 'C-01', 'Customer A');
  await newParty(o, 'W-01', 'Wim Workshop');
  await o.sidebar('Customers and suppliers');
  await o.open('Wim Workshop');
  const contact = o.record();
  await o.taskWindow('Add role', { Role: 'Worker' });
  const create = async (
    who: OwnerClicks,
    list: string,
    fields: Readonly<Record<string, string>>,
    firstLine?: string,
  ) => {
    await who.sidebar(list);
    await who.press('New');
    for (const [label, value] of Object.entries(fields))
      if (LINKS.includes(label))
        await who.choose(label, value.slice(0, 3), value);
      else await who.fill(label, value);
    // The form of a record with lines begins with one empty line of each.
    const lines = page
      .locator('main')
      .getByRole('button', { name: /^Remove/u });
    if (firstLine) await who.fill('Line 1 task', firstLine);
    else while (await lines.count()) await lines.first().click();
    await who.press('Save draft');
    assert.doesNotMatch(await who.text(), /Nothing was saved/u);
    await who.sidebar(list);
    await who.open(fields.Name!);
    return who.address();
  };
  const job = await create(o, 'Projects', {
    Name: 'Gate',
    Currency: 'CAD',
    Customer: 'Customer A',
  });
  const section = await create(o, 'Sections', {
    Name: 'North',
    Currency: 'CAD',
    Price: '8000',
    Project: 'Gate',
    Customer: 'Customer A',
  });
  await move(o, 'Include');
  await o.visit(job);
  await move(o, 'Agree');
  const work = await create(
    o,
    'Work orders',
    {
      Name: 'W-1',
      Section: 'North',
      Project: 'Gate',
    },
    'Weld',
  );
  await o.open('Open line');
  const weld = o.address();
  await o.sidebar('Payments');
  const payments = o.address();
  await o.sidebar('Bill');
  const bills = o.address();
  shop.mark('a job with a section and a work order');

  const office = await invitePerson(shop, {
    name: 'Olga Office',
    role: OFFICE.name,
    company,
  });
  await office.home();
  const worker = await invitePerson(shop, {
    name: 'Wim Workshop',
    role: WORKSHOP.name,
    company,
    computer: '127.0.0.4',
    contact,
  });
  await worker.home();

  // The office works on the job.
  await office.visit(job);
  assert.match(await office.text(), /Gate/u);
  assert.ok(await office.offers('Back to quote'));
  await office.visit(section);
  assert.match(await office.text(), /North/u);
  // It cannot bill, and opens neither bills nor payments by address.
  assert.ok(!(await office.offers('Bill up to')), BEYOND);
  for (const address of [bills, payments])
    await denied(office, () => office.visit(address));
  // The workshop opens its work order, and no job and no price.
  await worker.visit(work);
  assert.match(await worker.text(), /W-1/u);
  assert.ok(!(await worker.offers('Start')), BEYOND);
  await worker.visit(weld);
  await task(worker, 'Clock in as Wim Workshop');
  await worker.visit(weld);
  await task(worker, 'Clock out as Wim Workshop');
  for (const address of [job, section, bills, payments]) {
    await denied(worker, () => worker.visit(address));
    assert.doesNotMatch(await worker.text(), /8,?000/u);
  }
  shop.mark('what each may do');

  // Undo: the role taken away; the very next press is refused.
  await office.visit(job);
  await shop.unwatched(async () => {
    const { rows } = await f.pool.query<{ id: string }>(
      'SELECT principal_id::text AS id FROM platform.staff_accounts WHERE display_name=$1',
      ['Olga Office'],
    );
    await takeRole(page, f, {
      staffId: rows[0]!.id,
      person: 'Olga Office',
      company,
    });
    await o.home();
  });
  await denied(office, () => office.press('Back to quote'));
  await o.visit(job);
  assert.match(await o.text(), /Gate is Agreed/u);
}
