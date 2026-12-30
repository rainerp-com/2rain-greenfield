"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.estimateShards = estimateShards;
exports.shardsOverBudget = shardsOverBudget;
exports.packShards = packShards;
function estimateShards(layout, estimates) {
    return [...layout].map(([id, files]) => {
        const timed = files.map((file) => [
            file,
            estimates.files[file] ?? estimates.unrecordedFileSeconds,
        ]);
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
function shardsOverBudget(layout, estimates) {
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
        .filter(({ fileCount, seconds }) => fileCount !== 1 || seconds > estimates.singleFileShardCeilingSeconds)
        .map(({ id, fileCount, seconds, heaviest }) => `${id} is estimated at ${String(seconds)} s, over the ${String(estimates.budgetSeconds)} s budget${fileCount === 1 ? ` and the ${String(estimates.singleFileShardCeilingSeconds)} s single-file ceiling` : ''} (heaviest: ${heaviest.join(', ')}). Move a file to a lighter shard by editing the \`// postgres-suite: postgres-<n> (estimate <seconds> s)\` first line of that file (test/helpers/postgres-suites.ts); nothing else names it.`);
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
function packShards(estimates, files, binCount, fixed = new Map()) {
    if (!Number.isInteger(binCount) || binCount < 1) {
        throw new Error(`A shard count must be a positive integer: ${binCount}`);
    }
    const seconds = (file) => {
        const recorded = estimates.files[file];
        return recorded === undefined ? estimates.unrecordedFileSeconds : recorded;
    };
    const bins = Array.from({ length: binCount }, (_, index) => [
        ...(fixed.get(index + 1) ?? []),
    ]);
    const load = bins.map((bin) => bin.reduce((sum, file) => sum + seconds(file), 0));
    const ordered = [...files].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b));
    for (const file of ordered) {
        let lightest = 0;
        for (let index = 1; index < binCount; index += 1) {
            if ((load[index] ?? 0) < (load[lightest] ?? 0))
                lightest = index;
        }
        bins[lightest]?.push(file);
        load[lightest] = (load[lightest] ?? 0) + seconds(file);
    }
    return bins.map((bin) => bin.sort());
}
