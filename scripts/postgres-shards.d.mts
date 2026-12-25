export interface GeneralShard {
  readonly number: number;
  readonly seconds: number;
  readonly files: readonly string[];
}
export declare const INVENTORY_GENERAL_FILES: readonly string[];
export declare function readGeneralShards(root: string): GeneralShard[];
export declare function ciMatrixOrder(
  shards: readonly GeneralShard[],
): number[];
export declare const MATRIX_LIMIT: number;
export declare const CI_SHARD_JOBS: readonly string[];
export declare function ciShardJobs(
  shards: readonly GeneralShard[],
  jobs?: readonly string[],
): { readonly job: string; readonly shards: readonly number[] }[];
export declare function checkMatrixSize(
  job: string,
  shards: readonly number[],
): readonly number[];
export declare function inventoryShardNumbers(
  shards: readonly GeneralShard[],
): number[];
export declare function shardScript(number: number): string;
export declare function postgresAggregate(
  shards: readonly GeneralShard[],
): string;
export declare function inventoryAggregate(
  shards: readonly GeneralShard[],
): string;
export declare function expandPostgresShardStep(workflow: string): string;
export interface ShardTagMember {
  readonly file: string;
  readonly number: number;
  readonly seconds: number;
}
export declare const BUILD_GENERAL_FILES: readonly string[];
export declare function parseShardTag(
  file: string,
  source: string,
): { readonly number: number; readonly seconds: number } | null;
export declare function shardTag(member: {
  readonly number: number;
  readonly seconds: number;
}): string;
export declare function readShardTags(root: string): ShardTagMember[];
export declare function buildShardNumbers(
  shards: readonly GeneralShard[],
): number[];
