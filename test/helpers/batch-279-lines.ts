/**
 * BATCH-279 (test cases only, no business word in code): the button that moves
 * lines (LINES-MOVE-1) on the two trades of LINES-FOLLOW-1.
 */
import assert from 'node:assert/strict';

import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import { linesMover } from './lines-mover.js';
import type { linesFollowWorld } from './lines-follow-world.js';
import {
  changed,
  entity,
  type Json,
  relation,
} from './part-for-record-designs.js';
import { normalized } from './three-in-one-setup.js';

/** The design with that button on a record type. */
export const moving = (design: Json, type: string): Json => {
  const targets = lineMoveTargets(normalized(design as never) as never);
  const own = targets.find(
    (one) =>
      one.entity === entity(type) &&
      one.lines === relation(`${type}_lines_parent`),
  );
  assert.ok(own, `lines of ${type} are not offered`);
  return changed(
    design,
    draftLineMove(targets, 'Move chosen lines', {
      lines: own.lines,
      whenStates: own.stages.map((stage) => stage.id),
    }),
  );
};

/** Reads what the button does, then says yes to exactly that. */
export function moverOf(
  w: Awaited<ReturnType<typeof linesFollowWorld>>,
  authored: Json,
  type: string,
) {
  const button = (
    authored.operations as readonly { operationId: string }[]
  ).find(({ operationId }) =>
    new RegExp(`${type}_move_.*_generate$`, 'u').test(operationId),
  );
  assert.ok(button, 'no such button');
  return linesMover(
    w.runtime,
    button.operationId,
    async (id) => (await w.world.read(type, id)).revision,
  );
}
