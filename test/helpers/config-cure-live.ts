/**
 * CONFIG-2: a design that is live, with records in it, on which something
 * cannot be done. Its cures are published through Customize's own service, the
 * SAME records then go on, nothing stored of them has changed by the cure, and
 * the cure is taken back again.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  asOneChange,
  cureAll,
  cureOf,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import { hireRelease } from './company-rule-fixture.js';
import { differs, presses, stored } from './config-cure-press.js';
import { compiles } from './config-cure-run.js';
import { designOf } from './config-made-up.js';
import { ConfigDriver, withConfigWorld } from './config-world.js';

export type Presses = ReturnType<typeof presses>;
export interface LiveCase {
  readonly name: string;
  readonly patches: readonly unknown[];
  /** Of each fault, how its cure is sorted, in the order they are found. */
  readonly sorts: readonly string[];
  /** Makes the records, and gives what is pressed on them, one by one. */
  readonly records: (at: Presses) => Promise<{
    readonly ids: readonly string[];
    readonly before: readonly (() => Promise<string>)[];
    readonly after: readonly (() => Promise<string>)[];
  }>;
}

export async function curedLive(t: TestContext, one: LiveCase): Promise<void> {
  const design = designOf(one.patches);
  const people = [{ name: 'the owner', owner: true as const, roleKeys: [] }];
  const start: Trial = { live: design, pending: [], people };
  const cured = cureAll(start, { compiles });
  for (const { sort, finding, cures } of cured.answers)
    t.diagnostic(
      `${sort}: ${finding.question} ${finding.subject}: ${cures[0]?.says ?? 'none'}`,
    );
  assert.deepEqual(
    cured.answers.map(({ sort }) => sort),
    one.sorts,
  );
  // The owner says yes to each that needs it.
  let { trial } = cured;
  for (const { sort, finding } of cured.answers)
    if (sort === 'yes') {
      const [cure] = cureOf(trial, finding, { compiles }).cures;
      trial = { ...trial, pending: [...cure!.pending, ...cure!.more] };
    }
  const good = (said: string) => ['succeeded', 'decided'].includes(said);
  await withConfigWorld(one.name, design, hireRelease(design), async (at) => {
    const on = presses(at, new ConfigDriver(at, design, checkConfig(design)));
    const first = await one.records(on);
    for (const press of first.before) {
      const said = await press();
      t.diagnostic(`before: ${said.slice(0, 200)}`);
      assert.ok(!good(said), said);
    }
    const before = await stored(at);
    const changes = asOneChange(trial.pending);
    assert.equal(changes.length, 1, 'it goes in, and is taken back, as one');
    await at.publish(changes[0]);
    assert.deepEqual(differs(before, await stored(at), first.ids), []);
    t.diagnostic(
      `published as one change; ${String(before.size)} tables compared`,
    );
    for (const press of first.after) {
      const said = await press();
      assert.ok(good(said), said);
    }
    // Taken back: what was stored stays, and new records wait as before.
    const next = await one.records(on);
    const pressed = await stored(at);
    await at.back();
    assert.deepEqual(
      differs(pressed, await stored(at), [...first.ids, ...next.ids]),
      [],
    );
    for (const press of next.before) assert.ok(!good(await press()));
  });
}
