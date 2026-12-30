/**
 * SETUP-CHECK-1, on designs the repository has itself: every act the
 * check calls possible on every record type of which it found nothing, in
 * every stage, by everybody it names. `PART=0 OF=3` takes a share of them, so
 * that they can go side by side.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { helperDesigns } from '../helpers/config-designs.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  ConfigDriver,
  refused,
  withConfigWorld,
} from '../helpers/config-world.js';

const REAL_DESIGNS = [
  'when-then-steps#WHEN_THEN_STEPS',
  'starting-values-fixture#STARTING_SETUP',
  'step-required-design#REPAIRER',
  'outside-customer-world#crewDesign',
  'link-later-shop#SHOP_STEPS',
  'link-later-shop#CHAIN_STEPS',
  'link-later-shop#CREDIT_STEPS',
  'small-cures-design#KETTLES',
  'credit-frees-rules#ORDER_STEPS',
  'proof-make-price#PRICE_STEPS',
];
const { PART = '0', OF = '1' } = process.env;
for (const [at, name] of REAL_DESIGNS.entries()) {
  if (at % Number(OF) !== Number(PART)) continue;
  test(name, { timeout: 400_000 }, async (t) => {
    const [file, key] = name.split('#');
    let design: Row | undefined;
    await helperDesigns(
      [`${file!}.ts`],
      (found, one) => {
        if (found.endsWith(`#${key!}`)) design = one;
      },
      () => undefined,
      key!,
    );
    assert.ok(design, name);
    const report = checkConfig(design);
    // Also those of which only a part beside them is “not known”: what the check
    // calls possible on them is said, and nothing is said against their acts.
    const types = [...report.types].flatMap(([entityId, verdict]) =>
      verdict !== 'doesNotHold' &&
      entityId.includes(':entity.custom_') &&
      !report.findings.some((one) => one.entityId === entityId)
        ? [entityId]
        : [],
    );
    await withConfigWorld(
      `config-real-${String(at)}`,
      design,
      hireRelease(design),
      async (world) => {
        const tried = await new ConfigDriver(world, design!, report).everything(
          types,
        );
        const no = refused(tried);
        t.diagnostic(
          `${name}: ${String(types.length)} types, ${String(tried.length)} presses, ${String(no.length)} refused`,
        );
        assert.ok(tried.length > 0);
        assert.deepEqual(
          no.map((one) => Object.values(one).join(' | ')),
          [],
        );
      },
    );
  });
}
