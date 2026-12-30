import { coverSpans } from './billing-cover.js';
import { instant } from './billing-selection.js';
const iso = (at) => new Date(at).toISOString();
export const calledOffSpans = ({ calledOff }) => (calledOff ?? []).map(({ start, end }) => ({
    start: instant(start),
    end: end === null ? Infinity : instant(end),
}));
/** Since when it is cancelled now; null while it stands. */
export const calledOffSince = ({ calledOff }) => {
    const last = calledOff?.at(-1);
    return last && last.end === null ? instant(last.start) : null;
};
/** It was cancelled for a while and opened again. */
export const openedAgain = ({ calledOff }) => calledOff?.some(({ end }) => end !== null) ?? false;
/** Intervals without that time. What is left of one keeps its name; the part
 * after a break has the moment in its own. Done twice it changes nothing. */
function without(intervals, off) {
    return intervals.flatMap((one) => {
        const whole = {
            start: instant(one.start),
            end: one.end === null ? Infinity : instant(one.end),
        };
        const left = off.reduce((parts, gap) => parts
            .flatMap(({ start, end }) => [
            { start, end: Math.min(end, gap.start) },
            { start: Math.max(start, gap.end), end },
        ])
            .filter(({ start, end }) => start < end), [whole]);
        return left.map((part) => ({
            ...one,
            ...(part.start !== whole.start && {
                id: `${one.id}@${iso(part.start)}`,
                start: iso(part.start),
            }),
            ...(part.end !== whole.end && { end: iso(part.end) }),
        }));
    });
}
/** What of that time stood on a bill already when it was cancelled. A bill made
 * after says nothing: it was worked out without that time. */
export const billedBeforeCalledOff = (lines, off) => lines.flatMap((line) => off.flatMap((gap) => line.suppliedAt !== undefined && Date.parse(line.suppliedAt) <= gap.start
    ? coverSpans(line).flatMap(([from, to]) => {
        const [start, end] = [
            Math.max(from, gap.start),
            Math.min(to, gap.end),
        ];
        return start < end
            ? [
                {
                    componentId: line.componentId,
                    start: iso(start),
                    end: iso(end),
                },
            ]
            : [];
    })
    : []));
export const bandsWithoutCalledOff = (bands, off) => bands.map((band) => ({ ...band, intervals: without(band.intervals, off) }));
export const useWithoutCalledOff = (snapshot, off) => off.length
    ? {
        ...snapshot,
        engagements: snapshot.engagements.map((one) => ({
            ...one,
            legs: without(one.legs, off),
        })),
    }
    : snapshot;
