/**
 * PREPARE-LANES-1: one check, split over separate environments.
 *
 * Every scenario of a plan still runs exactly once on PostgreSQL. Lane 0 is
 * the company's own environment; the others are empty checking areas of the
 * same tenant (migration 0223). Inside a lane scenarios run one at a time, as
 * before. Two lanes cannot read or lock each other's rows, because every key,
 * foreign key and row policy starts with tenant and environment; that is why
 * scenarios of different lanes may overlap and scenarios of one lane may not.
 *
 * A scenario stays in the company's environment unless it is on the closed
 * list below: an unknown kind, or one whose answer could depend on something
 * only that environment has, never moves.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { VerificationScenario } from '@north-star/compiler';

import { runThenCleanup } from './run-then-cleanup.js';

/** Checking areas beside the company's own environment. */
export const CHECKING_AREAS = 2;

/** Below this many movable scenarios, staging the areas costs more than it saves. */
export const MINIMUM_MOVABLE_SCENARIOS = 40;

/** Keeps a check in one lane; it can only lower the width (comparison, measurement). */
export const singleVerificationLane = new AsyncLocalStorage<true>();

export interface LaneFacts {
  /** Company records themselves. */
  readonly masterEntityIds: ReadonlySet<string>;
  /** Record types that are, or link to, one created through a template form. */
  readonly templateEntityIds: ReadonlySet<string>;
  /** Record types only a confirmation writes. */
  readonly confirmedFactEntityIds: ReadonlySet<string>;
  /** Operation id to effect kind. */
  readonly effectKinds: ReadonlyMap<string, string>;
  /** Queries the engines answer, not the record tables. */
  readonly engineQueryIds: ReadonlySet<string>;
}

const MOVABLE_KINDS: ReadonlySet<string> = new Set([
  'archiveRestrict',
  'enumReject',
  'resolverAuthority',
  'searchableExclusion',
  'typedErrorSurface',
  'uniquenessExact',
  'uniquenessFold',
]);

const ORDINARY_EFFECTS: ReadonlySet<string> = new Set([
  'archiveRecordEffect',
  'createRecordEffect',
  'restoreRecordEffect',
  'updateRecordEffect',
]);

/** Whether a scenario stays home or may run in a checking area. */
export function laneOf(
  scenario: VerificationScenario,
  facts: LaneFacts,
): 'home' | 'any' {
  if (
    facts.masterEntityIds.has(scenario.entityId) ||
    facts.templateEntityIds.has(scenario.entityId) ||
    facts.confirmedFactEntityIds.has(scenario.entityId)
  )
    return 'home';
  if (MOVABLE_KINDS.has(scenario.kind)) return 'any';
  if (scenario.kind !== 'declaredEvidence') return 'home';
  const invocation = scenario.invocation as {
    readonly operation?: { readonly targetId?: string };
    readonly query?: { readonly targetId?: string };
  } | null;
  const queryId = invocation?.query?.targetId;
  if (queryId) return facts.engineQueryIds.has(queryId) ? 'home' : 'any';
  const operationId = invocation?.operation?.targetId;
  return operationId &&
    ORDINARY_EFFECTS.has(facts.effectKinds.get(operationId) ?? '')
    ? 'any'
    : 'home';
}

/**
 * Relative cost of a scenario, by kind. It decides only which lane runs a
 * scenario, never whether it runs.
 */
const WEIGHTS: Readonly<Record<string, number>> = {
  archiveRestrict: 4,
  declaredEvidence: 2,
  enumReject: 3,
  resolverAuthority: 2,
  searchableExclusion: 2,
  typedErrorSurface: 2,
  uniquenessExact: 3,
  uniquenessFold: 3,
};
const weight = (scenario: VerificationScenario) => WEIGHTS[scenario.kind] ?? 3;

/**
 * Splits the scenarios over `width` lanes: the ones that must stay home
 * first, then each movable one, heaviest first, to the least loaded lane.
 * The same scenarios give the same split; each lane keeps the plan's order.
 * A release that probes its fixtures through coupled records reads real
 * roles, so it stays whole in the company's environment.
 */
export function assignLanes(
  scenarios: readonly VerificationScenario[],
  facts: LaneFacts,
  width: number,
): readonly (readonly VerificationScenario[])[] {
  const position = new Map(scenarios.map((scenario, at) => [scenario, at]));
  const lanes: VerificationScenario[][] = Array.from(
    { length: Math.max(1, width) },
    () => [],
  );
  const whole = scenarios.some((scenario) => scenario.kind === 'coupledRecord');
  const load = lanes.map(() => 0);
  const put = (lane: number, scenario: VerificationScenario) => {
    lanes[lane]!.push(scenario);
    load[lane]! += weight(scenario);
  };
  const movable: VerificationScenario[] = [];
  for (const scenario of scenarios)
    if (whole || laneOf(scenario, facts) === 'home') put(0, scenario);
    else movable.push(scenario);
  movable.sort(
    (a, b) => weight(b) - weight(a) || position.get(a)! - position.get(b)!,
  );
  for (const scenario of movable)
    put(load.indexOf(Math.min(...load)), scenario);
  for (const lane of lanes)
    lane.sort((a, b) => position.get(a)! - position.get(b)!);
  return lanes;
}

/** A lane that ended because another one failed first. */
class LaneStopped extends Error {}

/**
 * The shared state of one check's lanes. On the first failure no lane starts
 * another scenario; the ones running finish and every lane cleans up.
 */
export class LaneRun<TProbe> {
  readonly #probes = new Map<string, TProbe>();
  readonly #opened: Promise<boolean>;
  #open!: (run: boolean) => void;
  #failure: { readonly error: unknown } | null = null;

  constructor(readonly lanes: readonly (readonly VerificationScenario[])[]) {
    this.#opened = new Promise((resolve) => (this.#open = resolve));
  }

  /** The company's own lane is ready: the areas may start. */
  open(): void {
    this.#open(true);
  }

  /** Records the first failure; later ones never replace it. */
  fail(error: unknown): void {
    if (!(error instanceof LaneStopped)) this.#failure ??= { error };
    this.#open(false);
  }

  /** Runs one lane's scenarios in order. */
  async drain(
    lane: number,
    execute: (scenario: VerificationScenario) => Promise<TProbe>,
  ): Promise<void> {
    if (!(await this.#opened)) throw new LaneStopped('the check did not start');
    for (const scenario of this.lanes[lane]!) {
      if (this.#failure)
        throw new LaneStopped('another part of the check failed');
      try {
        this.#probes.set(scenario.scenarioId, await execute(scenario));
      } catch (error) {
        this.fail(error);
        throw error;
      }
    }
  }

  /** The result a lane observed for this scenario; it must have run. */
  probe(scenario: VerificationScenario): Promise<TProbe> {
    const probe = this.#probes.get(scenario.scenarioId);
    return probe === undefined
      ? Promise.reject(
          new Error(
            `VERIFICATION_LANE_RESULT_MISSING: ${scenario.scenarioId} ran in no lane`,
          ),
        )
      : Promise.resolve(probe);
  }

  /**
   * Runs the company's lane and the areas together and returns the company
   * lane's result only once every lane has finished, its clean-up included.
   * Otherwise the first failure is thrown, naming what else went wrong.
   */
  async run<T>(
    home: () => Promise<T>,
    areas: readonly (() => Promise<void>)[],
  ): Promise<T> {
    const guarded = async <R>(lane: () => Promise<R>): Promise<R> => {
      try {
        return await lane();
      } catch (error) {
        this.fail(error);
        throw error;
      }
    };
    const first = guarded(home).finally(() => this.#open(false));
    const settled = await Promise.allSettled([
      first,
      ...areas.map((area) => guarded(area)),
    ]);
    const failure = this.#failure as { readonly error: unknown } | null;
    if (!failure) {
      // A home lane that stopped before opening (its evidence exists) leaves
      // the areas with nothing to do; that is its result.
      return first;
    }
    const others = settled.flatMap((lane) =>
      lane.status === 'rejected' && lane.reason !== failure.error
        ? lane.reason instanceof LaneStopped
          ? 'cleanupError' in lane.reason
            ? [lane.reason.cleanupError]
            : []
          : [lane.reason as unknown]
        : [],
    );
    // The same rule as one lane's: the first error, with a failed clean-up of
    // any lane attached to it.
    return runThenCleanup<T>(
      () => Promise.reject(failure.error as Error),
      () =>
        others.length ? Promise.reject(others[0] as Error) : Promise.resolve(),
    );
  }
}
