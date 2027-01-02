import {
  billingEvidenceQuery,
  BillingPlansSchema,
} from '../../../packages/canonical-model/src/billing.js';
import { resolveTypedEntry } from '../../../packages/canonical-model/src/date-time-field.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import { earlyHoursWords } from '../../../packages/customization/src/early-start-words.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  actionBookingSlot,
  firstStepBooking,
  intervalValue,
} from './booking-task.js';
import { madeInterval, madePeriod } from './booking-making.js';

type Values = Readonly<Record<string, ImmutableJsonValue>>;

/** A stored date-time as an instant in ms, or null. */
const momentOf = (value: ImmutableJsonValue | undefined): number | null => {
  const text =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as { readonly instant?: unknown }).instant
      : value;
  const at = typeof text === 'string' ? Date.parse(text) : NaN;
  return Number.isNaN(at) ? null : at;
};

/**
 * EARLY-OUT-1: what the record's own price rules do with time before its
 * agreed start, for hours that begin at `start`; null when they do not begin
 * early, or no rule made the choice. It names times and never an amount, so
 * everybody who may book reads it.
 */
export function earlyHoursCharged(
  view: RequestRuntimeView,
  values: Values,
  slotId: string,
  start: number,
): string | null {
  const { billingPlans } = view.projections.surface.payload as {
    readonly billingPlans?: unknown;
  };
  if (!billingPlans) return null;
  const said = BillingPlansSchema.parse(billingPlans).flatMap(
    ({ id, bindings }) => {
      const source = billingEvidenceQuery(bindings?.arrearsSource);
      const agreed = bindings?.agreedInterval;
      if (!agreed || !source?.earlyHandOver || source.subjectId !== slotId)
        return [];
      const from = momentOf(values[agreed.startFieldId]);
      return from !== null && start < from
        ? [
            {
              id,
              words: earlyHoursWords(
                source.earlyHandOver,
                { out: start, agreed: from },
                agreed.zone,
              ),
            },
          ]
        : [];
    },
  );
  if (new Set(said.map(({ words }) => words)).size > 1)
    return said
      .map(({ id, words }) => `Price rule “${id}”: ${words}`)
      .join(' ');
  return said[0]?.words ?? null;
}

/**
 * What a person reads before the yes at Hold, Change hours and Hand over. The
 * hours are the typed ones, or for a hand-over the time stated, else now.
 */
export function earlyHoursNotice(
  view: RequestRuntimeView,
  action: SurfaceComposition['actions'][number],
  values: Values,
  task: {
    readonly inputs: Readonly<Record<string, string>>;
    readonly statedAt: string | null;
    readonly zone: string | null;
    readonly now: number;
  },
): string | null {
  const slot = actionBookingSlot(action);
  const operation = firstStepBooking(view, action)?.operation;
  if (!slot) return null;
  let start: number | null = null;
  if (operation === 'start')
    start = task.statedAt === null ? task.now : Date.parse(task.statedAt);
  else if (operation === 'hold' || operation === 'changeInterval') {
    const typed = action.inputs.find((input) => input.type === 'interval');
    const hours = typed && intervalValue(task.inputs[typed.inputId] ?? '');
    const read =
      hours && task.zone
        ? resolveTypedEntry(hours.start, task.zone, hours.startOffsetSeconds)
        : null;
    if (read?.status === 'resolved') start = Date.parse(read.instant);
    // PICK-1: a booking that begins right away, or whose end is filled in.
    const made =
      typed && !hours && madeInterval(task.inputs[typed.inputId] ?? '');
    const about = made && madePeriod(made, task.zone, task.now);
    if (about) start = Date.parse(about.start);
  }
  return start === null ? null : earlyHoursCharged(view, values, slot, start);
}
