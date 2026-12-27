/**
 * WRITTEN-AT-APPLY-1, test (a): "an older version wrote this". For every kind
 * of change: the design it makes, with every word and starting page size in it
 * that is OURS (not in the change, not in the design before it) changed, is
 * what a company has live after we reword something. The next change must be
 * saved on it, bring only itself, and the company must still be able to take
 * a platform upgrade. No list of places: a new writer is covered by itself.
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  customPermissionBindings,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  finalFormulaConflict,
  replayCustomizationPatches,
} from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  changeKindBase,
  changeKindCases,
  type ReplayCase,
} from './change-kind-cases.js';
import { recordedChanges, storedBytes } from './stored-start.js';

type Json = Record<string, unknown>;

const acknowledgement = readUnboundPermissionAcknowledgementFor(
  'apps/web/release/app.authored.json',
  'northstar.app:package.application',
);
const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled') as unknown,
).application;
const sandbox = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 90_000,
} as const;
const next = CustomizationPatchSchema.parse({
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { type: 'text', label: 'Said afterwards' },
  screens: 'record',
});

/** The names the company's own parts have: copied by a change, never ours. */
function namesOf(design: Json): Set<string> {
  const names = new Set<string>();
  const add = (rows: unknown) => {
    for (const row of (rows ?? []) as Json[]) {
      names.add(String(row.label));
      add(row.states);
      add(row.transitions);
      add((row.fieldType as Json | undefined)?.options);
    }
  };
  for (const table of [
    'entities',
    'fields',
    'relations',
    'stateMachines',
    'operations',
  ])
    add(design[table]);
  return names;
}

/** Words are what people read: a capital first, or more than one word. */
const isWords = (value: string) =>
  /^[A-Z]|\s/u.test(value) && !/^[\w.]+:[\w.-]+$/u.test(value);

/** The part of `rows` that is the same one: by its own ID, else its place. */
function sameOne(rows: unknown, entry: unknown, index: number): unknown {
  if (!Array.isArray(rows)) return undefined;
  const key = Object.keys(entry ?? {}).find((name) => /Id$|^id$/u.test(name));
  return key
    ? (rows as Json[]).find((row) => row?.[key] === (entry as Json)[key])
    : rows[index];
}

/** The design as an older version of ours had written it, and how many of its
 * words and page sizes that changed. */
export function asOlderVersionWrote(
  before: Json,
  changes: readonly unknown[],
  design: Json,
): { readonly design: Json; readonly reworded: number } {
  const names = namesOf(before);
  const said = JSON.stringify(changes);
  let reworded = 0;
  const rewrite = (value: unknown, was: unknown, key = ''): unknown => {
    if (typeof value === 'string') {
      if (
        value === was ||
        names.has(value) ||
        !isWords(value) ||
        said.includes(JSON.stringify(value).slice(1, -1))
      )
        return value;
      reworded += 1;
      return `Old ${value}`;
    }
    if (key === 'pageSize' && was === undefined) {
      reworded += 1;
      return 10;
    }
    if (Array.isArray(value))
      return value.map((entry, index) =>
        rewrite(entry, sameOne(was, entry, index)),
      );
    if (typeof value !== 'object' || value === null) return value;
    // A saved arrangement carries the digest of its own words: the older
    // version had written both, so neither is touched here.
    if (Object.keys(value).some((name) => /Digest$/u.test(name))) return value;
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [
        name,
        rewrite(entry, (was as Json | undefined)?.[name], name),
      ]),
    );
  };
  return { design: rewrite(design, before) as Json, reworded };
}

export function assertRewordedKindGoesOn(
  kind: string,
  { source = changeKindBase, prefix = [], change }: ReplayCase,
): number {
  const chain = recordedChanges([...prefix, change]);
  const made = applyCustomizationPatches(source, chain, undefined, true);
  assert.ok(made.status === 'applied', `${kind}: ${JSON.stringify(made)}`);
  const older = asOlderVersionWrote(source, chain, made.authored);
  // It writes nothing of ours: there is nothing we could reword.
  if (older.reworded === 0) return 0;
  const definition = normalizeApplicationPackage(older.design);
  const live = compileApplicationRelease(
    {
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(tip.compiled),
      kind: 'compilerInput',
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: storedBytes(definition),
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: definition.languageVersion,
        normalizationProfileVersion: definition.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...customPermissionBindings(older.design),
      ],
    },
    { untrustedDefinitionSandbox: sandbox },
  );
  assert.ok(
    live.status === 'compiled',
    `${kind}, worded otherwise, is no design: ${JSON.stringify(live).slice(0, 600)}`,
  );
  const saved = compileCustomizationCandidate({
    acknowledgement,
    base: 'tip',
    chain: [...chain, next],
    parent: {
      compiled: live,
      normalizedDefinitionBytes: storedBytes(definition),
    },
    sandbox,
  });
  assert.ok(
    saved.status === 'compiled',
    `${kind}, worded otherwise, locks the next save: ${JSON.stringify(saved).slice(0, 600)}`,
  );
  // Only what the next change says is new; no word of ours came with it.
  const touched = saved.diff.changes
    .filter(({ constructKind }) => constructKind !== 'projection')
    .map(({ subjectId }) => subjectId)
    .filter((id) => !/location|said_afterwards/u.test(id))
    .filter((id) => !/package\.application$/u.test(id));
  assert.deepEqual(touched, [], `${kind}: the next change moved more`);

  // The platform upgrade: the changes on a base that moved, beside the live
  // design as the older version left it.
  const target = structuredClone(source) as Json;
  (target.fields as Json[]).find(
    ({ fieldId }) => fieldId === 'northstar.app:field.item_sku',
  )!.label = 'Stock identifier';
  const upgraded = replayCustomizationPatches(
    target,
    chain,
    chain.map((_, index) => ({
      patchId: String(index),
      differentBase: true,
      ...(index === 0 && { parent: source }),
    })),
  );
  assert.ok(
    upgraded.status === 'applied',
    `${kind}, worded otherwise, cannot be upgraded: ${JSON.stringify(upgraded).slice(0, 600)}`,
  );
  assert.equal(
    finalFormulaConflict(
      definition,
      normalizeApplicationPackage(upgraded.authored),
      undefined,
      chain,
      chain.map((_, index) => ({ patchId: String(index) })),
    ),
    undefined,
    `${kind}, worded otherwise, meets a conflict that is none`,
  );
  return older.reworded;
}

/**
 * The kinds of one of the four test files (`reworded-kinds-<n>.test.ts`): two
 * designs are compiled for each. Some of them write words of ours, or the
 * test would prove nothing.
 */
export function assertRewordedKindsGoOn(part: 1 | 2 | 3 | 4): void {
  const kinds = Object.entries<ReplayCase>(changeKindCases).filter(
    (_, index) => index % 4 === part - 1,
  );
  const reworded = kinds.map(([kind, example]) =>
    assertRewordedKindGoesOn(kind, example),
  );
  assert.ok(
    reworded.some((count) => count > 0),
    'no kind of this part writes a word of ours: this proves nothing',
  );
}
