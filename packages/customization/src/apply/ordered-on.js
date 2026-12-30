/**
 * PART-FOR-JOB-1: what a record's lifecycle says of goods that arrive for its
 * lines, for every change that writes it. A module of its own, for both the
 * stock declaration and the meanings of moves need it.
 */
import { lineStockArrivals, lineStockKeptReleases, lineStockWaits, } from '../../../canonical-model/src/line-stock.js';
import { list } from './shared.js';
/** What the record's lifecycle says of `orderedOn` now; null without one.
 * `ended`: moves that ended the record until this change; they go on letting
 * go, as those the binding already keeps do. */
export function orderedOnDerived(work, recordType, host, ended = [], 
/** WAITING-STOCK-1: the step lines wait from; by default as it was said. */
from = host.orderedOn?.waits?.from) {
    const machine = list(work, 'stateMachines').find((m) => m.entity?.targetId === recordType &&
        m.lifecycle !== 'retired');
    const operations = list(work, 'operations');
    const releases = (block, key) => block?.[key] ?? [];
    const declared = releases(host.hold, 'releaseMoves');
    const kept = lineStockKeptReleases(machine, operations, declared, [
        ...releases(host.orderedOn, 'keptReleases'),
        ...ended,
    ]);
    const derived = lineStockArrivals(machine, operations, [
        ...declared,
        ...kept,
    ]);
    return derived.arrivalStates.length
        ? {
            ...derived,
            ...(kept.length && { keptReleases: kept }),
            ...(from != null && {
                waits: {
                    from,
                    states: lineStockWaits(machine, operations, from, derived),
                },
            }),
        }
        : null;
}
/** The block with what was derived now, and nothing derived before. */
export function withOrderedOn(orderedOn, derived) {
    const { keptReleases: _before, waits: _waits, ...stated } = orderedOn;
    void [_before, _waits];
    return { ...stated, ...derived };
}
