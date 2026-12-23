/** SERVICE-DUE-1: due-changes.ts applied, normalized and compiled. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { dueChain } from './due-changes.js';
import { rentalApplication } from './line-totals-fixture.js';

type Json = Record<string, unknown>;
export * from './due-changes.js';

const base = () =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;

export function applyDueChain(chain: readonly Json[], from: Json = base()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function dueAuthored(chain: readonly Json[] = dueChain()): Json {
  const applied = applyDueChain(chain);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  return applied.authored as Json;
}
export const dueDefinition = (chain?: readonly Json[]) =>
  normalizeApplicationPackage(dueAuthored(chain));

/** The compiled application an owner's changes give, ready to install. */
export function dueRelease(chain: readonly Json[] = dueChain()) {
  const authored = dueAuthored(chain);
  authored.package = base().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
