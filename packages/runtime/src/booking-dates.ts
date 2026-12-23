import type { RequestRuntimeView } from './request-runtime-view.js';

const BOOKING_USAGE_BINDING = 'northstar.booking:protocol.owner_usage_v1';

/** HIRE-CORRECT-1: the two dates of the record that follow the booking of a
 * role, as the live release says on its Change dates; null when none do. */
export function ownerDatesOf(
  view: Pick<RequestRuntimeView, 'projections'>,
  slotId: string,
): { readonly start: string; readonly end: string } | null {
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly composition?: {
        readonly actions?: readonly {
          readonly inputs?: readonly {
            readonly periodOf?: {
              readonly slotId: string;
              readonly record?: {
                readonly start: string;
                readonly end: string;
              };
            };
          }[];
        }[];
      } | null;
    }[];
  };
  return (
    (surfaces ?? [])
      .flatMap((surface) => surface.composition?.actions ?? [])
      .flatMap((action) => action.inputs ?? [])
      .find((input) => input.periodOf?.slotId === slotId)?.periodOf?.record ??
    null
  );
}

/** The owner's one bookings read (§3.2.1); the compiler requires exactly one. */
export function ownerBookingsQuery(
  view: RequestRuntimeView,
  ownerEntity: string,
): string | null {
  const payload = view.projections.query.payload as { queries?: unknown };
  const queries = Array.isArray(payload.queries)
    ? (payload.queries as Record<string, unknown>[])
    : [];
  const ids = queries
    .filter(
      (q) =>
        q.lifecycle === 'active' &&
        q.sourceEntityId === ownerEntity &&
        q.queryType === 'get' &&
        (q.readModel as Record<string, unknown> | undefined)?.binding ===
          BOOKING_USAGE_BINDING,
    )
    .map((q) => String(q.queryId));
  return ids.length === 1 ? ids[0]! : null;
}
