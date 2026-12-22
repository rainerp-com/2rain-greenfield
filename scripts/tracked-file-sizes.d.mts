export interface TrackedFileSize {
  readonly path: string;
  readonly bytes: number;
}
export const TRACKED_FILE_LIMIT_BYTES: number;
export function trackedFileSizes(root?: string): TrackedFileSize[];
export function oversizedFileProblems(
  files: readonly TrackedFileSize[],
): string[];
