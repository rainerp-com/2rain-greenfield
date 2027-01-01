import type {
  BlockedEdit,
  UpgradeCode,
  UpgradeFinding,
} from './upgrade-diagnostics.js';

/**
 * UPGRADE-REPAIR-1: how a newer version of ours stands with a company, with
 * nothing in it that names a part of its design.
 */
export type UpgradeStands =
  /** Nothing is known of it yet: it is prepared, or tried again. */
  | { readonly state: 'preparing' }
  /** Prepared; the worker has not put it up for a decision yet. */
  | { readonly state: 'prepared' }
  /** A person decides. A change of the company goes before it. */
  | { readonly state: 'waits' }
  /** `storage`: no change that adds storage can be prepared until it is live. */
  | { readonly state: 'approved'; readonly storage?: true }
  /** It was answered and live, and the company went back from it. */
  | { readonly state: 'wentBack' }
  /** Prepared, and it could not be put up for a decision. */
  | { readonly state: 'notPutUp' }
  /** It waits until what is handed over has come back. */
  | { readonly state: 'unitsOut' }
  /** It waits until what is under way has ended. */
  | { readonly state: 'underWay' }
  | { readonly state: 'asks'; readonly answers: number }
  /** Buttons that would go are kept first. */
  | { readonly state: 'keepButtons' }
  /** A fault of ours: nobody in the company can answer it. */
  | { readonly state: 'ours' }
  /** It could not be prepared, and nobody can say more. */
  | { readonly state: 'stopped' };

const PEOPLE_END_IT: Readonly<Record<string, 'unitsOut' | 'underWay'>> = {
  CUSTOMIZE_STOCK_UNITS_OUT: 'unitsOut',
  CUSTOMIZE_UNDER_WAY: 'underWay',
};
const OURS: ReadonlySet<string> = new Set<UpgradeCode>([
  'KIND_NOT_ADMITTED',
  'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
]);

/** Whether a finding names a change of the company that it can answer for. */
export const isAnswerable = (finding: Open): boolean =>
  !('code' in finding && OURS.has(finding.code)) &&
  finding.patchId !== undefined;

type Open = UpgradeFinding | BlockedEdit;
/** What a report leaves open. Where nothing is found that does not fit, a change
 * can still rest on one that is not there: then it is asked about by itself, so
 * that no report ends without a question. */
export const leftOpen = (
  report:
    | {
        readonly findings: readonly UpgradeFinding[];
        readonly blocked?: readonly BlockedEdit[];
      }
    | undefined,
): readonly Open[] =>
  report?.findings.length ? report.findings : (report?.blocked ?? []);

/** The changes that are asked about: one with two findings is asked once. */
export function askedPlaces(findings: readonly Open[]): readonly string[] {
  return [
    ...new Set(
      findings.map(({ patchId, memberIndex, editIndex }) =>
        [patchId, memberIndex ?? 0, editIndex ?? 0].join('/'),
      ),
    ),
  ];
}

export interface UpgradeKnown {
  /** What was recorded of it for the live design and the version run here. */
  readonly told?:
    | {
        readonly code?: string;
        readonly staging?: unknown;
        readonly settles?: 'keepButtons';
        readonly report?: {
          readonly findings: readonly UpgradeFinding[];
          readonly blocked?: readonly BlockedEdit[];
        };
        /** The questions, where they are worked out; none: no answer fits. */
        readonly asks?: readonly unknown[];
      }
    | undefined;
  readonly waiting?: {
    readonly approved: boolean;
    readonly putUp: boolean;
    readonly storage: boolean;
    readonly wentBack?: true;
  };
}

export function upgradeStandsOf({
  told,
  waiting,
}: UpgradeKnown): UpgradeStands {
  if (told && !told.staging) {
    const findings = leftOpen(told.report);
    if (told.settles) return { state: told.settles };
    const ends = PEOPLE_END_IT[told.code ?? ''];
    if (ends) return { state: ends };
    if (
      [told, ...(told.report?.findings ?? [])].some(({ code }) =>
        OURS.has(code ?? ''),
      )
    )
      return { state: 'ours' };
    return findings.length &&
      findings.every(isAnswerable) &&
      told.asks?.length !== 0
      ? { state: 'asks', answers: askedPlaces(findings).length }
      : { state: 'stopped' };
  }
  if (!waiting) return { state: 'preparing' };
  if (waiting.wentBack) return { state: 'wentBack' };
  if (waiting.approved)
    return {
      state: 'approved',
      ...(waiting.storage && { storage: true as const }),
    };
  if (told)
    return {
      state: PEOPLE_END_IT[told.code ?? ''] ?? 'notPutUp',
    };
  return { state: waiting.putUp ? 'waits' : 'prepared' };
}
