import {
  countChoices,
  MAX_MENU_COUNTS,
  menuCountKey,
  menuCountsOf,
  menuEntries,
  type MenuCount,
} from '../../../canonical-model/src/menu-count.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal, version } from './shared.js';

/**
 * MENU-COUNT-1: the number beside one entry of the menu, or none. No page,
 * list, view or permission is written.
 */
export function applyMenuCount(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareMenuCount' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_MENU_COUNT_INVALID', sentence);
  const counts = menuCountsOf(authored);
  const before = counts.find((one) => one.entry === patch.entry);
  const entry = menuEntries(authored).find((one) => one.entry === patch.entry);
  if (!entry && !(before && !patch.counts))
    return refuse(`Choose a listed entry of the menu (${patch.entry}).`);
  const name = entry?.label ?? patch.entry;
  const others = counts.filter((one) => one !== before);
  let next: MenuCount | undefined;
  if (patch.counts) {
    const choice = countChoices(authored).find(
      (one) => one.value === patch.counts,
    );
    if (!choice)
      return refuse(`Choose a listed list or view to count (${patch.counts}).`);
    next = {
      schemaVersion: version,
      entry: patch.entry,
      surface: choice.surface,
      ...(choice.view && { view: choice.view }),
      ...(patch.zero && { zero: true as const }),
    };
    if (others.length >= MAX_MENU_COUNTS)
      return refuse(
        `The menu has ${String(MAX_MENU_COUNTS)} numbers already. Take one off first.`,
      );
  } else if (patch.zero) return refuse('Choose what is counted.');
  if (
    next
      ? before &&
        menuCountKey(before) === menuCountKey(next) &&
        before.zero === next.zero
      : !before
  )
    return refuse(
      next
        ? `The number beside “${name}” is exactly this already.`
        : `“${name}” has no number to take off. Choose what is counted.`,
    );
  const all = [...others, ...(next ? [next] : [])];
  if (all.length) authored.menuCounts = all;
  else delete authored.menuCounts;
  return null;
}
