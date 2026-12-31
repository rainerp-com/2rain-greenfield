/**
 * LABOUR-COST-2: the TIME-CLOCK release (Repair order and Delivery, each with
 * a time block), Repair order made a cost object (manual journals name it),
 * and pay rates declared on it through Customize, people being parties (the
 * worker a sign-in is linked to). A repair order is a test case only: every
 * block here is general.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { arrangedBefore } from './arranged-before.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  repairOrderId,
  timeClockChain,
  TIME_NS,
} from './time-clock-fixture.js';

type Row = Record<string, unknown>;
const at = (local: string) => `${TIME_NS}:${local}`;
export const PARTY = at('entity.party');
export const RATE_READ = at('permission.custom_repair_order_pay_rates');
export const RATE_ADD = at('permission.custom_repair_order_pay_rates_add');
export const SET_RATE = at('operation.custom_repair_order_set_rate');
export const COST_OBJECT_LINK = at('relation.custom_journal_repair_order');

export const costObjectMember = (): CustomizationPatch =>
  CustomizationPatchSchema.parse({
    kind: 'declareJournalCostObject',
    entityId: repairOrderId,
    scope: 'line',
    relationId: COST_OBJECT_LINK,
    operationId: at('operation.bookkeeping_draft_post'),
  });
export const labourCostMember = (worker = PARTY): CustomizationPatch =>
  CustomizationPatchSchema.parse({
    kind: 'declareLabourCost',
    entity: repairOrderId,
    worker,
  });

export function labourCostChain(base: Row): CustomizationPatch[] {
  return [...timeClockChain(base), costObjectMember(), labourCostMember()];
}

export function labourCostAuthored(
  base: Row,
  chain: readonly CustomizationPatch[] = labourCostChain(base),
): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  const authored = (result as { authored: Row }).authored;
  authored.package = base.package;
  return authored;
}

export const readApp = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
const readCompiled = () =>
  readCompiledRelease('apps/web/release/app.compiled') as Row;

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with pay rates on Repair order, whose page its company
 * arranged before the pay rates of a page were a part. */
export function labourCostRelease() {
  if (!fixture) {
    const base = readApp();
    const chain = labourCostChain(base);
    const authored = labourCostAuthored(base, [
      ...chain,
      CustomizationPatchSchema.parse(
        arrangedBefore(
          labourCostAuthored(base, chain),
          at('surface.custom_repair_order_detail'),
        ),
      ),
    ]);
    fixture = nextPlatformRelease(
      readCompiled(),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
