/**
 * What the agent is told so it never has to guess: the company's business day
 * and the currency its documents default to.
 *
 * The business date is the tenant's (ADR-0018): the declared IANA time zone and
 * business-day boundary, never the server's or the model's clock. The default
 * currency is read from the pinned release's declared editor default for the
 * documents' currency field (the same default the order form offers), because
 * the domain holds no company-level currency setting; a customer's or
 * supplier's own default currency, when set, takes precedence and is read from
 * its record.
 */
import { utcWallMs } from '../../canonical-model/src/date-time-field.js';
const boundaryPattern = /^(\d{2}):(\d{2}):(\d{2})$/u;
/** The business date at an instant: the zone's wall clock less the boundary. */
export function businessDayAt(instant, calendar) {
    const boundary = boundaryPattern.exec(calendar.businessDayBoundary);
    if (!boundary)
        throw new TypeError('businessDayBoundary must be HH:MM:SS');
    const boundaryMs = (Number(boundary[1]) * 3600 +
        Number(boundary[2]) * 60 +
        Number(boundary[3])) *
        1000;
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: calendar.timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).formatToParts(instant);
    const part = (type) => Number(parts.find((entry) => entry.type === type)?.value);
    const wallMs = utcWallMs(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
    const day = new Date(wallMs - boundaryMs);
    const midnight = utcWallMs(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
    const asDateTime = new Date(midnight).toISOString();
    return { date: asDateTime.slice(0, 10), asDateTime };
}
const currencies = new WeakMap();
/**
 * The currency the order forms start from, read from the compiled surface
 * projection: header fields named `*_currency` with a declared choice default.
 * One agreed default is reported; none or a disagreement reports null, because
 * the agent must then ask rather than pick.
 */
export function declaredCurrencyDefault(view) {
    const payload = view.projections.surface.payload;
    const cached = currencies.get(payload);
    if (cached)
        return cached;
    const defaults = new Set();
    const offered = new Set();
    const visit = (value) => {
        if (Array.isArray(value)) {
            for (const member of value)
                visit(member);
            return;
        }
        if (typeof value !== 'object' || value === null)
            return;
        const record = value;
        const presentation = record.presentation;
        if (typeof record.fieldId === 'string' &&
            record.fieldId.endsWith('_currency') &&
            typeof presentation === 'object' &&
            presentation !== null &&
            !Array.isArray(presentation) &&
            presentation.kind === 'choice') {
            if (typeof presentation.defaultValue === 'string')
                defaults.add(presentation.defaultValue);
            if (Array.isArray(presentation.options))
                for (const option of presentation.options)
                    if (typeof option === 'object' &&
                        option !== null &&
                        !Array.isArray(option) &&
                        typeof option.value === 'string')
                        offered.add(option.value);
        }
        for (const member of Object.values(record))
            visit(member);
    };
    visit(payload);
    const result = {
        code: defaults.size === 1 ? [...defaults][0] : null,
        offered: [...offered].sort(),
    };
    currencies.set(payload, result);
    return result;
}
const choiceDefaults = new WeakMap();
/**
 * What the screens pre-select when nobody chooses, read from the compiled
 * surface projection: every declared choice default on a field or form input,
 * keyed by its local name (`invoice_method`, `sales_order_currency`). It is the
 * domain's own default, so an agent that was not told a value may use it.
 */
export function declaredChoiceDefaults(view) {
    const payload = view.projections.surface.payload;
    const cached = choiceDefaults.get(payload);
    if (cached)
        return cached;
    const found = {};
    const visit = (value) => {
        if (Array.isArray(value)) {
            for (const member of value)
                visit(member);
            return;
        }
        if (typeof value !== 'object' || value === null)
            return;
        const record = value;
        const presentation = record.presentation;
        const id = record.fieldId ?? record.inputId;
        if (typeof id === 'string' &&
            typeof presentation === 'object' &&
            presentation !== null &&
            !Array.isArray(presentation) &&
            presentation.kind === 'choice' &&
            typeof presentation.defaultValue === 'string')
            found[id.slice(id.lastIndexOf('.') + 1)] = presentation.defaultValue;
        for (const member of Object.values(record))
            visit(member);
    };
    visit(payload);
    const sorted = Object.freeze(Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b))));
    choiceDefaults.set(payload, sorted);
    return sorted;
}
