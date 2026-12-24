/**
 * BATCH-268: a blank company whose installed application already has a choice
 * that a signed-in owner may not make yet: it waits for a review of its own
 * (`STAFF_PARTS_CLOSED`), so the form does not offer it and no click can. The
 * journeys that use such a choice start from here; everything after it is
 * clicked as in any other journey.
 */
import { composeSteps, initialOf, type Step } from './three-in-one-setup.js';
import type { OwnerClicks } from './owner-clicks.js';
import { openBuilder } from './owner-clicks-designs.js';
import assert from 'node:assert/strict';

export type Installed = ReturnType<typeof initialOf>;

/** Runs with the installed application kept: the worker does not stage the
 * shipped one over it. */
export async function withInstalled(
  steps: readonly Step[],
  run: (initial: Installed) => Promise<void>,
): Promise<void> {
  const initial = initialOf(composeSteps(steps));
  const upgrades = process.env.STAFF_WORKER_UPGRADES;
  process.env.STAFF_WORKER_UPGRADES = 'hold';
  try {
    await run(initial);
  } finally {
    if (upgrades === undefined) delete process.env.STAFF_WORKER_UPGRADES;
    else process.env.STAFF_WORKER_UPGRADES = upgrades;
  }
}

/** The signed-in owner's form has none of these boxes. */
export async function notOffered(
  o: OwnerClicks,
  section: string,
  boxes: readonly string[],
): Promise<void> {
  await openBuilder(o);
  await o.reveal(section);
  const shown = await o.text();
  for (const box of boxes)
    assert.ok(!shown.includes(box), `the signed-in form offers “${box}”`);
}
