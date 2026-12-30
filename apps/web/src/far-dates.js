/**
 * GOING-OUT-1: what a form says of a date that lies further ahead than the
 * company named (a year where it named nothing), before the yes. It never
 * refuses: the same yes goes on. It knows no page and no record type.
 */
import { farDateSentence, todayIn, } from '../../../packages/canonical-model/src/far-dates.js';
/** One sentence for each date that is far away, each said once. */
export function farDatesSaid(view, entityId, dates, zone) {
    const today = todayIn(zone, Date.now());
    return [
        ...new Set(dates.flatMap(({ label, value }) => farDateSentence(label, value, view.projections.surface.payload, entityId, today, zone) ?? [])),
    ];
}
/** The dates among the fields a form writes, by the names people read. */
export const datesAmong = (fields, values, labelOf) => (fields ?? []).flatMap(({ fieldId, kind }) => {
    const value = values[fieldId];
    return value !== undefined &&
        value !== null &&
        (kind === 'dateFieldType' || kind === 'dateTimeFieldType')
        ? [{ label: labelOf(fieldId) ?? 'A date', value }]
        : [];
});
/** On a page whose saving asks nothing else: read once, then saved. */
export const FAR_DATES_READ = 'farDatesRead';
export const farDatesRead = (said) => said.join(' ');
