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
  type ListStanding,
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
  /** A person pressed it on a page and reads the answer there. */
  readonly byPerson: boolean;
}

const underWay = new AsyncLocalStorage<PressUnderWay>();
export const pressUnderWay = (): PressUnderWay | undefined =>
  underWay.getStore();
export const duringPress = <T>(
  press: PressUnderWay,
  work: () => Promise<T>,
): Promise<T> => underWay.run(press, work);

/** What is gone past belongs to the yes and to the form's key: the digest of an
 * input that goes past something is another one, wherever it is worked out. */
export const inputWithPast = (
  operationId: string,
  input: ImmutableJsonValue,
): ImmutableJsonValue => {
  const press = underWay.getStore();
  return press?.operationId === operationId && press.past.length
    ? ({
        input,
        readyPast: press.past.map((one) => ({ ...one })),
      } as unknown as ImmutableJsonValue)
    : input;
};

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

/** For the page of a yes: what each list says now, to this person. */
export interface ReadyStanding {
  readonly label: string;
  readonly day: string;
  readonly checks: readonly {
    readonly key: string;
    readonly label: string;
    /** Where the list opens. */
    readonly surfaceId: string;
    readonly viewId?: string;
    readonly standing: ListStanding;
    /** This person may go past it, with a reason. */
    readonly mayPass: boolean;
  }[];
}
/** The lists that still hold the press back, after what is gone past. */
export const holdingBack = (
  { checks }: ReadyStanding,
  past: readonly GonePast[],
) =>
  checks.filter(
    ({ key, standing, mayPass }) =>
      standing.state !== 'empty' &&
      !(
        mayPass &&
        standing.state === 'open' &&
        past.some((one) => one.key === key && one.seen === standing.seen)
      ),
  );

export interface ReadyBeforeGateway {
  /** Null: the press waits for nothing. */
  readonly standing: (
    view: RequestRuntimeView,
    press: {
      readonly operationId: string;
      readonly recordId: string;
      readonly company: string;
      readonly input?: unknown;
    },
  ) => Promise<ReadyStanding | null>;
}
