/**
 * CLOSE-LIST-1: the press that is being made, from the door it came in by to the
 * place that writes. The gateway says it once for every press; the provider asks
 * what the press waits for (`ready-before.ts` there). What a person goes past
 * comes with the invocation, which only a serving entry issues: an automation, a
 * linked step, the assistant and a company's program have none.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  MAX_PAST_REASON,
  MAX_READY_CHECKS,
  pinnedReadyBefore,
  type BoundReadyBefore,
  type GonePast,
} from '../../canonical-model/src/ready-before.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

export interface PressUnderWay {
  readonly view: RequestRuntimeView;
  readonly operationId: string;
  readonly input: ImmutableJsonValue;
  readonly past: readonly GonePast[];
}

const underWay = new AsyncLocalStorage<PressUnderWay>();
export const pressUnderWay = (): PressUnderWay | undefined =>
  underWay.getStore();
export const duringPress = <T>(
  press: PressUnderWay,
  work: () => Promise<T>,
): Promise<T> => underWay.run(press, work);

/** What a press of this release waits for; undefined: nothing. */
export const readyBeforePress = (
  view: RequestRuntimeView,
  operationId: string,
): BoundReadyBefore | undefined =>
  pinnedReadyBefore(view.projections.surface.payload).find(
    (one) => one.operationId === operationId,
  );

/** What a form says is gone past; null when it is no such thing. */
export function parseGonePast(value: unknown): readonly GonePast[] | null {
  if (!Array.isArray(value) || value.length > MAX_READY_CHECKS) return null;
  const past: GonePast[] = [];
  for (const one of value as unknown[]) {
    const { key, seen, reason } = (one ?? {}) as Record<string, unknown>;
    if (
      typeof key !== 'string' ||
      typeof seen !== 'string' ||
      !/^[0-9a-f]{64}$/u.test(seen) ||
      typeof reason !== 'string' ||
      reason.trim() === '' ||
      reason.trim().length > MAX_PAST_REASON ||
      past.some((other) => other.key === key)
    )
      return null;
    past.push(Object.freeze({ key, seen, reason: reason.trim() }));
  }
  return Object.freeze(past);
}
