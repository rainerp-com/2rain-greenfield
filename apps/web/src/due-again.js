export const DUE_REFUSALS = {
    undeclared: 'Nothing is due again yet. In Customize, choose Due again on a record type.',
    unavailable: 'This page is not available to you for this company. It needs your access to every list it is worked out from: what is due, the records that do it, and the readings.',
    narrow: 'Working this out took too long, so nothing is shown. Open one record to see what is due on it.',
    failed: 'What is due could not be worked out just now. Try again; if it keeps happening, ask for help.',
};
/** The company's day a booking ends on; an end at midnight is the day before. */
export function bookingEndDay(end, zone) {
    const instant = Date.parse(end);
    if (Number.isNaN(instant) || !zone)
        return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date(instant - 1));
}
