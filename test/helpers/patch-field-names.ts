import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';

/**
 * SIGNIN-KINDS-1: every field a change kind can hold, at any depth, by name,
 * and `field=value` for each fixed value it can take. Read from the schemas
 * that parse a change, so a field added to one appears here by itself.
 */
interface Definition {
  readonly type: string;
  readonly [part: string]: unknown;
}
const definitionOf = (schema: unknown): Definition =>
  (schema as { _zod: { def: Definition } })._zod.def;
/** Version stamps, the same in every member. */
const STAMPS = new Set(['schemaVersion', 'version', 'contractVersion']);
const INNER = new Set([
  'catch',
  'default',
  'nonoptional',
  'nullable',
  'optional',
  'prefault',
  'readonly',
]);
/** Leaves that hold no field and no fixed value. */
const PLAIN = new Set([
  'boolean',
  'int',
  'null',
  'number',
  'string',
  'template_literal',
  'transform',
]);

/** What was read already: a schema, and for a lazy one under which field. */
type Seen = Map<unknown, Set<string>>;
const firstTime = (seen: Seen, schema: unknown, field = ''): boolean => {
  const fields = seen.get(schema) ?? new Set();
  if (fields.has(field)) return false;
  seen.set(schema, fields.add(field));
  return true;
};

function collect(
  schema: unknown,
  field: string,
  names: Set<string>,
  seen: Seen,
): void {
  const d = definitionOf(schema);
  const go = (next: unknown) => collect(next, field, names, seen);
  if (INNER.has(d.type)) return go(d.innerType);
  if (PLAIN.has(d.type)) return;
  switch (d.type) {
    case 'object': {
      // What an object holds does not depend on where it stands, so the very
      // same schema is read once. Never by its outline: two that look alike
      // may differ further down.
      if (!firstTime(seen, schema)) return;
      for (const [name, part] of Object.entries(
        d.shape as Record<string, unknown>,
      )) {
        names.add(name);
        collect(part, name, names, seen);
      }
      return;
    }
    case 'array':
      return go(d.element);
    case 'tuple':
      for (const item of d.items as unknown[]) go(item);
      if (d.rest) go(d.rest);
      return;
    case 'union':
      for (const option of d.options as unknown[]) go(option);
      return;
    case 'pipe':
      go(d.in);
      go(d.out);
      return;
    case 'intersection':
      go(d.left);
      go(d.right);
      return;
    case 'lazy':
      // Once per field that holds it (a fixed value below it is named after
      // that field); Zod keeps what the getter made, so this ends.
      if (!firstTime(seen, schema, field)) return;
      return go((schema as { _zod: { innerType: unknown } })._zod.innerType);
    case 'record':
      names.add(field + '{}');
      return go(d.valueType);
    case 'literal':
    case 'enum':
      if (!STAMPS.has(field))
        for (const value of d.type === 'enum'
          ? Object.values(d.entries as object)
          : (d.values as unknown[]))
          if (typeof value === 'string') names.add(`${field}=${value}`);
      return;
    default:
      // Anything else could hide a field: it needs an answer of its own.
      names.add(`${field}(${d.type})`);
  }
}

/** The field names of every kind, sorted. */
export function patchFieldNames(
  changes: unknown = CustomizationPatchSchema,
): ReadonlyMap<string, readonly string[]> {
  const members = new Map<string, unknown[]>();
  const kinds = (schema: unknown): void => {
    const d = definitionOf(schema);
    if (d.type === 'union') (d.options as unknown[]).forEach(kinds);
    else if (d.type === 'object') {
      const [kind] = definitionOf((d.shape as { kind: unknown }).kind)
        .values as string[];
      members.set(kind!, [...(members.get(kind!) ?? []), schema]);
    } else kinds(d.innerType ?? d.in);
  };
  kinds(changes);
  return new Map(
    [...members].map(([kind, schemas]) => {
      const names = new Set<string>();
      const seen: Seen = new Map();
      for (const schema of schemas) collect(schema, '', names, seen);
      for (const own of ['kind', 'schemaVersion', 'kind=' + kind])
        names.delete(own);
      return [kind, [...names].sort()];
    }),
  );
}
