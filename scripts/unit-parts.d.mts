export interface UnitPartEstimates {
  readonly fallback: number;
  readonly seconds: ReadonlyMap<string, number>;
}
export declare const ESTIMATES: string;
export declare const PART_ID: RegExp;
export declare const CI_PART_MATRIX: RegExp;
export declare function PART_SCRIPT(number: number): string;
export declare function readEstimates(text: string): UnitPartEstimates;
export declare function partLoad(
  files: readonly string[],
  estimates: UnitPartEstimates,
): number;
export declare function placeNewFiles(
  parts: readonly (readonly string[])[],
  newFiles: readonly string[],
  estimates: UnitPartEstimates,
): string[][];
export declare function packParts(
  files: readonly string[],
  count: number,
  estimates: UnitPartEstimates,
): string[][];
export declare function partProblems(
  parts: readonly (readonly string[])[],
  discovered: readonly string[],
): string[];
export declare function ciPartNumbers(workflow: string): number[];
export declare function expandUnitPartStep(workflow: string): string;
export declare function main(
  argv?: readonly string[],
  root?: string,
): Promise<number>;
