// postgres-suite: postgres-990 (estimate 300 s)
/**
 * PROGRAMS-SIGNED-1: a company's own workflow in the real sign-in, from its making
 * to a person's yes, with the word on in this test alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { CUSTOMIZE } from '../helpers/staff-engine-part.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  offTheClosedList,
  openAll,
  programsWalk,
} from '../helpers/programs-walk.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';
import { visibleText } from '../helpers/visible-text.js';
import { levyOver250 } from '../helpers/workflow-flow-text.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

test(
  'a workflow of a company, from its making to a yes',
  { timeout: 900_000 },
  async (t) => {
    const { authored: drawn, compiled } = flowRelease();
    const authored = { ...drawn, package: hireBase().package };
    const rooms = roomThatComesAndGoes();
    companyCodeRunsIn(rooms.room);
    await withStaffBrowser(
      async (f) => {
        const walk = await programsWalk(f);
        const made = levyOver250();
        const programs = await walk.programs();
        console.log(walk.lines);
        try {
          const listed = offTheClosedList('saveWorkflow');
          try {
            await openAll(f.pool, walk.scope);
            const drafted = await walk.draft(await walk.written(made));
            console.log(JSON.stringify(drafted).slice(0, 1500));
            const page = await walk.who.visit(CUSTOMIZE, {
              action: 'reviewChange',
              patchId: (drafted as { patchId: string }).patchId,
            });

            await walk.who.live(page.html);
          } finally {
            listed();
          }
          console.log('LIVE', rooms.state);
        } finally {
          await programs.close();
        }
      },
      { drafts: true, customize: {}, initial: { authored, compiled } },
    );
  },
);
