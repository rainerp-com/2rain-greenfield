/**
 * COMBINED-BUSINESS-1: the rental, repair and distribution discovery
 * configurations composed into ONE application, change by change, over the
 * shipped first-party release. Every step goes through the same parser and
 * apply path as the discovery tests (publish-time link check on). A step is
 * kept exactly when its own discovery test keeps it (accepted, not a probe,
 * and compiling when that test compiles it). Where two businesses build the
 * same thing, the owner of the combined business does what the screen offers
 * (`ADAPTED`), and the test records it; nothing is renamed or skipped silently.
 */
import { resolve } from 'node:path';

import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  CustomizationPatchSchema,
  MAX_CUSTOMIZATION_CHANGE_PATCHES,
  parseCustomizationPatch,
  resolveRecordTypeReuse,
  serializeRelease,
  type ReuseReport,
  type ChainApplier,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { STEPS as DIST } from './dist-discovery-steps.js';
import { STEPS as REPAIR } from './handyman-discovery-steps.js';
import {
  acknowledgement,
  base,
  tip,
  STEPS as RENTAL,
  type Authored,
} from './rental-discovery-steps.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export { acknowledgement, base, tip, type Authored };

interface AnyStep {
  readonly id: string;
  readonly build?: (
    authored: Authored,
    chain: readonly CustomizationPatch[],
  ) => unknown;
  readonly expect: string;
  readonly keep?: boolean;
  readonly compile?: string;
}

export type Business = 'rental' | 'repair' | 'distribution';
export const BUSINESSES: readonly (readonly [Business, readonly AnyStep[]])[] =
  [
    ['rental', RENTAL as readonly AnyStep[]],
    ['repair', REPAIR as readonly AnyStep[]],
    ['distribution', DIST as readonly AnyStep[]],
  ];

/** Whether the step's own discovery test keeps it in its chain. */
export function keptAlone(step: AnyStep): boolean {
  return (
    step.build !== undefined &&
    step.expect === 'accepted' &&
    step.keep !== false &&
    (step.compile === undefined || step.compile === 'compiled')
  );
}

export interface Composed {
  readonly authored: Authored;
  readonly chain: readonly CustomizationPatch[];
  /** Business and step key of each change in `chain`. */
  readonly kept: readonly string[];
  /** Steps kept alone that the combined application refused: key -> text. */
  readonly refused: Readonly<Record<string, string>>;
  /** SHARED-RECORD-TYPE-1: steps resolved by the reuse block -> its report. */
  readonly reused: Readonly<Record<string, readonly ReuseReport[]>>;
}

const key = (business: Business, id: string) =>
  `${business}:${id.split(' ')[0]!}`;

const NS = 'northstar.app';
/**
 * What the combined owner does instead of a step another business already
 * built: `null` = nothing (already there), a change = that change through
 * the same parser and apply path. Asserted by the composing test.
 */
export const ADAPTED: Readonly<Record<string, unknown>> = {
  // SHARED-RECORD-TYPE-1 (G01 closed): the rental business already built an
  // Invoice (S19) that is a receivable posting to revenue (S20, S21). The
  // repair business's own Invoice set (H35) and its receivable rules (H36)
  // arrive as one incoming set with the owner's "use the existing Invoice"
  // choice; the block maps every same part and adds only the Job link its
  // "Raise invoice" button needs (H37b). Nothing is added by hand.
  'repair:H35': {
    kind: 'changeSet',
    patches: ['H35 ', 'H36 '].flatMap(
      (id) =>
        (
          REPAIR.find((s) => s.id.startsWith(id))!.build!(base, []) as {
            patches: unknown[];
          }
        ).patches,
    ),
    reuse: [
      {
        incoming: 'Invoice',
        use: { kind: 'existing', entity: `${NS}:entity.custom_invoice` },
      },
    ],
  },
  // Its receivable rules arrive in the H35 set above (listed there as same).
  'repair:H36': null,
};

/** A change set of one member is sent as that member (the screen's `timeEntriesChange`). */
function single(input: unknown): unknown {
  const set = input as { kind?: string; patches?: readonly unknown[] };
  return set.kind === 'changeSet' && set.patches?.length === 1
    ? set.patches[0]
    : input;
}

/**
 * Replay the three kept chains, in order, into one application.
 *
 * Each step is checked as the chain so far plus that step. Without an
 * `applier` every check replays the whole chain from the base (the composing
 * unit test does this). With one (`createChainApplier`, COMPILE-PERF-2), a
 * check continues from the package the previous accepted check built, and
 * replays from the base whenever the applier cannot prove the prefix is the
 * same; the result is the package a replay builds. The PostgreSQL shards pass
 * one: with randomUUID made deterministic, both ways gave the same chain,
 * authored package, kept and refused lists and fifteen changes, in 19 s
 * instead of 50 s on the laptop.
 */
export function composeBusinesses(applier?: ChainApplier): Composed {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  const kept: string[] = [];
  const refused: Record<string, string> = {};
  const reused: Record<string, readonly ReuseReport[]> = {};
  for (const [business, steps] of BUSINESSES)
    for (const step of steps) {
      if (!keptAlone(step)) continue;
      const k = key(business, step.id);
      let input: unknown;
      if (k in ADAPTED) {
        if (ADAPTED[k] === null) continue;
        input = ADAPTED[k];
      } else
        try {
          input = single(step.build!(authored, chain));
        } catch (error) {
          refused[k] = `drafter: ${(error as Error).message}`;
          continue;
        }
      const parsed = parseCustomizationPatch(input);
      if (parsed.status !== 'parsed') {
        refused[k] =
          parsed.status === 'invalid'
            ? parsed.issues.join(' | ')
            : parsed.message;
        continue;
      }
      // SHARED-RECORD-TYPE-1: an incoming set carrying the owner's reuse
      // choice is resolved before drafting, as the Customize service does.
      let patch = parsed.patch;
      if (patch.kind === 'changeSet' && patch.reuse) {
        const resolved = resolveRecordTypeReuse({
          namespace: NS,
          chain,
          change: patch,
        });
        if (resolved.status !== 'resolved') {
          refused[k] = `${resolved.code}: ${resolved.message}`;
          continue;
        }
        const again = parseCustomizationPatch(resolved.change);
        if (again.status !== 'parsed') {
          refused[k] = `resolved: ${JSON.stringify(again)}`;
          continue;
        }
        reused[k] = resolved.report;
        patch = again.patch;
      }
      const applied = applyCustomizationPatches(
        base,
        [...chain, patch],
        undefined,
        true,
        undefined,
        applier,
      );
      if (applied.status !== 'applied') {
        refused[k] =
          applied.status === 'refused'
            ? `${applied.code}: ${applied.message}`
            : applied.message;
        continue;
      }
      authored = applied.authored as Authored;
      chain.push(patch);
      kept.push(k);
    }
  return { authored, chain, kept, refused, reused };
}

export const IN_PROCESS = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;

/** The real compiler, in process, over a prefix of the chain. */
export function compileChain(chain: readonly CustomizationPatch[]) {
  return compileCustomizationCandidate({
    acknowledgement,
    base,
    chain,
    parent: tip,
    sandbox: IN_PROCESS,
  });
}

/**
 * The member cap the fifteen-step publishing chain was packed under (before
 * PUBLISH-SET-1). Kept so those shards publish the same fifteen changes until
 * the orchestrator retires them.
 */
export const FIFTEEN_STEP_SET_CAP = 16;

/**
 * Members of the chain packed, in order, into changes of at most `cap`
 * members (a change's own members stay together).
 */
export function publishBatches(
  chain: readonly CustomizationPatch[],
  cap = FIFTEEN_STEP_SET_CAP,
): readonly CustomizationPatch[] {
  const packs: unknown[][] = [];
  for (const change of chain) {
    const members =
      change.kind === 'changeSet' ? [...change.patches] : [change];
    const last = packs.at(-1);
    if (last && last.length + members.length <= cap) last.push(...members);
    else packs.push(members);
  }
  return packs.map((members) =>
    CustomizationPatchSchema.parse(
      members.length === 1
        ? members[0]
        : { kind: 'changeSet', patches: members },
    ),
  );
}

/** PUBLISH-SET-1: the chain in as few sets as the shared member cap allows. */
export function publishSets(
  chain: readonly CustomizationPatch[],
): readonly CustomizationPatch[] {
  return publishBatches(chain, MAX_CUSTOMIZATION_CHANGE_PATCHES);
}

/**
 * The installable release of the shipped application plus `chain`, compiled
 * as the deployment's own application: a shard's STARTING POINT for the
 * batches an earlier shard already published through review and activation
 * (the same compiler; the install path runs release verification).
 */
export function installableRelease(
  chain: readonly CustomizationPatch[],
  /** TOTALS-KEPT-1: design data no change kind writes yet. */
  place?: (authored: Authored) => void,
) {
  const applied = applyCustomizationPatches(base, chain);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  const authored = applied.authored as Authored;
  place?.(authored);
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: {
      ...(authored.package as Record<string, unknown>),
      provenance: 'firstParty',
    },
  } as never);
  const normalizedDefinitionBytes = new TextEncoder().encode(
    canonicalize(normalized),
  );
  const ack = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      resolve('apps/web/release/app.authored.json'),
      normalized.package.packageId,
    ),
    new Set(normalized.permissions.map((p) => p.permissionId)),
  );
  const compiled = compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(bootstrap.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...ack,
      evaluatorBindings: [
        ...(ack.evaluatorBindings ?? []),
        // With those of what `place` wrote.
        ...(customPermissionBindings(authored) as NonNullable<
          typeof ack.evaluatorBindings
        >),
      ],
    },
  );
  if (compiled.status !== 'compiled')
    throw new Error(JSON.stringify(compiled.diagnostics).slice(0, 2000));
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v1',
    application: serializeRelease({ compiled, normalizedDefinitionBytes }),
    bootstrap: serializeRelease(bootstrap),
  };
}
