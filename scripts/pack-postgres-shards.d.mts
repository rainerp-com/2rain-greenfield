import type { ShardTagMember } from './postgres-shards.mjs';

export interface ShardLimits {
  readonly budgetSeconds: number;
  readonly singleFileShardCeilingSeconds: number;
}
export declare const STEP_SECONDS: Readonly<{
  schemaAndLocale: number;
  build: number;
}>;
export declare function stepSeconds(
  number: number,
  files: readonly string[],
): number;
export declare function packGeneralShards(
  members: readonly ShardTagMember[],
  limits: ShardLimits,
  options?: {
    readonly measured?: Readonly<Record<string, number | readonly number[]>>;
    readonly repack?: boolean;
  },
): { members: ShardTagMember[]; shardCount: number };
export declare function tagChanges(
  before: readonly ShardTagMember[],
  after: readonly ShardTagMember[],
): { file: string; from: string; to: string }[];
export declare const RUNS_TO_LOWER: number;
export declare function measuredSeconds(
  value: number | readonly number[],
  tagged: number,
): number;
export declare function parseArguments(argv: readonly string[]): {
  check: boolean;
  repack: boolean;
  secondsPath: string | undefined;
};
export declare function main(argv: readonly string[], root?: string): number;
