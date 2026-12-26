// postgres-suite: postgres-616 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: one work order for two sections, and the
 * cost of each part under the section its line names. Set up by the changes of
 * Customize; every record and press goes through the operation its page sends.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PROJECT,
  SECTION_STEPS,
  sectionWorld,
} from '../helpers/parts-by-section.js';
import { JOB, SECTION } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';

test('the parts of one work order under the section each line names', (t) =>
  withMakeWorld('parts-by-section', SECTION_STEPS, async (company) => {
    const w = await workshop(company);
    await w.enableAll();
    const { section, project, on, line, parts, addCost, sectionOf } =
      sectionWorld(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await project('Stairs');
    const frame = await section('Frame', p);
    const gate = await section('Gate', p);
    const job = await w.job('W-1', [], {}, { project: p }, false);
    let slip = '';

    await t.test(
      '29.00 of parts: 21.75 for the frame and 7.25 for the gate, on every page',
      async () => {
        await line(job.id, 1, bracket, '3', frame);
        await line(job.id, 2, bracket, '1', gate);
        await w.move(JOB, job.id, 'open');
        slip = await w.take(job.id);
        assert.deepEqual(await parts(SECTION, frame), ['21.75']);
        assert.deepEqual(await parts(SECTION, gate), ['7.25']);
        const both = ['Sections Frame 21.75', 'Sections Gate 7.25'];
        assert.deepEqual(await on(JOB, job.id), both);
        assert.deepEqual(await on(PROJECT, p), both);
        assert.deepEqual(await parts(JOB, job.id), ['29.00']);
        assert.match(
          await w.page(JOB, job.id),
          /Sections Frame CAD 21\.75 Sections Gate CAD 7\.25 Together CAD 29\.00/u,
        );
        // The section's margin is its own, and says where the cost is posted.
        const page = await w.page(SECTION, frame);
        assert.match(page, /0\.00 0\.00 21\.75 21\.75 -21\.75/u);
        assert.match(page, /posted where they were taken/u);
      },
    );
    await t.test('what comes back comes off its own section', async () => {
      await w.putBack(slip, ['1', '0']);
      assert.deepEqual(await parts(SECTION, frame), ['14.50']);
      assert.deepEqual(await parts(SECTION, gate), ['7.25']);
      assert.deepEqual(await parts(JOB, job.id), ['21.75']);
    });
    await t.test(
      'a cost that comes later follows the lines, to the cent',
      async () => {
        const freight = await w.outside(null, '1');
        await addCost(freight, '1', bought);
        // 3 of 10 are out: 0.30, two for the frame and one for the gate.
        assert.deepEqual(await parts(SECTION, frame), ['14.70']);
        assert.deepEqual(await parts(SECTION, gate), ['7.35']);
        assert.deepEqual(await parts(JOB, job.id), ['22.05']);
      },
    );
    await t.test(
      'a section of another job is refused, and nothing is saved',
      async () => {
        const other = await section('Rail', await project('Fence'));
        const next = await w.job('W-2', [], {}, { project: p }, false);
        assert.match(
          await refused(line(next.id, 1, bracket, '1', other)),
          /LINE_COST_OTHER_RECORD .*Line 1 is for a record of Sections that does not belong to the same record of Projects\./u,
        );
        assert.deepEqual(
          await w.world.list('northstar.app:query.custom_jobs_lines_list', {
            parentScope: {
              recordId: next.id,
              relationId: 'northstar.app:relation.custom_jobs_lines_parent',
            },
          }),
          [],
        );
      },
    );
    await t.test(
      'the only section is filled in; with two, or none, the line stays empty',
      async () => {
        const alone = await project('Gutter');
        const only = await section('All of it', alone);
        const single = await w.job('W-3', [], {}, { project: alone }, false);
        assert.equal(
          await sectionOf(await line(single.id, 1, bracket, '1')),
          only,
        );
        const two = await w.job('W-4', [], {}, { project: p }, false);
        const open = await line(two.id, 1, bracket, '1');
        assert.equal(await sectionOf(open), null);
        await w.move(JOB, two.id, 'open');
        await w.take(two.id);
        assert.deepEqual(await on(JOB, two.id), ['null 7.35']);
        const none = await w.job('W-5', [], {}, {}, false);
        assert.equal(
          await sectionOf(await line(none.id, 1, bracket, '1')),
          null,
        );
      },
    );
    await t.test(
      'made into stock: the sections keep their cost, and the rows are the books',
      async () => {
        const stand = await w.item('STAND');
        const made = await w.job(
          'W-6',
          [],
          { how_many: '1' },
          { project: p, makes: stand },
          false,
        );
        await line(made.id, 1, bracket, '1', frame);
        await line(made.id, 2, bracket, '1', gate);
        await w.move(JOB, made.id, 'open');
        await w.take(made.id);
        await w.finish(made.id, stand, [['1']]);
        assert.deepEqual(await on(JOB, made.id), [
          'Sections Frame 7.35',
          'Sections Gate 7.35',
        ]);
        assert.match(
          await w.page(JOB, made.id),
          /Sections Frame CAD 7\.35 Sections Gate CAD 7\.35 Gone into finished goods CAD -14\.70 Together CAD 0\.00/u,
        );
      },
    );
    await t.test(
      'a section with a work order of its own counts each part once',
      async () => {
        const roof = await section('Roof', p);
        const mine = await w.job(
          'W-7',
          [],
          {},
          { project: p, main_section: roof },
          false,
        );
        const first = await line(mine.id, 1, bracket, '2');
        assert.equal(await sectionOf(first), roof, 'its record names it');
        await line(mine.id, 2, bracket, '1', gate);
        await w.move(JOB, mine.id, 'open');
        await w.take(mine.id);
        assert.deepEqual(await parts(SECTION, roof), ['14.70']);
        const page = await w.page(SECTION, roof);
        // 14.70 are its own; the work order beside it adds the gate's 7.35.
        assert.match(page, /0\.00 0\.00 14\.70 14\.70 -14\.70/u);
        assert.match(page, /Jobs \(1\) CAD 0\.00 7\.35 -7\.35/u);
        assert.doesNotMatch(page, /22\.05/u);
      },
    );
  }));
