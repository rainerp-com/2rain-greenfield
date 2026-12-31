/**
 * TIME-CLOCK slice 1: a compiled platform release on the first-party app plus
 * two Customize-built, company-owned record types that record time -- a
 * Repair order and a Delivery -- each with its own time block, and the
 * business's rules member the first block brings with it (§5.1).
 */
import { withoutNumberInputs } from './without-line-numbers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftTimeEntries,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { withTimeLists } from './time-lists.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
export const TIME_NS = 'northstar.app';
const at = (local: string) => `${TIME_NS}:${local}`;
export const repairOrderId = at('entity.custom_repair_order');
export const deliveryId = at('entity.custom_delivery');

/** The two record types, as an owner builds them in Customize. */
export const timeClockTypes = [
  {
    kind: 'addRecordType',
    label: 'Repair order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Delivery',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
] as unknown as CustomizationPatch[];

function authoredOf(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}

/**
 * The Customize chain: both types, then the Repair order block as a change
 * set with its rules member, then the Delivery block alone (the release
 * already carries rules by then).
 */
export function timeClockChain(base: Row): CustomizationPatch[] {
  const chain: CustomizationPatch[] = [...timeClockTypes];
  for (const entityId of [repairOrderId, deliveryId]) {
    const drafted = draftTimeEntries(
      authoredOf(base, chain) as never,
      { entityId },
      chain,
    );
    chain.push(
      drafted.length === 1
        ? drafted[0]
        : { kind: 'changeSet', patches: [...drafted] },
    );
  }
  return chain;
}

/** The tenant's authored definition after the chain, on the platform package. */
export function timeClockAuthored(base: Row): Row {
  const authored = authoredOf(base, timeClockChain(base));
  authored.package = base.package;
  return authored;
}

const readApp = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
const readCompiled = () =>
  readCompiledRelease('apps/web/release/app.compiled') as Row;

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release (the shape of booking-rule-fixture's bookingRuleRelease). */
export function timeClockRelease() {
  if (!fixture) {
    const authored = timeClockAuthored(readApp());
    fixture = nextPlatformRelease(
      readCompiled(),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

/** UPGRADE-REPAIR-1: the version of ours after it, without the clock of the
 * Delivery. No company had it live yet. */
export function timeClockReleaseWithoutDelivery() {
  const base = readApp();
  const authored = authoredOf(base, timeClockChain(base).slice(0, 3));
  authored.package = base.package;
  return nextPlatformRelease(
    timeClockRelease(),
    authored,
    customPermissionBindings(authored),
  );
}

/** The same with the ready list of clocked time, as one press in Customize adds
 * it: what the page “My time” was. */
export function timeClockListsRelease() {
  const authored = withTimeLists(timeClockAuthored(readApp()), ['entries']);
  return nextPlatformRelease(
    readCompiled(),
    authored,
    customPermissionBindings(authored),
  );
}

/** The same chain before the shipped pages took lot or serial numbers, for a
 * test that measures the time clock's own, lower surface rung (LOT-SERIAL-2). */
export function timeClockReleaseWithoutNumbers() {
  const authored = withoutNumberInputs(timeClockAuthored(readApp()));
  return nextPlatformRelease(
    readCompiled(),
    authored,
    customPermissionBindings(authored),
  );
}

/**
 * C23 ("a pinned release reaches time_apply without rules") cannot be built
 * here: the compiler refuses the definition ("Time rules are missing. Add
 * them in Customize."), and release load re-derives the storage payload's
 * `timeClockRules` from the definition bytes (TIME_CLOCK_RULES_BINDING_MISMATCH),
 * which every hash above them binds. TODO (lane): the PostgreSQL control
 * removes the member from the pinned storage projection in SQL instead.
 */
