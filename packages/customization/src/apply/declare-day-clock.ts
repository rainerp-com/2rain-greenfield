import { noteUnreadOffer } from '../unread-offers.js';
import { blockHost } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  applyTimeEntries,
  draftTimeEntries,
  timeClockMessage,
  timeEntriesTargets,
} from '../time-clock.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

type Catalog = Parameters<typeof timeEntriesTargets>[0];

/**
 * CLOCK-FIX-1: record types that can carry the clock of a whole day: built by
 * the owner, no lines, no clock yet. Offered beside a clock on jobs, whose
 * time rules for the whole business it lives under.
 */
export function dayClockHosts(authored: Readonly<Json>): Json[] {
  if (authored.timeClockRules === undefined) return [];
  let free: ReadonlySet<string>;
  try {
    free = new Set(
      timeEntriesTargets(authored as unknown as Catalog)
        .filter((one) => !one.declared && !one.counted && !one.lineOf)
        .map((one) => one.entityId),
    );
  } catch {
    noteUnreadOffer();
    return [];
  }
  return list(authored, 'entities').filter((entity) =>
    free.has(String(entity.entityId)),
  );
}

/** The time block of a record type, marked as the day. */
export function applyDayClock(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDayClock' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_DAY_CLOCK_INVALID', sentence);
  if (authored.timeClockRules === undefined)
    return refuse(
      'Add time entries to the record type people work on first. The day clock stands beside it.',
    );
  if (!dayClockHosts(authored).some((one) => one.entityId === patch.entity))
    return refuse(
      `Choose a record type you built that is not a line of another and has no time entries yet (${patch.entity}).`,
    );
  if (!blockHost(authored as never, patch.entity))
    return refuse(timeClockMessage('notOffered'));
  const [block] = draftTimeEntries(authored as unknown as Catalog, {
    entityId: patch.entity,
  });
  const problem = applyTimeEntries(authored, block, previous, true);
  return problem
    ? refuse(timeClockMessage(problem.cause, problem.words))
    : null;
}
