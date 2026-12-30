import { DateTimeBindingSchema, SavedDateTimeSchema, formatRecordZone, } from '@north-star/canonical-model';
export function dateTimeBindings(surfacePayload) {
    const bindings = surfacePayload?.dateTimeBindings;
    return new Map((Array.isArray(bindings) ? bindings : []).flatMap((binding) => {
        const parsed = DateTimeBindingSchema.safeParse(binding);
        return parsed.success
            ? [[parsed.data.fieldId, parsed.data]]
            : [];
    }));
}
/** Record-zone text for a captured value, or null when the value is not one. */
export function recordZoneText(value) {
    const saved = SavedDateTimeSchema.safeParse(value);
    return saved.success ? formatRecordZone(saved.data) : null;
}
/** Display an instant in the requested zone, or in the server's local zone. */
export function displayInstant(value, timeZone) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()))
        return value;
    return new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone,
    }).format(date);
}
/**
 * The whole logical value a form submits, or `nothing` when the recorded
 * capture was re-sent unchanged (an untouched field keeps its capture).
 */
export function dateTimeFromForm(name, submission) {
    const civil = submission[name] ?? '';
    const zone = submission[`${name}:zone`]?.trim() || undefined;
    const offset = submission[`${name}:offset`]?.trim();
    const recorded = submission[`${name}:recorded`]?.split('|');
    if (recorded &&
        recorded[0]?.slice(0, 16) === civil &&
        (zone === undefined || zone === recorded[1]) &&
        !offset)
        return { kind: 'nothing' };
    return {
        kind: 'set',
        value: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil,
            ...(zone ? { zone } : {}),
            ...(offset ? { offsetSeconds: Number(offset) } : {}),
        },
    };
}
