export interface EvidenceTest {
  readonly name: string;
  readonly durationMs: number;
  /** The test's own limit where the runner reports it (Playwright). */
  readonly timeoutMs?: number;
}
export interface EvidenceTimes {
  readonly version?: 2;
  readonly suiteId: string;
  readonly suiteSucceeded?: boolean;
  readonly suiteDurationMs?: number;
  readonly files: readonly {
    readonly path: string;
    readonly durationMs?: number;
    readonly tests?: readonly EvidenceTest[];
  }[];
}
export interface CiJob {
  readonly name: string;
  readonly conclusion?: string | null;
  readonly workflow_name?: string;
  readonly started_at?: string | null;
  readonly completed_at?: string | null;
}
export interface NearLimit {
  readonly file?: string;
  readonly name: string;
  readonly seconds: number;
  readonly limitSeconds: number;
}
export const JOB_SHARE: number;
export const TEST_SHARE: number;
export function repositoryPath(path: string): string;
export function readRun(directory: string): EvidenceTimes[];
export function measuredSecondsOf(
  runs: readonly (readonly EvidenceTimes[])[],
  generalFiles: readonly string[],
): { files: Record<string, number[]>; unmeasured: string[] };
export function readJobLimits(workflow: string): {
  id: string;
  matches: (name: string) => boolean;
  minutes: (tier: string) => number;
}[];
export function jobsNearLimit(
  jobs: readonly CiJob[],
  workflow: string,
  share?: number,
): NearLimit[];
export function jobTestsNearLimit(
  suites: readonly EvidenceTimes[],
  producers: readonly { readonly id: string; readonly ciJob: string }[],
  workflow: string,
  tier: string,
  share?: number,
): NearLimit[];
export function readTestLimits(
  file: string,
  source: string,
): { matches: (title: string) => boolean; milliseconds: number }[];
export function testsNearLimit(
  suites: readonly EvidenceTimes[],
  read: (file: string) => string,
  share?: number,
): { near: NearLimit[]; unlimited: number };
export function nearLimitLine(entry: NearLimit): string;
export function main(argv: readonly string[], root?: string): number;
