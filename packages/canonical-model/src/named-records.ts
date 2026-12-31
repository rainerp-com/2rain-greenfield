/**
 * DOOR-2: which fields of a design hold the ID of another record, and of which
 * type. A design says it where it shows or asks such a field: a column, a field
 * of a form or a filter with a `reference`, or a form's `references`; and its
 * storage plan says it of a field that stock is kept by. No field is known here
 * by its name. The database reads the same of the same two payloads
 * (`program_named_fields`, 0469).
 */
type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const idOf = (value: unknown): string | null =>
  typeof value === 'string'
    ? value
    : isRow(value) && typeof value.targetId === 'string'
      ? value.targetId
      : null;

export function fieldsNamingRecords(design: {
  /** The surface payload of a release. */
  readonly surface: unknown;
  /** Its query catalogue: a reference names the query that reads the records. */
  readonly queries: readonly {
    readonly queryId: string;
    readonly sourceEntityId: string;
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly targetEntityId: string;
  }[];
}): ReadonlyMap<string, string> {
  const reads = new Map(
    design.queries.map((one) => [one.queryId, one.sourceEntityId]),
  );
  const found = new Map<string, string>();
  const add = (field: unknown, query: unknown) => {
    const id = idOf(field);
    const type = reads.get(idOf(query) ?? '');
    if (id?.includes(':field.') && type) found.set(id, type);
  };
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isRow(node)) return;
    if (isRow(node.reference))
      add(
        node.field ?? node.fieldId,
        node.reference.queryId ?? node.reference.query,
      );
    if (Array.isArray(node.references))
      for (const one of node.references)
        if (isRow(one)) add(one.field, one.query);
    Object.values(node).forEach(visit);
  };
  visit(design.surface);
  for (const { relationId, targetEntityId } of design.relations) {
    const [field, more] = relationId.split('#');
    if (more && field!.includes(':field.')) found.set(field!, targetEntityId);
  }
  return found;
}
