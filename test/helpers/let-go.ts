/**
 * MONEY-ASKS-1: the two answers about the work on an invoice, given to the
 * operations a person's page confirms: a void that leaves its lines as not to
 * be billed, and "Bill it again" after it.
 */
import assert from 'node:assert/strict';

import type { worldOver } from '../agent/agent-world.js';

type World = Pick<ReturnType<typeof worldOver>, 'invoke' | 'read'>;
const VOID = (type: string) => `${type}_action_void`;

const pressed = async (
  world: World,
  operation: string,
  type: string,
  recordId: string,
  args: Readonly<Record<string, string>>,
) => {
  const done = await world.invoke(operation, {
    recordId,
    expectedRevision: (await world.read(type, recordId)).revision,
    arguments: args,
  } as never);
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
export const letGo = (world: World, type: string, recordId: string) =>
  pressed(world, VOID(type), type, recordId, {
    reason: 'Settled with them',
    again: 'notBilled',
  });
/** Voided with a reason, and its lines are due again. */
export const voided = (world: World, type: string, recordId: string) =>
  pressed(world, VOID(type), type, recordId, {
    reason: 'Wrong day',
    again: 'bill',
  });
export const billAgain = (world: World, type: string, recordId: string) =>
  pressed(world, `${VOID(type)}.bill_again`, type, recordId, {
    reason: 'They pay after all',
  });
/** What a page says of such a line whose amount went down since. */
export const NOTHING_TO_CREDIT =
  /let go on \d{4}-\d{2}-\d{2}( \(UTC\))? by .+: nothing to credit/u;
