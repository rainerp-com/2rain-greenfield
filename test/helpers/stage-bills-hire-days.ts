/**
 * STAGE-BILLS-1: what the tests of the hire press and read, over the company of
 * `stage-bills-hire.ts`.
 */
import assert from 'node:assert/strict';

import { at, type LostWorld } from './lost-unit-world.js';
import { EXTRAS, HIRE, is } from './stage-bills-hire.js';

const NS = 'northstar.app';
/** What is charged beside the rent: what, how much, and what it is. */
export type Extra = readonly [what: string, charge: string, kind?: string];
/** An order is changed only until it is agreed, so its extras come first. */
export const withExtras =
  (w: LostWorld, extras: readonly Extra[]) => async (hire: string) => {
    for (const [at, [what, charge, kind]] of extras.entries())
      await w.world.create(
        EXTRAS,
        {
          line_number: String(at + 1),
          what,
          charge,
          ...(kind && { kind: is(kind) }),
        },
        { parent: hire },
      );
  };
export const CLOSE = `${NS}:operation.${HIRE}_action_close`;
export const UNDO = `${NS}:operation.${HIRE}_action_undo_close`;
export const press = async (w: LostWorld, operation: string, hire: string) => {
  const reviewed = await w.review(operation, hire);
  assert.ok(reviewed.grant, w.said(reviewed));
  const done = await w.confirm(operation, reviewed);
  assert.equal(done.outcome, 'succeeded');
  return w.said(reviewed);
};
export const billExtras = async (w: LostWorld, hire: string) =>
  w.world.invoke(BILL_EXTRAS, {
    recordId: hire,
    expectedRevision: await w.revision(HIRE, hire),
  });
const BILL_EXTRAS = `${HIRE}_customer_invoices_generate`;
export const amounts = async (w: LostWorld, known: ReadonlySet<unknown>) =>
  (await w.bills(known)).map(({ lines }) =>
    lines.map(({ amount }) => Number(amount).toFixed(2)),
  );
export const known = async (w: LostWorld) =>
  new Set((await w.bills()).map(({ id }) => id));
export const saidOf = (run: Promise<unknown>) =>
  run.then(
    (done) =>
      (
        (done as { capabilityResult?: { notes?: string[] } }).capabilityResult
          ?.notes ?? []
      ).join('\n'),
    (error: Error) => error.message,
  );
/** Three started days, the pump back since yesterday morning. */
export const hired = async (w: LostWorld, name: string, ...extras: Extra[]) => {
  const unit = await w.unit(`Pump ${name}`, null);
  const hire = await w.out(
    name,
    unit,
    4,
    5,
    'CAD',
    undefined,
    '09:00',
    {},
    withExtras(w, extras),
  );
  return {
    hire,
    back: async () =>
      w.moveUnit(hire, 'return', await w.instant(at(-1, '08:00'))),
  };
};
/** An agreed order that books nothing. */
export const unbooked = async (
  w: LostWorld,
  name: string,
  ...extras: Extra[]
) =>
  w.agreedRental(
    {
      ...w.make,
      rental: async (label, from, to) => {
        const made = await w.make.rental(label, from, to, {
          customer: w.make.customer,
        });
        await withExtras(w, extras)(made.recordId);
        return w.world.read(HIRE, made.recordId);
      },
    },
    name,
    at(-3),
    at(2),
  );
