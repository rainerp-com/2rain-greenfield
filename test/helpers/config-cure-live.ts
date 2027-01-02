/**
 * CURE-1 on PostgreSQL: a design that is live, with records in it, on which
 * something cannot be done. Its fix is asked of Customize's own service, drafted,
 * approved and made live like any change; the SAME records then go on, nothing
 * stored of them has changed by it, and it is taken back again.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import type { FoundCure } from '../../packages/customization/src/config-cure-told.js';
import type { PostgresCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { hireRelease } from './company-rule-fixture.js';
import { differs, presses, stored } from './config-cure-press.js';
import { designOf } from './config-made-up.js';
import { ConfigDriver, withConfigWorld } from './config-world.js';

export type Presses = ReturnType<typeof presses>;
type Press = () => Promise<string>;
export interface LiveCase {
  readonly name: string;
  /** What the company began with, as one design. */
  readonly base: readonly unknown[];
  /** What it changed since, each published by itself. */
  readonly patches: readonly unknown[];
  /** Saved and not approved: the fault is told of this one. Absent: it is live. */
  readonly open?: unknown;
  /** The fault, by what its story says. */
  readonly fault: RegExp;
  /** The fix that is taken, by its words, and how it goes. */
  readonly fix: RegExp;
  readonly goes: FoundCure['goes'];
  /** What has to be read before it. */
  readonly tells: readonly RegExp[];
  /** Makes the records, and gives what is pressed on them, one by one. */
  readonly records: (at: Presses) => Promise<{
    readonly ids: readonly string[];
    /** Refused before the fix. */
    readonly before: readonly Press[];
    /** Done after it. */
    readonly after: readonly Press[];
  }>;
  /** Refused since the fix, and not before. */
  readonly closes?: (at: Presses) => Promise<string>;
}

/** The fixes of the one fault that this story tells. */
export async function curesOf(
  service: PostgresCustomizationService,
  patchId: string | null,
  story: RegExp,
): Promise<readonly FoundCure[]> {
  let said = await service.setupFindings(patchId);
  for (let tries = 0; said?.state === 'notInTime' && tries < 20; tries += 1)
    said = await service.setupFindings(patchId);
  assert.ok(said?.state === 'checked', JSON.stringify(said));
  const all = patchId === null ? said.stood : said.brings;
  const fault = all.find(({ says }) => story.test(says));
  assert.ok(fault, JSON.stringify(all.map(({ says }) => says)));
  for (let tries = 0; tries < 60; tries += 1) {
    const found = await service.setupCures(patchId, fault.key);
    if (found?.state === 'looking') continue;
    assert.ok(found?.state === 'found', JSON.stringify(found));
    assert.equal(found.fault, fault.says);
    return found.cures;
  }
  assert.fail('no fix in time');
}

export async function curedLive(t: TestContext, one: LiveCase): Promise<void> {
  const design = designOf(one.base);
  const whole = designOf([...one.base, ...one.patches]);
  const good = (said: string) => ['succeeded', 'decided'].includes(said);
  await withConfigWorld(one.name, design, hireRelease(design), async (at) => {
    for (const change of one.patches) await at.publish(change);
    const on = presses(at, new ConfigDriver(at, whole, checkConfig(whole)));
    const first = await one.records(on);
    if (!one.open)
      for (const press of first.before) {
        const said = await press();
        t.diagnostic(`before: ${said.slice(0, 200)}`);
        assert.ok(!good(said), said);
      }
    const patchId = one.open
      ? await at.customize(async (service) => {
          const made = await service.draft(one.open, 'visualBuilder');
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          return made.patchId as string;
        })
      : null;
    const before = await stored(at);
    const cure = await at.customize(async (service) => {
      const cures = await curesOf(service, patchId, one.fault);
      for (const { says, goes, changes } of cures)
        t.diagnostic(`${goes}: ${says} ${JSON.stringify(changes)}`);
      const found = cures.find(({ says }) => one.fix.test(says));
      assert.ok(found, 'the fix is not offered');
      return found;
    });
    assert.deepEqual(
      differs(before, await stored(at), first.ids),
      [],
      'a look changes nothing',
    );
    assert.equal(cure.goes, one.goes);
    for (const told of one.tells)
      assert.match(JSON.stringify(cure.changes), told);
    await at.publish(cure.change);
    assert.deepEqual(differs(before, await stored(at), first.ids), []);
    t.diagnostic(`published; ${String(before.size)} tables compared`);
    // A rule that was drafted by itself goes live after its fix.
    if (cure.goes === 'first') await at.publish(one.open);
    for (const press of first.after) {
      const said = await press();
      assert.ok(good(said), said);
    }
    if (one.closes) {
      const said = await one.closes(on);
      assert.ok(!good(said), said);
      t.diagnostic(`refused now: ${said.slice(0, 200)}`);
    }
    // Taken back: what was stored stays, and it is refused as before.
    const pressed = await stored(at);
    await at.back();
    assert.deepEqual(differs(pressed, await stored(at), first.ids), []);
    if (!one.open) {
      const next = await one.records(on);
      for (const press of next.before) assert.ok(!good(await press()));
    }
  });
}
