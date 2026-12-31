/**
 * DOOR-1: which tables a stored function writes, read from its text in the
 * installed database, with everything it calls. `dynamic` holds what it writes
 * through a text it puts together, where the table is not to be read off.
 */
export interface StoredFunction {
  readonly name: string;
  readonly source: string;
}

const STATIC =
  /(?:INSERT\s+INTO|\bUPDATE|DELETE\s+FROM|MERGE\s+INTO|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?((?:platform|north_star_internal)\.[a-z_0-9]+)/giu;
const DYNAMIC =
  /(?:INSERT\s+INTO|(?<!FOR (?:NO KEY )?)\bUPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?(?:north_star_module\.|%|'\s*\|\|)/giu;
const CALL = /\b((?:platform|north_star_internal)\.[a-z_0-9]+)\s*\(/giu;

export function writesOf(functions: readonly StoredFunction[]) {
  const texts = new Map<string, string[]>();
  for (const { name, source } of functions)
    texts.set(name, [
      ...(texts.get(name) ?? []),
      source.replace(/--[^\n]*/gu, ''),
    ]);
  return (name: string) => {
    const seen = new Set<string>();
    const tables = new Set<string>();
    let dynamic = false;
    const walk = (one: string) => {
      if (seen.has(one)) return;
      seen.add(one);
      for (const text of texts.get(one) ?? []) {
        for (const [, table] of text.matchAll(STATIC))
          tables.add(table!.toLowerCase());
        if (text.search(DYNAMIC) >= 0) dynamic = true;
        for (const [, called] of text.matchAll(CALL))
          walk(called!.toLowerCase());
      }
    };
    walk(name);
    return { tables: [...tables].sort(), dynamic };
  };
}
