/**
 * LINES-MOVE-1: the workshop of PROOF-2, whose parts are held when a work
 * order opens and cost it when they are taken, with a link of each part to
 * its task and the button that moves tasks. Every step is a change of
 * Customize; nothing of it is known to the program.
 */
import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import { KEEPING } from './made-plan.js';
import { BUILD_STEPS, JOB, PART, TASK } from './proof2-make-build.js';
import { entity, relation } from './proof-names.js';
import { link, normalized, type Step } from './three-in-one-setup.js';

export const MOVE_TASKS = 'custom_jobs_move_jobs_tasks_generate';
export const STOCK_MOVE_STEPS: readonly Step[] = [
  ...BUILD_STEPS,
  {
    name: 'What a work order is planned to cost is kept when it opens',
    draft: () => KEEPING,
  },
  {
    name: 'A part names its task',
    draft: () => link(entity(PART), 'For task', entity(TASK), false),
  },
  {
    name: 'Tasks go to another work order',
    draft: (authored) => {
      const targets = lineMoveTargets(normalized(authored));
      const tasks = targets.find(
        (one) =>
          one.entity === entity(JOB) &&
          one.lines === relation(`${TASK}_parent`),
      )!;
      return draftLineMove(targets, 'Move chosen lines', {
        lines: tasks.lines,
        whenStates: tasks.stages.map((stage) => stage.id),
      });
    },
  },
];
