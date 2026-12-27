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

/** What the form of Customize sends for lines of this type. */
export function movingDraft(design: unknown, record: string, lines: string) {
  const targets = lineMoveTargets(normalized(design as never) as never);
  const own = targets.find(
    (one) => one.entity === record && one.lines === lines,
  );
  assert.ok(own, `lines of ${record} are not offered`);
  return draftLineMove(targets, 'Move chosen lines', {
    lines: own.lines,
    whenStates: own.stages.map((stage) => stage.id),
  });
}
/** The design with that button on a record type. */
export const moving = (design: Json, type: string): Json =>
  changed(
    design,
    movingDraft(design, entity(type), relation(`${type}_lines_parent`)),
  );
/** The action of that button. */
export function movingButton(authored: unknown, type: string): string {
  const found = (
    authored as { operations: readonly { operationId: string }[] }
  ).operations.find(({ operationId }) =>
    new RegExp(`${type}_move_.*_generate$`, 'u').test(operationId),
  );
  assert.ok(found, 'no such button');
  return found.operationId;
}
/** Reads what the button does, then says yes to exactly that. */
export const moverOf = (
  w: Awaited<ReturnType<typeof linesFollowWorld>>,
  authored: Json,
  type: string,
) =>
  linesMover(
    w.runtime,
    movingButton(authored, type),
    async (id) => (await w.world.read(type, id)).revision,
  );
