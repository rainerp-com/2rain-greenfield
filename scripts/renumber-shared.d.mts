export declare function rewriteExact(
  root: string,
  files: readonly string[],
  replacements: ReadonlyMap<string, string>,
  boundary?: { before: string; after: string },
  moves?: readonly { file: string; name: string; value: unknown }[],
  notes?: string[],
): string[];
