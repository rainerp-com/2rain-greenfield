export type RungFamily = 'agent' | 'operation' | 'query' | 'surface';
export declare const RUNG_DIRECTORY: 'packages/canonical-model/src';
export declare const RUNTIME_FILE: 'packages/runtime/src/request-runtime-view.ts';
export declare const FAMILY_SUFFIXES: readonly (readonly [
  string,
  RungFamily,
])[];
export declare const FAMILY_EXCEPTIONS: Readonly<Record<string, RungFamily>>;
export interface RungLadder {
  readonly literal: number | undefined;
  readonly registeredSurfaces: ReadonlySet<string>;
  readonly rungs: ReadonlyMap<string, { file: string; value: number }>;
  readonly surfaceMinimum: number;
  readonly top: ReadonlyMap<RungFamily, number>;
}
export interface RungMove {
  readonly name: string;
  readonly file: string;
  readonly family: RungFamily;
  readonly value: number;
  readonly to: number;
}
export interface RungPlan {
  readonly ladder: RungLadder;
  readonly mappings: ReadonlyMap<RungFamily, ReadonlyMap<number, number>>;
  readonly moves: RungMove[];
  readonly working: ReadonlyMap<string, { file: string; value: number }>;
}
export declare function familyOf(
  name: string,
  value: number,
  base?: RungLadder,
): RungFamily;
export declare function planRungRenumber(options: {
  root: string;
  base: string;
}): RungPlan;
export declare function renumberRungs(options: {
  root: string;
  base: string;
  branch?: string;
  check?: boolean;
}): { lines: string[]; owed: boolean; plan: RungPlan };
