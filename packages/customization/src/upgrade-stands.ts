import type { UpgradeCode, UpgradeFinding } from './upgrade-diagnostics.js';

/**
 * UPGRADE-REPAIR-1: how a newer version of ours stands with a company, with
 * nothing in it that names a part of its design: it waits for a yes, it asks so
 * many answers, or it is stopped by a fault of ours.
 */
export type UpgradeStands =
  | { readonly state: 'waits' }
  | { readonly state: 'asks'; readonly answers: number }
  | { readonly state: 'ours' };

/** Faults of ours: nobody in the company can answer them. */
const OURS: ReadonlySet<UpgradeCode> = new Set([
  'KIND_NOT_ADMITTED',
  'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
  'WHOLE_PACKAGE_FAILURE',
]);

/** Whether a finding names a change of the company that it can answer for. */
export const isAnswerable = (finding: UpgradeFinding): boolean =>
  !OURS.has(finding.code) && finding.patchId !== undefined;

/** The changes that are asked about: one with two findings is asked once. */
export function askedPlaces(
  findings: readonly UpgradeFinding[],
): readonly string[] {
  return [
    ...new Set(
      findings.map(({ patchId, memberIndex, editIndex }) =>
        [patchId, memberIndex ?? 0, editIndex ?? 0].join('/'),
      ),
    ),
  ];
}

export function refusedStands(
  findings: readonly UpgradeFinding[] | undefined,
): UpgradeStands {
  return findings?.length && findings.every(isAnswerable)
    ? { state: 'asks', answers: askedPlaces(findings).length }
    : { state: 'ours' };
}
