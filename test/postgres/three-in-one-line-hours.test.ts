// postgres-suite: postgres-288 (estimate 200 s)
/**
 * LINE-HOST-1 on the configured company: a job whose work lines take stock,
 * can book a unit and have a clock of their own beside the job's clock. The
 * invited technician opens one work line from the job, clocks in there, then
 * clocks on the job itself; the job shows both, each once, and still closes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { clockedEntries } from '../helpers/owner-clicks-repair.js';
import {
  jobWithTechnician,
  repairPeople,
} from '../helpers/three-in-one-repair.js';
import {
  buy,
  move,
  setUpCompany,
  takeParts,
  task,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { LINE_STEPS } from '../helpers/three-in-one-setup.js';

test('a technician clocks on one work line of a job that takes stock, and the job shows those hours beside its own', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['job']);
      const contact = await repairPeople(o, true);
      await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
      });
      const { job, technician } = await jobWithTechnician(shop, {
        company,
        contact,
      });
      mark('company, job and technician');

      // The line, by its "Open line", at the technician's own computer.
      await technician.open('Open line');
      assert.equal(await technician.heading(), 'Replace the seals');
      const line = technician.record();
      assert.notEqual(line, job.record);
      const address = technician.address();
      // Long enough on the line for the hours to read more than 0.00.
      for (const [place, seconds] of [
        [address, 20],
        [job.address, 2],
      ] as const) {
        await technician.visit(place);
        await task(technician, 'Clock in as Terry Tech');
        await new Promise((resolve) => setTimeout(resolve, seconds * 1_000));
        await technician.visit(place);
        await task(technician, 'Clock out as Terry Tech');
      }
      const entries = (await clockedEntries(f)).map(
        ({ entry }) => entry as Record<string, unknown>,
      );
      assert.deepEqual(
        entries.map((entry) => entry.record_id).sort(),
        [line, job.record].sort(),
      );
      mark('clocked on the line and on the job');

      // The hours of the line stand on the job; its own time stays its own.
      const seconds = Number(
        entries.find((entry) => entry.record_id === line)!.seconds,
      );
      const hours = (Math.round((seconds / 3600) * 100) / 100).toFixed(2);
      assert.notEqual(hours, '0.00');
      const hoursOnLines = `Hours on work lines ${hours} · Open clocks and removed lines are not counted.`;
      for (const person of [o, technician]) {
        await person.visit(job.address);
        assert.ok(
          (await person.text()).includes(hoursOnLines),
          `${hoursOnLines} is not in: ${await person.text()}`,
        );
      }

      // The same line still gives its parts, and the owner can book on it.
      await takeParts(o, technician, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      await o.visit(job.address);
      await o.open('Open line');
      assert.ok(await o.offers('Hold Spare unit'));
      await o.visit(job.address);
      await move(o, 'Close');
      assert.ok((await o.text()).includes(hoursOnLines));
      mark('parts taken and closed');
    },
    { worker: true, steps: LINE_STEPS },
  );
});
