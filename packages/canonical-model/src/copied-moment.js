/**
 * RECORD-FOLLOWS-2: a date with a time, copied by a button or followed by
 * another record. It is taken as the wall time it was typed as: into a date,
 * its day there; into another date with a time, that time and its offset (an
 * hour that the clocks pass twice has two).
 */
import { DATE_TIME_VALUE_VERSION, } from './date-time-field.js';
const MOMENT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3})#(-?\d+)$/u;
/** One text for one moment, `civil#offset`, so that two are easily compared. */
export const momentText = (civil, offsetSeconds) => `${civil}#${String(offsetSeconds)}`;
/** Such a text as a form writes it; anything else, and a date, as it is. */
export function dateWrite(value) {
    const [, civil, offset] = (value && MOMENT.exec(value)) || [];
    return civil
        ? {
            schemaVersion: DATE_TIME_VALUE_VERSION,
            civil,
            offsetSeconds: Number(offset),
        }
        : value;
}
/** Whether both keep their times by the company's calendar, by declaration. */
export function sameCalendar(def, ids) {
    const declared = def?.dateTimeFields;
    const rows = Array.isArray(declared) ? declared : [];
    return ids.every((id) => rows.some((one) => one.fieldId === id &&
        one.zoneSource?.kind === 'companyBusinessCalendar'));
}
