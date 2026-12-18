export declare const TEST_FILE: RegExp;
export declare const GLOBAL_INPUTS: RegExp;
export interface Change {
  readonly path: string;
  readonly status: string;
}
export interface Graph {
  readonly files: readonly string[];
  readonly fileSet: ReadonlySet<string>;
  readonly edges: ReadonlyMap<string, ReadonlySet<string>>;
}
export type Selection =
  | { readonly all: true; readonly reason: string }
  | {
      readonly all: false;
      readonly tests: readonly string[];
      readonly byPath: Readonly<Record<string, readonly string[]>>;
    };
export declare function git(...args: string[]): string;
export declare function buildGraph(
  root?: string,
  listed?: readonly string[],
): Graph;
export declare function observers(
  graph: Graph,
  changedPaths: readonly string[],
): Map<string, Set<string>>;
export declare function selectAffected(
  graph: Graph,
  changes: readonly Change[],
): Selection;
export declare function changesSince(base: string, root?: string): Change[];
export declare function estimateSeconds(
  root: string,
  tests: readonly string[],
): number;
