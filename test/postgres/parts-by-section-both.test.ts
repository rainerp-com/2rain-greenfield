// postgres-suite: postgres-615 (estimate 400 s)
/**
 * PARTS-BY-SECTION-1, C2, on PostgreSQL: one record in two rules. What its page
 * shows is what somebody booked, whichever of the two is read last.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { sectionWorld } from '../helpers/parts-by-section.js';
import {
  NAMED_AND_NAMING_STEPS,
  OWN_AND_BELOW_STEPS,
  PLACE,
  SITE,
  ZONE,
} from '../helpers/parts-by-section-steps.js';
import { JOB, PART } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { workshop } from '../helpers/proof2-make-world.js';
import { entity } from '../helpers/proof-names.js';

const local = (operationId: string) => operationId.split(':operation.')[1]!;
/** Work orders and `type`, each with parts on lines of its own. */
async function twoHosts(company: Parameters<typeof workshop>[0], type: string) {
  const w = await workshop(company);
  await w.enableAll();
  const stock = deriveLineStockIds(entity(`${type}_lines`));
  await w.enable(local(stock.issueOperationId), '5000');
  const bracket = await w.item('BRACKET');
  await (await w.buy([[bracket, '20', '7.25']])).receive();
  const line = (
    of: string,
    parent: string,
    needed: string,
    links: Record<string, string>,
  ) =>
    w.create(
      `${of}_lines`,
      {
        line_number: '1',
        description: 'Part',
        needed,
        ...(`${of}_lines` === PART && { charge: '0' }),
      },
      { parent, product: bracket, ...links },
    );
  return {
    w,
    line,
    record: (name: string, links = {}) =>
      w.create(
        type,
        { name },
        { customer: w.customer, location: w.main, ...links },
      ),
    take: async (id: string) => {
      await w.move(type, id, 'open');
      const made = await w.press(local(stock.takeOperationId), {
        recordId: id,
      });
      await w.posted(local(stock.issueOperationId), made.readBack!.recordId);
    },
  };
}

test('its own line and a work order below it: 7.25 and 21.75 are 29.00, and nothing else', () =>
  withMakeWorld(
    'parts-by-section-own',
    OWN_AND_BELOW_STEPS,
    async (company) => {
      const { w, line, record, take } = await twoHosts(company, SITE);
      const { on } = sectionWorld(w);
      const site = await record('Stairs');
      const frame = await w.create(ZONE, { name: 'Frame' }, { site });
      const gate = await w.create(ZONE, { name: 'Gate' }, { site });
      await line(SITE, site, '1', { for_zone: gate });
      await take(site);
      const job = await w.job('W-1', [], {}, { site }, false);
      await line(JOB, job.id, '3', { for_zone: frame });
      await w.move(JOB, job.id, 'open');
      await w.take(job.id);
      const page = await w.page(SITE, site);
      assert.match(
        page,
        /Zones Frame CAD 21\.75 Zones Gate CAD 7\.25 Together CAD 29\.00/u,
      );
      assert.doesNotMatch(
        page,
        /Not from a line/u,
        'nobody booked a third row',
      );
      assert.deepEqual(await on(SITE, site), [
        'Zones Frame 21.75',
        'Zones Gate 7.25',
      ]);
    },
  ));

test('named by a work order and taking parts itself: each cost stands once in its margin', () =>
  withMakeWorld(
    'parts-by-section-named',
    NAMED_AND_NAMING_STEPS,
    async (company) => {
      const { w, line, record, take } = await twoHosts(company, ZONE);
      const { parts } = sectionWorld(w);
      const site = await w.create(SITE, { name: 'Stairs' });
      const frame = await record('Frame', { site });
      const hinge = await w.create(PLACE, { name: 'Hinge' }, { zone: frame });
      await line(ZONE, frame, '2', { for_place: hinge });
      await take(frame);
      const job = await w.job('W-1', [], {}, { site }, false);
      await line(JOB, job.id, '3', { for_zone: frame });
      await w.move(JOB, job.id, 'open');
      await w.take(job.id);
      const page = await w.page(ZONE, frame);
      // Billed nothing; 14.50 in its own books, 21.75 on the work order.
      assert.match(page, /0\.00 14\.50 21\.75 36\.25 -36\.25/u);
      assert.match(page, /Places Hinge CAD 14\.50 Together CAD 14\.50/u);
      assert.doesNotMatch(page, /Not from a line/u);
      assert.deepEqual(await parts(ZONE, frame), ['21.75']);
      assert.deepEqual(await parts(PLACE, hinge), ['14.50']);
    },
  ));
