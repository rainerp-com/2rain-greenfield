import { ownerDatesOf } from './booking-dates.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import { wayToEdit } from './way-to-edit.js';

interface Hours {
  readonly start: string;
  readonly end: string;
}
/**
 * ROUTES-3B: whether the record's own dates follow the new times of what it
 * booked (undefined: no role of these says that they do). Whoever shows a
 * change of times says this, and the writer asks the same again.
 */
export function datesFollow(
  view: Pick<RequestRuntimeView, 'projections'>,
  entity: string,
  values: Readonly<Record<string, ImmutableJsonValue>>,
  changes: readonly {
    readonly slotId: string;
    readonly now: Hours;
    readonly next: Hours;
  }[],
): boolean | undefined {
  const dated = changes.filter(({ slotId }) => ownerDatesOf(view, slotId));
  if (!dated.length) return undefined;
  return (
    dated.some(({ now, next }) =>
      (['start', 'end'] as const).some(
        (end) => Date.parse(now[end]) !== Date.parse(next[end]),
      ),
    ) && wayToEdit(view, entity, values) === null
  );
}
