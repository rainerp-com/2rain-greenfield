/**
 * PREPARE-CLOCK-1: where the seconds of one preparation go ("Send for review"
 * to "Ready"). Monotonic times, numbers only: no record, name or address is
 * ever put here. Nothing reads them to decide anything.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/** One part of the check, run by one executor in one environment. */
export interface LaneTimes {
  scenarios: number;
  scenariosMs: number;
  cleanupMs: number;
  created: number;
  archived: number;
  deadlockRetries: number;
}

export interface PreparationTimes {
  readonly totalMs: number;
  /** Named steps, in milliseconds. */
  readonly steps: Readonly<Record<string, number>>;
  /** Per scenario kind: how many ran and their summed milliseconds. */
  readonly kinds: Readonly<
    Record<string, { readonly count: number; readonly ms: number }>
  >;
  /** The company's own environment first, then each checking area. */
  readonly lanes: readonly Readonly<LaneTimes>[];
}

export class PreparationClock {
  readonly #began = performance.now();
  readonly #steps: Record<string, number> = {};
  readonly #kinds: Record<string, { count: number; ms: number }> = {};
  readonly #lanes: LaneTimes[] = [];

  step(name: string, ms: number): void {
    this.#steps[name] = (this.#steps[name] ?? 0) + ms;
  }

  lane(index: number): LaneTimes {
    return (this.#lanes[index] ??= {
      scenarios: 0,
      scenariosMs: 0,
      cleanupMs: 0,
      created: 0,
      archived: 0,
      deadlockRetries: 0,
    });
  }

  scenario(lane: number, kind: string, ms: number): void {
    const entry = (this.#kinds[kind] ??= { count: 0, ms: 0 });
    entry.count++;
    entry.ms += ms;
    const times = this.lane(lane);
    times.scenarios++;
    times.scenariosMs += ms;
  }

  read(): PreparationTimes {
    const round = Math.round;
    return {
      totalMs: round(performance.now() - this.#began),
      steps: Object.fromEntries(
        Object.entries(this.#steps).map(([name, ms]) => [name, round(ms)]),
      ),
      kinds: Object.fromEntries(
        Object.entries(this.#kinds).map(([kind, { count, ms }]) => [
          kind,
          { count, ms: round(ms) },
        ]),
      ),
      lanes: Array.from({ length: this.#lanes.length }, (_, index) => {
        const lane = this.lane(index);
        return {
          ...lane,
          scenariosMs: round(lane.scenariosMs),
          cleanupMs: round(lane.cleanupMs),
        };
      }),
    };
  }
}

/** The clock of the preparation running now, if one is being timed. */
export const preparationClock = new AsyncLocalStorage<PreparationClock>();

/** Who hears a finished preparation's times (the staff worker's log). */
export const preparationTimesListener = new AsyncLocalStorage<
  (times: PreparationTimes) => void
>();

/** Runs `run`, adding its time to step `name` when a preparation is timed. */
export async function timedStep<T>(
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  const clock = preparationClock.getStore();
  if (!clock) return run();
  const began = performance.now();
  try {
    return await run();
  } finally {
    clock.step(name, performance.now() - began);
  }
}

/** Times one whole preparation and hands the times to the listener, if any. */
export async function timedPreparation<T>(run: () => Promise<T>): Promise<T> {
  const listener = preparationTimesListener.getStore();
  if (!listener) return run();
  const clock = new PreparationClock();
  try {
    return await preparationClock.run(clock, run);
  } finally {
    listener(clock.read());
  }
}
