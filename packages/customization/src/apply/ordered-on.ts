/**
 * PART-FOR-JOB-1: what a record's lifecycle says of goods that arrive for its
 * lines, for every change that writes it. A module of its own, for both the
 * stock declaration and the meanings of moves need it.
 */
import {
  lineStockArrivals,
  lineStockKeptReleases,
} from '../../../canonical-model/src/line-stock.js';
import { type Json, list } from './shared.js';

/** What the record's lifecycle says of `orderedOn` now; null without one.
 * `ended`: moves that ended the record until this change; they go on letting
 * go, as those the binding already keeps do. */
export function orderedOnDerived(
  work: Json,
  recordType: string,
  host: Json,
  ended: readonly string[] = [],
):
  | (ReturnType<typeof lineStockArrivals> & {
      readonly keptReleases?: string[];
    })
  | null {
  const machine = list(work, 'stateMachines').find(
    (m) =>
      (m.entity as Json | undefined)?.targetId === recordType &&
      m.lifecycle !== 'retired',
  );
  const operations = list(work, 'operations');
  const releases = (block: unknown, key: string) =>
    ((block as Json | undefined)?.[key] as string[] | undefined) ?? [];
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
    ? { ...derived, ...(kept.length && { keptReleases: kept }) }
    : null;
}

/** The block with what was derived now, and nothing derived before. */
export function withOrderedOn(
  orderedOn: Json,
  derived: NonNullable<ReturnType<typeof orderedOnDerived>>,
): Json {
  const { keptReleases: _before, ...stated } = orderedOn;
  void _before;
  return { ...stated, ...derived };
}
