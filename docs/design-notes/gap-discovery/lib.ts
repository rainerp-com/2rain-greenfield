/**
 * GAP-DISCOVERY harness library (docs only; nothing under packages/).
 * Layer A = the tenant path: parseCustomizationPatch -> applyCustomizationPatches.
 * Layer B = definition-only edits to the authored package (the fixture route that
 * test/helpers/open-item-fixture.ts uses because no Customize member declares
 * engine roles). Both compile with compileApplicationRelease against the
 * retained bootstrap, as the fixtures do (no PostgreSQL).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readUnboundPermissionAcknowledgementFor } from '../../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../../packages/compiler/src/index.js';
import * as customization from '../../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../../packages/postgres-provider/src/composed-application-runtime.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;
export const NS = 'northstar.app';
export const authoredPath = resolve('apps/web/release/app.authored.json');
export const base = (): Json =>
  JSON.parse(readFileSync(authoredPath, 'utf8')) as Json;
export const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});

export interface Step {
  id: string;
  title: string;
  /** Customize patches (layer A). */
  patches?: unknown[];
  /** Layer A patches computed from the package the accepted chain yields
   * (for drafters such as draftMapRevision that need the live targets). */
  patchesFrom?: (authored: Json) => unknown[];
  /** Definition-only edits (layer B), applied after every layer-A patch. */
  edit?: (authored: Json) => void;
  /** Layer B: a probe that is reported but not kept for later steps. */
  probeOnly?: boolean;
  /** Classification note for the report (what is not compiled at all). */
  note?: string;
}

export interface StepResult {
  id: string;
  layer: 'A' | 'B';
  status: string;
  detail?: unknown;
}

let bootstrapCache: ReturnType<typeof parseCompiledApplication> | null = null;
function bootstrap() {
  bootstrapCache ??= parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  );
  return bootstrapCache;
}

export function compile(authored: Json, bindings: readonly unknown[]) {
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    authoredPath,
    normalized.package.packageId,
  );
  return compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(
        bootstrap().bootstrap.compiled,
      ),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(normalized),
      ),
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...(bindings as NonNullable<typeof acknowledgement.evaluatorBindings>),
      ],
    },
  );
}

function tryCompile(authored: Json, bindings: readonly unknown[]): { status: string; detail?: unknown } {
  try {
    const c = compile(authored, bindings);
    return c.status === 'compiled' ? { status: 'compiled' } : { status: c.status, detail: summarize(c.diagnostics) };
  } catch (error) {
    const e = error as Json;
    return { status: 'threw', detail: (e.diagnostics ?? [String(error)]).slice(0, 6).map((d: Json) => (typeof d === 'string' ? d : [d.code, d.path, d.rule ?? d.message].join(' | '))) };
  }
}

export function summarize(diagnostics: readonly unknown[]) {
  return diagnostics.slice(0, 12).map((d) => {
    const x = d as Json;
    return [x.code, x.path ?? x.jsonPath, x.targetId ?? x.subjectId, x.message]
      .filter((v) => v !== undefined)
      .join(' | ');
  });
}

/**
 * Run an app's steps. Layer A accumulates every accepted Customize patch; a
 * refused step is recorded and dropped so later steps still run. Layer B then
 * applies each step's edit on top of the accepted layer-A package, one step
 * at a time cumulatively, compiling after each; a failing edit is recorded and
 * rolled back.
 */
export function run(steps: Step[], options: { compileA?: boolean } = {}) {
  const results: StepResult[] = [];
  const accepted: unknown[] = [];
  for (const step of steps) {
    let patches = step.patches;
    if (!patches && step.patchesFrom) {
      try {
        const now = customization.applyCustomizationPatches(base(), accepted as never);
        patches = step.patchesFrom((now as { authored: Json }).authored);
      } catch (error) {
        results.push({ id: step.id, layer: 'A', status: 'draft-threw', detail: String(error).slice(0, 300) });
        continue;
      }
    }
    if (!patches?.length) continue;
    const parsed = patches.map((p) =>
      customization.parseCustomizationPatch(p),
    );
    const bad = parsed.find((p) => p.status !== 'parsed');
    if (bad) {
      results.push({ id: step.id, layer: 'A', status: bad.status, detail: bad });
      continue;
    }
    const chain = [
      ...accepted,
      ...parsed.map((p) => (p as { patch: unknown }).patch),
    ];
    let applied;
    try {
      applied = customization.applyCustomizationPatches(base(), chain as never);
    } catch (error) {
      results.push({ id: step.id, layer: 'A', status: 'apply-threw', detail: String(error).slice(0, 300) });
      continue;
    }
    if (applied.status !== 'applied') {
      results.push({ id: step.id, layer: 'A', status: applied.status, detail: applied });
      continue;
    }
    if (options.compileA !== false) {
      const verdict = tryCompile(applied.authored as Json, applied.permissionBindings);
      if (verdict.status !== 'compiled') {
        results.push({ id: step.id, layer: 'A', status: `applied, compile ${verdict.status}`, detail: verdict.detail });
        continue;
      }
    }
    accepted.push(...parsed.map((p) => (p as { patch: unknown }).patch));
    results.push({ id: step.id, layer: 'A', status: options.compileA === false ? 'applied' : 'applied+compiled' });
  }
  const applied = customization.applyCustomizationPatches(
    base(),
    accepted as never,
  );
  if (applied.status !== 'applied') throw new Error('accepted chain refused');
  let authored = applied.authored as Json;
  const bindings = applied.permissionBindings;
  void bindings;
  for (const step of steps) {
    if (!step.edit) continue;
    const candidate = structuredClone(authored);
    try {
      step.edit(candidate);
    } catch (error) {
      results.push({ id: step.id, layer: 'B', status: 'edit-threw', detail: String(error) });
      continue;
    }
    let c;
    try {
      c = compile(candidate, customization.customPermissionBindings(candidate));
    } catch (error) {
      const e = error as Json;
      results.push({ id: step.id, layer: 'B', status: 'compile-threw', detail: (e.diagnostics ?? e.issues ?? [String(error)]).slice(0, 6).map((d: Json) => typeof d === 'string' ? d : [d.code, d.path ?? d.jsonPath, d.message].join(' | ')) });
      continue;
    }
    if (c.status === 'compiled') {
      if (!step.probeOnly) authored = candidate;
      results.push({ id: step.id, layer: 'B', status: 'compiled' });
    } else {
      results.push({ id: step.id, layer: 'B', status: c.status, detail: summarize(c.diagnostics) });
    }
  }
  return { results, authored, accepted, bindings };
}
