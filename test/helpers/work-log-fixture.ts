/**
 * WORK-LOG slice 1: a compiled platform release on the first-party app plus two
 * Customize-built, company-owned record types that keep a work log -- a Repair
 * order (kinds Found / Did / Next, required; anyone with the permission writes)
 * and a Delivery (no kinds; only people linked to a worker write).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftWorkLog,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
export const WORK_NS = 'northstar.app';
const at = (local: string) => `${WORK_NS}:${local}`;
export const repairOrderId = at('entity.custom_repair_order');
export const deliveryId = at('entity.custom_delivery');

export const workLogTypes = [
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

export function workLogChain(base: Row): CustomizationPatch[] {
  const chain: CustomizationPatch[] = [...workLogTypes];
  const blocks = [
    {
      entityId: repairOrderId,
      categories: { required: true, labels: ['Found', 'Did', 'Next'] },
      writers: 'permitted' as const,
    },
    {
      entityId: deliveryId,
      categories: null,
      writers: 'permittedLinkedWorkers' as const,
    },
  ];
  for (const block of blocks) {
    const drafted = draftWorkLog(
      authoredOf(base, chain) as never,
      block,
      chain,
    );
    chain.push(drafted as unknown as CustomizationPatch);
  }
  return chain;
}

export function workLogAuthored(base: Row): Row {
  const authored = authoredOf(base, workLogChain(base));
  authored.package = base.package;
  return authored;
}

const readApp = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
const readCompiled = () =>
  readCompiledRelease('apps/web/release/app.compiled') as Row;

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The same release with more changes on it. */
export function workLogReleaseWith(
  more: (authored: Row) => CustomizationPatch,
) {
  const base = readApp();
  const chain = workLogChain(base);
  const authored = authoredOf(base, [...chain, more(authoredOf(base, chain))]);
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiled(),
    authored,
    customPermissionBindings(authored),
  );
}

export function workLogRelease() {
  if (!fixture) {
    const authored = workLogAuthored(readApp());
    fixture = nextPlatformRelease(
      readCompiled(),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
