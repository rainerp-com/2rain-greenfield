/**
 * NARROW-SCREENS-1: one release holding the work a person does standing up,
 * every piece made through the Customize members other packets built:
 * a record with lines whose parts leave stock (line-stock-fixture), clocking
 * in and out on it (time-clock-fixture), and a unit handed over and returned
 * (linked-step-fixture, booking-rule-fixture). The names are test data only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftTimeEntries,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  ent,
  hostChange,
  lineStockMember,
  parse,
} from './line-stock-fixture.js';
import { linkedStepChain } from './linked-step-fixture.js';
import { supplyFirst } from './part-for-record-designs.js';

type Row = Record<string, unknown>;

export function narrowScreensRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const apply = (chain: readonly CustomizationPatch[]) => {
    const result = applyCustomizationPatches(base, chain);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 800),
    );
    return (result as { authored: Row }).authored;
  };
  const { before } = linkedStepChain(base);
  const supply = supplyFirst(base).reduce<CustomizationPatch[]>(
    (made, { draft }) => [...made, parse(draft(apply(made)))],
    [],
  );
  const chain = [
    ...supply,
    ...before,
    parse(hostChange()),
    parse(lineStockMember({ noun: 'parts' }, { costing: 'withCost' })),
  ];
  const clock = draftTimeEntries(
    apply(chain) as never,
    { entityId: ent('repair_order') },
    chain,
  );
  chain.push({
    kind: 'changeSet',
    patches: [...clock],
  } as unknown as CustomizationPatch);
  const authored = apply(chain);
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}
