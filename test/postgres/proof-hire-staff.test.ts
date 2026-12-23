// postgres-suite: postgres-1 (estimate 260 s)
/**
 * PROOF-1, exploration: signed in as a clerk and as a technician.
 */
import test from 'node:test';

import { withThreeInOne, buy, daysAgo, invitePerson, newItem, newParty, setUpCompany, wall, bookingClockBack } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';
import { HIRE_CLERK, PUMP_TECHNICIAN, STAFF_STEPS } from '../helpers/proof-hire-staff.js';

test('staff', { timeout: 900_000 }, async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o } = shop;
      const seen: string[] = [];
      const attempt = async (what: string, run: () => Promise<unknown>) => {
        try {
          const said = await run();
          t.diagnostic(`OK   ${what}: ${typeof said === 'string' ? said.slice(0, 900) : ''}`);
          return true;
        } catch (error) {
          t.diagnostic(`STOP ${what}: ${String((error as Error).message).replace(/\s+/g, ' ').slice(0, 900)}`);
          return false;
        }
      };
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'PUMP', name: 'Water pump' });
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Alder');
      await buy(o, { name: 'Lot 1', item: 'Water pump', quantity: '3', cost: '4000', receivedAt: () => Promise.resolve(daysAgo(5)) });
      await o.sidebar('Locations');
      await o.press('New');
      await o.fill('Code', 'OUT');
      await o.fill('Name', 'With customers');
      await o.fill('Type', 'Warehouse');
      await o.press('Save');
      for (const name of ['P-1', 'P-2', 'P-3']) {
        await o.sidebar('Pumps');
        await o.press('New');
        await o.fill('Name', name);
        await o.fill('Stock item', 'Water pump');
        await o.fill('Kept at', 'North depot');
        await o.fill('Out at', 'With customers');
        await o.press('Save');
      }
      const newHire = async (who: typeof o, name: string, from: string, to: string) => {
        await who.sidebar('Hires');
        await who.press('New');
        await who.fill('Name', name);
        await who.fill('Currency', 'CAD');
        await who.fill('Customer', 'Alder');
        await who.fill('Starts at', from);
        await who.fill('Ends at', to);
        await who.press('Save');
        await who.sidebar('Hires');
        await who.open(name);
        return who.address();
      };
      const until = wall(2 * 24 * 60);
      const first = await newHire(o, 'Hire 1', wall(-60), until);
      await o.press('Show prices');
      for (const [u, p] of [['per day', '90'], ['per week', '330'], ['per 4 weeks (28 days)', '840']] as const) await o.fill(`Hire rate ${u} (CAD)`, p);
      await o.fill('Hire rate applies from', '2026-01-01');
      await o.press('Review Hire rate price');
      await o.press('Confirm price');
      shop.mark('company');
      const clerk = await invitePerson(shop, { name: 'Casey Clerk', role: HIRE_CLERK.name, company });
      await clerk.home();
      const tech = await invitePerson(shop, { name: 'Toni Technician', role: PUMP_TECHNICIAN.name, company, computer: '127.0.0.4' });
      await tech.home();
      shop.mark('people');
      const look = async (who: typeof o, entry: string, open?: string) => {
        await who.sidebar(entry);
        if (open) await who.open(open);
        return who.text();
      };
      for (const [n, who] of [['clerk', clerk], ['tech', tech]] as const)
        for (const [entry, open] of [['Customers and suppliers', undefined], ['Items', undefined], ['Locations', undefined], ['Hires', 'Hire 1'], ['Pumps', 'P-1'], ['Checks', undefined], ['Hire invoice', undefined]] as const) await attempt(`${n} opens ${entry}`, () => look(who, entry, open));
      await attempt('clerk makes a hire', () => newHire(clerk, 'Hire 2', wall(-60), until));
      const task = async (who: typeof o, label: string, fields: Record<string, string> = {}) => {
        await who.press(label);
        for (const [k, v] of Object.entries(fields)) await who.fill(k, v);
        await who.press('Review ' + label);
        const r = await who.text();
        await who.press('Confirm ' + label);
        return r.slice(-500) + ' >>> ' + (await who.text()).slice(-300);
      };
      const move = async (who: typeof o, label: string) => {
        await who.press(label);
        await who.press('Confirm ' + label);
        return (await who.text()).slice(0, 400);
      };
      await attempt('clerk agrees', async () => { await clerk.visit(first); return move(clerk, 'Agree'); });
      await bookingClockBack(shop, 1, async () => {
        await attempt('clerk holds', async () => { await clerk.visit(first); return task(clerk, 'Hold Pump', { Start: wall(-30), End: until, 'Which Pumps': 'P-1' }); });
        await attempt('clerk confirms', async () => { await clerk.visit(first); return task(clerk, 'Confirm Pump'); });
      });
      await attempt('clerk hands over', async () => { await clerk.visit(first); return task(clerk, 'Hand over Pump'); });
      await attempt('clerk returns', async () => { await clerk.visit(first); return task(clerk, 'Return Pump'); });
      await attempt('clerk charges', async () => { await clerk.visit(first); return task(clerk, 'Generate charges'); });
      await attempt('tech opens the check', async () => { await tech.sidebar('Checks'); await tech.open('Hire 1'); return tech.text(); });
      await attempt('tech in order', () => move(tech, 'In order'));
      await attempt('clerk opens invoice', async () => { await clerk.sidebar('Hire invoice'); return clerk.text(); });
      await attempt('owner page of hire', async () => { await o.visit(first); return o.text(); });
      seen.push('x');
    },
    { worker: true, initial: () => threeInOneInitial(STAFF_STEPS) },
  );
});
