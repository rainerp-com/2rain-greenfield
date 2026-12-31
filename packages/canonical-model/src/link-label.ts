type Json = Readonly<Record<string, unknown>>;

/** Each Json object under `value`, depth first. */
function* objects(value: unknown): Generator<Json> {
  if (Array.isArray(value)) for (const item of value) yield* objects(item);
  else if (value && typeof value === 'object') {
    yield value as Json;
    for (const item of Object.values(value)) yield* objects(item);
  }
}

/** The name beside every field and link the pages show, the first one of each;
 * PAPER-NAMES-1 asks for every link, so the pages are walked once. */
const linkNames = new WeakMap<object, ReadonlyMap<string, string>>();
function linkNamesOf(surfaces: readonly Json[]): ReadonlyMap<string, string> {
  const known = linkNames.get(surfaces);
  if (known) return known;
  const names = new Map<string, string>();
  for (const o of objects(surfaces)) {
    const label = o.label as unknown;
    const text =
      typeof label === 'string' && label.trim()
        ? label
        : (label as Json | null | undefined)?.text;
    if (typeof text !== 'string' || !text.trim()) continue;
    for (const id of [o.field, o.fieldId])
      if (typeof id === 'string' && !names.has(id)) names.set(id, text);
  }
  linkNames.set(surfaces, names);
  return names;
}

/**
 * A link's own name, as addLink stored it on the record type's pages and
 * lists (the column or field that shows the link carries it). The relation
 * itself has no label; when no page shows the link, its ID's words.
 */
export function relationLinkLabel(
  definition: {
    readonly surfaces?: readonly Json[] | undefined;
    readonly relations?: readonly Json[] | undefined;
  },
  relationId: string,
): string {
  const shown = linkNamesOf(definition.surfaces ?? []).get(relationId);
  if (shown !== undefined) return shown;
  const relation = (definition.relations ?? []).find(
    (r) => r.relationId === relationId,
  );
  const source = String(
    (relation?.sourceEntity as Json | undefined)?.targetId ?? '',
  ).split(':entity.')[1];
  let words = relationId.split(':relation.')[1] ?? relationId;
  if (source && words.startsWith(source + '_'))
    words = words.slice(source.length + 1);
  words = words.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface NamedPlace {
  readonly fieldId: string;
  readonly via?:
    | readonly {
        readonly relationId: string;
        readonly queryId?: string;
        /** PARTNER-CODES-1: the link that names whose code it is. */
        readonly partner?: string | undefined;
      }[]
    | undefined;
}
/**
 * One place by its links and its field: what a form, the drafter and the list
 * of parts left out call it. No ID holds the sign between them.
 */
export const placeToken = (place: NamedPlace): string =>
  [
    leftOutToken(place),
    ...(place.via ?? []).flatMap(({ partner }) => (partner ? [partner] : [])),
  ].join('>');
/** The same by its links and field alone, as the database puts it together
 * (`document_names_place`, 0349). */
export const leftOutToken = ({ via, fieldId }: NamedPlace): string =>
  [...(via ?? []).map(({ relationId }) => relationId), fieldId].join('>');
