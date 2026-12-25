export declare const HYGIENE: string;
export declare const PRODUCERS: string;
export declare const PACKAGE: string;
export declare const LIVE_TARGET: string;
export declare const TENANT_MANIFEST: string;
export declare const RUN_MATRIX: string;
export declare const CI_WORKFLOW: string;
export interface SharedGenerator {
  readonly name: string;
  readonly path: string;
  readonly run: (root: string, computed: Map<string, string>) => string;
}
export declare const GENERATORS: readonly SharedGenerator[];
export declare function regenHygiene(root: string, text?: string): string;
export declare function regenProducers(
  root: string,
  text?: string,
  hygiene?: string,
): string;
export declare function regenPackage(
  root: string,
  text?: string,
  producersText?: string,
): string;
export declare function computeClassified(root: string): number;
export declare function regenClassified(
  root: string,
  text?: string,
  value?: number,
): string;
export declare function regenTableCount(root: string, text?: string): string;
export declare function regenPostgresPackage(
  root: string,
  text?: string,
  shards?: readonly import('./postgres-shards.mjs').GeneralShard[],
): string;
export declare function regenRunMatrix(
  root: string,
  text?: string,
  shards?: readonly import('./postgres-shards.mjs').GeneralShard[],
): string;
export declare function regenCiMatrix(
  root: string,
  text?: string,
  shards?: readonly import('./postgres-shards.mjs').GeneralShard[],
): string;
export declare function regenUnitCiMatrix(
  text: string,
  producersText?: string,
): string;
export declare class RemovalRefusal extends Error {
  readonly removals: string[];
}
export declare function plan(root: string): {
  removals: string[];
  stale: (SharedGenerator & { next: string })[];
};
export declare function regenerate(
  root: string,
  options?: { acceptRemovals?: boolean; check?: boolean },
): SharedGenerator[];
export declare function main(argv?: readonly string[]): number;
