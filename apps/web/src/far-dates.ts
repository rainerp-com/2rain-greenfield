/**
 * GOING-OUT-1: what a form says of a date that lies further ahead than the
 * company named (a year where it named nothing), before the yes. It never
 * refuses: the same yes goes on. It knows no page and no record type.
 */
import {
  farDateSentence,
  todayIn,
} from '../../../packages/canonical-model/src/far-dates.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

export interface AskedDate {
  readonly label: string;
  readonly value: unknown;
}

/** One sentence for each date that is far away, each said once. */
export function farDatesSaid(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  dates: readonly AskedDate[],
  zone: string | null,
): readonly string[] {
  const today = todayIn(zone, Date.now());
  return [
    ...new Set(
      dates.flatMap(
        ({ label, value }) =>
          farDateSentence(
            label,
            value,
            view.projections.surface.payload,
            entityId,
            today,
            zone,
          ) ?? [],
      ),
    ),
  ];
}

/** The dates among the fields a form writes, by the names people read. */
export const datesAmong = (
  fields: readonly { readonly fieldId: string; readonly kind: string }[] | null,
  values: Readonly<Record<string, unknown>>,
  labelOf: (fieldId: string) => string | undefined,
): readonly AskedDate[] =>
  (fields ?? []).flatMap(({ fieldId, kind }) => {
    const value = values[fieldId];
    return value !== undefined &&
      value !== null &&
      (kind === 'dateFieldType' || kind === 'dateTimeFieldType')
      ? [{ label: labelOf(fieldId) ?? 'A date', value }]
      : [];
  });

/** On a page whose saving asks nothing else: read once, then saved. */
export const FAR_DATES_READ = 'farDatesRead';
export const farDatesRead = (said: readonly string[]): string => said.join(' ');
