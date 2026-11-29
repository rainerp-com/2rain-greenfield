/**
 * The PostgreSQL shard time budget (CI-9). A shard job runs its files back to
 * back, so its wall time is about the sum of its files' times. The estimates
 * are each file's `// postgres-suite:` tag (HOT-FILES-1; the bounds stay in
 * postgres-shard-estimates.json); this reads them and names every
 * shard whose sum passes the budget, so a packet that adds a heavy file to a
 * full shard fails here (and in `pnpm preflight`) instead of timing out on CI.
 */
export interface ShardEstimates {
  readonly budgetSeconds: number;
  /**
   * CI-10: a shard that runs one file cannot be split further by moving files,
   * so it is held to this ceiling instead of budgetSeconds.
   */
  readonly singleFileShardCeilingSeconds: number;
  readonly unrecordedFileSeconds: number;
  readonly files: Readonly<Record<string, number>>;
}

export interface ShardEstimate {
  readonly id: string;
  readonly fileCount: number;
  readonly seconds: number;
  readonly heaviest: readonly string[];
}

export function estimateShards(
  layout: ReadonlyMap<string, readonly string[]>,
  estimates: ShardEstimates,
): ShardEstimate[] {
  return [...layout].map(([id, files]) => {
    const timed = files.map(
      (file) =>
        [
          file,
          estimates.files[file] ?? estimates.unrecordedFileSeconds,
        ] as const,
    );
    return {
      id,
      fileCount: files.length,
      seconds: timed.reduce((sum, [, seconds]) => sum + seconds, 0),
      heaviest: [...timed]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([file, seconds]) => `${file} ${String(seconds)} s`),
    };
  });
}

/** One line per shard over the budget; empty when every shard fits. */
export function shardsOverBudget(
  layout: ReadonlyMap<string, readonly string[]>,
  estimates: ShardEstimates,
): string[] {
  for (const bound of [
    estimates.budgetSeconds,
    estimates.singleFileShardCeilingSeconds,
  ]) {
    // A missing bound would compare false and refuse nothing.
    if (!Number.isFinite(bound)) {
      throw new Error(`A shard time bound is not a number: ${String(bound)}`);
    }
  }
  return estimateShards(layout, estimates)
    .filter(({ seconds }) => seconds > estimates.budgetSeconds)
    .filter(
      ({ fileCount, seconds }) =>
        fileCount !== 1 || seconds > estimates.singleFileShardCeilingSeconds,
    )
    .map(
      ({ id, fileCount, seconds, heaviest }) =>
        `${id} is estimated at ${String(seconds)} s, over the ${String(estimates.budgetSeconds)} s budget${fileCount === 1 ? ` and the ${String(estimates.singleFileShardCeilingSeconds)} s single-file ceiling` : ''} (heaviest: ${heaviest.join(', ')}). Move a file to a lighter shard by editing the \`// postgres-suite: postgres-<n> (estimate <seconds> s)\` first line of that file (test/helpers/postgres-suites.ts); nothing else names it.`,
    );
}

/**
 * CI-11: pack files into `binCount` shards, longest file first into the
 * lightest shard (the standard greedy packing, within 4/3 of the best possible
 * slowest shard). `fixed` shards already hold files that must stay together
 * (the catch-all shard); packing adds to the lightest shard, fixed or not, so
 * a fixed shard that is already heavy simply receives nothing. Ties break on
 * the lower shard number and the file name, so the same estimates always give
 * the same layout.
 */
export function packShards(
  estimates: ShardEstimates,
  files: readonly string[],
  binCount: number,
  fixed: ReadonlyMap<number, readonly string[]> = new Map(),
): string[][] {
  if (!Number.isInteger(binCount) || binCount < 1) {
    throw new Error(`A shard count must be a positive integer: ${binCount}`);
  }
  const seconds = (file: string): number => {
    const recorded = estimates.files[file];
    return recorded === undefined ? estimates.unrecordedFileSeconds : recorded;
  };
  const bins: string[][] = Array.from({ length: binCount }, (_, index) => [
    ...(fixed.get(index + 1) ?? []),
  ]);
  const load = bins.map((bin) =>
    bin.reduce((sum, file) => sum + seconds(file), 0),
  );
  const ordered = [...files].sort(
    (a, b) => seconds(b) - seconds(a) || a.localeCompare(b),
  );
  for (const file of ordered) {
    let lightest = 0;
    for (let index = 1; index < binCount; index += 1) {
      if ((load[index] ?? 0) < (load[lightest] ?? 0)) lightest = index;
    }
    bins[lightest]?.push(file);
    load[lightest] = (load[lightest] ?? 0) + seconds(file);
  }
  return bins.map((bin) => bin.sort());
}
