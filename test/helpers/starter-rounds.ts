/**
 * STARTER-2: a starter's steps taken in rounds on one application, offline:
 * every round is one change of all that is open together, drafted, recorded
 * and applied as the Customize page's service does.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftStarterSteps,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  starterProgress,
  type StarterChange,
  type StarterDefinition,
  type StarterStepProgress,
} from '../../packages/customization/src/index.js';

export const NS = 'northstar.app';
type Design = Record<string, unknown>;
export const shippedDesign = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Design;

const entitiesOf = (design: Design) =>
  design.entities as { entityId: string; label: string; lifecycle?: string }[];

export function company(starter: StarterDefinition, design = shippedDesign()) {
  let at = design;
  const changes: StarterChange[] = [];
  const progress = () =>
    starterProgress(
      NS,
      starter,
      new Map(
        entitiesOf(at)
          .filter((one) => one.lifecycle !== 'retired')
          .map((one) => [one.entityId, one.label] as const),
      ),
      [...changes].reverse(),
      at,
    );
  const draft = (requests: Parameters<typeof draftStarterSteps>[5]) =>
    draftStarterSteps(
      NS,
      starter,
      at,
      progress(),
      new Set(entitiesOf(at).map((one) => one.entityId)),
      requests,
    );
  /** Drafted, recorded and put on the design, as an approval would. */
  const put = (change: unknown) => {
    const parsed = parseCustomizationPatch(change);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const applied = applyCustomizationPatches(
      at,
      [parsed.patch],
      undefined,
      true,
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    const recorded = pinCompiledPostings(
      preparePatchForRecording(parsed.patch),
      normalizeApplicationPackage(applied.authored),
    );
    assert.ok(recorded, 'the change cannot be recorded');
    at = applied.authored as Design;
    changes.push({
      patchId: String(changes.length + 1),
      change: recorded,
      live: true,
    });
  };
  const state = (id: string) =>
    progress().steps.find((step) => step.id === id)!.state;
  return {
    changes,
    draft,
    progress,
    put,
    state,
    design: () => at,
    /** Without the other ways of working that are only offered (BILL-FIRST-1). */
    states: () =>
      Object.fromEntries(
        progress()
          .steps.filter((step) => !step.choice || step.state === 'live')
          .map((step) => [step.id, step.state]),
      ),
    /** What is ticked when the page opens: all that is open together. */
    ticked(leaveOut: readonly string[] = []): readonly StarterStepProgress[] {
      const open = progress().steps.filter(
        (step) =>
          step.state === 'open' && !step.choice && !leaveOut.includes(step.id),
      );
      const together = open.filter((step) => !step.alone);
      return together.length ? together : open.slice(0, 1);
    },
  };
}

/** Every round until nothing more is open; the steps each one carried. */
export function takeAll(
  shop: ReturnType<typeof company>,
  leaveOut: readonly string[] = [],
  after?: (steps: readonly string[]) => void,
): readonly (readonly string[])[] {
  const rounds: string[][] = [];
  for (let steps = shop.ticked(leaveOut); steps.length;) {
    const set = shop.draft(
      steps.map((step) => ({ step: step.id, ...step.names })),
    );
    assert.ok(!('refusal' in set), JSON.stringify(set));
    shop.put(set.change);
    rounds.push(steps.map((step) => step.id));
    after?.(rounds.at(-1)!);
    steps = shop.ticked(leaveOut);
    assert.ok(rounds.length < 12, JSON.stringify(shop.states()));
  }
  return rounds;
}
