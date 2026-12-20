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
